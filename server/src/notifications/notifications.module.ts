import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FeatureModelsModule } from '../database/feature-models.module';
import { NotificationDelivery } from './notification-delivery.service';
import { NotificationWriter } from './notification-writer.service';
import { NotificationsController } from './notifications.controller';
import { NotificationInbox } from './notifications.service';

@Module({
  imports: [AuthModule, FeatureModelsModule],
  controllers: [NotificationsController],
  providers: [NotificationInbox, NotificationWriter, NotificationDelivery],
  exports: [NotificationWriter, NotificationDelivery],
})
export class NotificationsModule {}
