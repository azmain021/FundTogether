import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditWriter } from '../audit/audit-writer.service';
import { AuthModule } from '../auth/auth.module';
import { CampaignsModule } from '../campaigns/campaigns.module';
import { FeatureModelsModule } from '../database/feature-models.module';
import { businessModels, campaignModels } from '../database/model-definitions';
import { NotificationsModule } from '../notifications/notifications.module';
import { WalletsModule } from '../wallets/wallets.module';
import { InvestmentDelivery } from './investment-delivery.service';
import { InvestmentsController, PortfolioController } from './investments.controller';
import { InvestmentsService } from './investments.service';

@Module({
  imports: [
    AuthModule, CampaignsModule, FeatureModelsModule, WalletsModule, NotificationsModule,
    MongooseModule.forFeature([...businessModels, ...campaignModels]),
  ],
  controllers: [InvestmentsController, PortfolioController],
  providers: [InvestmentsService, InvestmentDelivery, AuditWriter],
})
export class InvestmentsModule {}
