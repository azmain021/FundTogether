// Synthetic local-only demonstration. Production repayment dates and deposit rules are unchanged.
require('reflect-metadata');
const { randomUUID } = require('node:crypto');
const { Test } = require('@nestjs/testing');
const { getConnectionToken } = require('@nestjs/mongoose');
const { AppModule } = require('../dist/app.module');
const { Campaign } = require('../dist/campaigns/schemas/campaign.schema');
const { InvestmentsService } = require('../dist/investments/investments.service');
const { RepaymentProcessingService } = require('../dist/repayments/repayment-processing.service');
const { repaymentDueDate } = require('../dist/repayments/repayment-calculator');

async function main() {
  const uri = process.env.MONGODB_URI;
  const database = process.env.MONGODB_DATABASE;
  if (!uri || !/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(uri) || !/^fundtogether_phase5_demo(?:_[a-z0-9]+)?$/.test(database ?? '')) {
    throw new Error('Use a local replica set and a dedicated fundtogether_phase5_demo database.');
  }
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  try {
    const db = module.get(getConnectionToken());
    if (db.name !== database || !(await db.db.admin().command({ hello: 1 })).setName) throw new Error('Expected isolated replica set');
    await Promise.all(Object.values(db.models).map(model => model.init()));
    const campaigns = db.model(Campaign.name);
    if (await campaigns.exists({ financialModel: 'repayment' })) throw new Error('Use a fresh demo database.');
    const users = db.collection('users');
    const owner = await users.findOne({ email: 'ft-demo-owner@example.test' });
    const a = await users.findOne({ email: 'ft-demo-investor-1@example.test' });
    const b = await users.findOne({ email: 'ft-demo-investor-2@example.test' });
    const business = owner && await db.collection('businesses').findOne({ ownerId: owner._id, verificationStatus: 'approved' });
    if (!business || !a || !b) throw new Error('Run the local seed first.');
    const investments = module.get(InvestmentsService);
    const processor = module.get(RepaymentProcessingService);
    const create = async (title, fundingTarget, rate, duration, frequency) => {
      const totalUnits = fundingTarget / 100;
      const campaign = await campaigns.create({
        businessId: business._id, ownerId: owner._id, title,
        description: 'Synthetic isolated Phase 5 repayment demonstration.',
        purpose: 'Repayment demonstration', useOfFunds: 'Synthetic equipment',
        fundingTarget, unitPrice: 100, totalUnits, remainingUnits: totalUnits, durationDays: 7,
        startsAt: new Date(), endsAt: new Date(Date.now() + 7 * 86400000),
        status: 'active', financialModel: 'repayment', settlementStatus: 'escrow',
        repaymentAgreementApprovedAt: new Date(), repaymentAgreement: {
          annualReturnRateBps: rate, investmentDurationMonths: duration, repaymentFrequencyMonths: frequency, principalRepaymentType: 'at_maturity',
        },
        businessSnapshot: { name: business.officialName, sector: business.sector, division: business.division, district: business.district },
      });
      const first = Math.floor(totalUnits * 0.3);
      const receipt = await investments.purchase(a._id, { campaignId: campaign._id.toHexString(), units: first, idempotencyKey: randomUUID() });
      await investments.purchase(b._id, { campaignId: campaign._id.toHexString(), units: totalUnits - first, idempotencyKey: randomUUID() });
      return { id: campaign._id, receiptId: receipt.receipt.investment._id };
    };
    const mature = await create('F24 demo - matured and paid', 1000, 1200, 12, 3);
    const overdue = await create('F24 demo - overdue principal', 10000, 3000, 36, 12);
    const due = await create('F24 demo - due this month', 1000, 1200, 12, 3);
    // Income is explicitly identified in the ledger and created only by this guarded fixture.
    await db.transaction(async session => {
      const wallet = await db.model('Wallet').findOneAndUpdate({ businessId: business._id },
        { $inc: { balance: 120 } }, { session, returnDocument: 'after' });
      await db.collection('transactions').insertOne({ walletId: wallet._id, type: 'fixture_income', amount: 120,
        balanceAfter: wallet.balance, reference: 'fixture:f24:demo-income', createdAt: new Date(), updatedAt: new Date() }, { session });
    });
    const backdate = async (id, months) => {
      const campaign = await campaigns.findById(id).lean();
      const settledAt = new Date();
      settledAt.setUTCDate(1);
      settledAt.setUTCMonth(settledAt.getUTCMonth() - months);
      const schedule = campaign.repaymentSchedule;
      const installments = schedule.installments.map(row => ({ ...row, dueDate: repaymentDueDate(settledAt, row.monthsAfterSettlement) }));
      await campaigns.collection.updateOne({ _id: id }, { $set: { settledAt, nextRepaymentAt: installments[0].dueDate,
        repaymentSchedule: { ...schedule, installments, maturityAt: installments.at(-1).dueDate } } });
    };
    await backdate(mature.id, 13);
    await backdate(overdue.id, 37);
    await processor.processCampaign(mature.id);
    await processor.processCampaign(overdue.id);
    await backdate(due.id, 4);
    await processor.deliverNotifications();
    for (const [label, record] of Object.entries({ mature, overdue, due })) {
      console.log(label, 'campaign:', `/business/campaigns/${record.id.toHexString()}`, 'receipt:', `/investor/receipts/${record.receiptId.toHexString()}`);
    }
  } finally { await module.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
