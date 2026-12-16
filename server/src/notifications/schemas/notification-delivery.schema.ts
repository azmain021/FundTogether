import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { NotificationType } from '../../common/enums';

@Schema({ collection: 'notification_deliveries', versionKey: false })
export class PendingNotification {
  @Prop({ type: Types.ObjectId, required: true })
  recipientId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(NotificationType), required: true })
  type: NotificationType;

  @Prop({ required: true })
  title: string;

  @Prop({ required: true })
  message: string;

  @Prop({ required: true })
  link: string;

  @Prop({ required: true })
  entityType: string;

  @Prop({ type: Types.ObjectId, required: true })
  entityId: Types.ObjectId;

  @Prop({ type: Date, default: Date.now })
  nextAttemptAt: Date;

  @Prop({ type: Date, default: null })
  deliveredAt: Date | null;
}

export const PendingNotificationSchema = SchemaFactory.createForClass(PendingNotification);
PendingNotificationSchema.index({ deliveredAt: 1, nextAttemptAt: 1, _id: 1 }, {
  partialFilterExpression: { deliveredAt: null },
});
