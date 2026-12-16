import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Connection, Types } from 'mongoose';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { ApiExceptionFilter } from '../src/common/api-exception.filter';
import { AuditAction } from '../src/common/enums';
import { seedDatabase } from '../src/database/seed';

// Use a disposable replica set and a new database for every run.
const uri = process.env.F8_TEST_MONGODB_URI;
const describeWithReplicaSet = uri ? describe : describe.skip;
const database = `fundtogether_f8_${randomUUID().replaceAll('-', '')}`;
const demoPassword = 'Synthetic-Owner-F8-2026';
const adminPassword = 'Synthetic-Admin-F8-2026';
const originalPurpose = 'Add cold storage capacity.';
const feedback = 'Show how much of the budget pays for cooling equipment.';

describeWithReplicaSet('F8 campaign revisions (e2e)', () => {
  jest.setTimeout(30_000);
  let app: INestApplication<App> | undefined;
  let db: Connection;
  let owner: string;
  let admin: string;
  let investor: string;
  let otherOwner: string;
  let businessId: string;
  const client = () => request(app!.getHttpServer());

  async function startApp() {
    const fixture = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = fixture.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalFilters(new ApiExceptionFilter());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0, '127.0.0.1');
    db = app.get<Connection>(getConnectionToken());
  }

  async function login(email: string, password = demoPassword) {
    const response = await client().post('/api/auth/login').send({ email, password }).expect(200);
    return (response.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
  }

  beforeAll(async () => {
    jest.replaceProperty(process, 'env', {
      ...process.env,
      MONGODB_URI: uri, MONGODB_DATABASE: database,
      SEED_DEMO_PASSWORD: demoPassword, SEED_ADMIN_PASSWORD: adminPassword,
    });
    await startApp();
    await seedDatabase(db);

    const email = 'second-f8-owner@example.test';
    await client().post('/api/auth/register/business-owner').send({
      fullName: 'Second Test Owner', phone: '01712345678', email, password: demoPassword, acceptedTerms: true,
    }).expect(201);
    [owner, admin, investor, otherOwner] = await Promise.all([
      login('ft-demo-owner@example.test'), login('ft-demo-admin@example.test', adminPassword),
      login('ft-demo-investor-1@example.test'), login(email),
    ]);
    const business = await client().get('/api/businesses/me').set('Cookie', owner).expect(200);
    businessId = business.body._id;
  });

  afterAll(async () => {
    try {
      if (db?.name === database) await db.dropDatabase();
    } finally {
      await app?.close();
      jest.restoreAllMocks();
    }
  });

  async function createDraft(title: string) {
    const response = await client().post('/api/campaigns').set('Cookie', owner).send({
      businessId, title, description: 'A synthetic grocery campaign to buy new equipment for refrigeration.',
      purpose: originalPurpose, useOfFunds: 'Fridges', fundingTarget: 120000, unitPrice: 1200, durationDays: 30,
    }).expect(201);
    return response.body._id as string;
  }

  const campaignPath = (id: string) => `/api/campaigns/${id}`;
  const adminPath = (id: string) => `/api/admin/campaigns/${id}`;

  function submit(id: string) {
    return client().post(`${campaignPath(id)}/submit`).set('Cookie', owner);
  }

  function update(id: string, fields: { purpose?: string; fundingTarget?: number }) {
    return client().patch(campaignPath(id)).set('Cookie', owner).send(fields).expect(200);
  }

  function reject(id: string, version: number) {
    return client().patch(`${adminPath(id)}/review`).set('Cookie', admin)
      .send({ version, decision: 'rejected', feedback }).expect(200);
  }

  it('preserves feedback and snapshots across a rejection, resubmission, approval and restart', async () => {
    const id = await createDraft('F8 Fresh Foods');
    const campaign = campaignPath(id);
    const history = `${campaign}/revisions`;
    const diff = `${adminPath(id)}/diff`;
    await client().get(history).set('Cookie', owner).expect(200, []);
    const initial = await submit(id).expect(200);
    expect(initial.body).toMatchObject({ _id: id, status: 'pending_review', version: 1 });
    await client().get(diff).set('Cookie', admin).expect(200, {
      currentVersion: 1, previousReview: null, comparisonStatus: 'first_submission', changes: [],
    });
    await reject(id, 1);
    const changedPurpose = 'Buy a cooler and pay for installation.';
    const saved = await update(id, { purpose: changedPurpose });
    expect(saved.body).toMatchObject({ _id: id, status: 'draft', version: 1 });
    await update(id, { fundingTarget: 240000 });

    const earlier = await client().get(`${history}/1`).set('Cookie', owner).expect('Cache-Control', 'no-store').expect(200);
    expect(earlier.body).toMatchObject({
      version: 1, snapshot: { purpose: originalPurpose, fundingTarget: 120000, totalUnits: 100 },
      changedFields: [], review: { decision: 'rejected', feedback, reviewedAt: expect.any(String) },
    });
    expect(earlier.body.review).not.toHaveProperty('reviewerId');
    const submitted = await Promise.all([submit(id), submit(id)]);
    expect(submitted.map(response => response.status).sort((a, b) => a - b)).toEqual([200, 409]);
    expect(submitted.find(response => response.status === 200)?.body).toMatchObject({ _id: id, version: 2, status: 'pending_review' });
    const list = await client().get(history).set('Cookie', admin).expect(200);
    expect(list.body).toMatchObject([
      { version: 2, snapshotAvailable: true, review: null },
      { version: 1, snapshotAvailable: true, review: { feedback } },
    ]);
    const current = await client().get(`${history}/2`).set('Cookie', owner).expect(200);
    expect(current.body).toMatchObject({ snapshot: { purpose: changedPurpose, fundingTarget: 240000, totalUnits: 200 }, changedFields: ['purpose', 'fundingTarget'] });
    const comparison = await client().get(diff).set('Cookie', admin).expect('Cache-Control', 'no-store').expect(200);
    expect(comparison.body).toMatchObject({
      currentVersion: 2, previousReview: { version: 1, feedback }, comparisonStatus: 'compared', changes: [
        { field: 'purpose', before: originalPurpose, after: changedPurpose },
        { field: 'fundingTarget', before: 120000, after: 240000 },
      ],
    });

    const audit = await db.collection('audit_events').countDocuments({ entityId: new Types.ObjectId(id), action: AuditAction.CampaignSubmitted });
    expect(audit).toBe(2);
    expect(await db.collection('campaign_revisions').countDocuments({ campaignId: new Types.ObjectId(id) })).toBe(2);
    const approval = (version: number) => client().patch(`${adminPath(id)}/review`).set('Cookie', admin).send({ version, decision: 'approved' });
    await approval(1).expect(409);
    await client().get(`/api/marketplace/campaigns/${id}`).expect(404);
    await approval(2).expect(200);
    await approval(2).expect(409);
    const publicRecord = await client().get(`/api/marketplace/campaigns/${id}`).expect(200);
    expect(publicRecord.body).toMatchObject({ fundingTarget: 240000, purpose: changedPurpose });
    expect(publicRecord.body).not.toHaveProperty('latestReview');
    await client().get(diff).set('Cookie', admin).expect(409);

    await app?.close();
    await startApp();
    await client().get(`${history}/1`).set('Cookie', owner).expect(200, earlier.body);
    const restored = await client().get(history).set('Cookie', owner).expect(200);
    expect(restored.body[0]).toMatchObject({ version: 2, review: { decision: 'approved' } });
  });

  it('restricts revision reads to the right campaign and roles', async () => {
    const id = await createDraft('F8 Private History');
    await submit(id).expect(200);
    const newId = await createDraft('F8 Draft Without History');
    const history = `${campaignPath(id)}/revisions`;
    await client().get(history).expect(401);
    await client().get(history).set('Cookie', investor).expect(403);
    await client().get(`${history}/1`).set('Cookie', otherOwner).expect(403);
    await client().get(`${adminPath(id)}/diff`).set('Cookie', owner).expect(403);
    await client().get('/api/campaigns/invalid/revisions').set('Cookie', owner).expect(400);
    for (const version of ['0', '-1', '1.5', '9007199254740992']) {
      await client().get(`${history}/${version}`).set('Cookie', owner).expect(400);
    }
    await client().get(`${history}/2`).set('Cookie', owner).expect(404);
    await client().get(`${campaignPath(newId)}/revisions/1`).set('Cookie', owner).expect(404);
    await client().delete(campaignPath(newId)).set('Cookie', owner).expect(204);
    await client().get(`${campaignPath(newId)}/revisions`).set('Cookie', owner).expect(404);
  });

  it('uses the previous reviewed round across gaps and handles legacy missing snapshots', async () => {
    const id = await createDraft('F8 Historic Rounds');
    const campaignId = new Types.ObjectId(id);
    const history = `${campaignPath(id)}/revisions`;
    const diff = `${adminPath(id)}/diff`;
    await submit(id).expect(200);
    await reject(id, 1);
    await update(id, { purpose: originalPurpose });
    const revisions = db.collection('campaign_revisions');
    // A historical submission without a decision must not become the comparison baseline.
    await revisions.insertOne({
      campaignId, version: 3, snapshot: { purpose: 'Different older submission' }, submittedAt: new Date(), changedFields: ['purpose'],
    });
    await submit(id).expect(200);
    const comparison = await client().get(diff).set('Cookie', admin).expect(200);
    expect(comparison.body).toMatchObject({ currentVersion: 4, previousReview: { version: 1, feedback }, comparisonStatus: 'compared', changes: [] });
    await revisions.deleteOne({ campaignId, version: 1 });
    const legacy = await client().get(diff).set('Cookie', admin).expect(200);
    expect(legacy.body).toMatchObject({ comparisonStatus: 'baseline_unavailable', previousReview: { version: 1, feedback }, changes: [] });
    const list = await client().get(history).set('Cookie', owner).expect(200);
    expect(list.body).toContainEqual({
      version: 1, submittedAt: null, snapshotAvailable: false,
      review: { decision: 'rejected', feedback, reviewedAt: expect.any(String) },
    });
    await client().get(`${history}/1`).set('Cookie', owner).expect(404);
    await revisions.deleteOne({ campaignId, version: 4 });
    await client().get(diff).set('Cookie', admin).expect(409);
  });
});
