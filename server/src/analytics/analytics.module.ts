import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { BusinessesModule } from '../businesses/businesses.module';
import { FeatureModelsModule } from '../database/feature-models.module';
import { campaignModels } from '../database/model-definitions';
import { AiInsightsService } from './ai-insights.service';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsMetricsService } from './analytics-metrics.service';
import { AnalyticsService } from './analytics.service';

@Module({
  imports: [AuthModule, BusinessesModule, FeatureModelsModule, MongooseModule.forFeature(campaignModels)],
  controllers: [AnalyticsController],
  providers: [AnalyticsService, AnalyticsMetricsService, AiInsightsService],
})
export class AnalyticsModule {}
