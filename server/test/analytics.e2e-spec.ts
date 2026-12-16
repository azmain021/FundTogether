import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { Connection, Types } from 'mongoose';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AnalyticsReport } from '../src/analytics/schemas/analytics-report.schema';
import { DAY_MS, dhakaDate, dhakaMidnight } from '../src/analytics/analytics-range';
import { AppModule } from '../src/app.module';
import { AuditEvent } from '../src/audit/schemas/audit-event.schema';
import { SESSION_COOKIE, SessionsService } from '../src/auth/sessions.service';
import { Business } from '../src/businesses/schemas/business.schema';
import { Campaign } from '../src/campaigns/schemas/campaign.schema';
import { ApiExceptionFilter } from '../src/common/api-exception.filter';
import { AuditAction, BusinessSector, BusinessSize, BusinessType, CampaignStatus, UserRole } from '../src/common/enums';
import { Investment } from '../src/investments/schemas/investment.schema';
import { User } from '../src/users/schemas/user.schema';
import { Watchlist } from '../src/watchlists/schemas/watchlist.schema';

const testUri = process.env.F10_TEST_MONGODB_URI;
const liveSuite = testUri ? describe : describe.skip;
const insight = {
  summary: 'The confirmed purchases were concentrated in part of the selected period.',
  highlights: ['Some investors came back for another virtual purchase.'],
  concerns: [],
  suggestions: ['Check which campaign recorded the most activity in the selected dates.'],
};

