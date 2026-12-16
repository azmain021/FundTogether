import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { FeatureModelsModule } from '../database/feature-models.module';
import { businessModels, campaignModels, onboardingModels } from '../database/model-definitions';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [AuthModule, FeatureModelsModule, MongooseModule.forFeature([...businessModels, ...campaignModels, ...onboardingModels])],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
