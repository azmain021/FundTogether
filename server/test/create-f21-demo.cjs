// Synthetic browser fixtures with approved repayment terms. Normal purchases
// use the same agreement readiness and escrow checks as these fixtures.
require('reflect-metadata');
const { randomUUID } = require('node:crypto');
const { Test } = require('@nestjs/testing');
const { getConnectionToken } = require('@nestjs/mongoose');
const { AppModule } = require('../dist/app.module');
const { CampaignLifecycleService } = require('../dist/campaigns/campaign-lifecycle.service');
const { CampaignLifecycleDelivery } = require('../dist/campaigns/campaign-lifecycle-delivery.service');
const { Campaign } = require('../dist/campaigns/schemas/campaign.schema');
const { CampaignFinancialModel, CampaignSettlementStatus, CampaignStatus } = require('../dist/common/enums');
const { InvestmentsService } = require('../dist/investments/investments.service');

async function main() {
  const uri = process.env.MONGODB_URI;
  const database = process.env.MONGODB_DATABASE;
  if (!uri || !/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(uri) || !/^fundtogether_phase3_demo(?:_[a-z0-9]+)?$/.test(database ?? '')) {
    throw new Error('Use a local MongoDB URI and a database named fundtogether_phase3_demo or a fresh suffixed demo database.');
  }
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  try {
    const db = module.get(getConnectionToken());
    const hello = await db.db.admin().command({ hello: 1 });
    if (db.name !== database || !hello.setName) throw new Error('Expected the isolated demo replica-set database');
    await Promise.all(Object.values(db.models).map(model => model.init()));
    const campaigns = db.model(Campaign.name);
    if (await campaigns.exists({ financialModel: CampaignFinancialModel.Repayment })) {
      throw new Error('Repayment demo fixtures already exist. Use a fresh demo database for another demonstration.');
    }
    const owner = await db.collection('users').findOne({ email: 'ft-demo-owner@example.test' });
    const investorA = await db.collection('users').findOne({ email: 'ft-demo-investor-1@example.test' });
    const investorB = await db.collection('users').findOne({ email: 'ft-demo-investor-2@example.test' });
    const business = owner && await db.collection('businesses').findOne({ ownerId: owner._id, verificationStatus: 'approved' });
    if (!business || !investorA || !investorB) throw new Error('Run the local demo seed first');
    const investments = module.get(InvestmentsService);
    const lifecycle = module.get(CampaignLifecycleService);
    const create = async title => campaigns.create({
      businessId: business._id, ownerId: owner._id, title,
      description: 'Synthetic virtual funding campaign created for the isolated Phase 3 demonstration.',
      purpose: 'Demonstrate campaign escrow and refund processing', useOfFunds: 'Synthetic equipment',
      fundingTarget: 1000, unitPrice: 100, totalUnits: 10, remainingUnits: 10, durationDays: 7,
      startsAt: new Date(), endsAt: new Date(Date.now() + 7 * 86400000),
      status: CampaignStatus.Active, financialModel: CampaignFinancialModel.Repayment, settlementStatus: CampaignSettlementStatus.Escrow,
      repaymentAgreementApprovedAt: new Date(), repaymentAgreement: { annualReturnRateBps: 1200, investmentDurationMonths: 12, repaymentFrequencyMonths: 3, principalRepaymentType: 'at_maturity' },
      businessSnapshot: { name: business.officialName, sector: business.sector, division: business.division, district: business.district },
    });
    const purchase = (campaign, investor, units) => investments.purchase(investor._id, { campaignId: campaign._id.toHexString(), units, idempotencyKey: randomUUID() });
    const settled = await create('F21 demo - successfully settled');
    await purchase(settled, investorA, 3);
    await purchase(settled, investorB, 7);
    const expired = await create('F21 demo - expired and refunded');
    const refundedReceipt = await purchase(expired, investorA, 2);
    await purchase(expired, investorB, 3);
    await campaigns.updateOne({ _id: expired._id }, { $set: { endsAt: new Date(Date.now() - 1000) } });
    await lifecycle.reconcile();
    const active = await create('F21 demo - escrow awaiting cancellation');
    await purchase(active, investorA, 2);
    await purchase(active, investorB, 1);
    await module.get(CampaignLifecycleDelivery).deliverPending();
    console.log('Settled campaign:', `/campaigns/${settled._id.toHexString()}`);
    console.log('Refunded campaign:', `/campaigns/${expired._id.toHexString()}`);
    console.log('Refunded receipt:', `/investor/receipts/${refundedReceipt.receipt.investment._id.toHexString()}`);
    console.log('Admin cancellation:', `/admin/campaigns/${active._id.toHexString()}`);
    console.log('Repayment campaign public detail:', `/campaigns/${active._id.toHexString()}`);
  } finally {
    await module.close();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
