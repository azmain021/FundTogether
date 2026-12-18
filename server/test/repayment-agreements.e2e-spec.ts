import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Connection, Types } from 'mongoose';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { CampaignLifecycleService } from '../src/campaigns/campaign-lifecycle.service';
import { Campaign } from '../src/campaigns/schemas/campaign.schema';
import { ApiExceptionFilter } from '../src/common/api-exception.filter';
import { CampaignFinancialModel, CampaignSettlementStatus, CampaignStatus, InvestmentStatus } from '../src/common/enums';
import { seedDatabase } from '../src/database/seed';
import { Investment } from '../src/investments/schemas/investment.schema';
import { repaymentDueDate } from '../src/repayments/repayment-calculator';
import { RepaymentScheduleService } from '../src/repayments/repayment-schedule.service';
import { RepaymentSchedule } from '../src/repayments/schemas/repayment-schedule.schema';
import { Wallet } from '../src/wallets/schemas/wallet.schema';
import { WalletTransfer } from '../src/wallets/schemas/transfer.schema';
import { WalletsService } from '../src/wallets/wallets.service';
import { RepaymentProcessingService } from '../src/repayments/repayment-processing.service';
import { RepaymentCredit, RepaymentPayment } from '../src/repayments/schemas/repayment-payment.schema';
import { WalletTransferService } from '../src/wallets/wallet-transfer.service';
import { TransactionType } from '../src/common/enums';
import { AuditWriter } from '../src/audit/audit-writer.service';
import { AuditAction } from '../src/common/enums';
import { WalletsModule } from '../src/wallets/wallets.module';

const uri = process.env.F22_TEST_MONGODB_URI;
if (uri && !/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(uri)) throw new Error('F22 tests require a local replica set');
const database = `fundtogether_f22_${randomUUID().replaceAll('-', '')}`;
const password = 'Synthetic-F22-Investor-2026';
const adminPassword = 'Synthetic-F22-Admin-2026';
const agreement = { annualReturnRateBps: 1200, investmentDurationMonths: 12, repaymentFrequencyMonths: 3, principalRepaymentType: 'at_maturity' as const };

