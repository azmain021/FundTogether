import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, PipelineStage, Types } from 'mongoose';
import type { CurrentAccount } from '../auth/current-user.decorator';
import { BusinessesService } from '../businesses/businesses.service';
import { CampaignFinancialModel, CampaignSettlementStatus, CampaignStatus, InvestmentStatus, UserRole } from '../common/enums';
import { calculateRepayment, validRepaymentAgreement } from '../repayments/repayment-calculator';
import type { RepaymentAgreement } from '../repayments/repayment-calculator';
import { Investment } from '../investments/schemas/investment.schema';
import { acceptingInvestmentsFilter, campaignStatusAt, campaignStatusFilter } from './campaign-status';
import { CreateCampaignDto } from './dto/create-campaign.dto';
import { ListCampaignsDto } from './dto/list-campaigns.dto';
import { UpdateCampaignDto } from './dto/update-campaign.dto';
import { ListMarketplaceCampaignsDto } from './dto/list-marketplace-campaigns.dto';
import { Campaign, CampaignDocument } from './schemas/campaign.schema';

const MAX_TOTAL_UNITS = 100_000; // D-05
const EDITABLE_STATUSES = [CampaignStatus.Draft, CampaignStatus.Rejected];

@Injectable()
export class CampaignsService {
  constructor(
    @InjectModel(Campaign.name) private readonly campaignModel: Model<Campaign>,
    private readonly businessesService: BusinessesService,
    @InjectModel(Investment.name) private readonly investments: Model<Investment>,
  ) {}

  /** totalUnits = fundingTarget / unitPrice; the target must divide exactly (D-05). */
  static calculateTotalUnits(fundingTarget: number, unitPrice: number): number {
    if (fundingTarget % unitPrice !== 0) {
      throw new BadRequestException(['fundingTarget must be an exact multiple of unitPrice']);
    }
    const totalUnits = fundingTarget / unitPrice;
    if (totalUnits < 1 || totalUnits > MAX_TOTAL_UNITS) {
      throw new BadRequestException([`totalUnits must be between 1 and ${MAX_TOTAL_UNITS}`]);
    }
    return totalUnits;
  }

  static repaymentPreview(principal: number, agreement: RepaymentAgreement) {
    try {
      return calculateRepayment(principal, agreement);
    } catch (error) {
      if (error instanceof RangeError) throw new BadRequestException(error.message);
      throw error;
    }
  }

  async create(dto: CreateCampaignDto, user: CurrentAccount): Promise<CampaignDocument> {
    this.assertBusinessOwner(user);
    const business = await this.businessesService.assertApproved(new Types.ObjectId(dto.businessId), user);
    const totalUnits = CampaignsService.calculateTotalUnits(dto.fundingTarget, dto.unitPrice);
    if (dto.repaymentAgreement) CampaignsService.repaymentPreview(dto.fundingTarget, dto.repaymentAgreement);

    return this.campaignModel.create({
      title: dto.title,
      description: dto.description,
      purpose: dto.purpose,
      useOfFunds: dto.useOfFunds,
      fundingTarget: dto.fundingTarget,
      unitPrice: dto.unitPrice,
      durationDays: dto.durationDays,
      businessId: business._id,
      ownerId: business.ownerId,
      totalUnits,
      remainingUnits: totalUnits,
      status: CampaignStatus.Draft,
      ...(dto.repaymentAgreement ? { financialModel: CampaignFinancialModel.Repayment, repaymentAgreement: dto.repaymentAgreement } : {}),
    });
  }

  async findMine(ownerId: string, query: ListCampaignsDto) {
    const owner = new Types.ObjectId(ownerId);
    const business = await this.businessesService.findMine(ownerId);
    // Older campaigns may lack ownerId. Their active business still identifies the owner.
    const ownership = business
      ? { $or: [{ ownerId: owner }, { ownerId: null, businessId: business._id }] }
      : { ownerId: owner };
    const now = new Date();
    const campaigns = await this.campaignModel.find({
      $and: [ownership, ...(query.status ? [campaignStatusFilter(query.status, now)] : [])],
      deletedAt: null,
      ...(query.businessId ? { businessId: new Types.ObjectId(query.businessId) } : {}),
    }).sort({ createdAt: -1, _id: -1 }).lean().exec();
    return campaigns.map(campaign => Object.assign(campaign, { status: campaignStatusAt(campaign, now) }));
  }

