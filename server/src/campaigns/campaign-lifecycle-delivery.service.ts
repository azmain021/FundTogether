import { createHash } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Model, Types } from 'mongoose';
import type { QueryFilter } from 'mongoose';
import { Business } from '../businesses/schemas/business.schema';
import { CampaignStatus, NotificationType } from '../common/enums';
import { Investment } from '../investments/schemas/investment.schema';
import { NotificationWriter } from '../notifications/notification-writer.service';
import { CampaignLifecycleNotification } from './schemas/campaign-lifecycle-notification.schema';
import { Campaign } from './schemas/campaign.schema';

const messages = {
  [CampaignStatus.Funded]: { type: NotificationType.CampaignFunded, title: 'Campaign funded', outcome: 'reached its virtual funding target' },
  [CampaignStatus.Expired]: { type: NotificationType.CampaignExpired, title: 'Campaign expired', outcome: 'reached its funding deadline' },
  [CampaignStatus.Cancelled]: { type: NotificationType.CampaignCancelled, title: 'Campaign cancelled', outcome: 'was cancelled by an administrator' },
  [CampaignStatus.Closed]: { type: NotificationType.CampaignClosed, title: 'Campaign closed', outcome: 'was closed' },
};

@Injectable()
export class CampaignLifecycleDelivery {
  private readonly logger = new Logger(CampaignLifecycleDelivery.name);

  constructor(
    @InjectModel(CampaignLifecycleNotification.name) private readonly outbox: Model<CampaignLifecycleNotification>,
    @InjectModel(Campaign.name) private readonly campaigns: Model<Campaign>,
    @InjectModel(Business.name) private readonly businesses: Model<Business>,
    @InjectModel(Investment.name) private readonly investments: Model<Investment>,
    private readonly notifications: NotificationWriter,
  ) {}

  @Cron(CronExpression.EVERY_30_SECONDS, { name: 'campaign-lifecycle-notifications', waitForCompletion: true })
  async deliverPending() {
    await this.deliver({});
  }

  async deliverFunded(campaignId: Types.ObjectId): Promise<void> {
    try {
      await this.deliver({ campaignId, status: CampaignStatus.Funded });
    } catch (error) {
      this.logger.warn(`Funded notification for ${campaignId.toHexString()} is pending retry`, error);
    }
  }

  private async deliver(filter: QueryFilter<CampaignLifecycleNotification>) {
    const pending = await this.outbox.find(filter).sort({ updatedAt: 1, _id: 1 }).limit(25).lean().exec();
    for (const event of pending) {
      try {
        const campaign = await this.campaigns.findById(event.campaignId).select('title ownerId businessId').lean().exec();
        if (!campaign) throw new Error('Campaign missing');
        const ownerId = campaign.ownerId ?? (await this.businesses.findById(campaign.businessId).select('ownerId').lean().exec())?.ownerId;
        const recipients = await this.investments.distinct('investorId', {
          campaignId: event.campaignId,
        }).exec();
        if (ownerId && !recipients.some(recipient => recipient.equals(ownerId))) recipients.push(ownerId);
        const { title, type, outcome } = messages[event.status];
        const campaignId = event.campaignId.toHexString();
        const investorLink = event.status === CampaignStatus.Closed ? `/campaigns/${campaignId}` : '/investor/wallet';
        for (const recipient of recipients) {
          const notificationId = new Types.ObjectId(createHash('sha256')
            .update(event._id.toHexString()).update(recipient.toHexString()).digest().subarray(0, 12));
          await this.notifications.notify({
            recipientIds: [recipient], title, type, message: `${campaign.title} ${outcome}.`,
            link: ownerId?.equals(recipient) ? `/business/campaigns/${campaignId}` : investorLink,
            entityType: 'campaign', entityId: event.campaignId,
          }, notificationId);
        }
        await this.outbox.deleteOne({ _id: event._id }).exec();
      } catch (error) {
        this.logger.warn(`Campaign lifecycle notification ${event._id.toHexString()} is pending retry`, error);
        await this.outbox.updateOne({ _id: event._id }, { $currentDate: { updatedAt: true } }, { timestamps: false }).exec();
      }
    }
  }
}
