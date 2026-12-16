import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { Connection, Types } from 'mongoose';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { SESSION_COOKIE, SessionsService } from '../src/auth/sessions.service';
import { CampaignLifecycleDelivery } from '../src/campaigns/campaign-lifecycle-delivery.service';
import { CampaignLifecycleService } from '../src/campaigns/campaign-lifecycle.service';
import { Campaign } from '../src/campaigns/schemas/campaign.schema';
import { CampaignStatus, NotificationType, UserRole } from '../src/common/enums';
import { ApiExceptionFilter } from '../src/common/api-exception.filter';
import { NotificationDelivery } from '../src/notifications/notification-delivery.service';
import { NotificationWriter } from '../src/notifications/notification-writer.service';
import { PendingNotification } from '../src/notifications/schemas/notification-delivery.schema';
import { Notification } from '../src/notifications/schemas/notification.schema';
import { DocumentType } from '../src/onboarding/document-types';
import { BusinessApplication, VerificationDocument } from '../src/onboarding/schemas/onboarding.schema';
import { User } from '../src/users/schemas/user.schema';

const testUri = process.env.F18_TEST_MONGODB_URI;
const liveSuite = testUri ? describe : describe.skip;

liveSuite('F18 with MongoDB and real session cookies', () => {
  jest.setTimeout(45_000);
  let app: INestApplication<App>;
  let db: Connection;
  const businessId = new Types.ObjectId();
  const databaseName = `fundtogether_f18_${new Types.ObjectId().toHexString()}`;

  async function boot() {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication<INestApplication<App>>();
    app.setGlobalPrefix('api');
    app.useGlobalFilters(new ApiExceptionFilter());
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    db = module.get(getConnectionToken());
    // Initialize all collections before any multi-collection transaction.
    await Promise.all(Object.values(db.models).map(model => model.init()));
    await app.init();
  }

  const original = { uri: process.env.MONGODB_URI, database: process.env.MONGODB_DATABASE };
  beforeAll(async () => {
    // A fresh, generated database on the explicitly selected test replica set.
    process.env.MONGODB_URI = testUri;
    process.env.MONGODB_DATABASE = databaseName;
    await boot();
  });

  afterAll(async () => {
    await app?.close();
    if (original.uri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = original.uri;
    if (original.database === undefined) delete process.env.MONGODB_DATABASE;
    else process.env.MONGODB_DATABASE = original.database;
  });

  async function account(role: UserRole) {
    const user = await db.model<User>(User.name).create({
      email: `${randomUUID()}@example.test`, displayName: role, role, phone: '01000000000', passwordHash: 'fixture',
    });
    const token = await app.get(SessionsService).create(user.id as string);
    return { id: user._id, cookie: `${SESSION_COOKIE}=${token}` };
  }

  const http = () => request(app.getHttpServer());
  async function inbox(cookie: string, query = '') {
    const result = await http().get(`/api/notifications${query}`).set('Cookie', cookie).expect(200);
    return result.body as { items: { _id: string; type: NotificationType; title: string; message: string; readAt: string | null; link: string }[]; unreadCount: number; hasNext: boolean };
  }

  it('exposes direct rejection on refresh, isolates recipients and preserves read state across restart', async () => {
    const owner = await account(UserRole.BusinessOwner);
    const other = await account(UserRole.Investor);
    const admin = await account(UserRole.Admin);
    const doc = await db.model<VerificationDocument>(VerificationDocument.name).create({
      businessId, ownerId: owner.id, type: Object.values(DocumentType)[0], storageKey: 'synthetic.pdf',
      originalName: 'synthetic.pdf', mimeType: 'application/pdf', sizeBytes: 50,
    });
    await db.model<BusinessApplication>(BusinessApplication.name).create({
      businessId, ownerId: owner.id, round: 1, checklist: [doc._id], profileSnapshot: { fixture: true }, submittedAt: new Date(),
    });
    const privateNote = 'Synthetic identity number 1234567890';
    await http().post(`/api/admin/documents/${String(doc._id)}/reviews`).set('Cookie', admin.cookie)
      .send({ decision: 'rejected', note: privateNote }).expect(201);
    await http().post(`/api/admin/documents/${String(doc._id)}/reviews`).set('Cookie', admin.cookie)
      .send({ decision: 'rejected', note: privateNote }).expect(201);

    const fresh = await inbox(owner.cookie, '?unreadOnly=true');
    expect(fresh.unreadCount).toBe(1);
    expect(fresh.items).toHaveLength(1);
    expect(fresh.items[0]).toMatchObject({ title: 'Document rejected', type: NotificationType.DocumentReplacementRequested, readAt: null });
    expect(JSON.stringify(fresh)).not.toContain(privateNote);
    const id = fresh.items[0]._id;
    await http().get('/api/notifications').expect(401);
    await http().patch('/api/notifications/read-all').expect(401);
    await http().patch(`/api/notifications/${id}/read`).set('Cookie', other.cookie).expect(404);
    expect(await inbox(other.cookie)).toEqual({ items: [], unreadCount: 0, hasNext: false });
    await http().get('/api/notifications').set('Cookie', owner.cookie).set('X-Notification-Account', other.id.toHexString()).expect(401);
    await http().patch(`/api/notifications/${id}/read`).set('Cookie', owner.cookie).set('X-Notification-Account', other.id.toHexString()).expect(401);
    await http().patch('/api/notifications/read-all').set('Cookie', owner.cookie).set('X-Notification-Account', other.id.toHexString()).expect(401);
    await http().get('/api/notifications').set('Cookie', owner.cookie).set('X-Notification-Account', owner.id.toHexString()).expect(200);
    await http().patch('/api/notifications/read-all').set('Cookie', other.cookie).expect(204);
    expect((await inbox(owner.cookie)).unreadCount).toBe(1);
    await http().patch(`/api/notifications/${id}/read`).set('Cookie', owner.cookie)
      .set('Origin', 'https://untrusted.example.test').expect(403);
    await http().patch('/api/notifications/not-an-object-id/read').set('Cookie', owner.cookie).expect(400);
    for (const query of ['page=0', 'unreadOnly=no', 'page=1&page=2', 'recipientId=foreign']) {
      await http().get(`/api/notifications?${query}`).set('Cookie', owner.cookie).expect(400);
    }
    await http().patch(`/api/notifications/${id}/read`).set('Cookie', owner.cookie).expect(204);
    const readAt = (await inbox(owner.cookie, '?unreadOnly=false')).items[0].readAt;
    expect(readAt).toEqual(expect.any(String));
    expect((await inbox(owner.cookie, '?unreadOnly=true')).items).toEqual([]);
    await app.close();
    await boot();
    await http().patch(`/api/notifications/${id}/read`).set('Cookie', owner.cookie).expect(204);
    expect((await inbox(owner.cookie)).items[0].readAt).toBe(readAt);
    expect((await db.model<Notification>(Notification.name).findById(id).exec())?.readAt?.toISOString()).toBe(readAt);
  });

  it('paginates, marks all, and retries a committed event without resetting its read state', async () => {
    const owner = await account(UserRole.BusinessOwner);
    const payload = {
      recipientIds: [owner.id, owner.id], type: NotificationType.BusinessRejected, title: 'Test decision',
      message: 'Synthetic identity 000111222', link: '/business/review-status', entityType: 'business', entityId: businessId,
    };
    const delivery = app.get(NotificationDelivery);
    const writer = app.get(NotificationWriter);
    for (let row = 0; row < 20; row += 1) await writer.notify({ ...payload, recipientIds: [owner.id] });
    await expect(db.transaction(async session => {
      await delivery.enqueue(payload, session);
      throw new Error('Rollback fixture');
    })).rejects.toThrow('Rollback fixture');
    expect(await db.model<PendingNotification>(PendingNotification.name).countDocuments({ recipientId: owner.id })).toBe(0);
    const ids = await db.transaction(session => delivery.enqueue(payload, session));
    expect(ids).toHaveLength(1);
    const fullFinalPage = await inbox(owner.cookie, '?unreadOnly=true');
    expect(fullFinalPage.items).toHaveLength(20);
    expect(fullFinalPage.unreadCount).toBe(20);
    expect(fullFinalPage.hasNext).toBe(false);
    const failure = jest.spyOn(writer, 'notify').mockRejectedValueOnce(new Error('Temporary write failure'));
    try {
      await delivery.deliver(ids);
      expect((await inbox(owner.cookie)).unreadCount).toBe(20);
    } finally {
      failure.mockRestore();
    }
    await Promise.all([delivery.deliver(ids), delivery.deliver(ids)]);
    const firstPage = await inbox(owner.cookie, '?page=1');
    const secondPage = await inbox(owner.cookie, '?page=2');
    expect(firstPage.items).toHaveLength(20);
    expect(secondPage.items).toHaveLength(1);
    expect(firstPage.hasNext).toBe(true);
    expect(secondPage.hasNext).toBe(false);
    expect(firstPage.unreadCount).toBe(21);
    expect(secondPage.unreadCount).toBe(21);
    expect(JSON.stringify(firstPage)).not.toContain(payload.message);
    await http().patch(`/api/notifications/${ids[0].toHexString()}/read`).set('Cookie', owner.cookie).expect(204);
    const readAt = (await db.model<Notification>(Notification.name).findById(ids[0]).exec())?.readAt;
    await writer.notify({ ...payload, recipientIds: [owner.id] }, ids[0]);
    expect((await db.model<Notification>(Notification.name).findById(ids[0]).exec())?.readAt).toEqual(readAt);
    await http().patch('/api/notifications/read-all').set('Cookie', owner.cookie).expect(204);
    expect(await inbox(owner.cookie, '?unreadOnly=true')).toEqual({ items: [], unreadCount: 0, hasNext: false });
    expect((await db.model<Notification>(Notification.name).findById(ids[0]).exec())?.readAt).toEqual(readAt);
  });

  it('preserves F16 and F17 and alerts distinct participants about funding and expiration', async () => {
    const owner = await account(UserRole.BusinessOwner);
    const first = await account(UserRole.Investor);
    const second = await account(UserRole.Investor);
    const unrelated = await account(UserRole.Investor);
    const starting = (await http().get('/api/wallet/me').set('Cookie', first.cookie).expect(200)).body as { balance: number };
    const campaigns = db.model<Campaign>(Campaign.name);
    const future = new Date(Date.now() + 3_600_000);
    const fixture = {
      ownerId: owner.id, businessId, description: 'Synthetic campaign', purpose: 'Fixture', useOfFunds: 'Fixture',
      status: CampaignStatus.Active, fundingTarget: 1500, unitPrice: 500, durationDays: 7,
      startsAt: new Date(), endsAt: future, totalUnits: 3, remainingUnits: 3,
    };
    const funded = await campaigns.create({ ...fixture, title: 'Funded fixture' });
    const expired = await campaigns.create({ ...fixture, title: 'Expiry fixture' });
    const concurrent = await campaigns.create({ ...fixture, title: 'Parallel purchase', remainingUnits: 1 });
    const unaffordable = await campaigns.create({
      ...fixture, title: 'Insufficient wallet balance', unitPrice: starting.balance + 1,
      fundingTarget: starting.balance + 1, totalUnits: 1, remainingUnits: 1,
    });
    const buy = (cookie: string, campaignId: Types.ObjectId, units = 1, idempotencyKey = randomUUID()) =>
      http().post('/api/investments').set('Cookie', cookie).send({ campaignId: campaignId.toHexString(), units, idempotencyKey });
    const key = randomUUID();
    await buy(first.cookie, funded._id, 1, key).expect(201);
    await buy(first.cookie, funded._id, 1, key).expect(200);
    await buy(first.cookie, funded._id).expect(201);
    await buy(second.cookie, funded._id).expect(201);
    expect((await campaigns.findById(funded._id).exec())?.status).toBe(CampaignStatus.Funded);
    await buy(first.cookie, expired._id).expect(201);
    await buy(first.cookie, expired._id).expect(201);
    const balance = await http().get('/api/wallet/me').set('Cookie', first.cookie).expect(200);
    const wallet = balance.body as { balance: number };
    expect(wallet.balance).toBe(starting.balance - 2000);
    const ledger = await http().get('/api/wallet/me/ledger').set('Cookie', first.cookie).expect(200);
    const entries = ledger.body as { transactions: { type: string }[] };
    expect(entries.transactions.filter(row => row.type === 'investment_debit')).toHaveLength(4);
    const before = await inbox(first.cookie);
    await buy(first.cookie, concurrent._id, 2).expect(409);
    await buy(first.cookie, unaffordable._id).expect(409);
    expect((await campaigns.findById(unaffordable._id).exec())?.remainingUnits).toBe(1);
    const afterFailedPurchase = (await http().get('/api/wallet/me').set('Cookie', first.cookie).expect(200)).body as { balance: number };
    expect(afterFailedPurchase.balance).toBe(wallet.balance);
    expect((await inbox(first.cookie)).unreadCount).toBe(before.unreadCount);

    await campaigns.updateOne({ _id: expired._id }, { $set: { endsAt: new Date(Date.now() - 1000) } }).exec();
    const lifecycle = app.get(CampaignLifecycleService);
    await Promise.all([lifecycle.reconcile(), lifecycle.reconcile()]);
    await app.get(CampaignLifecycleDelivery).deliverPending();
    expect((await campaigns.findById(expired._id).exec())?.status).toBe(CampaignStatus.Expired);
    await buy(first.cookie, expired._id).expect(409);
    const ownerItems = (await inbox(owner.cookie)).items;
    const investorItems = (await inbox(first.cookie)).items;
    expect(ownerItems.filter(item => item.type === NotificationType.NewInvestment)).toHaveLength(5);
    expect(investorItems.filter(item => item.type === NotificationType.InvestmentConfirmed)).toHaveLength(4);
    for (const items of [ownerItems, investorItems]) {
      expect(items.filter(item => item.type === NotificationType.CampaignFunded)).toHaveLength(1);
      expect(items.filter(item => item.type === NotificationType.CampaignExpired)).toHaveLength(1);
    }
    expect(investorItems.find(item => item.type === NotificationType.CampaignFunded)?.link).toBe('/investor/wallet');
    expect(ownerItems.find(item => item.type === NotificationType.CampaignFunded)?.link).toBe(`/business/campaigns/${funded._id.toHexString()}`);
    expect((await inbox(second.cookie)).items.filter(item => item.type === NotificationType.CampaignFunded)).toHaveLength(1);
    expect((await inbox(unrelated.cookie)).unreadCount).toBe(0);
    const results = await Promise.all([buy(first.cookie, concurrent._id), buy(second.cookie, concurrent._id)]);
    expect(results.map(result => result.status).sort((first, second) => first - second)).toEqual([201, 409]);
  });
});