liveSuite('F10 owner analytics with MongoDB and the Groq wire contract', () => {
  jest.setTimeout(45_000);
  let app: INestApplication<App>;
  let db: Connection;
  let provider: ReturnType<typeof jest.spyOn<typeof globalThis, 'fetch'>>;
  const dbName = `fundtogether_f10_${new Types.ObjectId().toHexString()}`;
  const day = (offset: number) => dhakaDate(new Date(Date.now() + offset * DAY_MS));
  const savedEnvironment = { ...process.env };
  const metricRange = { from: day(-5), to: day(-3) };
  const createdAt = (offset: number, minute = 0) => new Date(dhakaMidnight(day(offset)).getTime() + minute * 60_000);
  const reportPath = (id: string) => `/api/analytics/reports/${id}`;
  const businessPath = (id: Types.ObjectId) => `/api/analytics/businesses/${id.toHexString()}`;

  async function boot() {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication<INestApplication<App>>({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalFilters(new ApiExceptionFilter());
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    db = module.get(getConnectionToken());
    await Promise.all(Object.values(db.models).map(model => model.init()));
    await app.init();
  }

  beforeAll(async () => {
    process.env.MONGODB_URI = testUri;
    process.env.MONGODB_DATABASE = dbName;
    process.env.AI_API_KEY = 'synthetic-provider-key';
    process.env.AI_MODEL = 'openai/gpt-oss-20b';
    process.env.GROQ_API_KEY = '';
    await boot();
  });

  beforeEach(() => {
    provider = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      await new Promise(resolve => setTimeout(resolve, 65));
      return completion(insight);
    });
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await app?.close();
    for (const key of ['MONGODB_URI', 'MONGODB_DATABASE', 'AI_API_KEY', 'AI_MODEL', 'GROQ_API_KEY']) {
      if (savedEnvironment[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnvironment[key];
    }
  });

  const http = () => request(app.getHttpServer());

  function completion(value: unknown) {
    return Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(value) } }] });
  }

  async function account(role: UserRole) {
    const user = await db.model<User>(User.name).create({
      email: `${randomUUID()}@example.test`, displayName: role, role, phone: '01000000000', passwordHash: 'fixture',
    });
    const token = await app.get(SessionsService).create(user._id.toHexString());
    return { id: user._id, email: user.email, cookie: `${SESSION_COOKIE}=${token}` };
  }

  async function business(ownerId: Types.ObjectId) {
    return db.model<Business>(Business.name).create({
      ownerId, officialName: 'Synthetic private business', businessType: BusinessType.SoleProprietorship,
      sector: BusinessSector.GroceryRetail, size: BusinessSize.Micro, establishedYear: 2020, employeeCount: 4,
      division: 'Dhaka', district: 'Dhaka', address: 'Test address', description: 'Synthetic business',
      businessEmail: 'business@example.test', contactPhone: '01000000000', verificationStatus: 'approved',
    });
  }

  async function campaign(companyId: Types.ObjectId, ownerId: Types.ObjectId, fields: Partial<Campaign> = {}) {
    return db.model<Campaign>(Campaign.name).create({
      businessId: companyId, ownerId, title: 'Private campaign title', description: 'Private campaign description',
      purpose: 'Fixture', useOfFunds: 'Fixture', fundingTarget: 1000, unitPrice: 100, totalUnits: 10, remainingUnits: 10,
      durationDays: 10, status: CampaignStatus.Active, startsAt: createdAt(-7), endsAt: createdAt(3), ...fields,
    });
  }

  async function purchaseFixture(campaignId: Types.ObjectId, investorId: Types.ObjectId, units: number, created: Date, amount = units * 100, status = 'confirmed') {
    await db.model<Investment>(Investment.name).collection.insertOne({
      campaignId, investorId, units, unitPriceAtPurchase: amount / units, totalCost: amount, createdAt: created,
      receiptNumber: randomUUID(), idempotencyKey: randomUUID(), status,
    });
  }

  it('computes exact scoped metrics, Dhaka boundaries and watch conversions, and reflects a new purchase', async () => {
    const [owner, outsider, investor, secondInvestor, admin] = await Promise.all([
      account(UserRole.BusinessOwner), account(UserRole.BusinessOwner), account(UserRole.Investor),
      account(UserRole.Investor), account(UserRole.Admin),
    ]);
    const [company, otherCompany] = await Promise.all([business(owner.id), business(outsider.id)]);
    const [first, second, foreign, archived] = await Promise.all([
      campaign(company._id, owner.id, { remainingUnits: 7, title: 'Market expansion' }),
      campaign(company._id, owner.id, { remainingUnits: 0, status: CampaignStatus.Closed, title: 'Market storage' }),
      campaign(otherCompany._id, outsider.id),
      campaign(company._id, owner.id, { deletedAt: new Date() }),
    ]);
    await Promise.all([
      purchaseFixture(first._id, investor.id, 1, createdAt(-5)),
      purchaseFixture(first._id, investor.id, 2, createdAt(-3, 4)),
      purchaseFixture(second._id, secondInvestor.id, 4, createdAt(-3, 4)),
      purchaseFixture(second._id, secondInvestor.id, 1, new Date(createdAt(-5).getTime() - 1)),
      purchaseFixture(second._id, secondInvestor.id, 1, createdAt(-2)),
      purchaseFixture(foreign._id, investor.id, 3, createdAt(-3)),
      purchaseFixture(archived._id, investor.id, 3, createdAt(-3)),
      purchaseFixture(second._id, investor.id, 2, createdAt(-3), 200, 'pending'),
      db.model<Watchlist>(Watchlist.name).collection.insertMany([
        { investorId: investor.id, campaignId: first._id, createdAt: createdAt(-6) },
        { investorId: secondInvestor.id, campaignId: second._id, createdAt: createdAt(-3, 10) },
      ]),
      db.model<AuditEvent>(AuditEvent.name).collection.insertOne({
        entityType: 'campaign', entityId: second._id, action: AuditAction.CampaignStatusChanged, actorRole: 'system',
        changes: { status: { before: 'active', after: 'funded' } }, createdAt: createdAt(-3),
      }),
    ]);
    const url = `${businessPath(company._id)}/metrics`;
    await http().get(url).expect(401);
    for (const denied of [outsider, investor, admin]) await http().get(url).set('Cookie', denied.cookie).expect(403);
    await http().get(url).set('Cookie', owner.cookie).query({ from: '2024-02-30' }).expect(400);
    await http().get(url).set('Cookie', owner.cookie).query({ from: '2020-01-01' }).expect(400);
    await http().get(url).set('Cookie', owner.cookie).query({ ...metricRange, campaignId: foreign.id }).expect(404);

    const response = await http().get(url).set('Cookie', owner.cookie).query(metricRange).expect('Cache-Control', 'no-store').expect(200);
    expect(response.body).toMatchObject({
      range: { ...metricRange, timezone: 'Asia/Dhaka' },
      totals: { amount: '700', units: 7, purchases: 3, uniqueInvestors: 2, repeatInvestors: 1, average: '233.33', median: '200', largest: '400' },
      watchlist: { saved: 2, converted: 1, conversionPercent: 50 },
      daily: [
        { date: day(-5), amount: '100', units: 1 },
        { date: day(-4), amount: '0', units: 0 },
        { date: day(-3), amount: '600', units: 6 },
      ],
      campaigns: expect.arrayContaining([
        expect.objectContaining({ id: first.id, funded: '300', fundedPercent: 30, period: { amount: '300', units: 3, purchases: 2 } }),
        expect.objectContaining({ id: second.id, fundedPercent: 100, elapsedPercent: 40, status: 'closed' }),
      ]),
    });
    expect(response.body.campaigns).toHaveLength(2);
    expect(JSON.stringify(response.body)).not.toContain(investor.id.toHexString());

    const filtered = await http().get(url).set('Cookie', owner.cookie).query({ ...metricRange, campaignId: first.id }).expect(200);
    expect(filtered.body.totals).toMatchObject({ purchases: 2, uniqueInvestors: 1, repeatInvestors: 1, median: '150', average: '150.00' });

    const before = await http().get(url).set('Cookie', owner.cookie).query({ from: day(0), to: day(0) }).expect(200);
    expect(before.body.totals.amount).toBe('0');
    await http().post('/api/investments').set('Cookie', secondInvestor.cookie).send({
      campaignId: first.id, units: 2, idempotencyKey: randomUUID(),
    }).expect(201);
    const after = await http().get(url).set('Cookie', owner.cookie).query({ from: day(0), to: day(0) }).expect(200);
    expect(after.body.totals).toMatchObject({ amount: '200', units: 2, purchases: 1, median: '200' });
    expect(after.body.campaigns).toContainEqual(expect.objectContaining({ id: first.id, funded: '500', fundedPercent: 50 }));
  });

  it('shares concurrent generation, protects the payload and returns the original snapshot after restart', async () => {
    const [owner, outsider, investor] = await Promise.all([
      account(UserRole.BusinessOwner), account(UserRole.BusinessOwner), account(UserRole.Investor),
    ]);
    const company = await business(owner.id);
    const first = await campaign(company._id, owner.id);
    await purchaseFixture(first._id, investor.id, 2, createdAt(-5));
    const reports = `${businessPath(company._id)}/reports`;
    const generate = (cookie: string) => http().post(reports).set('Cookie', cookie).send(metricRange);
    await generate(owner.cookie).set('Origin', 'https://other.example.test').expect(403);
    await generate(outsider.cookie).expect(403);
    const pending = await Promise.all(Array.from({ length: 4 }, () => generate(owner.cookie).expect(200)));
    expect(provider).toHaveBeenCalledTimes(1);
    const ids = new Set(pending.map(response => response.body.report.id));
    expect(ids.size).toBe(1);
    const id = pending[0].body.report.id as string;
    const [endpoint, options] = provider.mock.calls[0];
    expect(endpoint).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(typeof options?.body).toBe('string');
    const wire = options?.body as string;
    expect(wire).toContain('funding_insights');
    for (const value of [owner.id.toHexString(), investor.id.toHexString(), company.id, first.id, investor.email, first.title, first.description, 'synthetic-provider-key']) {
      expect(wire).not.toContain(value);
    }

    const cached = await generate(owner.cookie).expect(200);
    expect(cached.body).toMatchObject({ reused: true, report: { id, status: 'generated', insights: insight, metrics: { totals: { amount: '200' } } } });
    expect(provider).toHaveBeenCalledTimes(1);
    await http().get(reportPath(id)).set('Cookie', outsider.cookie).expect(403);
    await http().get(reports).set('Cookie', outsider.cookie).expect(403);
    const list = await http().get(reports).set('Cookie', owner.cookie).expect(200);
    expect(list.body.items[0]).toMatchObject({ id, status: 'generated' });
    expect(list.body.items[0]).not.toHaveProperty('metrics');

    await purchaseFixture(first._id, investor.id, 1, createdAt(-3));
    const newer = await generate(owner.cookie).expect(200);
    expect(newer.body).toMatchObject({ reused: false, report: { status: 'generated', metrics: { totals: { amount: '300' } } } });
    expect(newer.body.report.id).not.toBe(id);
    const scoped = await http().post(reports).set('Cookie', owner.cookie)
      .send({ ...metricRange, campaignId: first.id }).expect(200);
    expect(scoped.body.report).toMatchObject({ campaignId: first.id, campaignTitle: first.title });
    const scopedHistory = await http().get(reports).set('Cookie', owner.cookie).expect(200);
    expect(scopedHistory.body.items[0]).toMatchObject({ id: scoped.body.report.id, campaignTitle: first.title });
    await app.close();
    await boot();
    const original = await http().get(reportPath(id)).set('Cookie', owner.cookie).expect(200);
    expect(original.body).toEqual(cached.body.report);
  });

  it('persists failures and enforces five attempts even when different requests race', async () => {
    const owner = await account(UserRole.BusinessOwner);
    const company = await business(owner.id);
    await campaign(company._id, owner.id);
    const reports = `${businessPath(company._id)}/reports`;
    provider.mockResolvedValueOnce(completion({ ...insight, summary: 'You will earn a profit of 100 taka.' }));
    const invalid = await http().post(reports).set('Cookie', owner.cookie).send(metricRange).expect(200);
    expect(invalid.body.report).toMatchObject({ status: 'failed', insights: null });
    provider.mockResolvedValueOnce(completion({ ...insight, summary: 'New investors kept activity steady.' }));
    const unsupported = await http().post(reports).set('Cookie', owner.cookie).send(metricRange).expect(200);
    expect(unsupported.body.report).toMatchObject({ status: 'failed', insights: null });
    const attempts = await Promise.all(Array.from({ length: 8 }, (_, index) => http().post(reports)
      .set('Cookie', owner.cookie).send({ from: day(-12 + index), to: day(-1) })));
    expect(attempts.map(result => result.status).sort((a, b) => a - b)).toEqual([200, 200, 200, 429, 429, 429, 429, 429]);
    expect(provider).toHaveBeenCalledTimes(5);
    expect(await db.model(AnalyticsReport.name).countDocuments({ businessId: company._id })).toBe(5);
    const generated = attempts.find(result => result.status === 200);
    const replay = await http().post(reports).set('Cookie', owner.cookie).send(generated?.body.report.range).expect(200);
    expect(replay.body.reused).toBe(true);
    expect(provider).toHaveBeenCalledTimes(5);
  });

  it('keeps metrics available without Groq and handles precise whole-taka amounts and expired attempts', async () => {
    const [owner, investor] = await Promise.all([account(UserRole.BusinessOwner), account(UserRole.Investor)]);
    const company = await business(owner.id);
    const entry = await campaign(company._id, owner.id);
    await Promise.all([
      purchaseFixture(entry._id, investor.id, 1, createdAt(-4, 1), Number.MAX_SAFE_INTEGER),
      purchaseFixture(entry._id, investor.id, 1, createdAt(-4, 2), Number.MAX_SAFE_INTEGER - 1),
    ]);
    const path = businessPath(company._id);
    process.env.AI_API_KEY = '';
    try {
      const response = await http().get(`${path}/metrics`).set('Cookie', owner.cookie).query(metricRange).expect(200);
      expect(response.body).toMatchObject({
        aiAvailable: false,
        totals: { amount: '18014398509481981', median: '9007199254740990.5', average: '9007199254740990.50', largest: '9007199254740991' },
      });
      await http().post(`${path}/reports`).set('Cookie', owner.cookie).send(metricRange).expect(503);
      expect(provider).not.toHaveBeenCalled();
    } finally {
      process.env.AI_API_KEY = 'synthetic-provider-key';
    }

    const response = await http().post(`${path}/reports`).set('Cookie', owner.cookie).send(metricRange).expect(200);
    const original = response.body.report.id as string;
    await db.model(AnalyticsReport.name).findByIdAndUpdate(original, {
      $set: { status: 'generating', leaseExpiresAt: new Date(Date.now() - 1_000) },
      $unset: { insights: 1 },
    });
    const abandoned = await http().get(reportPath(original)).set('Cookie', owner.cookie).expect(200);
    expect(abandoned.body).toMatchObject({ status: 'failed', insights: null });
    const retry = await http().post(`${path}/reports`).set('Cookie', owner.cookie).send(metricRange).expect(200);
    expect(retry.body).toMatchObject({ reused: false, report: { status: 'generated' } });
    expect(retry.body.report.id).not.toBe(original);
  });
});