  async listPublished(query: ListMarketplaceCampaignsDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 12;

    if (
      query.minTarget !== undefined &&
      query.maxTarget !== undefined &&
      query.minTarget > query.maxTarget
    ) {
      throw new BadRequestException('minTarget cannot be greater than maxTarget');
    }

    const now = new Date();
    const active = acceptingInvestmentsFilter(now);
    const funded = campaignStatusFilter(CampaignStatus.Funded, now);
    const match: Record<string, unknown> = {
      $and: [query.status === CampaignStatus.Active ? active : query.status === CampaignStatus.Funded ? funded : { $or: [active, funded] }],
      deletedAt: null,
    };

const search = query.q?.trim();
if (search) {
  const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const partialMatch = new RegExp(escapedSearch, "i");

  match.$or = [
    { title: partialMatch },
    { description: partialMatch },
    { "businessSnapshot.name": partialMatch },
  ];
}

    if (query.sector) {
      match['businessSnapshot.sector'] = query.sector;
    }

    if (query.division?.trim()) {
      match['businessSnapshot.division'] = query.division.trim();
    }

    if (query.district?.trim()) {
      match['businessSnapshot.district'] = query.district.trim();
    }

    if (query.minTarget !== undefined || query.maxTarget !== undefined) {
      match.fundingTarget = {
        ...(query.minTarget !== undefined ? { $gte: query.minTarget } : {}),
        ...(query.maxTarget !== undefined ? { $lte: query.maxTarget } : {}),
      };
    }

    const sort: Record<string, 1 | -1> =
      query.sort === 'ending_soon'
        ? { endsAt: 1, _id: -1 }
        : query.sort === 'least_remaining'
          ? { remainingUnits: 1, _id: -1 }
          : query.sort === 'most_funded'
            ? { fundingProgress: -1, _id: -1 }
            : { startsAt: -1, _id: -1 };

    const pipeline: PipelineStage[] = [
      { $match: match as never },
      ...(query.sort === 'most_funded'
        ? [{
            $set: {
              fundingProgress: {
                $cond: [
                  { $gt: ['$totalUnits', 0] },
                  {
                    $divide: [
                      { $subtract: ['$totalUnits', '$remainingUnits'] },
                      '$totalUnits',
                    ],
                  },
                  0,
                ],
              },
            },
          }] as PipelineStage[]
        : []),
      { $sort: sort },
      {
        $facet: {
          metadata: [{ $count: 'total' }],
          items: [
            { $skip: (page - 1) * limit },
            { $limit: limit },
            {
              $project: {
                title: 1,
                fundingTarget: 1,
                unitPrice: 1,
                totalUnits: 1,
                remainingUnits: 1,
                status: { $cond: [{ $and: [{ $eq: ['$remainingUnits', 0] }, { $ne: [{ $ifNull: ['$financialModel', CampaignFinancialModel.Legacy] }, CampaignFinancialModel.Repayment] }] }, CampaignStatus.Funded, '$status'] },
                financialModel: 1, settlementStatus: 1, repaymentAgreement: 1,
                startsAt: 1,
                endsAt: 1,
                'businessSnapshot.name': 1,
                'businessSnapshot.sector': 1,
                'businessSnapshot.division': 1,
                'businessSnapshot.district': 1,
              },
            },
          ],
        },
      },
    ];

    const [result] = await this.campaignModel.aggregate<{
      metadata: Array<{ total: number }>;
      items: unknown[];
    }>(pipeline).exec();

    return {
      items: result?.items ?? [],
      page,
      total: result?.metadata[0]?.total ?? 0,
    };
  }

