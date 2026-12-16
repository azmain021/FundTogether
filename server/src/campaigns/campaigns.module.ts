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
import { CampaignExpiration } from './campaign-expiration.service';
import { CampaignReviewService } from './campaign-review.service';
import { CampaignReviewDelivery } from './campaign-review-delivery.service';
import { AdminCampaignsController } from './admin-campaigns.controller';
import { MarketplaceCampaignsController } from './marketplace-campaigns.controller';

@Module({
  imports: [
    AuthModule,
    MongooseModule.forFeature([...campaignModels, ...businessModels]),
    BusinessesModule,
    FeatureModelsModule,
    NotificationsModule,
  ],
  controllers: [CampaignsController, AdminCampaignsController, MarketplaceCampaignsController],
  providers: [CampaignsService, CampaignLifecycleService, CampaignExpiration, CampaignReviewService, CampaignReviewDelivery, AuditWriter],
  exports: [CampaignLifecycleService],
})
export class CampaignsModule {}
