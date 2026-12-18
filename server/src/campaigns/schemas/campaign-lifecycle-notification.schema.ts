import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { CampaignStatus } from '../../common/enums';
import { Campaign } from './campaign.schema';

export type CampaignOutcome = CampaignStatus.Funded | CampaignStatus.Expired | CampaignStatus.Cancelled | CampaignStatus.Closed;

@Schema({ collection: 'campaign_lifecycle_notifications', timestamps: true, versionKey: false })
export class CampaignLifecycleNotification {
  @Prop({ type: Types.ObjectId, ref: Campaign.name, required: true })
  campaignId: Types.ObjectId;

  @Prop({ type: String, enum: [CampaignStatus.Funded, CampaignStatus.Expired, CampaignStatus.Cancelled, CampaignStatus.Closed], required: true })
  status: CampaignOutcome;
}

export const CampaignLifecycleNotificationSchema = SchemaFactory.createForClass(CampaignLifecycleNotification);
CampaignLifecycleNotificationSchema.index({ updatedAt: 1, _id: 1 });