  async findPublished(id: Types.ObjectId) {
    const [campaign] = await this.campaignModel.aggregate<Record<string, any>>([
      {
        $match: {
          _id: id,
          deletedAt: null,
          $or: [
            { status: { $in: [CampaignStatus.Active, CampaignStatus.Funded] } },
            {
              status: { $in: [CampaignStatus.Expired, CampaignStatus.Cancelled, CampaignStatus.Closed] },
              $or: [{ startsAt: { $type: 'date' } }, { endsAt: { $type: 'date' } }],
            },
          ],
        },
      },
      {
        $lookup: {
          from: 'businesses',
          localField: 'businessId',
          foreignField: '_id',
          pipeline: [{
            $project: {
              officialName: 1, businessType: 1, sector: 1, size: 1,
              establishedYear: 1, operatingHistory: 1, division: 1,
              district: 1, address: 1, description: 1, website: 1,
              verifiedAt: 1,
            },
          }],
          as: 'businessProfile',
        },
      },
      { $unwind: { path: '$businessProfile', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'documents',
          let: { businessId: '$businessId' },
          pipeline: [
            { $match: { $expr: { $and: [
              { $eq: ['$businessId', '$$businessId'] },
              { $eq: ['$isCurrent', true] },
              { $eq: ['$status', 'accepted'] },
              { $eq: ['$deletedAt', null] },
            ] } } },
            { $group: { _id: '$type' } },
            { $project: { _id: 0, type: '$_id' } },
          ],
          as: 'verifiedDocuments',
        },
      },
      {
        $lookup: {
          from: 'investments',
          let: { campaignId: '$_id' },
          pipeline: [
            { $match: { $expr: { $and: [
              { $eq: ['$campaignId', '$$campaignId'] },
              { $in: ['$status', [InvestmentStatus.Confirmed, InvestmentStatus.Refunded, InvestmentStatus.FullyRepaid]] },
            ] } } },
            { $group: {
              _id: null,
              investorIds: { $addToSet: '$investorId' },
            } },
            { $project: { _id: 0, uniqueInvestorCount: { $size: '$investorIds' } } },
          ],
          as: 'investmentStats',
        },
      },
      {
        $project: {
          title: 1, description: 1, purpose: 1, useOfFunds: 1,
          fundingTarget: 1, unitPrice: 1, totalUnits: 1, remainingUnits: 1,
          status: 1, startsAt: 1, endsAt: 1, businessSnapshot: 1,
          financialModel: 1, settlementStatus: 1, settledAmount: 1, settledAt: 1, refundedAmount: 1, refundCompletedAt: 1,
          repaymentAgreement: 1, repaymentAgreementApprovedAt: 1, repaymentSchedule: 1,
          repaymentPaidInstallments: 1, nextRepaymentAt: 1, repaymentsCompletedAt: 1,
          businessProfile: 1,
          verifiedDocumentTypes: '$verifiedDocuments.type',
          uniqueInvestorCount: { $ifNull: [{ $arrayElemAt: ['$investmentStats.uniqueInvestorCount', 0] }, 0] },
        },
      },
    ]).exec();
    if (!campaign) throw new NotFoundException('Campaign not found');
    const now = new Date();
    const status = campaignStatusAt(
      campaign as Pick<Campaign, 'remainingUnits' | 'endsAt' | 'status'>,
      now,
    );
    const purchasedUnits = Math.max(0, campaign.totalUnits - campaign.remainingUnits);
    const daysLeft = campaign.endsAt
      ? Math.max(0, Math.ceil((new Date(campaign.endsAt).getTime() - now.getTime()) / 86_400_000))
      : 0;
    return {
      ...campaign,
      status,
      acceptingInvestments: status === CampaignStatus.Active && campaign.remainingUnits > 0 && !!campaign.endsAt && campaign.endsAt > now &&
        (campaign.financialModel !== CampaignFinancialModel.Repayment || (
          campaign.settlementStatus === CampaignSettlementStatus.Escrow && !!campaign.repaymentAgreementApprovedAt && validRepaymentAgreement(campaign.repaymentAgreement))),
      verification: {
        verifiedAt: campaign.businessProfile?.verifiedAt ?? null,
        verifiedDocumentTypes: campaign.verifiedDocumentTypes ?? [],
      },
      fundingStats: {
        purchasedUnits,
        remainingUnits: campaign.remainingUnits,
        percentFunded: campaign.totalUnits > 0 ? Math.round((purchasedUnits / campaign.totalUnits) * 100) : 0,
        uniqueInvestorCount: campaign.uniqueInvestorCount ?? 0,
        daysLeft,
      },
    };
  }

  async findForUser(id: Types.ObjectId, user: CurrentAccount, session?: ClientSession): Promise<CampaignDocument> {
    const query = this.campaignModel.findOne({ _id: id, deletedAt: null });
    if (session) query.session(session);
    const campaign = await query.exec();
    if (!campaign) {
      throw new NotFoundException('Campaign not found');
    }
    if (user.role === UserRole.Admin) return campaign;
    if (user.role !== UserRole.BusinessOwner) throw new ForbiddenException('Your account cannot access this campaign');
    if (!campaign.ownerId) {
      await this.businessesService.findForUser(campaign.businessId, user, session);
    } else if (campaign.ownerId.toString() !== user.id) {
      throw new ForbiddenException('You cannot access another owner’s campaign');
    }
    return campaign;
  }

