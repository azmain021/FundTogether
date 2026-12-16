import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { NotificationType } from '../common/enums';
import type { ListNotificationsDto } from './dto/list-notifications.dto';
import { Notification } from './schemas/notification.schema';

const pageSize = 20;
export const businessRejectionMessage = 'Review the administrator’s decision on your application status page.';

function inboxLink(type: NotificationType, link: string) {
  // Funded notifications sent before the wallet link was adopted can outlive the public campaign page.
  if (type === NotificationType.CampaignFunded && /^\/campaigns\/[0-9a-f]{24}$/i.test(link)) return '/investor/wallet';
  return /^\/(?![/\\])[^\\\s]*$/.test(link) ? link : '/notifications';
}

@Injectable()
export class NotificationInbox {
  constructor(@InjectModel(Notification.name) private readonly notifications: Model<Notification>) {}

  async list(recipientId: Types.ObjectId, query: ListNotificationsDto) {
    const unread = { recipientId, readAt: null };
    const [rows, unreadCount] = await Promise.all([
      this.notifications.find(query.unreadOnly ? unread : { recipientId })
        .select('_id type title message link entityType entityId readAt createdAt')
        .sort({ createdAt: -1, _id: -1 }).skip(((query.page ?? 1) - 1) * pageSize)
        .limit(pageSize + 1).lean().exec(),
      this.notifications.countDocuments(unread).exec(),
    ]);
    const items = rows.slice(0, pageSize).map(row => ({
      _id: row._id,
      type: row.type,
      title: row.title,
      entityType: row.entityType,
      entityId: row.entityId,
      createdAt: row.createdAt,
      // Older business rejections embedded the free-form administrator reason.
      message: row.type === NotificationType.BusinessRejected ? businessRejectionMessage : row.message,
      link: inboxLink(row.type, row.link),
      readAt: row.readAt ?? null,
    }));
    return { items, unreadCount, hasNext: rows.length > pageSize };
  }

  async markRead(recipientId: Types.ObjectId, id: Types.ObjectId): Promise<void> {
    const scope = { _id: id, recipientId };
    const result = await this.notifications.updateOne({ ...scope, readAt: null }, { $set: { readAt: new Date() } }).exec();
    if (!result.matchedCount && !await this.notifications.exists(scope)) {
      throw new NotFoundException('Notification not found');
    }
  }

  async markAllRead(recipientId: Types.ObjectId): Promise<void> {
    await this.notifications.updateMany({ recipientId, readAt: null }, { $set: { readAt: new Date() } }).exec();
  }
}
