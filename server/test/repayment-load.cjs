// Synthetic maximum-unit test. Only the fixture setup is bulk-inserted; settlement,
// deposit approval and repayments execute the actual application services.
require('reflect-metadata');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Types } = require('mongoose');
const { Test } = require('@nestjs/testing');
const { getConnectionToken } = require('@nestjs/mongoose');
const { AppModule } = require('../dist/app.module');
const { WalletsService } = require('../dist/wallets/wallets.service');
const { WalletAccountsService } = require('../dist/wallets/wallet-accounts.service');
const { WalletTransferService } = require('../dist/wallets/wallet-transfer.service');
const { CampaignLifecycleService } = require('../dist/campaigns/campaign-lifecycle.service');
const { RepaymentProcessingService } = require('../dist/repayments/repayment-processing.service');
const { BusinessDepositService } = require('../dist/wallets/business-deposit.service');
const { calculateRepayment } = require('../dist/repayments/repayment-calculator');
const { seedDatabase } = require('../dist/database/seed');

async function main() {
  const uri = process.env.MONGODB_URI;
  const database = process.env.MONGODB_DATABASE;
  if (!/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(uri ?? '') || !/^fundtogether_load_[a-z0-9]+$/.test(database ?? '')) throw Error('Dedicated local load database required');
  const count = Number(process.env.F24_LOAD_INVESTMENTS ?? 10000);
  assert(Number.isInteger(count) && count >= 100 && count % 2 === 0 && 100000 % count === 0);
  process.env.STARTER_CREDIT = '10000000';
  process.env.SEED_DEMO_PASSWORD = 'Synthetic-Load-Investor-2026';
  process.env.SEED_ADMIN_PASSWORD = 'Synthetic-Load-Admin-2026';
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  try {
    const db = module.get(getConnectionToken());
    assert.equal(db.name, database);
    assert((await db.db.admin().command({ hello: 1 })).setName);
    await Promise.all(Object.values(db.models).map(model => model.init()));
    assert.equal(await db.collection('repayment_schedules').countDocuments(), 0);
    await seedDatabase(db);
    const owner = await db.collection('users').findOne({ email: 'ft-demo-owner@example.test' });
    const admin = await db.collection('users').findOne({ email: 'ft-demo-admin@example.test' });
    const investors = await Promise.all([1, 2].map(n => db.collection('users').findOne({ email: `ft-demo-investor-${n}@example.test` })));
    const business = await db.collection('businesses').findOne({ ownerId: owner._id });
    const wallets = module.get(WalletsService);
    const accounts = module.get(WalletAccountsService);
    const lifecycle = module.get(CampaignLifecycleService);
    const processor = module.get(RepaymentProcessingService);
    const transfers = module.get(WalletTransferService);
    const depositService = module.get(BusinessDepositService);
    const investorWallets = await Promise.all(investors.map(user => wallets.getOrCreateWallet(user._id)));
    const agreement = { annualReturnRateBps: 1200, investmentDurationMonths: 3, repaymentFrequencyMonths: 3, principalRepaymentType: 'at_maturity' };
    const principal = 10000000;
    const units = 100000 / count;
    const cost = units * 100;
    const expected = calculateRepayment(cost, agreement);
    const now = new Date();
    const campaign = await db.model('Campaign').create({
      businessId: business._id, ownerId: owner._id, title: 'Synthetic maximum-unit repayment load test',
      description: 'Synthetic bulk purchase setup for local repayment load verification', purpose: 'Test', useOfFunds: 'Test',
      fundingTarget: principal, unitPrice: 100, totalUnits: 100000, remainingUnits: 100000, durationDays: 7,
      startsAt: now, endsAt: new Date(Date.now() + 7 * 86400000), status: 'active', financialModel: 'repayment',
      settlementStatus: 'escrow', repaymentAgreement: agreement, repaymentAgreementApprovedAt: now,
      businessSnapshot: { name: business.officialName, sector: business.sector, division: business.division, district: business.district },
    });
    const escrow = await accounts.getEscrowWallet(campaign._id);
    const balances = investorWallets.map(wallet => wallet.balance);
    let escrowBalance = 0;
    for (let start = 0; start < count; start += 500) {
      const investmentRows = [], scheduleRows = [], ledgerRows = [], transferRows = [];
      for (let i = start; i < Math.min(start + 500, count); i++) {
        const index = i % 2;
        const investmentId = new Types.ObjectId(), transferId = new Types.ObjectId();
        const investor = investors[index], wallet = investorWallets[index];
        const reference = `load:purchase:${investmentId.toHexString()}`;
        balances[index] -= cost; escrowBalance += cost;
        investmentRows.push({ _id: investmentId, investorId: investor._id, campaignId: campaign._id, units,
          unitPriceAtPurchase: 100, totalCost: cost, receiptNumber: `LOAD-${i}`, idempotencyKey: randomUUID(), status: 'confirmed',
          financialModel: 'repayment', repaymentAgreement: agreement, purchaseTransferId: transferId, createdAt: now, updatedAt: now });
        scheduleRows.push({ investmentId, investorId: investor._id, campaignId: campaign._id, businessId: business._id, agreement, ...expected, createdAt: now, updatedAt: now });
        transferRows.push({ _id: transferId, reference, sourceWalletId: wallet._id, destinationWalletId: escrow._id, amount: cost, investmentId, createdAt: now, updatedAt: now });
        ledgerRows.push({ walletId: wallet._id, userId: investor._id, type: 'investment_debit', amount: cost, balanceAfter: balances[index], reference, transferId, investmentId, createdAt: now, updatedAt: now },
          { walletId: escrow._id, type: 'transfer_credit', amount: cost, balanceAfter: escrowBalance, reference, transferId, investmentId, createdAt: now, updatedAt: now });
      }
      await db.transaction(async session => {
        await db.collection('investments').insertMany(investmentRows, { session });
        await db.collection('repayment_schedules').insertMany(scheduleRows, { session });
        await db.collection('transfers').insertMany(transferRows, { session });
        await db.collection('transactions').insertMany(ledgerRows, { session });
        for (let index = 0; index < 2; index++) await db.collection('wallets').updateOne({ _id: investorWallets[index]._id }, { $set: { balance: balances[index] } }, { session });
        await db.collection('wallets').updateOne({ _id: escrow._id }, { $set: { balance: escrowBalance } }, { session });
        await db.collection('campaigns').updateOne({ _id: campaign._id }, { $inc: { remainingUnits: -units * investmentRows.length }, $set: { firstInvestmentAt: now } }, { session });
      });
    }
    console.log('Bulk fixture ready:', count, 'investment records, 100000 units.');
    await db.transaction(session => lifecycle.markFundedIfSoldOut(campaign._id, session));
    const settled = await db.model('Campaign').findById(campaign._id).lean();
    assert.equal(settled.repaymentSchedule.investmentCount, count);
    const due = settled.repaymentSchedule.maturityAt;
    await processor.processCampaign(campaign._id, due);
    const overdue = await db.model('RepaymentPayment').findOne({ campaignId: campaign._id });
    assert(overdue.overdueAt && !overdue.fundedAt && overdue.postedCount === 0);
    const request = await depositService.request({ id: owner._id, role: 'business_owner' }, expected.totalReturn * count, 'Synthetic load income', randomUUID());
    await depositService.decide({ id: admin._id, role: 'admin' }, request._id, 'approved', 'Synthetic load funding approved');
    const transfer = transfers.transfer.bind(transfers);
    let credits = 0;
    transfers.transfer = async (input, session) => {
      const result = await transfer(input, session);
      if (input.reference.includes(':investment:') && ++credits === 21) throw Error('Synthetic interruption');
      return result;
    };
    await assert.rejects(processor.processCampaign(campaign._id, due), /Synthetic interruption/);
    transfers.transfer = transfer;
    const payment = await db.model('RepaymentPayment').findById(overdue._id);
    assert(payment.fundedAt && !payment.paidAt);
    assert.equal(payment.postedCount, 20);
    assert.equal((await db.model('Wallet').findById(payment.reserveWalletId)).balance, payment.amount - payment.postedAmount);
    assert.equal((await db.model('Wallet').findOne({ businessId: business._id })).balance, 0);
    const started = Date.now();
    for (;;) {
      await processor.processCampaign(campaign._id, due);
      const progress = await db.model('RepaymentPayment').findById(payment._id).lean();
      console.log('Posted', progress.postedCount, '/', count, 'elapsed seconds', Math.round((Date.now() - started) / 1000));
      if (progress.paidAt) break;
    }
    await processor.processCampaign(campaign._id, due);
    assert.equal(await db.collection('repayment_credits').countDocuments({ paymentId: payment._id }), count);
    assert.equal(await db.collection('investments').countDocuments({ campaignId: campaign._id, status: 'fully_repaid' }), count);
    assert.equal((await db.model('Wallet').findById(payment.reserveWalletId)).balance, 0);
    assert((await db.model('Campaign').findById(campaign._id)).repaymentsCompletedAt);
    for (const wallet of await db.model('Wallet').find()) assert((await wallets.reconcileAccount(wallet._id)).reconciled);
    const posted = await db.collection('repayment_credits').aggregate([{ $match: { paymentId: payment._id } }, { $group: { _id: null, amount: { $sum: '$amount' } } }]).next();
    assert.equal(posted.amount, expected.totalObligation * count);
    console.log('PASS maximum units:', 100000, 'investments:', count, 'repayment credits:', count, 'total credited:', posted.amount);
  } finally { await module.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
