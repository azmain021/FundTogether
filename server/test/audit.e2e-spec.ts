import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import { Connection, Types } from 'mongoose';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { AuditWriter } from '../src/audit/audit-writer.service';
import { AuditEvent } from '../src/audit/schemas/audit-event.schema';
import { SESSION_COOKIE, SessionsService } from '../src/auth/sessions.service';
import { Business } from '../src/businesses/schemas/business.schema';
import { CampaignLifecycleService } from '../src/campaigns/campaign-lifecycle.service';
import { Campaign } from '../src/campaigns/schemas/campaign.schema';
import { ApiExceptionFilter } from '../src/common/api-exception.filter';
import { AuditAction, BusinessSector, BusinessSize, BusinessType, CampaignStatus, UserRole, VerificationStatus } from '../src/common/enums';
import { REQUIRED_DOCUMENT_TYPES } from '../src/onboarding/document-types';
import { OnboardingModule } from '../src/onboarding/onboarding.module';
import { VerificationDocument } from '../src/onboarding/schemas/onboarding.schema';
import { User } from '../src/users/schemas/user.schema';

const testUri = process.env.F19_TEST_MONGODB_URI;
const liveSuite = testUri ? describe : describe.skip;
const auditPath = '/api/admin/audit-events';
type AuditRow = { _id: string; actorId?: string; actorRole: string; action: AuditAction; entityId: string; reason: string; changes?: unknown; createdAt: string };
type AuditPage = { items: AuditRow[]; page: number; hasNext: boolean };