(uri ? describe : describe.skip)('F22 investment repayment agreements', () => {
  jest.setTimeout(60_000);
  let app: INestApplication;
  let db: Connection;
  let owner: string;
  let admin: string;
  let a: string;
  let b: string;
  let businessId: Types.ObjectId;
  let investorA: Types.ObjectId;
  let investorB: Types.ObjectId;
  let wallets: WalletsService;
  let schedules: RepaymentScheduleService;
  let lifecycle: CampaignLifecycleService;
  const previousEnv = { ...process.env };
  const api = () => request(app.getHttpServer());
  const campaigns = () => db.model<Campaign>(Campaign.name);
  const investmentModel = () => db.model<Investment>(Investment.name);
  const scheduleModel = () => db.model<RepaymentSchedule>(RepaymentSchedule.name);
  const businessBalance = async () => (await db.model<Wallet>(Wallet.name).findOne({ businessId }))?.balance ?? 0;
  const escrowBalance = async (id: string) => (await db.model<Wallet>(Wallet.name).findOne({ campaignId: new Types.ObjectId(id) }))?.balance ?? 0;
  const balance = async (id: Types.ObjectId) => (await wallets.getWallet(id))!.balance;
  const draftInput = (title: string, target = 60000) => ({ businessId: businessId.toHexString(), title, fundingTarget: target, unitPrice: 100, durationDays: 7,
    description: 'Synthetic approved campaign for testing expected repayment obligations.', purpose: 'Test funding', useOfFunds: 'Synthetic equipment', repaymentAgreement: agreement });
  const purchase = (id: string, units: number, cookie = a, idempotencyKey = randomUUID()) => api().post('/api/investments').set('Cookie', cookie).send({ campaignId: id, units, idempotencyKey });
  const submit = async (id: string) => (await api().post(`/api/campaigns/${id}/submit`).set('Cookie', owner).expect(200)).body;
  const approve = (id: string, version: number) => api().patch(`/api/admin/campaigns/${id}/review`).set('Cookie', admin).send({ version, decision: 'approved' }).expect(200);
  const createApproved = async (title: string, target: number) => {
    const draft = await api().post('/api/campaigns').set('Cookie', owner).send(draftInput(title, target)).expect(201);
    const submitted = await submit(draft.body._id);
    await approve(draft.body._id, submitted.version);
    return draft.body._id as string;
  };

  beforeAll(async () => {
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
    await app.get(SchedulerRegistry).getCronJob('investment-repayments').stop();
    db = app.get(getConnectionToken());
    const hello = await db.db!.admin().command({ hello: 1 });
    if (db.name !== database || !hello.setName) throw new Error('Expected isolated local replica set');
    await Promise.all(Object.values(db.models).map(model => model.init()));
    await seedDatabase(db);
    const userId = async (email: string) => (await db.collection('users').findOne({ email }))!._id;
    const ownerId = await userId('ft-demo-owner@example.test');
    investorA = await userId('ft-demo-investor-1@example.test');
    investorB = await userId('ft-demo-investor-2@example.test');
    businessId = (await db.collection('businesses').findOne({ ownerId }))!._id;
    wallets = app.get(WalletsService);
    schedules = app.get(RepaymentScheduleService);
    lifecycle = app.get(CampaignLifecycleService);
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

  it('validates terms and calculates the expected full-target preview through the API', async () => {
    await api().post('/api/campaigns/repayment-preview').send({ principal: 500000, agreement }).expect(401);
    await api().post('/api/campaigns/repayment-preview').set('Cookie', owner).send({ principal: 500000, agreement }).expect(200)
      .expect(response => expect(response.body).toMatchObject({ totalReturn: 60000, totalObligation: 560000, installments: [
        expect.objectContaining({ returnAmount: 15000, principalAmount: 0 }), expect.objectContaining({ returnAmount: 15000 }),
        expect.objectContaining({ returnAmount: 15000 }), expect.objectContaining({ returnAmount: 15000, principalAmount: 500000, totalAmount: 515000 }),
      ] }));
    for (const invalid of [null, { ...agreement, annualReturnRateBps: 1200.5 }, { ...agreement, annualReturnRateBps: 3001 },
      { ...agreement, investmentDurationMonths: 10 }, { ...agreement, repaymentFrequencyMonths: 2 }, { ...agreement, principalRepaymentType: 'monthly' }]) {
      await api().post('/api/campaigns').set('Cookie', owner).send({ ...draftInput('Invalid agreement'), repaymentAgreement: invalid }).expect(400);
    }
    await api().post('/api/campaigns/repayment-preview').set('Cookie', a).send({ principal: Number.MAX_SAFE_INTEGER, agreement }).expect(400);
  });

  it('processes F24 proportional installments, rolls back a failed payment, retries maturity and closes only after principal is credited', async () => {
    const id = await createApproved('F24 synthetic scheduled repayments', 1000);
    const campaignId = new Types.ObjectId(id);
    const beforeA = await balance(investorA);
    const beforeB = await balance(investorB);
    const first = await purchase(id, 3, a).expect(201);
    await purchase(id, 7, b).expect(201);
    const originalCampaign = (await campaigns().findById(id).lean())!;
    const settledAt = new Date();
    settledAt.setUTCMonth(settledAt.getUTCMonth() - 13);
    const datedRows = originalCampaign.repaymentSchedule!.installments.map(row => ({
      installmentNumber: row.installmentNumber, monthsAfterSettlement: row.monthsAfterSettlement,
      returnAmount: row.returnAmount, principalAmount: row.principalAmount, totalAmount: row.totalAmount,
      dueDate: repaymentDueDate(settledAt, row.monthsAfterSettlement),
    }));
    await campaigns().collection.updateOne({ _id: campaignId }, { $set: {
      settledAt, nextRepaymentAt: datedRows[0].dueDate, 'repaymentSchedule.installments': datedRows,
      'repaymentSchedule.maturityAt': datedRows[datedRows.length - 1].dueDate,
    } });
    const campaign = (await campaigns().findById(id).lean())!;
    const processor = app.get(RepaymentProcessingService);
    const transfers = app.get(WalletTransferService);
    const paymentModel = db.model<RepaymentPayment>(RepaymentPayment.name);
    const creditModel = db.model<RepaymentCredit>(RepaymentCredit.name);
    const original = transfers.transfer.bind(transfers);
    const fault = jest.spyOn(transfers, 'transfer').mockImplementation(async (input, session) => {
      const result = await original(input, session);
      if (input.reference.includes(':investment:')) throw new Error('Synthetic repayment failure');
      return result;
    });
    try {
      await expect(processor.processCampaign(campaignId, campaign.repaymentSchedule!.installments[0].dueDate)).rejects.toThrow('Synthetic repayment failure');
    } finally { fault.mockRestore(); }
    expect(await paymentModel.countDocuments({ campaignId })).toBe(0);
    expect(await balance(investorA)).toBe(beforeA - 300);
    await Promise.all([processor.processCampaign(campaignId, campaign.repaymentSchedule!.installments[0].dueDate),
      processor.processCampaign(campaignId, campaign.repaymentSchedule!.installments[0].dueDate)]);
    expect(await balance(investorA)).toBe(beforeA - 300 + 9);
    expect(await balance(investorB)).toBe(beforeB - 700 + 21);
    await processor.processCampaign(campaignId, campaign.repaymentSchedule!.maturityAt);
    let maturity = (await paymentModel.findOne({ campaignId, installmentNumber: 4 }))!;
    expect(maturity.overdueAt).toBeDefined();
    expect(maturity.fundedAt).toBeUndefined();
    expect(await creditModel.countDocuments({ paymentId: maturity._id })).toBe(0);
    const maturityId = maturity._id.toHexString();
    await api().post(`/api/admin/repayments/${maturityId}/retry`).set('Cookie', a).expect(403);
    await api().post(`/api/admin/repayments/${maturityId}/default`).set('Cookie', a).send({ reason: 'Unauthorized' }).expect(403);
    await api().post(`/api/admin/repayments/${maturityId}/default`).set('Cookie', admin).send({ reason: 'Synthetic overdue classification' }).expect(201);
    await api().get('/api/admin/repayments').set('Cookie', a).expect(403);
    await api().get(`/api/campaigns/${id}/repayments`).set('Cookie', owner).expect(200)
      .expect(response => expect(response.body[3].payment.defaultReason).toBe('Synthetic overdue classification'));
    await api().post(`/api/admin/repayments/${maturityId}/retry`).set('Cookie', admin).expect(201);
    await api().post(`/api/campaigns/${id}/close`).set('Cookie', owner).expect(409);
    await processor.deliverNotifications();
    await processor.deliverNotifications();
    expect(await db.collection('notifications').countDocuments({ entityId: campaignId, type: 'repayment_overdue' })).toBe(3);
    const beforeDeposit = await businessBalance();
    const depositInput = { amount: 120, reason: 'Synthetic business income', idempotencyKey: randomUUID() };
    await api().post('/api/business/deposits').set('Cookie', a).send(depositInput).expect(403);
    await api().post('/api/business/deposits').set('Cookie', owner).send({ ...depositInput, amount: 1.5 }).expect(400);
    const deposit = await api().post('/api/business/deposits').set('Cookie', owner).send(depositInput).expect(201);
    const duplicate = await api().post('/api/business/deposits').set('Cookie', owner).send(depositInput).expect(201);
    expect(duplicate.body._id).toBe(deposit.body._id);
    expect(await businessBalance()).toBe(beforeDeposit);
    const decisionPath = `/api/admin/deposits/${deposit.body._id}/decision`;
    const decision = { decision: 'approved', reason: 'Synthetic funding verified for demonstration' };
    await api().post(decisionPath).set('Cookie', owner).send(decision).expect(403);
    const audit = app.select(WalletsModule).get(AuditWriter, { strict: true });
    const record = audit.record.bind(audit);
    const approvalFault = jest.spyOn(audit, 'record').mockImplementation(async (event, session) => {
      if (event.action === AuditAction.DepositApproved) throw new Error('Synthetic deposit approval failure');
      return record(event, session);
    });
    try { await api().post(decisionPath).set('Cookie', admin).send(decision).expect(500); }
    finally { approvalFault.mockRestore(); }
    expect(await businessBalance()).toBe(beforeDeposit);
    expect(await db.collection('business_deposits').findOne({ _id: new Types.ObjectId(deposit.body._id) })).toMatchObject({ status: 'pending' });
    await Promise.all([api().post(decisionPath).set('Cookie', admin).send(decision).expect(201),
      api().post(decisionPath).set('Cookie', admin).send(decision).expect(201)]);
    expect(await businessBalance()).toBe(beforeDeposit + 120);
    expect(await db.collection('transactions').countDocuments({ reference: `deposit:${deposit.body._id}`, type: TransactionType.BusinessDeposit })).toBe(1);
    expect(await db.collection('audit_events').countDocuments({ entityId: new Types.ObjectId(deposit.body._id), action: 'DEPOSIT_APPROVED' })).toBe(1);
    expect(await db.collection('notifications').countDocuments({ entityId: new Types.ObjectId(deposit.body._id), type: 'deposit_approved' })).toBe(1);
    await api().get('/api/business/deposits').set('Cookie', owner).expect(200)
      .expect(response => expect(response.body.items).toContainEqual(expect.objectContaining({ _id: deposit.body._id, status: 'approved' })));
    const rejected = await api().post('/api/business/deposits').set('Cookie', owner).send({ ...depositInput, idempotencyKey: randomUUID() }).expect(201);
    await api().post(`/api/admin/deposits/${rejected.body._id}/decision`).set('Cookie', admin).send({ decision: 'rejected', reason: 'Synthetic rejected request' }).expect(201);
    expect(await businessBalance()).toBe(beforeDeposit + 120);
    await processor.reconcile();
    await processor.processCampaign(campaignId, campaign.repaymentSchedule!.maturityAt);
    maturity = (await paymentModel.findById(maturity._id))!;
    expect(maturity.paidAt).toBeDefined();
    expect(maturity.defaultReason).toBe('Synthetic overdue classification');
    expect(await balance(investorA)).toBe(beforeA + 36);
    expect(await balance(investorB)).toBe(beforeB + 84);
    expect(await investmentModel().countDocuments({ campaignId, status: InvestmentStatus.FullyRepaid })).toBe(2);
    expect(await creditModel.countDocuments({ investmentId: new Types.ObjectId(first.body.investment._id) })).toBe(4);
    await api().get(`/api/investments/${first.body.investment._id}/receipt`).set('Cookie', a).expect(200)
      .expect(response => expect(response.body.repaymentSchedule.actualReceived).toBe(336));
    await api().get('/api/portfolio/me').set('Cookie', a).expect(200).expect(response => {
      expect(response.body.holdings).not.toContainEqual(expect.objectContaining({ campaignId: id }));
      expect(response.body.repaidCampaigns).toContainEqual(expect.objectContaining({ campaignId: id }));
    });
    await api().get('/api/financial/overview').set('Cookie', a).expect(200).expect(response => {
      expect(response.body.summary).toMatchObject({ principal: '300', expectedReturns: '36', actualReturns: '36', recoveredPrincipal: '300' });
      expect(response.body.rows).toHaveLength(4);
      expect(response.body.rows.every((row: { investmentId: string }) => row.investmentId === first.body.investment._id)).toBe(true);
    });
    await api().get('/api/financial/overview').set('Cookie', owner).expect(200).expect(response => {
      expect(response.body.summary).toMatchObject({ principal: '1000', actualReturns: '120', recoveredPrincipal: '1000', paidInstallments: 4 });
      expect(response.body.activity).toMatchObject({ settledFunding: '1000', approvedDeposits: '120', actualReturns: '120', recoveredPrincipal: '1000' });
    });
    await api().get('/api/admin/reports/overview').set('Cookie', admin).expect(200).expect(response => {
      expect(response.body.financial).toMatchObject({ settledFunding: '1000', approvedDeposits: '120', actualReturns: '120', recoveredPrincipal: '1000' });
    });
    await api().get('/api/financial/ledger').set('Cookie', a).expect(403);
    await api().get('/api/financial/ledger').set('Cookie', admin).expect(200);
    await api().post(`/api/campaigns/${id}/close`).set('Cookie', owner).expect(200);
    await processor.deliverNotifications();
    await processor.deliverNotifications();
    expect(await db.collection('audit_events').countDocuments({ entityId: campaignId, action: 'REPAYMENT_PAID' })).toBe(4);
    expect(await db.collection('audit_events').countDocuments({ entityId: campaignId, action: 'REPAYMENT_PAID',
      'changes.installmentNumber.after': 4 })).toBe(1);
    expect(await db.collection('notifications').countDocuments({ entityId: campaignId, type: 'repayment_paid' })).toBe(12);
  });

  it('captures repayment revisions, requires approval and locks terms after publication', async () => {
    const created = await api().post('/api/campaigns').set('Cookie', owner).send(draftInput('Revised agreement', 1000)).expect(201);
    const id = created.body._id as string;
    expect(created.body).toMatchObject({ financialModel: CampaignFinancialModel.Repayment, durationDays: 7, repaymentAgreement: agreement, status: CampaignStatus.Draft });
    await purchase(id, 1).expect(409);
    const v1 = await submit(id);
    await api().patch(`/api/admin/campaigns/${id}/review`).set('Cookie', admin).send({ version: v1.version, decision: 'rejected', feedback: 'Revise expected return' }).expect(200);
    const revised = { ...agreement, annualReturnRateBps: 1234 };
    await api().patch(`/api/campaigns/${id}`).set('Cookie', owner).send({ repaymentAgreement: revised }).expect(200);
    const v2 = await submit(id);
    const diff = await api().get(`/api/admin/campaigns/${id}/diff`).set('Cookie', admin).expect(200);
    expect(diff.body.changes).toContainEqual({ field: 'repaymentAgreement.annualReturnRateBps', before: 1200, after: 1234 });
    const snapshot = await api().get(`/api/campaigns/${id}/revisions/${v2.version}`).set('Cookie', owner).expect(200);
    expect(snapshot.body.snapshot['repaymentAgreement.annualReturnRateBps']).toBe(1234);
    await approve(id, v2.version).expect(response => expect(response.body).toMatchObject({ status: CampaignStatus.Active, settlementStatus: CampaignSettlementStatus.Escrow, repaymentAgreement: revised }));
    await api().patch(`/api/campaigns/${id}`).set('Cookie', owner).send({ repaymentAgreement: agreement }).expect(409);
    const detail = await api().get(`/api/marketplace/campaigns/${id}`).expect(200);
    expect(detail.body.repaymentAgreement).toEqual(revised);
    expect(detail.body.acceptingInvestments).toBe(true);
    const marketplace = await api().get('/api/marketplace/campaigns?status=active').expect(200);
    expect(marketplace.body.items).toContainEqual(expect.objectContaining({ _id: id, repaymentAgreement: revised }));
    await purchase(id, 1).expect(201).expect(response => expect(response.body.investment.repaymentAgreement).toEqual(revised));
    await api().patch(`/api/campaigns/${id}`).set('Cookie', owner).send({ title: 'Cannot edit after purchase' }).expect(409);
  });

  it('reserves the full large installment and resumes an interrupted credit batch without double posting', async () => {
    const id = await createApproved('F24 bounded installment posting', 2100);
    const campaignId = new Types.ObjectId(id);
    for (let i = 0; i < 21; i++) await purchase(id, 1, i % 2 ? b : a).expect(201);
    const campaign = (await campaigns().findById(id).lean())!;
    const due = campaign.repaymentSchedule!.installments[0].dueDate;
    const processor = app.get(RepaymentProcessingService);
    const transfers = app.get(WalletTransferService);
    const original = transfers.transfer.bind(transfers);
    let postings = 0;
    const fault = jest.spyOn(transfers, 'transfer').mockImplementation(async (input, session) => {
      const result = await original(input, session);
      if (input.reference.includes(':investment:') && ++postings === 21) throw new Error('Synthetic second batch failure');
      return result;
    });
    const paymentModel = db.model<RepaymentPayment>(RepaymentPayment.name);
    try {
      await expect(processor.processCampaign(campaignId, due)).rejects.toThrow('Synthetic second batch failure');
    } finally { fault.mockRestore(); }
    const reserved = (await paymentModel.findOne({ campaignId }))!;
    expect(reserved).toMatchObject({ postedCount: 20, postedAmount: 60, amount: 63 });
    expect(reserved.fundedAt).toBeDefined();
    expect(reserved.paidAt).toBeUndefined();
    expect((await db.model<Wallet>(Wallet.name).findById(reserved.reserveWalletId))!.balance).toBe(3);
    await processor.processCampaign(campaignId, due);
    await processor.processCampaign(campaignId, due);
    expect(await paymentModel.findById(reserved._id)).toMatchObject({ postedCount: 21, postedAmount: 63, paidAt: expect.any(Date) });
    expect(await db.model<RepaymentCredit>(RepaymentCredit.name).countDocuments({ paymentId: reserved._id })).toBe(21);
    expect((await db.model<Wallet>(Wallet.name).findById(reserved.reserveWalletId))!.balance).toBe(0);
  });

  it('automatically finds due local fixture installments and repeated scheduler runs do not duplicate credits or notifications', async () => {
    const id = await createApproved('F24 scheduler reconciliation', 1000);
    const campaignId = new Types.ObjectId(id);
    await purchase(id, 3, a).expect(201);
    await purchase(id, 7, b).expect(201);
    const campaign = (await campaigns().findById(id).lean())!;
    const settledAt = new Date();
    settledAt.setUTCMonth(settledAt.getUTCMonth() - 4);
    const installments = campaign.repaymentSchedule!.installments.map(row => ({
      installmentNumber: row.installmentNumber, monthsAfterSettlement: row.monthsAfterSettlement,
      returnAmount: row.returnAmount, principalAmount: row.principalAmount, totalAmount: row.totalAmount,
      dueDate: repaymentDueDate(settledAt, row.monthsAfterSettlement),
    }));
    // Only this disposable local fixture is backdated.
    await campaigns().collection.updateOne({ _id: campaignId }, { $set: {
      settledAt, nextRepaymentAt: installments[0].dueDate,
      'repaymentSchedule.installments': installments,
      'repaymentSchedule.maturityAt': installments[installments.length - 1].dueDate,
    } });
    const processor = app.get(RepaymentProcessingService);
    await Promise.all([processor.reconcile(), processor.reconcile()]);
    await processor.reconcile();
    const payment = (await db.model<RepaymentPayment>(RepaymentPayment.name).findOne({ campaignId }))!;
    expect(payment).toMatchObject({ installmentNumber: 1, amount: 30, postedAmount: 30, paidAt: expect.any(Date) });
    expect(await db.model<RepaymentPayment>(RepaymentPayment.name).countDocuments({ campaignId })).toBe(1);
    expect(await db.model<RepaymentCredit>(RepaymentCredit.name).countDocuments({ paymentId: payment._id })).toBe(2);
    expect(await db.collection('notifications').countDocuments({ entityId: campaignId, type: 'repayment_paid' })).toBe(3);
  });

  it('activates proportional, due-dated obligations atomically at settlement without paying returns', async () => {
    const id = await createApproved('Proportional repayment settlement', 60000);
    const beforeA = await balance(investorA);
    const beforeB = await balance(investorB);
    const beforeBusiness = await businessBalance();
    const first = await purchase(id, 100).expect(201);
    const firstId = first.body.investment._id as string;
    expect(await escrowBalance(id)).toBe(10000);
    const provisional = await api().get(`/api/investments/${firstId}/receipt`).set('Cookie', a).expect(200);
    expect(provisional.body.repaymentSchedule).toMatchObject({ status: 'awaiting_settlement', totalReturn: 1200, totalObligation: 11200 });
    expect(provisional.body.repaymentSchedule.installments[0]).not.toHaveProperty('dueDate');
    expect(await scheduleModel().countDocuments({ campaignId: new Types.ObjectId(id) })).toBe(1);
    const key = randomUUID();
    const final = await purchase(id, 500, b, key).expect(201);
    const campaign = (await campaigns().findById(id).lean())!;
    expect(campaign).toMatchObject({ status: CampaignStatus.Funded, settlementStatus: CampaignSettlementStatus.Settled, settledAmount: 60000,
      repaymentSchedule: { investmentCount: 2, principal: 60000, totalReturn: 7200, totalObligation: 67200 } });
    expect(campaign.repaymentSchedule!.maturityAt).toEqual(repaymentDueDate(campaign.settledAt!, 12));
    expect(campaign.repaymentSchedule!.installments[0]).toMatchObject({ dueDate: repaymentDueDate(campaign.settledAt!, 3), returnAmount: 1800, principalAmount: 0 });
    const scheduleA = await api().get(`/api/investments/${firstId}/receipt`).set('Cookie', a).expect(200);
    const scheduleB = await api().get(`/api/investments/${final.body.investment._id}/receipt`).set('Cookie', b).expect(200);
    expect(scheduleA.body.repaymentSchedule.installments.at(-1)).toMatchObject({ returnAmount: 300, principalAmount: 10000, totalAmount: 10300 });
    expect(scheduleB.body.repaymentSchedule.installments.at(-1)).toMatchObject({ returnAmount: 1500, principalAmount: 50000, totalAmount: 51500 });
    expect(scheduleA.body.repaymentSchedule.installments[0].dueDate).toBe(repaymentDueDate(campaign.settledAt!, 3).toISOString());
    expect(await businessBalance()).toBe(beforeBusiness + 60000);
    expect(await balance(investorA)).toBe(beforeA - 10000);
    expect(await balance(investorB)).toBe(beforeB - 50000);
    expect(await escrowBalance(id)).toBe(0);
    await purchase(id, 500, b, key).expect(200);
    await Promise.all([lifecycle.reconcile(), lifecycle.reconcile()]);
    expect(await scheduleModel().countDocuments({ campaignId: new Types.ObjectId(id) })).toBe(2);
    const investment = (await investmentModel().findById(firstId))!;
    await db.transaction(session => schedules.ensureInvestmentSchedule(investment, campaign, session));
    expect(await scheduleModel().countDocuments({ campaignId: new Types.ObjectId(id) })).toBe(2);
    const original = (await scheduleModel().findOne({ investmentId: investment._id }).lean())!;
    const { _id: _scheduleId, createdAt: _createdAt, updatedAt: _updatedAt, ...copy } = original as typeof original & { createdAt?: Date; updatedAt?: Date };
    await expect(scheduleModel().create(copy)).rejects.toMatchObject({ code: 11000 });
    await expect(scheduleModel().updateOne({ investmentId: investment._id }, { $set: { 'installments.0.returnAmount': 999 } })).rejects.toThrow('immutable');
    await expect(investmentModel().updateOne({ _id: investment._id }, { $set: { 'repaymentAgreement.annualReturnRateBps': 3000 } })).rejects.toThrow('immutable');
    expect((await investmentModel().findById(firstId).lean())!.repaymentAgreement).toEqual(agreement);
  });

  it('rolls back the final purchase if schedule activation fails and allows a safe retry', async () => {
    const id = await createApproved('Repayment activation rollback', 200);
    await purchase(id, 1, a).expect(201);
    const beforeB = await balance(investorB);
    const beforeBusiness = await businessBalance();
    const key = randomUUID();
    const original = schedules.activateCampaign.bind(schedules);
    const fault = jest.spyOn(schedules, 'activateCampaign').mockImplementation(async (campaign, now, session) => {
      await original(campaign, now, session);
      throw new Error('Synthetic activation failure');
    });
    try { await purchase(id, 1, b, key).expect(500); } finally { fault.mockRestore(); }
    expect(await campaigns().findById(id).lean()).toMatchObject({ status: CampaignStatus.Active, remainingUnits: 1, settlementStatus: CampaignSettlementStatus.Escrow });
    expect((await campaigns().findById(id).lean())!.repaymentSchedule).toBeUndefined();
    expect(await scheduleModel().countDocuments({ campaignId: new Types.ObjectId(id) })).toBe(1);
    expect(await investmentModel().countDocuments({ campaignId: new Types.ObjectId(id) })).toBe(1);
    expect(await balance(investorB)).toBe(beforeB);
    expect(await businessBalance()).toBe(beforeBusiness);
    expect(await escrowBalance(id)).toBe(100);
    expect(await db.model(WalletTransfer.name).countDocuments({ reference: `campaign:${id}:settlement` })).toBe(0);
    await purchase(id, 1, b, key).expect(201);
    expect(await campaigns().findById(id).lean()).toMatchObject({ settlementStatus: CampaignSettlementStatus.Settled, repaymentSchedule: { investmentCount: 2, principal: 200 } });
  });

  it('rejects settlement with missing obligations, and cancels provisional obligations on refund', async () => {
    const id = await createApproved('Missing schedule and refund', 200);
    const beforeA = await balance(investorA);
    const beforeBusiness = await businessBalance();
    const receipt = await purchase(id, 1).expect(201);
    const firstId = receipt.body.investment._id as string;
    // Deliberately remove a synthetic provisional record to test fail-closed coverage.
    await scheduleModel().deleteOne({ investmentId: new Types.ObjectId(firstId) });
    await purchase(id, 1, b).expect(409);
    expect(await businessBalance()).toBe(beforeBusiness);
    expect(await escrowBalance(id)).toBe(100);
    expect(await campaigns().findById(id).lean()).toMatchObject({ remainingUnits: 1, status: CampaignStatus.Active });
    const investment = (await investmentModel().findById(firstId))!;
    const campaign = (await campaigns().findById(id))!;
    await db.transaction(session => schedules.ensureInvestmentSchedule(investment, campaign, session));
    await api().post(`/api/campaigns/${id}/cancel`).set('Cookie', admin).send({ reason: 'Synthetic refund before settlement' }).expect(200);
    expect(await balance(investorA)).toBe(beforeA);
    expect(await businessBalance()).toBe(beforeBusiness);
    const refunded = await api().get(`/api/investments/${firstId}/receipt`).set('Cookie', a).expect(200);
    expect(refunded.body).toMatchObject({ status: InvestmentStatus.Refunded, repaymentAgreement: agreement, repaymentSchedule: { status: 'cancelled' } });
    expect(refunded.body.repaymentSchedule.installments[0]).not.toHaveProperty('dueDate');
    expect((await campaigns().findById(id).lean())!.repaymentSchedule).toBeUndefined();
  });

  it('keeps an agreement-less Phase 3 record unavailable and legacy campaigns on the original model', async () => {
    const data = draftInput('Historical repayment fixture', 1000);
    const { repaymentAgreement: _agreement, ...legacyInput } = data;
    const unapproved = await campaigns().create({ ...legacyInput, businessId, financialModel: CampaignFinancialModel.Repayment,
      totalUnits: 10, remainingUnits: 10, status: CampaignStatus.Active, settlementStatus: CampaignSettlementStatus.Escrow, endsAt: new Date(Date.now() + 86400000) });
    await purchase(unapproved._id.toHexString(), 1).expect(409);
    const legacy = await api().post('/api/campaigns').set('Cookie', owner).send({ ...legacyInput, title: 'Legacy API campaign' }).expect(201);
    const submitted = await submit(legacy.body._id);
    await approve(legacy.body._id, submitted.version);
    await purchase(legacy.body._id, 1).expect(201);
    expect(await scheduleModel().countDocuments({ campaignId: new Types.ObjectId(legacy.body._id) })).toBe(0);
    expect(await campaigns().findById(legacy.body._id).lean()).toMatchObject({ financialModel: CampaignFinancialModel.Legacy });
  });

  it('keeps another business owner scoped to their own deposits and financial records', async () => {
    const originalOwner = (await db.collection('users').findOne({ email: 'ft-demo-owner@example.test' }))!;
    const originalBusiness = (await db.collection('businesses').findOne({ ownerId: originalOwner._id }))!;
    const secondOwnerId = new Types.ObjectId();
    const secondBusinessId = new Types.ObjectId();
    await db.collection('users').insertOne({ ...originalOwner, _id: secondOwnerId, email: 'ft-other-owner@example.test', displayName: 'Other synthetic owner' });
    await db.collection('businesses').insertOne({ ...originalBusiness, _id: secondBusinessId, ownerId: secondOwnerId, officialName: 'Other synthetic business' });
    const login = await api().post('/api/auth/login').send({ email: 'ft-other-owner@example.test', password }).expect(200);
    const secondCookie = (login.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    const deposit = await api().post('/api/business/deposits').set('Cookie', secondCookie)
      .send({ amount: 100, reason: 'Other synthetic business income', idempotencyKey: randomUUID() }).expect(201);
    await api().get('/api/business/deposits').set('Cookie', secondCookie).expect(200)
      .expect(response => expect(response.body.items.map((row: { _id: string }) => row._id)).toEqual([deposit.body._id]));
    await api().get('/api/business/deposits').set('Cookie', owner).expect(200)
      .expect(response => expect(response.body.items).not.toContainEqual(expect.objectContaining({ _id: deposit.body._id })));
    await api().get('/api/financial/overview').set('Cookie', secondCookie).expect(200)
      .expect(response => expect(response.body).toMatchObject({ summary: { principal: '0', actualReturns: '0' }, rows: [], balance: '0' }));
    const settled = (await campaigns().findOne({ settlementStatus: CampaignSettlementStatus.Settled }).lean())!;
    await api().get(`/api/campaigns/${settled._id.toHexString()}/repayments`).set('Cookie', secondCookie).expect(404);
  });
});
