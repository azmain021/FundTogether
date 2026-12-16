import { ConflictException, Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { AuditWriter } from '../audit/audit-writer.service';
import type { CurrentAccount } from '../auth/current-user.decorator';
import { Business } from '../businesses/schemas/business.schema';
import { AuditAction, CampaignStatus, InvestmentStatus, NotificationType } from '../common/enums';
import { Investment } from '../investments/schemas/investment.schema';
import { NotificationDelivery } from '../notifications/notification-delivery.service';
import { CampaignsService } from './campaigns.service';
import { Campaign } from './schemas/campaign.schema';

@Injectable()
export class CampaignLifecycleService {
  constructor(
    @InjectModel(Campaign.name) private readonly campaigns: Model<Campaign>,
    @InjectModel(Business.name) private readonly businesses: Model<Business>,
    @InjectModel(Investment.name) private readonly investments: Model<Investment>,
    private readonly audit: AuditWriter,
    private readonly notifications: NotificationDelivery,
    @InjectConnection() private readonly connection: Connection,
    private readonly campaignService: CampaignsService,
  ) {}

  async reserveUnits(id: Types.ObjectId, units: number, now: Date, session: ClientSession) {
    const active = { _id: id, status: CampaignStatus.Active, endsAt: { $gt: now }, deletedAt: null };
    const campaign = await this.campaigns.findOneAndUpdate(
      { ...active, remainingUnits: { $gte: units } },
      { $inc: { remainingUnits: -units } },
      { returnDocument: 'after', session },
    ).exec();
    if (campaign) return campaign;

    const current = await this.campaigns.findOne({ _id: id, deletedAt: null }).session(session).exec();
    if (current?.status === CampaignStatus.Funded ||
        (current?.status === CampaignStatus.Active && current.endsAt && current.endsAt > now)) {
      throw new ConflictException({ code: 'UNITS_UNAVAILABLE', message: 'The requested units are no longer available.' });
    }
    throw new ConflictException({ code: 'CAMPAIGN_NOT_ACTIVE', message: 'This campaign is no longer accepting investments.' });
  }

  async markFundedIfSoldOut(id: Types.ObjectId, session: ClientSession) {
    const campaign = await this.campaigns.findOneAndUpdate(
      { _id: id, status: CampaignStatus.Active, remainingUnits: 0, deletedAt: null },
      { $set: { status: CampaignStatus.Funded } },
      { session },
    ).exec();
    if (!campaign) return [];
    await this.recordTransition(id, campaign.status, CampaignStatus.Funded, { role: 'system' }, session);
    return this.enqueueOutcome(campaign, NotificationType.CampaignFunded, session);
  }

  async markExpired(id: Types.ObjectId, now: Date, session: ClientSession) {
    const campaign = await this.campaigns.findOneAndUpdate(
      { _id: id, status: CampaignStatus.Active, endsAt: { $lte: now }, remainingUnits: { $gt: 0 }, deletedAt: null },
      { $set: { status: CampaignStatus.Expired } },
      { session },
    ).exec();
    if (!campaign) return [];
    await this.recordTransition(id, campaign.status, CampaignStatus.Expired, { role: 'system' }, session);
    return this.enqueueOutcome(campaign, NotificationType.CampaignExpired, session);
  }

  async close(id: Types.ObjectId, user: CurrentAccount) {
    return this.connection.transaction(async session => {
      const previous = await this.campaignService.findForUser(id, user, session);
      if (previous.status !== CampaignStatus.Funded && previous.status !== CampaignStatus.Expired) {
        throw new ConflictException('Only funded or expired campaigns can be closed');
      }
      const updated = await this.campaigns.findOneAndUpdate(
        { _id: id, status: previous.status, deletedAt: null }, { $set: { status: CampaignStatus.Closed } },
        { returnDocument: 'after', session },
      ).exec();
      if (!updated) throw new ConflictException('The campaign changed. Refresh and try again');
      await this.recordTransition(id, previous.status, CampaignStatus.Closed,
        { id: new Types.ObjectId(user.id), role: user.role }, session);
      return updated;
    });
  }

  private recordTransition(
    entityId: Types.ObjectId, before: CampaignStatus, after: CampaignStatus,
    actor: Parameters<AuditWriter['record']>[0]['actor'], session: ClientSession,
  ) {
    return this.audit.record({ actor, action: AuditAction.CampaignStatusChanged, entityType: 'campaign', entityId,
      changes: { status: { before, after } },
    }, session);
  }

  private async enqueueOutcome(
    campaign: Campaign & { _id: Types.ObjectId },
    type: NotificationType.CampaignFunded | NotificationType.CampaignExpired,
    session: ClientSession,
  ) {
    const campaignId = campaign._id;
    const ownerId = campaign.ownerId ?? (await this.businesses.findById(campaign.businessId)
      .select('ownerId').session(session).lean().exec())?.ownerId;
    const investors = await this.investments.distinct('investorId', { campaignId, status: InvestmentStatus.Confirmed })
      .session(session).exec();
    const funded = type === NotificationType.CampaignFunded;
    const outcome = {
      type,
      title: funded ? 'Campaign fully funded' : 'Campaign expired',
      message: funded ? `All virtual units in ${campaign.title} were purchased.` : `${campaign.title} reached its deadline before selling all virtual units.`,
      entityType: 'campaign',
      entityId: campaignId,
    };
    const ownerNotifications = ownerId ? await this.notifications.enqueue({
      ...outcome,
      recipientIds: [ownerId],
      link: `/business/campaigns/${campaignId.toHexString()}`,
    }, session) : [];
    const investorNotifications = await this.notifications.enqueue({
      ...outcome,
      recipientIds: investors.filter(investor => !investor.equals(ownerId)),
      link: '/investor/wallet',
    }, session);
    return [...ownerNotifications, ...investorNotifications];
  }
}