  async update(id: Types.ObjectId, dto: UpdateCampaignDto, user: CurrentAccount): Promise<CampaignDocument> {
    this.assertBusinessOwner(user);
    const campaign = await this.findForUser(id, user);
    if (campaign.status === CampaignStatus.Active) return this.updatePublished(campaign, dto, user);
    if (!EDITABLE_STATUSES.includes(campaign.status)) {
      throw new ConflictException(`A campaign cannot be edited while it is ${campaign.status}`);
    }
    if (campaign.firstInvestmentAt || campaign.remainingUnits !== campaign.totalUnits) throw new ConflictException('Campaign terms are locked after investment');
    if (dto.repaymentAgreement !== undefined && campaign.financialModel !== CampaignFinancialModel.Repayment) {
      throw new ConflictException('Legacy campaigns retain their original financial model');
    }
    if (campaign.financialModel === CampaignFinancialModel.Repayment) {
      const agreement = dto.repaymentAgreement ?? campaign.repaymentAgreement;
      if (!agreement) throw new BadRequestException('A repayment agreement is required');
      CampaignsService.repaymentPreview(dto.fundingTarget ?? campaign.fundingTarget, agreement);
    }
    await this.businessesService.assertApproved(campaign.businessId, user);

    const fields = {
      title: dto.title,
      description: dto.description,
      purpose: dto.purpose,
      useOfFunds: dto.useOfFunds,
      fundingTarget: dto.fundingTarget,
      unitPrice: dto.unitPrice,
      durationDays: dto.durationDays,
      ...(dto.repaymentAgreement !== undefined ? { repaymentAgreement: dto.repaymentAgreement } : {}),
    };
    if (Object.values(fields).every(value => value === undefined)) {
      throw new BadRequestException('Provide at least one field to update');
    }
    const totalUnits = CampaignsService.calculateTotalUnits(
      dto.fundingTarget ?? campaign.fundingTarget,
      dto.unitPrice ?? campaign.unitPrice,
    );
    const updated = await this.campaignModel.findOneAndUpdate(
      {
        ...this.draftWriteFilter(campaign),
        fundingTarget: campaign.fundingTarget,
        unitPrice: campaign.unitPrice,
      },
      { $set: {
        ...fields,
        ownerId: new Types.ObjectId(user.id),
        totalUnits,
        remainingUnits: totalUnits,
        // A rejected campaign becomes a draft when the owner edits it (F8).
        status: CampaignStatus.Draft,
      } },
      { returnDocument: 'after', runValidators: true },
    ).exec();
    if (!updated) throw new ConflictException('The campaign changed. Reload it and try again.');
    return updated;
  }

  private async updatePublished(campaign: CampaignDocument, dto: UpdateCampaignDto, user: CurrentAccount) {
    if (dto.fundingTarget !== undefined || dto.unitPrice !== undefined || dto.durationDays !== undefined || dto.repaymentAgreement !== undefined) {
      throw new ConflictException('Funding terms are locked after approval.');
    }
    const now = new Date();
    const { title, description, purpose, useOfFunds } = dto;
    const fields = { title, description, purpose, useOfFunds };
    if (Object.values(fields).every(value => value === undefined)) {
      throw new BadRequestException('Provide at least one field to update');
    }
    if (!campaign.endsAt || campaign.endsAt <= now || campaign.firstInvestmentAt || campaign.remainingUnits !== campaign.totalUnits ||
        await this.investments.exists({ campaignId: campaign._id, status: InvestmentStatus.Confirmed }).exec()) {
      throw new ConflictException('Campaign details can only be edited before the first investment and the deadline.');
    }
    await this.businessesService.assertApproved(campaign.businessId, user);
    const updated = await this.campaignModel.findOneAndUpdate({
      ...this.draftWriteFilter(campaign), firstInvestmentAt: null, endsAt: { $gt: new Date() }, remainingUnits: campaign.totalUnits,
    }, { $set: fields }, { returnDocument: 'after', runValidators: true }).exec();
    if (!updated) throw new ConflictException('The campaign changed. Reload it and try again.');
    return updated;
  }

  async remove(id: Types.ObjectId, user: CurrentAccount): Promise<void> {
    this.assertBusinessOwner(user);
    const campaign = await this.findForUser(id, user);
    if (!EDITABLE_STATUSES.includes(campaign.status)) {
      throw new ConflictException('Only draft or rejected campaigns can be archived');
    }
    // Archive the campaign record and keep any review history linked to it.
    const result = await this.campaignModel.updateOne(
      this.draftWriteFilter(campaign),
      { $set: { deletedAt: new Date() } },
    ).exec();
    if (!result.matchedCount) throw new ConflictException('The campaign changed. Reload it and try again.');
  }

  private draftWriteFilter(campaign: CampaignDocument) {
    return {
      _id: campaign._id,
      ownerId: campaign.ownerId ?? null,
      businessId: campaign.businessId,
      deletedAt: null,
      status: campaign.status,
      updatedAt: campaign.updatedAt ?? null,
    };
  }

  private assertBusinessOwner(user: CurrentAccount) {
    if (user.role !== UserRole.BusinessOwner) {
      throw new ForbiddenException('A business owner account is required');
    }
  }
}
