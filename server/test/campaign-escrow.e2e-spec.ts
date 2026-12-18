import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Connection, Schema, Types, createConnection } from 'mongoose';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { CampaignLifecycleService } from '../src/campaigns/campaign-lifecycle.service';
import { CampaignLifecycleDelivery } from '../src/campaigns/campaign-lifecycle-delivery.service';
import { Campaign } from '../src/campaigns/schemas/campaign.schema';
import { ApiExceptionFilter } from '../src/common/api-exception.filter';
import { AuditAction, CampaignFinancialModel, CampaignSettlementStatus, CampaignStatus, InvestmentStatus, NotificationType, TransactionType } from '../src/common/enums';
import { databaseModels } from '../src/database/model-definitions';
import { migrateDatabase, verifyDatabaseIndexes } from '../src/database/migrate';
import { seedDatabase } from '../src/database/seed';
import { Investment } from '../src/investments/schemas/investment.schema';
import { Transaction } from '../src/wallets/schemas/transaction.schema';
import { WalletTransfer } from '../src/wallets/schemas/transfer.schema';
import { Wallet } from '../src/wallets/schemas/wallet.schema';
import { WalletTransferService } from '../src/wallets/wallet-transfer.service';
import { WalletsService } from '../src/wallets/wallets.service';

const uri = process.env.F21_TEST_MONGODB_URI;
if (uri && !/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(uri)) throw new Error('F21 tests require a local replica set');
const database = `fundtogether_f21_${randomUUID().replaceAll('-', '')}`;
const password = 'Synthetic-F21-Investor-2026';
const adminPassword = 'Synthetic-F21-Admin-2026';
const oldCampaignId = new Types.ObjectId();
const oldInvestmentId = new Types.ObjectId();

