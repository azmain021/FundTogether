import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model } from 'mongoose';
import { CampaignStatus } from '../common/enums';
import { NotificationDelivery } from '../notifications/notification-delivery.service';
import { CampaignLifecycleService } from './campaign-lifecycle.service';
import { Campaign } from './schemas/campaign.schema';

@Injectable()
export class CampaignExpiration implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CampaignExpiration.name);
  private timer?: NodeJS.Timeout;
  private activeSweep?: Promise<void>;

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Campaign.name) private readonly campaigns: Model<Campaign>,
    private readonly lifecycle: CampaignLifecycleService,
    private readonly notifications: NotificationDelivery,
  ) {}

  onModuleInit() {
    const tick = () => {
      this.activeSweep ??= this.expireDue().catch(() => {
        this.logger.warn('Could not check for expired campaigns');
      }).finally(() => { this.activeSweep = undefined; });
    };
    this.timer = setInterval(tick, 5 * 60_000);
    this.timer.unref();
    tick();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.activeSweep;
  }

  async expireDue(now = new Date()) {
    const due = await this.campaigns.find({
      status: CampaignStatus.Active, endsAt: { $lte: now }, remainingUnits: { $gt: 0 }, deletedAt: null,
    }).select('_id').sort({ endsAt: 1 }).limit(100).lean().exec();
    for (const { _id } of due) {
      try {
        const ids = await this.connection.transaction(session => this.lifecycle.markExpired(_id, now, session));
        await this.notifications.deliver(ids);
      } catch {
        this.logger.warn(`Campaign ${_id.toHexString()} expiration is pending retry`);
      }
    }
  }
}
