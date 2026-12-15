import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { onboardingModels, userModels } from '../database/model-definitions';
import { FeatureModelsModule } from '../database/feature-models.module';
import { AuditWriter } from '../audit/audit-writer.service';
import { NotificationWriter } from '../notifications/notification-writer.service';
import { AuthModule } from '../auth/auth.module';
import { BusinessesModule } from '../businesses/businesses.module';
import { OnboardingController } from './onboarding.controller';
import { OnboardingService } from './onboarding.service';

import { StorageService } from './storage.service';

@Module({
  imports: [
    ConfigModule,
    AuthModule,
    BusinessesModule,
    FeatureModelsModule,
    MongooseModule.forFeature([...onboardingModels, ...userModels]),
  ],
  controllers: [OnboardingController],
  providers: [OnboardingService, StorageService, AuditWriter, NotificationWriter],
})
export class OnboardingModule {}
