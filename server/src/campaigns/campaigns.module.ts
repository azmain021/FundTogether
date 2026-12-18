import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { businessModels, campaignModels } from '../database/model-definitions';
import { FeatureModelsModule } from '../database/feature-models.module';
import { AuditWriter } from '../audit/audit-writer.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { AuthModule } from '../auth/auth.module';
import { BusinessesModule } from '../businesses/businesses.module';
import { CampaignsController } from './campaigns.controller';
import { CampaignsService } from './campaigns.service';
import { CampaignLifecycleService } from './campaign-lifecycle.service';
import { CampaignLifecycleDelivery } from './campaign-lifecycle-delivery.service';
import { CampaignReviewService } from './campaign-review.service';
import { CampaignReviewDelivery } from './campaign-review-delivery.service';
import { AdminCampaignsController } from './admin-campaigns.controller';
import { MarketplaceCampaignsController } from './marketplace-campaigns.controller';
import { WalletsModule } from '../wallets/wallets.module';
import { CampaignSettlementService } from './campaign-settlement.service';
import { RepaymentScheduleService } from '../repayments/repayment-schedule.service';
import { RepaymentProcessingService } from '../repayments/repayment-processing.service';
import { RepaymentsController } from '../repayments/repayments.controller';

@Module({
  imports: [
    AuthModule,
    MongooseModule.forFeature([...campaignModels, ...businessModels]),
    BusinessesModule,
    FeatureModelsModule,
    NotificationsModule,
    WalletsModule,
  ],
  controllers: [CampaignsController, AdminCampaignsController, MarketplaceCampaignsController, RepaymentsController],
  providers: [CampaignsService, CampaignLifecycleService, CampaignLifecycleDelivery, CampaignReviewService, CampaignReviewDelivery, CampaignSettlementService, RepaymentScheduleService, RepaymentProcessingService, AuditWriter],
  exports: [CampaignLifecycleService, CampaignLifecycleDelivery, RepaymentScheduleService],
})
export class CampaignsModule {}
