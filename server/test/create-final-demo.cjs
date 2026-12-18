// Local demonstration fixtures. All purchases, settlements, refunds, deposits
// and repayment credits use the real service paths. Only fixture dates are backdated.
require('reflect-metadata');
const { randomUUID } = require('node:crypto');
const { Test } = require('@nestjs/testing');
const { getConnectionToken } = require('@nestjs/mongoose');
const { AppModule } = require('../dist/app.module');
const { InvestmentsService } = require('../dist/investments/investments.service');
const { CampaignLifecycleService } = require('../dist/campaigns/campaign-lifecycle.service');
const { RepaymentProcessingService } = require('../dist/repayments/repayment-processing.service');
const { BusinessDepositService } = require('../dist/wallets/business-deposit.service');
const { repaymentDueDate } = require('../dist/repayments/repayment-calculator');

async function main() {
  const uri = process.env.MONGODB_URI, database = process.env.MONGODB_DATABASE;
  if (!/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(uri ?? '') || !/^fundtogether_final_demo(?:_[a-z0-9]+)?$/.test(database ?? '')) throw Error('Use a dedicated local final demo database.');
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  try {
    const db = module.get(getConnectionToken());
    if (db.name !== database || !(await db.db.admin().command({ hello: 1 })).setName) throw Error('Expected isolated replica set');
    await Promise.all(Object.values(db.models).map(model => model.init()));
    const campaigns = db.model('Campaign');
    if (await campaigns.exists({ financialModel: 'repayment' })) throw Error('Use a fresh final demo database.');
    const users = db.collection('users');
    const owner = await users.findOne({ email: 'ft-demo-owner@example.test' });
    const admin = await users.findOne({ email: 'ft-demo-admin@example.test' });
    const a = await users.findOne({ email: 'ft-demo-investor-1@example.test' });
    const b = await users.findOne({ email: 'ft-demo-investor-2@example.test' });
    const business = owner && await db.collection('businesses').findOne({ ownerId: owner._id, verificationStatus: 'approved' });
    if (!business || !a || !b || !admin) throw Error('Run the local seed first.');
    const investments = module.get(InvestmentsService), lifecycle = module.get(CampaignLifecycleService);
    const processor = module.get(RepaymentProcessingService), deposits = module.get(BusinessDepositService);
    const create = async (title, target, rate = 1200, duration = 12, frequency = 3, fullyFunded = true) => {
      const totalUnits = target / 100;
      const campaign = await campaigns.create({
        businessId: business._id, ownerId: owner._id, title, description: 'Synthetic local virtual funding and repayment demonstration.',
        purpose: 'Simulated business funding', useOfFunds: 'Synthetic equipment', fundingTarget: target, unitPrice: 100,
        totalUnits, remainingUnits: totalUnits, durationDays: 7, startsAt: new Date(), endsAt: new Date(Date.now() + 7 * 86400000),
        status: 'active', financialModel: 'repayment', settlementStatus: 'escrow',
        repaymentAgreementApprovedAt: new Date(), repaymentAgreement: { annualReturnRateBps: rate, investmentDurationMonths: duration, repaymentFrequencyMonths: frequency, principalRepaymentType: 'at_maturity' },
        businessSnapshot: { name: business.officialName, sector: business.sector, division: business.division, district: business.district },
      });
      const first = Math.floor(totalUnits * 0.3);
      const receipt = await investments.purchase(a._id, { campaignId: campaign._id.toHexString(), units: first, idempotencyKey: randomUUID() });
      if (fullyFunded) await investments.purchase(b._id, { campaignId: campaign._id.toHexString(), units: totalUnits - first, idempotencyKey: randomUUID() });
      return { id: campaign._id, receiptId: receipt.receipt.investment._id };
    };
    const mature = await create('Final demo – fully matured and repaid', 1000);
    const overdue = await create('Final demo – overdue principal', 10000, 3000, 36, 12);
    const upcoming = await create('Final demo – upcoming repayments', 1000);
    const due = await create('Final demo – due installment', 1000);
    const active = await create('Final demo – active escrow fundraising', 1000, 1200, 12, 3, false);
    const expired = await create('Final demo – expired and refunded', 1000, 1200, 12, 3, false);
    await campaigns.updateOne({ _id: expired.id }, { $set: { endsAt: new Date(Date.now() - 1000) } });
    await lifecycle.reconcile();
    const approved = await deposits.request({ id: owner._id, role: 'business_owner' }, 120, 'Simulated external income for maturity', randomUUID());
    await deposits.decide({ id: admin._id, role: 'admin' }, approved._id, 'approved', 'Approved synthetic income for demonstration');
    await deposits.request({ id: owner._id, role: 'business_owner' }, 13000, 'Simulated income to cover overdue principal', randomUUID());
    const backdate = async (id, months) => {
      const campaign = await campaigns.findById(id).lean();
      const settledAt = new Date(); settledAt.setUTCDate(1); settledAt.setUTCMonth(settledAt.getUTCMonth() - months);
      const schedule = campaign.repaymentSchedule;
      const installments = schedule.installments.map(row => ({ ...row, dueDate: repaymentDueDate(settledAt, row.monthsAfterSettlement) }));
      await campaigns.collection.updateOne({ _id: id }, { $set: { settledAt, nextRepaymentAt: installments[0].dueDate,
        repaymentSchedule: { ...schedule, installments, maturityAt: installments.at(-1).dueDate } } });
    };
    await backdate(mature.id, 13); await backdate(overdue.id, 37); await backdate(due.id, 4);
    await processor.processCampaign(mature.id); await processor.processCampaign(overdue.id); await processor.deliverNotifications();
    for (const [label, record] of Object.entries({ mature, overdue, upcoming, due, active, expired })) {
      console.log(label, 'campaign:', `/business/campaigns/${record.id.toHexString()}`, 'receipt:', `/investor/receipts/${record.receiptId.toHexString()}`);
    }
  } finally { await module.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
