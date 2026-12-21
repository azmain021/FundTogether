import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Connection, Schema, Types, createConnection } from 'mongoose';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { Campaign } from '../src/campaigns/schemas/campaign.schema';
import { TransactionType, WalletAccountType } from '../src/common/enums';
import { migrateDatabase, verifyDatabaseIndexes } from '../src/database/migrate';
import { databaseModels } from '../src/database/model-definitions';
import { seedDatabase } from '../src/database/seed';
import { Transaction } from '../src/wallets/schemas/transaction.schema';
import { WalletTransfer } from '../src/wallets/schemas/transfer.schema';
import { Wallet } from '../src/wallets/schemas/wallet.schema';
import { WalletAccountsService } from '../src/wallets/wallet-accounts.service';
import { WalletTransferService } from '../src/wallets/wallet-transfer.service';
import { WalletsService } from '../src/wallets/wallets.service';

const uri = process.env.F23_TEST_MONGODB_URI;
if (uri && !/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(uri)) {
  throw new Error('F23 integration tests require an isolated local replica set');
}
const database = `fundtogether_f23_${randomUUID().replaceAll('-', '')}`;
const password = 'Synthetic-F23-Owner-2026';
const legacyUserId = new Types.ObjectId();
const legacyWalletId = new Types.ObjectId();
const legacyInvestmentId = new Types.ObjectId();

