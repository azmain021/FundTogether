import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { onboardingModels, userModels } from '../database/model-definitions';
import { FeatureModelsModule } from '../database/feature-models.module';
import { AuditWriter } from '../audit/audit-writer.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { AuthModule } from '../auth/auth.module';
import { BusinessesModule } from '../businesses/businesses.module';
import { OnboardingController } from './onboarding.controller';
import { OnboardingService } from './onboarding.service';
import { ProfileChangesController } from './profile-changes.controller';
import { ProfileChangesService } from './profile-changes.service';

import { StorageService } from './storage.service';

@Module({
  imports: [
    ConfigModule,
    AuthModule,
    BusinessesModule,
    FeatureModelsModule,
    NotificationsModule,
    MongooseModule.forFeature([...onboardingModels, ...userModels]),
  ],
  controllers: [OnboardingController, ProfileChangesController],
  providers: [OnboardingService, ProfileChangesService, StorageService, AuditWriter],
})
export class OnboardingModule {}
