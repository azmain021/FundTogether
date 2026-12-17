import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Schema({ _id: false })
export class ProfileReplacement {
  @Prop({ type: Types.ObjectId, required: true })
  replacesId: Types.ObjectId;

  @Prop({ required: true })
  storageKey: string;

  @Prop({ required: true })
  originalName: string;

  @Prop({ required: true })
  mimeType: string;

  @Prop({ required: true })
  sizeBytes: number;
}

@Schema()
export class ProfileChange {
  _id: Types.ObjectId;

  @Prop({ required: true, enum: ['pending', 'approved', 'rejected'] })
  status: 'pending' | 'approved' | 'rejected';

  @Prop({ required: true })
  requestedAt: Date;

  @Prop({ type: String })
  division?: string;

  @Prop({ type: String })
  district?: string;

  @Prop({ type: String })
  address?: string;

  @Prop({ type: String })
  contactPhone?: string;

  @Prop({ type: SchemaFactory.createForClass(ProfileReplacement) })
  replacement?: ProfileReplacement;

  @Prop({ type: String })
  reason?: string;

  @Prop({ type: Types.ObjectId })
  decidedBy?: Types.ObjectId;

  @Prop({ type: Date })
  decidedAt?: Date;
}

export const ProfileChangeSchema = SchemaFactory.createForClass(ProfileChange);
