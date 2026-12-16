import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { Connection, Types } from 'mongoose';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { SESSION_COOKIE, SessionsService } from '../src/auth/sessions.service';
import { ApiExceptionFilter } from '../src/common/api-exception.filter';
import { UserRole } from '../src/common/enums';
import { REQUIRED_DOCUMENT_TYPES } from '../src/onboarding/document-types';
import type { ReportsOverview } from '../src/reports/reports.service';
import { User } from '../src/users/schemas/user.schema';

const testUri = process.env.F20_TEST_MONGODB_URI;
const liveSuite = testUri ? describe : describe.skip;
const overviewPath = '/api/admin/reports/overview';
const dayMs = 86_400_000;

liveSuite('F20 on an isolated MongoDB replica set', () => {
  jest.setTimeout(45_000);
  let app: INestApplication<App>;
  let db: Connection;
  const name = `fundtogether_f20_${new Types.ObjectId().toHexString()}`;
  const original = { uri: process.env.MONGODB_URI, database: process.env.MONGODB_DATABASE };

  async function boot() {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication<INestApplication<App>>();
    app.setGlobalPrefix('api');
    app.useGlobalFilters(new ApiExceptionFilter());
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    db = module.get(getConnectionToken());
    await Promise.all(Object.values(db.models).map(model => model.init()));
    await app.init();
  }

  beforeAll(async () => {
    process.env.MONGODB_URI = testUri;
    process.env.MONGODB_DATABASE = name;
    await boot();
  });

  afterAll(async () => {
    await app?.close();
    if (original.uri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = original.uri;
    if (original.database === undefined) delete process.env.MONGODB_DATABASE;
    else process.env.MONGODB_DATABASE = original.database;
  });

  const http = () => request(app.getHttpServer());
  async function account(role: UserRole) {
    const user = await db.model<User>(User.name).create({
      email: `${randomUUID()}@example.test`, displayName: role, role, phone: '01000000000', passwordHash: 'fixture',
    });
    const token = await app.get(SessionsService).create(user._id.toHexString());
    return { id: user._id, cookie: `${SESSION_COOKIE}=${token}` };
  }

  async function overview(cookie: string, query = '') {
    return (await http().get(overviewPath + query).set('Cookie', cookie).expect(200).expect('Cache-Control', 'no-store')).body as ReportsOverview;
  }

  it('reports empty data and protects both formats, even when filters are invalid', async () => {
    const admin = await account(UserRole.Admin);
    const investor = await account(UserRole.Investor);
    const owner = await account(UserRole.BusinessOwner);
    for (const path of [overviewPath, `${overviewPath}.csv`]) {
      await http().get(path).expect(401);
      for (const actor of [owner, investor]) await http().get(`${path}?from=invalid`).set('Cookie', actor.cookie).expect(403);
    }
    for (const query of ['?from=wrong', '?to=2025-02-29', '?from=2026-04-02&to=2026-04-01', '?from=2026-04-01&from=2026-04-02', '?page=1']) {
      await http().get(overviewPath + query).set('Cookie', admin.cookie).expect(400);
      await http().get(`${overviewPath}.csv${query}`).set('Cookie', admin.cookie).expect(400);
    }
    const empty = await overview(admin.cookie, '?from=&to=');
    expect(empty).toMatchObject({ backlog: { pendingCount: 0, oldestPendingAgeMs: null, averageTurnaroundMs: null },
      campaignReviews: { approvalRate: null, rejectionRate: null }, investments: { amount: '0', count: 0, daily: [] },
      activeInvestors: 0, topSectors: [] });
    expect([...empty.businesses, ...empty.campaigns].every(row => row.count === 0)).toBe(true);
    await http().get(`${overviewPath}.csv`).set('Cookie', admin.cookie).expect(200).expect('Content-Type', /text\/csv/);
  });

  it('matches direct counts, review rates, purchases and wallet entries, and updates immediately after approval', async () => {
    const admin = await account(UserRole.Admin);
    const owner = await account(UserRole.BusinessOwner);
    const pendingOwner = await account(UserRole.BusinessOwner);
    const first = await account(UserRole.Investor);
    const second = await account(UserRole.Investor);
    await account(UserRole.Investor);
    const utcDay = new Date(new Date().toISOString().slice(0, 10));
    const daysAgo = (days: number) => new Date(+utcDay - days * dayMs);
    const start = daysAgo(3);
    const prior = daysAgo(4);
    const firstDay = daysAgo(2);
    const secondDay = daysAgo(1);
    const exactEnd = new Date(+secondDay + dayMs - 1);
    const firstLabel = firstDay.toISOString().slice(0, 10);
    const secondLabel = secondDay.toISOString().slice(0, 10);
    const range = `?from=${start.toISOString().slice(0, 10)}&to=${utcDay.toISOString().slice(0, 10)}`;
    const oldBusiness = new Types.ObjectId();
    const pendingBusiness = new Types.ObjectId();
    const liveBusiness = new Types.ObjectId();
    const applicationId = new Types.ObjectId();
    const businessFixture = { officialName: 'Synthetic private business name', businessEmail: 'private-fixture@example.test',
      businessType: 'sole_proprietorship', sector: 'manufacturing', size: 'micro', establishedYear: 2020,
      employeeCount: 4, division: 'Dhaka', district: 'Dhaka', address: 'Synthetic address', description: 'Fixture',
      contactPhone: '01000000000', deletedAt: null };
    await db.collection('businesses').insertMany([
      { ...businessFixture, _id: pendingBusiness, ownerId: pendingOwner.id, verificationStatus: 'pending', createdAt: start },
      { ...businessFixture, _id: liveBusiness, ownerId: owner.id, verificationStatus: 'approved', createdAt: firstDay },
      { ...businessFixture, _id: oldBusiness, ownerId: new Types.ObjectId(), verificationStatus: 'approved', createdAt: prior },
      { ...businessFixture, ownerId: new Types.ObjectId(), verificationStatus: 'draft', createdAt: firstDay, deletedAt: secondDay },
    ]);
    const docs = REQUIRED_DOCUMENT_TYPES.map(type => ({ _id: new Types.ObjectId(), type, businessId: pendingBusiness,
      ownerId: pendingOwner.id, status: 'accepted', isCurrent: true, deletedAt: null, originalName: 'private.pdf',
      storageKey: 'private-key', mimeType: 'application/pdf', sizeBytes: 50 }));
    await db.collection('documents').insertMany(docs);
    await db.collection('business_applications').insertMany([
      { _id: applicationId, businessId: pendingBusiness, ownerId: pendingOwner.id, round: 1, status: 'submitted',
        submittedAt: start, checklist: docs.map(doc => doc._id), profileSnapshot: { fixture: true } },
      { businessId: oldBusiness, ownerId: owner.id, round: 1, status: 'under_review', submittedAt: secondDay },
      { businessId: oldBusiness, ownerId: owner.id, round: 2, status: 'rejected', submittedAt: prior,
        decidedAt: new Date(+prior + dayMs + 7_200_000), decisionReason: 'Never export this review reason' },
      { businessId: oldBusiness, ownerId: owner.id, round: 3, status: 'submitted', submittedAt: prior },
      { businessId: oldBusiness, ownerId: owner.id, round: 4, status: 'changes_requested', submittedAt: firstDay },
    ]);
    const campaignA = new Types.ObjectId();
    const campaignB = new Types.ObjectId();
    const campaignFixture = { businessId: liveBusiness, ownerId: owner.id, title: 'Synthetic report campaign', description: 'Fixture',
      purpose: 'Fixture', useOfFunds: 'Fixture', totalUnits: 20, remainingUnits: 20, unitPrice: 500, fundingTarget: 10_000,
      durationDays: 7, status: 'active', version: 1, createdAt: firstDay, endsAt: new Date(Date.now() + dayMs), deletedAt: null };
    await db.collection('campaigns').insertMany([
      { ...campaignFixture, _id: campaignA, businessSnapshot: { sector: 'agriculture' } },
      { ...campaignFixture, _id: campaignB, unitPrice: 300, fundingTarget: 6000 },
      { ...campaignFixture, status: 'funded', createdAt: prior }, { ...campaignFixture, status: 'draft', deletedAt: firstDay },
    ]);
    await db.collection('campaign_reviews').insertMany([
      { campaignId: campaignA, reviewerId: admin.id, version: 1, decision: 'rejected', createdAt: prior },
      { campaignId: campaignA, reviewerId: admin.id, version: 2, decision: 'approved', createdAt: firstDay },
      { campaignId: campaignB, reviewerId: admin.id, version: 1, decision: 'rejected', createdAt: exactEnd },
      { campaignId: campaignB, reviewerId: admin.id, version: 2, decision: 'approved', createdAt: exactEnd },
    ]);
    const purchase = async (cookie: string, campaignId: Types.ObjectId, units: number, date: Date) => {
      const response = await http().post('/api/investments').set('Cookie', cookie)
        .send({ campaignId: campaignId.toHexString(), units, idempotencyKey: randomUUID() }).expect(201);
      const receipt = response.body as { investment: { _id: string } };
      const id = new Types.ObjectId(receipt.investment._id);
      await db.collection('investments').updateOne({ _id: id }, { $set: { createdAt: date } });
      return id;
    };
    const purchases = [await purchase(first.cookie, campaignA, 2, firstDay), await purchase(first.cookie, campaignA, 1, exactEnd),
      await purchase(second.cookie, campaignB, 1, exactEnd)];
    await purchase(second.cookie, campaignB, 1, prior);
    await db.collection('investments').insertOne({ campaignId: campaignA, investorId: second.id, status: 'void', totalCost: 9000,
      receiptNumber: randomUUID(), idempotencyKey: randomUUID(), createdAt: firstDay });

    const report = await overview(admin.cookie, range);
    expect(report.backlog).toMatchObject({ pendingCount: 2, averageTurnaroundMs: dayMs + 7_200_000, decidedCount: 1 });
    expect(report.backlog.oldestPendingAgeMs).toBe(+new Date(report.generatedAt) - +start);
    expect(report.campaignReviews).toEqual({ approved: 2, rejected: 1, approvalRate: 2 / 3 * 100, rejectionRate: 1 / 3 * 100 });
    expect(report.investments).toEqual({ amount: '1800', count: 3, daily: [
      { date: firstLabel, amount: '1000', count: 1 }, { date: secondLabel, amount: '800', count: 2 },
    ] });
    expect(report.topSectors).toEqual([{ sector: 'agriculture', amount: '1500' }, { sector: 'manufacturing', amount: '300' }]);
    expect(report.activeInvestors).toBe(2);
    const window = { $gte: start, $lt: new Date(+utcDay + dayMs) };
    for (const row of report.businesses) expect(row.count).toBe(await db.collection('businesses')
      .countDocuments({ verificationStatus: row.status, deletedAt: null, createdAt: window }));
    for (const row of report.campaigns) expect(row.count).toBe(await db.collection('campaigns')
      .countDocuments({ status: row.status, deletedAt: null, createdAt: window }));
    expect(report.investments.count).toBe(await db.collection('investments').countDocuments({ status: 'confirmed', createdAt: window }));
    const ledger = await db.collection<{ amount: number; investmentId?: Types.ObjectId; type: string }>('transactions')
      .find({ investmentId: { $in: purchases }, type: 'investment_debit' }).toArray();
    expect(report.investments.amount).toBe(String(ledger.reduce((total, entry) => total + entry.amount, 0)));
    const dateOnly = await overview(admin.cookie, `?from=${secondLabel}&to=${secondLabel}`);
    expect(dateOnly.investments).toEqual({ amount: '800', count: 2, daily: [{ date: secondLabel, amount: '800', count: 2 }] });
    const csv = await http().get(`${overviewPath}.csv${range}`).set('Cookie', admin.cookie).expect(200)
      .expect('Cache-Control', 'no-store').expect('Content-Disposition', /fundtogether-overview\.csv/);
    expect(csv.text).toContain('investments,volume,,1800,virtual_taka');
    expect(csv.text).toContain(`investments_daily,volume,${secondLabel},800,virtual_taka`);
    expect(csv.text).toContain('applications,pending,,2,count');
    expect(csv.text + JSON.stringify(report)).not.toMatch(/private-fixture|private\.pdf|Never export|passwordHash/);

    await http().patch(`/api/admin/applications/${applicationId.toHexString()}/decision`).set('Cookie', admin.cookie)
      .send({ decision: 'approved' }).expect(200);
    const updated = await overview(admin.cookie, range);
    expect(updated.backlog).toMatchObject({ pendingCount: 1, decidedCount: 2 });
    expect(updated.businesses).toEqual(expect.arrayContaining([{ status: 'pending', count: 0 }, { status: 'approved', count: 2 }]));
    const source = await db.collection<{ decidedAt: Date }>('business_applications').findOne({ _id: applicationId });
    expect(updated.backlog.averageTurnaroundMs).toBe((dayMs + 7_200_000 + Number(source?.decidedAt) - +start) / 2);
    await app.close();
    await boot();
    const restarted = await overview(admin.cookie, range);
    expect(restarted.businesses).toEqual(updated.businesses);
    expect(restarted.backlog.pendingCount).toBe(updated.backlog.pendingCount);
    expect(restarted.investments).toEqual(updated.investments);
  });

  it('preserves exact large aggregates and attributes missing campaign data to an unknown sector', async () => {
    const admin = await account(UserRole.Admin);
    const investorId = new Types.ObjectId();
    const campaignId = new Types.ObjectId();
    await db.collection('investments').insertMany([9007199254740991, 2].map(totalCost => ({
      totalCost, investorId, campaignId, status: 'confirmed', receiptNumber: randomUUID(), idempotencyKey: randomUUID(),
      createdAt: new Date('2024-01-01T01:00:00Z'),
    })));
    const report = await overview(admin.cookie, '?from=2024-01-01&to=2024-01-01');
    expect(report.investments).toEqual({ count: 2, amount: '9007199254740993', daily: [{ date: '2024-01-01', amount: '9007199254740993', count: 2 }] });
    expect(report.activeInvestors).toBe(1);
    expect(report.topSectors).toEqual([{ sector: 'unknown', amount: '9007199254740993' }]);
  });
});