liveSuite('F19 with real cookies and a MongoDB replica set', () => {
  jest.setTimeout(45_000);
  let app: INestApplication<App>;
  let db: Connection;
  const databaseName = `fundtogether_f19_${new Types.ObjectId().toHexString()}`;
  const savedUri = process.env.MONGODB_URI;
  const savedDatabase = process.env.MONGODB_DATABASE;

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
    process.env.MONGODB_DATABASE = databaseName;
    await boot();
  });

  afterAll(async () => {
    await app?.close();
    if (savedUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = savedUri;
    if (savedDatabase === undefined) delete process.env.MONGODB_DATABASE;
    else process.env.MONGODB_DATABASE = savedDatabase;
  });

  const http = () => request(app.getHttpServer());
  const audits = () => db.model<AuditEvent>(AuditEvent.name);
  const privateNote = 'Synthetic identity number 1234567890 and private document text.';

  async function account(role: UserRole, passwordHash = 'fixture') {
    const user = await db.model<User>(User.name).create({
      email: `${randomUUID()}@example.test`, displayName: role, role, phone: '01000000000', passwordHash,
    });
    const token = await app.get(SessionsService).create(user._id.toHexString());
    return { id: user._id.toHexString(), email: user.email, cookie: `${SESSION_COOKIE}=${token}` };
  }

  async function business(ownerId: string, verificationStatus = VerificationStatus.Draft) {
    return db.model<Business>(Business.name).create({
      ownerId: new Types.ObjectId(ownerId), officialName: 'F19 Test Grocery', businessType: BusinessType.SoleProprietorship, sector: BusinessSector.GroceryRetail,
      size: BusinessSize.Micro, establishedYear: 2020, employeeCount: 4, division: 'Dhaka', district: 'Dhaka', address: 'Test address',
      description: 'Synthetic business', businessEmail: 'business@example.test', contactPhone: '01000000000', verificationStatus,
    });
  }

  async function application(owner: Awaited<ReturnType<typeof account>>) {
    const company = await business(owner.id);
    const docs = await db.model<VerificationDocument>(VerificationDocument.name).create(REQUIRED_DOCUMENT_TYPES.map(type => ({
      businessId: company._id, ownerId: new Types.ObjectId(owner.id), type, storageKey: `${type}.pdf`, originalName: `${type}.pdf`,
      mimeType: 'application/pdf', sizeBytes: 50,
    })));
    const response = await http().post(`/api/businesses/${company._id.toHexString()}/applications`).set('Cookie', owner.cookie);
    expect(response.body).toMatchObject({ _id: expect.any(String) });
    expect(response.status).toBe(201);
    return { id: (response.body as { _id: string })._id, docs };
  }

  async function get(cookie: string, suffix = '') {
    return (await http().get(auditPath + suffix).set('Cookie', cookie).expect('Cache-Control', 'no-store').expect(200)).body as AuditPage;
  }

  function assertAction(rows: AuditRow[], action: AuditAction, actorId?: string) {
    const matching = rows.filter(row => row.action === action);
    expect(matching).toHaveLength(1);
    expect(matching[0]).toMatchObject({ action, reason: expect.any(String), createdAt: expect.any(String) });
    expect(matching[0].actorId).toBe(actorId);
  }

  it('logs successful admin login atomically and protects both read routes and immutable records', async () => {
    const password = randomUUID();
    const admin = await account(UserRole.Admin, await argon2.hash(password));
    const owner = await account(UserRole.BusinessOwner);
    const investor = await account(UserRole.Investor);
    const login = (input: string) => http().post('/api/auth/login').set('Cookie', admin.cookie).send({ email: admin.email, password: input });
    await login('wrong-password').expect(401);
    expect(await audits().countDocuments({ action: AuditAction.AdminLogin, actorId: new Types.ObjectId(admin.id) })).toBe(0);
    const response = await login(password).expect(200);
    const cookie = (response.headers['set-cookie'] as string[])[0].split(';')[0];
    await http().get('/api/auth/me').set('Cookie', admin.cookie).expect(401);
    await http().get(auditPath).expect(401);
    await http().get(`${auditPath}/entity/user/${admin.id}`).expect(401);
    for (const other of [owner, investor]) {
      await http().get(auditPath).set('Cookie', other.cookie).expect(403);
      await http().get(`${auditPath}/entity/user/${admin.id}`).set('Cookie', other.cookie).expect(403);
    }
    const { items } = await get(cookie, `/entity/user/${admin.id}`);
    assertAction(items, AuditAction.AdminLogin, admin.id);
    for (const operation of [http().post(auditPath), http().patch(`${auditPath}/${items[0]._id}`),
      http().put(`${auditPath}/${items[0]._id}`), http().delete(`${auditPath}/${items[0]._id}`)]) {
      await operation.set('Cookie', cookie).expect(404);
    }
    await app.close();
    await boot();
    expect((await get(cookie, `/entity/user/${admin.id}`)).items).toEqual(items);
    expect(await audits().countDocuments({ action: AuditAction.AdminLogin, actorId: new Types.ObjectId(admin.id) })).toBe(1);
    expect(JSON.stringify(items)).not.toContain(password);
  });

  it('records each business workflow decision once and rolls back a failed audit transaction', async () => {
    const admin = await account(UserRole.Admin);
    const owner = await account(UserRole.BusinessOwner);
    const correction = await application(owner);
    const reviewPath = `/api/admin/documents/${correction.docs[0]._id.toHexString()}/reviews`;
    const details = `/api/admin/applications/${correction.id}`;
    for (let i = 0; i < 2; i += 1) await http().get(details).set('Cookie', admin.cookie).expect(200);
    const writer = app.select(OnboardingModule).get(AuditWriter, { strict: true });
    const failedWrite = jest.spyOn(writer, 'record').mockRejectedValueOnce(new Error('Synthetic audit failure'));
    try {
      await http().post(reviewPath).set('Cookie', admin.cookie).send({ decision: 'rejected', note: privateNote }).expect(500);
    } finally {
      failedWrite.mockRestore();
    }
    expect((await db.model<VerificationDocument>(VerificationDocument.name).findById(correction.docs[0]._id).exec())?.status).toBe('uploaded');
    expect((await get(admin.cookie, `/entity/document/${correction.docs[0]._id.toHexString()}`)).items).toEqual([]);
    await http().post(reviewPath).set('Cookie', admin.cookie).send({ decision: 'rejected', note: privateNote }).expect(201);
    await http().post(`${details}/request-changes`).set('Cookie', admin.cookie).expect(201);
    await http().post(`${details}/request-changes`).set('Cookie', admin.cookie).expect(409);
    const changes = (await get(admin.cookie, `/entity/business_application/${correction.id}`)).items;
    assertAction(changes, AuditAction.ApplicationSubmitted, owner.id);
    assertAction(changes, AuditAction.ApplicationReviewStarted, admin.id);
    assertAction(changes, AuditAction.DocumentReviewed, admin.id);
    assertAction(changes, AuditAction.ChangesRequested, admin.id);
    expect(JSON.stringify(changes)).not.toContain(privateNote);

    const approval = await application(await account(UserRole.BusinessOwner));
    for (const document of approval.docs) await http().post(`/api/admin/documents/${document._id.toHexString()}/reviews`)
      .set('Cookie', admin.cookie).send({ decision: 'accepted' }).expect(201);
    await http().patch(`/api/admin/applications/${approval.id}/decision`).set('Cookie', admin.cookie).send({ decision: 'approved' }).expect(200);
    assertAction((await get(admin.cookie, `/entity/business_application/${approval.id}`)).items, AuditAction.BusinessApproved, admin.id);
    const rejection = await application(await account(UserRole.BusinessOwner));
    await http().patch(`/api/admin/applications/${rejection.id}/decision`).set('Cookie', admin.cookie)
      .send({ decision: 'rejected', reason: privateNote }).expect(200);
    assertAction((await get(admin.cookie, `/entity/business_application/${rejection.id}`)).items, AuditAction.BusinessRejected, admin.id);
    const stored = await audits().find({ actorId: new Types.ObjectId(admin.id) }).lean().exec();
    expect(JSON.stringify(stored)).not.toContain(privateNote);
  });

  it('audits campaign review and each lifecycle transition plus wallet and investment creation', async () => {
    const admin = await account(UserRole.Admin);
    const owner = await account(UserRole.BusinessOwner);
    const investor = await account(UserRole.Investor);
    const company = await business(owner.id, VerificationStatus.Approved);
    const campaigns = db.model<Campaign>(Campaign.name);
    async function submittedCampaign() {
      const campaign = await campaigns.create({ businessId: company._id, ownerId: new Types.ObjectId(owner.id), title: 'Test campaign',
        description: 'Synthetic campaign description for verifying the administrative audit trail.', purpose: 'Test funding purpose', useOfFunds: 'Buy test equipment',
        fundingTarget: 1000, unitPrice: 500, totalUnits: 2, remainingUnits: 2, durationDays: 7, status: CampaignStatus.Draft });
      const id = campaign._id.toHexString();
      const response = await http().post(`/api/campaigns/${id}/submit`).set('Cookie', owner.cookie).expect(200);
      return { id, version: (response.body as { version: number }).version };
    }
    const rejected = await submittedCampaign();
    await http().patch(`/api/admin/campaigns/${rejected.id}/review`).set('Cookie', admin.cookie)
      .send({ version: rejected.version, decision: 'rejected', feedback: privateNote }).expect(200);
    const reviewed = (await get(admin.cookie, `/entity/campaign/${rejected.id}`)).items;
    assertAction(reviewed, AuditAction.CampaignSubmitted, owner.id);
    assertAction(reviewed, AuditAction.CampaignRejected, admin.id);

    const funded = await submittedCampaign();
    const expires = await submittedCampaign();
    for (const campaign of [funded, expires]) await http().patch(`/api/admin/campaigns/${campaign.id}/review`).set('Cookie', admin.cookie)
      .send({ version: campaign.version, decision: 'approved' }).expect(200);
    const idempotencyKey = randomUUID();
    const buy = () => http().post('/api/investments').set('Cookie', investor.cookie).send({ campaignId: funded.id, units: 2, idempotencyKey });
    await buy().expect(201);
    await buy().expect(200);
    const fundedRows = (await get(admin.cookie, `/entity/campaign/${funded.id}`)).items;
    assertAction(fundedRows, AuditAction.CampaignApproved, admin.id);
    assertAction(fundedRows, AuditAction.CampaignStatusChanged);
    expect(fundedRows[0]).toMatchObject({ actorRole: 'system', changes: { status: { before: 'active', after: 'funded' } } });
    assertAction((await get(admin.cookie, `?actorId=${investor.id}`)).items, AuditAction.InvestmentCreated, investor.id);
    assertAction((await get(admin.cookie, '?action=WALLET_CREATED')).items, AuditAction.WalletCreated);
    await campaigns.updateOne({ _id: new Types.ObjectId(expires.id) }, { $set: { endsAt: new Date(Date.now() - 1000) } }).exec();
    const lifecycleService = app.get(CampaignLifecycleService);
    await Promise.all([lifecycleService.reconcile(), lifecycleService.reconcile()]);
    assertAction((await get(admin.cookie, `/entity/campaign/${expires.id}`)).items, AuditAction.CampaignStatusChanged);
    const close = (cookie: string) => http().post(`/api/campaigns/${expires.id}/close`).set('Cookie', cookie);
    await close(investor.cookie).expect(403);
    await close(admin.cookie).expect(200);
    await close(admin.cookie).expect(200);
    const lifecycle = (await get(admin.cookie, `/entity/campaign/${expires.id}`)).items.filter(event => event.action === AuditAction.CampaignStatusChanged);
    expect(lifecycle).toHaveLength(2);
    expect(lifecycle[0]).toMatchObject({ actorId: admin.id, actorRole: 'admin', changes: { status: { before: 'expired', after: 'closed' } } });
    expect(lifecycle[1]).toMatchObject({ actorRole: 'system', changes: { status: { before: 'active', after: 'expired' } } });
  });

  it('filters historical data safely, validates inputs and paginates deterministically', async () => {
    const admin = await account(UserRole.Admin);
    const id = new Types.ObjectId();
    await audits().collection.insertMany(Array.from({ length: 21 }, () => ({
      actorId: new Types.ObjectId(admin.id), actorRole: UserRole.Admin, action: AuditAction.DocumentReviewed,
      entityType: 'document', entityId: id, createdAt: new Date('2026-04-02T23:59:59.000Z'), reason: privateNote,
      changes: { status: { before: 'uploaded', after: 'rejected' }, storageKey: { after: 'private.pdf' } },
    })));
    const filter = `?actorId=${admin.id}&action=DOCUMENT_REVIEWED&entityType=document&entityId=${id.toHexString()}&from=2026-04-02&to=2026-04-02`;
    const first = await get(admin.cookie, `${filter}&page=1`);
    const second = await get(admin.cookie, `${filter}&page=2`);
    expect(first).toMatchObject({ page: 1, hasNext: true });
    expect(second).toMatchObject({ page: 2, hasNext: false });
    expect(first.items).toHaveLength(20);
    expect(second.items).toHaveLength(1);
    expect(new Set([...first.items, ...second.items].map(row => row._id)).size).toBe(21);
    expect(JSON.stringify(first)).not.toMatch(/1234567890|private\.pdf/);
    expect((await get(admin.cookie, filter.replace('to=2026-04-02', 'to=2026-04-02T23%3A59%3A58Z'))).items).toEqual([]);
    for (const invalid of ['?actorId=invalid', '?entityType=invalid', '?action=invalid', '?page=1&page=2', '?from=2026-02-30',
      '?from=2026-04-02&to=2026-04-01', '?unknown=true', '/entity/document/not-an-id']) {
      await http().get(auditPath + invalid).set('Cookie', admin.cookie).expect(400);
    }
  });
});