(uri ? describe : describe.skip)('F23 pseudo-banking integration', () => {
  jest.setTimeout(60_000);
  let app: INestApplication;
  let db: Connection;
  let wallets: WalletsService;
  let accounts: WalletAccountsService;
  let transfers: WalletTransferService;
  let ownerId: Types.ObjectId;
  let investorId: Types.ObjectId;
  let campaignId: Types.ObjectId;
  let ownerCookie: string;
  let investorCookie: string;
  let adminCookie: string;
  const previousEnv = { ...process.env };

  beforeAll(async () => {
    const migrationDb = await createConnection(uri!, { dbName: database, autoCreate: false, autoIndex: false }).asPromise();
    try {
      const hello = await migrationDb.db!.admin().command({ hello: 1 });
      if (!hello.setName) throw new Error('Replica set required');
      for (const { name, schema } of databaseModels) migrationDb.model(name, schema as Schema);
      await migrationDb.collection('wallets').createIndex({ userId: 1 }, { unique: true });
      await migrationDb.collection('transactions').createIndex({ investmentId: 1 }, { unique: true, partialFilterExpression: { investmentId: { $type: 'objectId' } } });
      await migrationDb.collection('wallets').insertOne({ _id: legacyWalletId, userId: legacyUserId, balance: 90 });
      await migrationDb.collection('transactions').insertMany([
        { walletId: legacyWalletId, userId: legacyUserId, type: TransactionType.StarterCredit, amount: 100, balanceAfter: 100 },
        { walletId: legacyWalletId, userId: legacyUserId, type: TransactionType.InvestmentDebit, amount: 10, balanceAfter: 90, investmentId: legacyInvestmentId },
      ]);
      await migrateDatabase(migrationDb);
      await migrateDatabase(migrationDb);
      await verifyDatabaseIndexes(migrationDb);
    } finally {
      await migrationDb.close();
    }
    process.env.MONGODB_URI = uri;
    process.env.MONGODB_DATABASE = database;
    process.env.SEED_ADMIN_PASSWORD = 'Synthetic-F23-Admin-2026';
    process.env.SEED_DEMO_PASSWORD = password;
    process.env.STARTER_CREDIT = '100000';
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    db = app.get(getConnectionToken());
    await seedDatabase(db);
    wallets = app.get(WalletsService);
    accounts = app.get(WalletAccountsService);
    transfers = app.get(WalletTransferService);
    const owner = await db.collection('users').findOne({ email: 'ft-demo-owner@example.test' });
    const investor = await db.collection('users').findOne({ email: 'ft-demo-investor-1@example.test' });
    ownerId = owner!._id;
    investorId = investor!._id;
    campaignId = (await db.model<Campaign>(Campaign.name).findOne({ ownerId }))!._id;
    const login = async (email: string, loginPassword = password) => {
      const response = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password: loginPassword }).expect(200);
      return (response.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
    };
    ownerCookie = await login('ft-demo-owner@example.test');
    investorCookie = await login('ft-demo-investor-1@example.test');
    adminCookie = await login('ft-demo-admin@example.test', 'Synthetic-F23-Admin-2026');
  });

  afterAll(async () => {
    try {
      if (db?.name === database) await db.dropDatabase();
    } finally {
      await app?.close();
      process.env = previousEnv;
    }
  });

  it('preserves legacy balances, ledger and debit uniqueness after repeat migration', async () => {
    expect(await wallets.reconcile(legacyUserId)).toMatchObject({ balance: 90, ledgerBalance: 90, reconciled: true });
    expect(await db.model(Wallet.name).findById(legacyWalletId).lean()).toMatchObject({ accountType: WalletAccountType.Investor, balance: 90 });
    const ledger = db.model<Transaction>(Transaction.name);
    await expect(ledger.create({ walletId: legacyWalletId, userId: legacyUserId, type: TransactionType.InvestmentDebit, amount: 1, balanceAfter: 89, investmentId: legacyInvestmentId })).rejects.toMatchObject({ code: 11000 });
    await expect(db.transaction(async session => {
      await ledger.create([{ walletId: legacyWalletId, userId: legacyUserId, type: TransactionType.TransferCredit,
        amount: 10, balanceAfter: 100, investmentId: legacyInvestmentId, transferId: new Types.ObjectId(), reference: 'migration-probe' }], { session });
      throw new Error('probe rollback');
    })).rejects.toThrow('probe rollback');
    expect(await ledger.countDocuments({ walletId: legacyWalletId })).toBe(2);
  });

  it('provisions distinct zero-balance business and escrow accounts, with scoped reads', async () => {
    const [business, repeated] = await Promise.all([accounts.getBusinessWallet(ownerId), accounts.getBusinessWallet(ownerId)]);
    expect(business._id.equals(repeated._id)).toBe(true);
    expect(business).toMatchObject({ accountType: WalletAccountType.Business, balance: 0 });
    const escrow = await accounts.getEscrowWallet(campaignId);
    expect(escrow).toMatchObject({ accountType: WalletAccountType.Escrow, balance: 0 });
    const anotherCampaign = await db.model<Campaign>(Campaign.name).findOne({ _id: { $ne: campaignId } });
    const anotherEscrow = await accounts.getEscrowWallet(anotherCampaign!._id);
    expect(anotherEscrow._id.equals(escrow._id)).toBe(false);
    expect(anotherEscrow.balance).toBe(0);
    await request(app.getHttpServer()).get('/api/business/wallet/me').expect(401);
    await request(app.getHttpServer()).get('/api/business/wallet/me').set('Cookie', investorCookie).expect(403);
    await request(app.getHttpServer()).get('/api/business/wallet/me').set('Cookie', ownerCookie).expect(200, { balance: 0, transactions: [] });
    await request(app.getHttpServer()).get('/api/wallet/me').set('Cookie', ownerCookie).expect(403);
    await request(app.getHttpServer()).post('/api/business/wallet/me').set('Cookie', ownerCookie).send({ balance: 100 }).expect(404);
    await expect(accounts.getBusinessWallet(new Types.ObjectId())).rejects.toMatchObject({ status: 404 });
  });

  it('atomically transfers funds and replays a reference once, preserving ledger pairs', async () => {
    const investor = await wallets.getOrCreateWallet(investorId);
    const escrow = await accounts.getEscrowWallet(campaignId);
    const business = await accounts.getBusinessWallet(ownerId);
    const input = { reference: 'f23:test:purchase', sourceWalletId: investor._id, destinationWalletId: escrow._id, amount: 1000 };
    const [first, replay] = await Promise.all([transfers.execute(input), transfers.execute(input)]);
    expect(first._id.equals(replay._id)).toBe(true);
    await expect(transfers.execute({ ...input, amount: 1001 })).rejects.toMatchObject({ status: 409 });
    const ledger = db.model<Transaction>(Transaction.name);
    const entries = await ledger.find({ transferId: first._id }).sort('type').lean();
    expect(entries).toHaveLength(2);
    expect(entries).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: TransactionType.TransferDebit, walletId: investor._id, amount: 1000, balanceAfter: 99000 }),
      expect.objectContaining({ type: TransactionType.TransferCredit, walletId: escrow._id, amount: 1000, balanceAfter: 1000 }),
    ]));
    await transfers.execute({ reference: 'f23:test:settle', sourceWalletId: escrow._id, destinationWalletId: business._id, amount: 1000 });
    expect(await wallets.getAccountSummary(business._id)).toMatchObject({ balance: 1000 });
    expect(await wallets.reconcileAccount(business._id)).toMatchObject({ balance: 1000, reconciled: true });
    expect(await wallets.reconcileAccount(escrow._id)).toMatchObject({ balance: 0, reconciled: true });
    const entry = await ledger.findOne({ walletId: business._id, type: TransactionType.TransferCredit });
    const receiptId = entry!._id.toHexString();
    await request(app.getHttpServer()).get(`/api/business/wallet/transactions/${receiptId}/receipt`).set('Cookie', ownerCookie).expect(200);
    await request(app.getHttpServer()).get(`/api/transactions/${receiptId}/receipt`).set('Cookie', investorCookie).expect(404);
    expect(await wallets.reconcile(investorId)).toMatchObject({ reconciled: true, balance: 99000 });
  });

  it('rejects invalid and competing overdrafts, and rolls back caller failures', async () => {
    const business = await accounts.getBusinessWallet(ownerId);
    const investor = await wallets.getOrCreateWallet(investorId);
    const input = { sourceWalletId: business._id, destinationWalletId: investor._id, amount: 800 };
    const results = await Promise.allSettled([transfers.execute({ ...input, reference: 'f23:race:a' }), transfers.execute({ ...input, reference: 'f23:race:b' })]);
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
    expect(await wallets.getAccountSummary(business._id)).toMatchObject({ balance: 200 });
    await expect(transfers.execute({ ...input, amount: 0.5, reference: 'f23:invalid' })).rejects.toMatchObject({ status: 409 });
    await expect(transfers.execute({ ...input, destinationWalletId: business._id, reference: 'f23:self' })).rejects.toMatchObject({ status: 409 });
    await expect(db.transaction(async session => {
      await transfers.transfer({ ...input, amount: 100, reference: 'f23:rollback' }, session);
      throw new Error('rollback');
    })).rejects.toThrow('rollback');
    expect(await db.model(WalletTransfer.name).countDocuments({ reference: 'f23:rollback' })).toBe(0);
    expect(await db.model(Transaction.name).countDocuments({ reference: 'f23:rollback' })).toBe(0);
    expect(await wallets.getAccountSummary(business._id)).toMatchObject({ balance: 200 });
  });

  it('rolls back a source debit if the destination balance would overflow', async () => {
    const business = await accounts.getBusinessWallet(ownerId);
    const walletModel = db.model<Wallet>(Wallet.name);
    const userId = new Types.ObjectId();
    const destination = await walletModel.create({ userId, accountType: WalletAccountType.Investor, balance: Number.MAX_SAFE_INTEGER });
    await db.model<Transaction>(Transaction.name).create({ walletId: destination._id, userId,
      type: TransactionType.StarterCredit, amount: Number.MAX_SAFE_INTEGER, balanceAfter: Number.MAX_SAFE_INTEGER });
    const before = await wallets.getAccountSummary(business._id);
    await expect(transfers.execute({ reference: 'f23:overflow', sourceWalletId: business._id, destinationWalletId: destination._id, amount: 1 }))
      .rejects.toMatchObject({ status: 409 });
    expect(await wallets.getAccountSummary(business._id)).toEqual(before);
    expect(await wallets.getAccountSummary(destination._id)).toMatchObject({ balance: Number.MAX_SAFE_INTEGER });
    expect(await db.model(WalletTransfer.name).countDocuments({ reference: 'f23:overflow' })).toBe(0);
    expect(await db.model(Transaction.name).countDocuments({ reference: 'f23:overflow' })).toBe(0);
  });

  it('requires admin approval before debiting virtual business funds, with a reconciled ledger', async () => {
    const business = await accounts.getBusinessWallet(ownerId);
    const path = '/api/business/wallet/withdrawals';
    const body = { amount: 100, reason: 'Business expenses', idempotencyKey: randomUUID() };
    await request(app.getHttpServer()).post(path).send(body).expect(401);
    await request(app.getHttpServer()).post(path).set('Cookie', investorCookie).send(body).expect(403);
    const post = (payload: typeof body) => request(app.getHttpServer()).post(path).set('Cookie', ownerCookie).send(payload);
    const [first, replay] = await Promise.all([post(body).expect(201), post(body).expect(201)]);
    expect(first.body).toMatchObject({ status: 'pending', amount: 100 });
    expect(replay.body._id).toBe(first.body._id);
    await post({ ...body, amount: 101 }).expect(409);
    await post({ ...body, amount: business.balance + 1, idempotencyKey: randomUUID() }).expect(409);
    await post({ ...body, amount: -1, idempotencyKey: randomUUID() }).expect(400);
    const competing = await post({ ...body, amount: 150, idempotencyKey: randomUUID() }).expect(201);
    const rejected = await post({ ...body, idempotencyKey: randomUUID() }).expect(201);
    expect(await wallets.getAccountSummary(business._id)).toMatchObject({ balance: business.balance });
    const decisionPath = `/api/admin/withdrawals/${first.body._id}/decision`;
    const decision = { decision: 'approved', reason: 'Approved expenses' };
    await request(app.getHttpServer()).post(decisionPath).set('Cookie', ownerCookie).send(decision).expect(403);
    await request(app.getHttpServer()).post(`/api/admin/deposits/${first.body._id}/decision`).set('Cookie', adminCookie).send(decision).expect(404);
    await request(app.getHttpServer()).get('/api/admin/withdrawals?status=pending').set('Cookie', adminCookie).expect(200)
      .expect(response => expect(response.body.items).toContainEqual(expect.objectContaining({ _id: first.body._id })));
    const approve = () => request(app.getHttpServer()).post(decisionPath).set('Cookie', adminCookie).send(decision).expect(201);
    const [approved, repeated] = await Promise.all([approve(), approve()]);
    expect(approved.body).toMatchObject({ status: 'approved' });
    expect(repeated.body.transactionId).toBe(approved.body.transactionId);
    await request(app.getHttpServer()).post(`/api/admin/withdrawals/${competing.body._id}/decision`).set('Cookie', adminCookie).send(decision).expect(409);
    await request(app.getHttpServer()).post(`/api/admin/withdrawals/${rejected.body._id}/decision`).set('Cookie', adminCookie).send({ decision: 'rejected', reason: 'Declined expenses' }).expect(201);
    await request(app.getHttpServer()).get(`/api/business/wallet/transactions/${approved.body.transactionId}/receipt`).set('Cookie', ownerCookie).expect(200)
      .expect(response => expect(response.body).toMatchObject({ type: TransactionType.BusinessWithdrawal, amount: 100, balanceAfter: business.balance - 100 }));
    expect(await wallets.reconcileAccount(business._id)).toMatchObject({ balance: business.balance - 100, reconciled: true });
    expect(await db.model(Transaction.name).countDocuments({ walletId: business._id, type: TransactionType.BusinessWithdrawal })).toBe(1);
  });
});
