import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { Connection, Types } from 'mongoose';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { ApiExceptionFilter } from '../src/common/api-exception.filter';
import { seedDatabase } from '../src/database/seed';

// Run against a disposable replica set with F9_TEST_MONGODB_URI.
const uri = process.env.F9_TEST_MONGODB_URI;
const describeWithReplicaSet = uri ? describe : describe.skip;
const database = `fundtogether_f9_${randomUUID().replaceAll('-', '')}`;
const password = 'Synthetic-F9-Owner-2026';
const adminPassword = 'Synthetic-F9-Admin-2026';

describeWithReplicaSet('F9 campaign lifecycle (e2e)', () => {
  jest.setTimeout(30_000);
  let app: INestApplication<App>;
  let db: Connection;
  let owner: string;
  let admin: string;
  let investor: string;
  let investorTwo: string;
  let otherOwner: string;
  let businessId: string;
  const api = () => request(app.getHttpServer());
  const jobs = () => app.get(SchedulerRegistry);

  async function start() {
    const fixture = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = fixture.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalFilters(new ApiExceptionFilter());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0, '127.0.0.1');
    db = app.get<Connection>(getConnectionToken());
  }

  async function login(email: string, secret = password) {
    const response = await api().post('/api/auth/login').send({ email, password: secret }).expect(200);
    return (response.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
  }

  beforeAll(async () => {
    jest.replaceProperty(process, 'env', {
      ...process.env, MONGODB_URI: uri, MONGODB_DATABASE: database,
      SEED_DEMO_PASSWORD: password, SEED_ADMIN_PASSWORD: adminPassword,
    });
    await start();
    await seedDatabase(db);
    const email = 'second-owner-f9@example.test';
    await api().post('/api/auth/register/business-owner').send({
      fullName: 'Second Test Owner', email, phone: '01712345678', password, acceptedTerms: true,
    }).expect(201);
    [owner, admin, investor, investorTwo, otherOwner] = await Promise.all([
      login('ft-demo-owner@example.test'), login('ft-demo-admin@example.test', adminPassword),
      login('ft-demo-investor-1@example.test'), login('ft-demo-investor-2@example.test'), login(email),
    ]);
    const response = await api().get('/api/businesses/me').set('Cookie', owner).expect(200);
    businessId = response.body._id;
  });

  afterAll(async () => {
    try {
      if (db?.name === database) await db.dropDatabase();
    } finally {
      await app?.close();
      jest.restoreAllMocks();
    }
  });

  async function createCampaign(title: string) {
    const draft = await api().post('/api/campaigns').set('Cookie', owner).send({
      businessId, title, description: 'A synthetic grocery campaign for refrigeration equipment and shelving.',
      purpose: 'Improve stock storage', useOfFunds: 'Refrigeration and shelves', fundingTarget: 1_000, unitPrice: 100, durationDays: 7,
    }).expect(201);
    const id = draft.body._id as string;
    const submitted = await api().post(`/api/campaigns/${id}/submit`).set('Cookie', owner).expect(200);
    await api().patch(`/api/admin/campaigns/${id}/review`).set('Cookie', admin)
      .send({ version: submitted.body.version, decision: 'approved' }).expect(200);
    return new Types.ObjectId(id);
  }

  const purchase = (campaignId: Types.ObjectId, units: number, cookie = investor, idempotencyKey = randomUUID()) =>
    api().post('/api/investments').set('Cookie', cookie).send({ campaignId, units, idempotencyKey });

  it('persists partial expiry, protects holdings, closes the campaign and delivers once per recipient', async () => {
    const id = await createCampaign('F9 food storage');
    const path = `/api/campaigns/${id.toHexString()}`;
    const publishedPath = `/api/marketplace/campaigns/${id.toHexString()}`;
    await api().post(`${path}/close`).set('Cookie', owner).expect(409);
    await api().patch(path).set('Cookie', owner).send({ fundingTarget: 2000 }).expect(409);
    const changed = await api().patch(path).set('Cookie', owner).send({ purpose: 'Add chilled storage and shelves' }).expect(200);
    expect(changed.body).toMatchObject({ status: 'active', purpose: 'Add chilled storage and shelves', totalUnits: 10 });
    await api().post('/api/watchlist').set('Cookie', investor).send({ campaignId: id }).expect(201);
    const key = randomUUID();
    const original = await purchase(id, 2, investor, key).expect(201);
    await purchase(id, 2).expect(201);
    await purchase(id, 2, investorTwo).expect(201);
    await api().patch(path).set('Cookie', owner).send({ title: 'Locked' }).expect(409);
    const snapshot = () => Promise.all([
      db.collection('investments').find({ campaignId: id }).sort({ _id: 1 }).toArray(),
      db.collection('wallets').find().sort({ _id: 1 }).toArray(),
      db.collection('transactions').find().sort({ _id: 1 }).toArray(),
    ]);
    const before = await snapshot();
    await db.collection('campaigns').updateOne({ _id: id }, { $set: { endsAt: new Date(0) } });

    const overdue = await api().get(publishedPath).expect(200);
    expect(overdue.body).toMatchObject({ status: 'expired', acceptingInvestments: false, remainingUnits: 4, totalUnits: 10 });
    expect((await api().get(`${path}`).set('Cookie', owner).expect(200)).body.status).toBe('expired');
    const watchlist = await api().get('/api/watchlist').set('Cookie', investor).expect(200);
    expect(watchlist.body[0].campaign.status).toBe('expired');
    const marketplace = await api().get('/api/marketplace/campaigns?q=F9%20food%20storage').expect(200);
    expect(marketplace.body.items).toEqual([]);
    expect((await purchase(id, 1).expect(409)).body.code).toBe('CAMPAIGN_NOT_ACTIVE');
    expect((await purchase(id, 2, investor, key).expect(200)).body.receiptNumber).toBe(original.body.receiptNumber);
    expect((await db.collection('campaigns').findOne({ _id: id }))?.status).toBe('active');

    const beforeExpiry = await api().get(`${path}/timeline`).set('Cookie', owner).expect(200);
    expect(beforeExpiry.body).toMatchObject([{ from: 'pending_review', to: 'active', actorRole: 'admin' }]);
    const job = jobs().getCronJob('campaign-expiry');
    await job.fireOnTick();
    await job.fireOnTick();
    expect((await db.collection('campaigns').findOne({ _id: id }))?.status).toBe('expired');
    const adminQueue = await api().get('/api/admin/campaigns?status=expired').set('Cookie', admin).expect(200);
    expect(adminQueue.body).toContainEqual(expect.objectContaining({ _id: id.toHexString(), status: 'expired' }));

    await api().get(`${path}/timeline`).expect(401);
    await api().get(`${path}/timeline`).set('Cookie', investor).expect(403);
    await api().get(`${path}/timeline`).set('Cookie', otherOwner).expect(403);
    await api().post(`${path}/close`).set('Cookie', otherOwner).expect(403);
    await api().post(`${path}/close`).set('Cookie', owner).expect(200);
    await api().post(`${path}/close`).set('Cookie', admin).expect(200);
    await api().get('/api/campaigns/bad-id/timeline').set('Cookie', admin).expect(400);
    const timeline = await api().get(`${path}/timeline`).set('Cookie', admin).expect(200);
    expect(timeline.body).toMatchObject([
      { from: 'pending_review', to: 'active', actorRole: 'admin' },
      { from: 'active', to: 'expired', actorRole: 'system' },
      { from: 'expired', to: 'closed', actorRole: 'business_owner' },
    ]);
    expect(timeline.body[2]).not.toHaveProperty('actorId');

    // Restart before processing the notifications to check durable delivery.
    await app.close();
    await start();
    await jobs().getCronJob('campaign-lifecycle-notifications').fireOnTick();
    await jobs().getCronJob('campaign-lifecycle-notifications').fireOnTick();
    for (const type of ['campaign_expired', 'campaign_closed']) {
      const deliveries = await db.collection('notifications').find({ entityId: id, type }).toArray();
      expect(deliveries).toHaveLength(3);
      expect(new Set(deliveries.map(notification => String(notification.recipientId))).size).toBe(3);
    }
    expect(await snapshot()).toEqual(before);
    expect((await api().get(publishedPath).expect(200)).body).toMatchObject({ status: 'closed', remainingUnits: 4 });
    await api().get(`${path}/timeline`).set('Cookie', owner).expect(200, timeline.body);
  });

  it('keeps one last-unit purchase and lets the administrator close the funded outcome', async () => {
    const id = await createCampaign('F9 final-unit race');
    const path = `/api/campaigns/${id.toHexString()}`;
    await purchase(id, 9).expect(201);
    const results = await Promise.all([purchase(id, 1), purchase(id, 1, investorTwo)]);
    expect(results.map(result => result.status).sort((a, b) => a - b)).toEqual([201, 409]);
    expect((await db.collection('campaigns').findOne({ _id: id }))?.status).toBe('funded');
    await db.collection('campaigns').updateOne({ _id: id }, { $set: { endsAt: new Date(0) } });
    await jobs().getCronJob('campaign-expiry').fireOnTick();
    const result = await api().post(`${path}/close`).set('Cookie', admin).expect(200);
    expect(result.body).toMatchObject({ status: 'closed', remainingUnits: 0 });
    const timeline = await api().get(`${path}/timeline`).set('Cookie', admin).expect(200);
    expect(timeline.body).toMatchObject([
      { to: 'active' }, { from: 'active', to: 'funded' }, { from: 'funded', to: 'closed', actorRole: 'admin' },
    ]);
  });

  it('records expiry when closing before the scheduled run and keeps legacy edit locks', async () => {
    const id = await createCampaign('F9 legacy investment');
    const path = `/api/campaigns/${id.toHexString()}`;
    await purchase(id, 1).expect(201);
    // Simulate pre-marker data. The investment record still locks descriptive edits.
    await db.collection('campaigns').updateOne({ _id: id }, { $unset: { firstInvestmentAt: '' }, $set: { remainingUnits: 10 } });
    await api().patch(path).set('Cookie', owner).send({ description: 'This legacy campaign already has one confirmed investment on record.' }).expect(409);
    await db.collection('campaigns').updateOne({ _id: id }, { $set: { endsAt: new Date(0), remainingUnits: 9 } });
    await api().post(`${path}/close`).set('Cookie', owner).expect(200);
    const timeline = await api().get(`${path}/timeline`).set('Cookie', owner).expect(200);
    expect(timeline.body).toMatchObject([{ to: 'active' }, { to: 'expired' }, { to: 'closed' }]);
  });

  it('does not reset unit counts when an approved edit races the first investment', async () => {
    const id = await createCampaign('F9 edit race');
    const path = `/api/campaigns/${id.toHexString()}`;
    const title = 'F9 edited before investment';
    const [edit] = await Promise.all([
      api().patch(path).set('Cookie', owner).send({ title }), purchase(id, 1).expect(201),
    ]);
    expect([200, 409]).toContain(edit.status);
    const stored = await db.collection('campaigns').findOne({ _id: id });
    expect(stored).toMatchObject({
      status: 'active', remainingUnits: 9, firstInvestmentAt: expect.any(Date), title: edit.ok ? title : 'F9 edit race',
    });
    await api().patch(path).set('Cookie', owner).send({ title: 'Another edit' }).expect(409);
  });
});