(uri ? describe : describe.skip)('F21 escrow settlement and refunds', () => {
  jest.setTimeout(60_000);
  let app: INestApplication;
  let db: Connection;
  let lifecycle: CampaignLifecycleService;
  let transfers: WalletTransferService;
  let wallets: WalletsService;
  let ownerId: Types.ObjectId;
  let businessId: Types.ObjectId;
  let investorA: Types.ObjectId;
  let investorB: Types.ObjectId;
  let owner: string;
  let admin: string;
  let a: string;
  let b: string;
  let fixtureAgreementsReady = false;
  const previousEnv = { ...process.env };
  const api = () => request(app.getHttpServer());
  const campaigns = () => db.model<Campaign>(Campaign.name);
  const investments = () => db.model<Investment>(Investment.name);
  const transferRecords = () => db.model<WalletTransfer>(WalletTransfer.name);
  const ledger = () => db.model<Transaction>(Transaction.name);
  const balance = async (id: Types.ObjectId) => (await wallets.getWallet(id))!.balance;
  const businessBalance = async () => (await db.model<Wallet>(Wallet.name).findOne({ businessId }))?.balance ?? 0;
  const escrow = async (campaignId: Types.ObjectId) => (await db.model<Wallet>(Wallet.name).findOne({ campaignId }))?.balance ?? 0;
  const purchase = (id: Types.ObjectId, units: number, cookie = a, idempotencyKey = randomUUID()) =>
    api().post('/api/investments').set('Cookie', cookie).send({ campaignId: id.toHexString(), units, idempotencyKey });
  const cancel = (id: Types.ObjectId, cookie = admin, reason = 'Synthetic cancellation reason') =>
    api().post(`/api/campaigns/${id.toHexString()}/cancel`).set('Cookie', cookie).send({ reason });
  const expire = (id: Types.ObjectId) => campaigns().updateOne({ _id: id }, { $set: { endsAt: new Date(Date.now() - 1000) } });

  async function fixture(title: string, totalUnits = 10, unitPrice = 100, financialModel = CampaignFinancialModel.Repayment) {
    const campaign = await campaigns().create({ businessId, ownerId, title, description: 'Synthetic campaign for the isolated financial workflow test.',
      purpose: 'Synthetic business funding', useOfFunds: 'Test equipment', fundingTarget: totalUnits * unitPrice, unitPrice, totalUnits,
      remainingUnits: totalUnits, durationDays: 7, startsAt: new Date(), endsAt: new Date(Date.now() + 86_400_000),
      status: CampaignStatus.Active, financialModel, ...(financialModel === CampaignFinancialModel.Repayment ? { settlementStatus: CampaignSettlementStatus.Escrow } : {}),
      ...(financialModel === CampaignFinancialModel.Repayment && fixtureAgreementsReady ? {
        repaymentAgreementApprovedAt: new Date(), repaymentAgreement: { annualReturnRateBps: 1200, investmentDurationMonths: 12, repaymentFrequencyMonths: 3, principalRepaymentType: 'at_maturity' },
      } : {}),
      businessSnapshot: { name: 'Synthetic business', sector: 'grocery_retail', division: 'Dhaka', district: 'Dhaka' },
    });
    return campaign._id;
  }

  beforeAll(async () => {
    const migrationDb = await createConnection(uri!, { dbName: database, autoCreate: false, autoIndex: false }).asPromise();
    try {
      const hello = await migrationDb.db!.admin().command({ hello: 1 });
      if (!hello.setName) throw new Error('Replica set required');
      for (const { name, schema } of databaseModels) migrationDb.model(name, schema as Schema);
      await migrationDb.collection('campaigns').insertOne({ _id: oldCampaignId, title: 'Historical campaign', status: CampaignStatus.Expired, remainingUnits: 5, totalUnits: 10 });
      await migrationDb.collection('investments').insertOne({ _id: oldInvestmentId, campaignId: oldCampaignId, investorId: new Types.ObjectId(),
        status: InvestmentStatus.Confirmed, totalCost: 500, units: 5, unitPriceAtPurchase: 100, receiptNumber: 'F21-LEGACY', idempotencyKey: randomUUID() });
      await migrateDatabase(migrationDb);
      await migrateDatabase(migrationDb);
      await verifyDatabaseIndexes(migrationDb);
    } finally { await migrationDb.close(); }

    process.env.MONGODB_URI = uri;
    process.env.MONGODB_DATABASE = database;
    process.env.SEED_DEMO_PASSWORD = password;
    process.env.SEED_ADMIN_PASSWORD = adminPassword;
    process.env.STARTER_CREDIT = '100000';
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalFilters(new ApiExceptionFilter());
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
    await app.init();
    db = app.get(getConnectionToken());
    await seedDatabase(db);
    lifecycle = app.get(CampaignLifecycleService);
    transfers = app.get(WalletTransferService);
    wallets = app.get(WalletsService);
    const userId = async (email: string) => (await db.collection('users').findOne({ email }))!._id;
    ownerId = await userId('ft-demo-owner@example.test');
    investorA = await userId('ft-demo-investor-1@example.test');
    investorB = await userId('ft-demo-investor-2@example.test');
    businessId = (await db.collection('businesses').findOne({ ownerId }))!._id;
    const login = async (email: string, secret = password) => {
      const response = await api().post('/api/auth/login').send({ email, password: secret }).expect(200);
      return (response.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    };
    [owner, admin, a, b] = await Promise.all([login('ft-demo-owner@example.test'), login('ft-demo-admin@example.test', adminPassword),
      login('ft-demo-investor-1@example.test'), login('ft-demo-investor-2@example.test')]);
    await wallets.getOrCreateWallet(investorA);
    await wallets.getOrCreateWallet(investorB);
  });

  afterAll(async () => {
    try { if (db?.name === database) await db.dropDatabase(); }
    finally { await app?.close(); process.env = previousEnv; }
  });

  it('classifies legacy records without changing historical amounts or creating escrow', async () => {
    expect(await campaigns().findById(oldCampaignId).lean()).toMatchObject({ financialModel: CampaignFinancialModel.Legacy, status: CampaignStatus.Expired, remainingUnits: 5 });
    expect(await investments().findById(oldInvestmentId).lean()).toMatchObject({ financialModel: CampaignFinancialModel.Legacy, status: InvestmentStatus.Confirmed, totalCost: 500, receiptNumber: 'F21-LEGACY' });
    expect(await db.model(Wallet.name).countDocuments({ campaignId: oldCampaignId })).toBe(0);
  });

  it('blocks a repayment-model campaign without approved agreement and hides it from active discovery', async () => {
    const id = await fixture('Gated repayment campaign');
    const before = await balance(investorA);
    const detail = await api().get(`/api/marketplace/campaigns/${id.toHexString()}`).expect(200);
    expect(detail.body.acceptingInvestments).toBe(false);
    const marketplace = await api().get('/api/marketplace/campaigns?status=active').expect(200);
    expect(marketplace.body.items.map((item: { _id: string }) => item._id)).not.toContain(id.toHexString());
    await purchase(id, 1).expect(409).expect(response => expect(response.body.code).toBe('REPAYMENT_AGREEMENT_NOT_READY'));
    expect(await balance(investorA)).toBe(before);
    expect(await investments().countDocuments({ campaignId: id })).toBe(0);
    expect(await campaigns().findById(id).lean()).toMatchObject({ remainingUnits: 10 });
    fixtureAgreementsReady = true;
  });

  it('reserves original amounts, settles all funds once on sellout and preserves purchase replay', async () => {
    const id = await fixture('Successful repayment campaign');
    const initialA = await balance(investorA);
    const initialB = await balance(investorB);
    const initialBusiness = await businessBalance();
    const key = randomUUID();
    const first = await purchase(id, 3, a, key).expect(201);
    const firstId = new Types.ObjectId(first.body.investment._id);
    expect(await escrow(id)).toBe(300);
    expect(await businessBalance()).toBe(initialBusiness);
    expect(await balance(investorA)).toBe(initialA - 300);
    const purchaseEntries = await ledger().find({ investmentId: firstId }).lean();
    expect(purchaseEntries).toHaveLength(2);
    expect(purchaseEntries.map(entry => entry.type)).toEqual(expect.arrayContaining([TransactionType.InvestmentDebit, TransactionType.TransferCredit]));
    await purchase(id, 7, b).expect(201);
    expect(await campaigns().findById(id).lean()).toMatchObject({ status: CampaignStatus.Funded, remainingUnits: 0, settlementStatus: CampaignSettlementStatus.Settled, settledAmount: 1000 });
    expect(await balance(investorB)).toBe(initialB - 700);
    expect(await escrow(id)).toBe(0);
    expect(await businessBalance()).toBe(initialBusiness + 1000);
    await purchase(id, 3, a, key).expect(200).expect(response => expect(response.body.receiptNumber).toBe(first.body.receiptNumber));
    await Promise.all([lifecycle.reconcile(), lifecycle.reconcile()]);
    expect(await transferRecords().countDocuments({ reference: `campaign:${id.toHexString()}:settlement` })).toBe(1);
    expect(await db.collection('audit_events').countDocuments({ entityId: id, action: AuditAction.CampaignSettled })).toBe(1);
    await cancel(id).expect(409);
    await api().post(`/api/campaigns/${id.toHexString()}/close`).set('Cookie', admin).expect(409);
    await api().get(`/api/campaigns/${id.toHexString()}/settlement`).set('Cookie', owner).expect(200).expect(response => expect(response.body).toMatchObject({ settledAmount: 1000, escrowAmount: 0 }));
    await api().get(`/api/campaigns/${id.toHexString()}/settlement`).set('Cookie', a).expect(403);
  });

  it('automatically refunds every original purchase on expiry and preserves receipts and history', async () => {
    const id = await fixture('Expired repayment campaign');
    const initialA = await balance(investorA);
    const initialB = await balance(investorB);
    const initialBusiness = await businessBalance();
    const key = randomUUID();
    const first = await purchase(id, 2, a, key).expect(201);
    await purchase(id, 3, b).expect(201);
    await expire(id);
    await Promise.all([lifecycle.reconcile(), lifecycle.reconcile()]);
    await app.get(CampaignLifecycleDelivery).deliverPending();
    expect(await campaigns().findById(id).lean()).toMatchObject({ status: CampaignStatus.Expired, remainingUnits: 5, settlementStatus: CampaignSettlementStatus.Refunded, refundedAmount: 500 });
    expect(await balance(investorA)).toBe(initialA);
    expect(await balance(investorB)).toBe(initialB);
    expect(await escrow(id)).toBe(0);
    expect(await businessBalance()).toBe(initialBusiness);
    const refunded = await investments().find({ campaignId: id }).lean();
    expect(refunded).toHaveLength(2);
    for (const investment of refunded) {
      expect(investment.status).toBe(InvestmentStatus.Refunded);
      expect(await ledger().countDocuments({ investmentId: investment._id })).toBe(4);
      expect(await transferRecords().countDocuments({ reference: `investment:${investment._id.toHexString()}:refund` })).toBe(1);
      expect(await db.collection('notifications').countDocuments({ entityId: investment._id, type: NotificationType.InvestmentRefunded })).toBe(1);
      expect(await db.collection('audit_events').countDocuments({ entityId: investment._id, action: AuditAction.InvestmentRefunded })).toBe(1);
    }
    const portfolio = await api().get('/api/portfolio/me').set('Cookie', a).expect(200);
    expect(portfolio.body.holdings.map((holding: { campaignId: string }) => holding.campaignId)).not.toContain(id.toHexString());
    expect(portfolio.body.refundedCampaigns).toContainEqual(expect.objectContaining({ campaignId: id.toHexString(), totalRefunded: 200 }));
    const history = await api().get(`/api/investments/me?campaignId=${id.toHexString()}`).set('Cookie', a).expect(200);
    expect(history.body.items[0]).toMatchObject({ receiptNumber: first.body.receiptNumber, status: InvestmentStatus.Refunded });
    const receipt = await api().get(`/api/investments/${first.body.investment._id}/receipt`).set('Cookie', a).expect(200);
    expect(receipt.body).toMatchObject({ receiptNumber: first.body.receiptNumber, totalCost: 200, status: InvestmentStatus.Refunded, balanceAfter: first.body.walletBalance });
    await api().get(`/api/investments/me/statement.csv?campaignId=${id.toHexString()}`).set('Cookie', a).expect(200).expect(response => expect(response.text).toContain('refunded'));
    await purchase(id, 2, a, key).expect(200).expect(response => expect(response.body.investment.status).toBe(InvestmentStatus.Refunded));
    await lifecycle.reconcile();
    expect(await balance(investorA)).toBe(initialA);
  });

  it('authorizes cancellation only for admins and resumes interrupted refunds without duplication', async () => {
    const id = await fixture('Interrupted cancellation campaign');
    const beforeA = await balance(investorA);
    const beforeB = await balance(investorB);
    await purchase(id, 1, a).expect(201);
    await purchase(id, 2, b).expect(201);
    await cancel(id, owner).expect(403);
    await cancel(id, a).expect(403);
    await api().post(`/api/campaigns/${id.toHexString()}/cancel`).send({ reason: 'Unauthorized' }).expect(401);
    await cancel(id, admin, '   ').expect(400);
    const original = transfers.transfer.bind(transfers);
    let attempts = 0;
    const failure = jest.spyOn(transfers, 'transfer').mockImplementation(async (input, session) => {
      const transfer = await original(input, session);
      if (input.reference.endsWith(':refund') && ++attempts === 2) throw new Error('Synthetic refund interruption');
      return transfer;
    });
    try {
      await cancel(id).expect(200).expect(response => expect(response.body).toMatchObject({ status: CampaignStatus.Cancelled, settlementStatus: CampaignSettlementStatus.RefundPending, cancellationReason: 'Synthetic cancellation reason' }));
      expect(await investments().countDocuments({ campaignId: id, status: InvestmentStatus.Refunded })).toBe(1);
      const unfinished = await investments().findOne({ campaignId: id, status: InvestmentStatus.Confirmed });
      expect(await escrow(id)).toBe(unfinished!.totalCost);
      expect(await transferRecords().countDocuments({ reference: `investment:${unfinished!._id.toHexString()}:refund` })).toBe(0);
      await api().post(`/api/campaigns/${id.toHexString()}/close`).set('Cookie', admin).expect(409);
      await purchase(id, 1).expect(409);
    } finally { failure.mockRestore(); }
    await Promise.all([lifecycle.reconcile(), lifecycle.reconcile()]);
    await cancel(id).expect(200);
    expect(await campaigns().findById(id).lean()).toMatchObject({ settlementStatus: CampaignSettlementStatus.Refunded, refundedAmount: 300 });
    expect(await balance(investorA)).toBe(beforeA);
    expect(await balance(investorB)).toBe(beforeB);
    expect(await escrow(id)).toBe(0);
    await api().post(`/api/campaigns/${id.toHexString()}/close`).set('Cookie', admin).expect(200);
    expect(await db.collection('audit_events').countDocuments({ entityId: id, action: AuditAction.CampaignRefunded })).toBe(1);
  });

  it('prevents overselling in concurrent final-unit purchases', async () => {
    const id = await fixture('Concurrent final unit', 1);
    const before = await businessBalance();
    const responses = await Promise.all([purchase(id, 1, a), purchase(id, 1, b)]);
    expect(responses.map(response => response.status).sort((left, right) => left - right)).toEqual([201, 409]);
    expect(await investments().countDocuments({ campaignId: id })).toBe(1);
    expect(await businessBalance()).toBe(before + 100);
    expect(await escrow(id)).toBe(0);
  });

  it('serializes cancellation racing the last purchase', async () => {
    const id = await fixture('Cancellation race', 2);
    const initialA = await balance(investorA);
    const initialB = await balance(investorB);
    const initialBusiness = await businessBalance();
    await purchase(id, 1, a).expect(201);
    const [bought, cancelled] = await Promise.all([purchase(id, 1, b), cancel(id)]);
    const campaign = await campaigns().findById(id).lean();
    if (bought.status === 201) {
      expect(cancelled.status).toBe(409);
      expect(campaign).toMatchObject({ status: CampaignStatus.Funded, settlementStatus: CampaignSettlementStatus.Settled });
      expect(await businessBalance()).toBe(initialBusiness + 200);
      expect(await balance(investorA)).toBe(initialA - 100);
      expect(await balance(investorB)).toBe(initialB - 100);
    } else {
      expect(bought.status).toBe(409);
      expect(cancelled.status).toBe(200);
      expect(campaign).toMatchObject({ status: CampaignStatus.Cancelled, settlementStatus: CampaignSettlementStatus.Refunded });
      expect(await businessBalance()).toBe(initialBusiness);
      expect(await balance(investorA)).toBe(initialA);
      expect(await balance(investorB)).toBe(initialB);
    }
    expect(await escrow(id)).toBe(0);
  });

  it('rejects an insufficient balance without reserving units or writing escrow records', async () => {
    const id = await fixture('Insufficient balance', 1, 200000);
    const before = await balance(investorA);
    await purchase(id, 1).expect(409).expect(response => expect(response.body.code).toBe('INSUFFICIENT_BALANCE'));
    expect(await campaigns().findById(id).lean()).toMatchObject({ remainingUnits: 1, status: CampaignStatus.Active });
    expect(await investments().countDocuments({ campaignId: id })).toBe(0);
    expect(await db.model(Wallet.name).countDocuments({ campaignId: id })).toBe(0);
    expect(await balance(investorA)).toBe(before);
  });

  it('rolls back final purchase, settlement, ledger and campaign status if settlement fails', async () => {
    const id = await fixture('Settlement rollback', 2);
    await purchase(id, 1, a).expect(201);
    const initialBusiness = await businessBalance();
    const initialB = await balance(investorB);
    const key = randomUUID();
    const original = transfers.transfer.bind(transfers);
    const failure = jest.spyOn(transfers, 'transfer').mockImplementation(async (input, session) => {
      const transfer = await original(input, session);
      if (input.reference === `campaign:${id.toHexString()}:settlement`) throw new Error('Synthetic settlement failure');
      return transfer;
    });
    try { await purchase(id, 1, b, key).expect(500); } finally { failure.mockRestore(); }
    expect(await campaigns().findById(id).lean()).toMatchObject({ status: CampaignStatus.Active, remainingUnits: 1, settlementStatus: CampaignSettlementStatus.Escrow });
    expect(await investments().countDocuments({ campaignId: id })).toBe(1);
    expect(await transferRecords().countDocuments({ reference: `campaign:${id.toHexString()}:settlement` })).toBe(0);
    expect(await ledger().countDocuments({ reference: `campaign:${id.toHexString()}:settlement` })).toBe(0);
    expect(await escrow(id)).toBe(100);
    expect(await businessBalance()).toBe(initialBusiness);
    expect(await balance(investorB)).toBe(initialB);
    await purchase(id, 1, b, key).expect(201);
    expect(await businessBalance()).toBe(initialBusiness + 200);
  });

  it('blocks purchases after expiration and retains legacy expired purchases without escrow or refunds', async () => {
    const id = await fixture('Expired before purchase');
    await expire(id);
    await Promise.all([purchase(id, 1).expect(409), lifecycle.reconcile()]);
    expect(await campaigns().findById(id).lean()).toMatchObject({ status: CampaignStatus.Expired, settlementStatus: CampaignSettlementStatus.Refunded, refundedAmount: 0 });
    const legacy = await fixture('Legacy financial behavior', 10, 100, CampaignFinancialModel.Legacy);
    const before = await balance(investorA);
    await purchase(legacy, 1).expect(201);
    await expire(legacy);
    await lifecycle.reconcile();
    expect(await investments().findOne({ campaignId: legacy }).lean()).toMatchObject({ status: InvestmentStatus.Confirmed, financialModel: CampaignFinancialModel.Legacy });
    expect(await balance(investorA)).toBe(before - 100);
    expect(await db.model(Wallet.name).countDocuments({ campaignId: legacy })).toBe(0);
  });

  it('conserves the investor balance when a purchase races the funding deadline', async () => {
    const id = await fixture('Purchase-expiry race');
    const initial = await balance(investorA);
    const initialBusiness = await businessBalance();
    const [response] = await Promise.all([purchase(id, 1), expire(id).then(() => lifecycle.reconcile())]);
    expect([201, 409]).toContain(response.status);
    await lifecycle.reconcile();
    const campaign = await campaigns().findById(id).lean();
    expect(campaign).toMatchObject({ status: CampaignStatus.Expired, settlementStatus: CampaignSettlementStatus.Refunded, refundedAmount: response.status === 201 ? 100 : 0 });
    expect(await investments().countDocuments({ campaignId: id, status: InvestmentStatus.Confirmed })).toBe(0);
    expect(await balance(investorA)).toBe(initial);
    expect(await businessBalance()).toBe(initialBusiness);
    expect(await escrow(id)).toBe(0);
  });
});
