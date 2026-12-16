import { NotFoundException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { NotificationType } from '../common/enums';
import { businessRejectionMessage, NotificationInbox } from './notifications.service';
import { Notification } from './schemas/notification.schema';

describe('NotificationInbox', () => {
  const recipientId = new Types.ObjectId();
  const id = new Types.ObjectId();

  it('scopes pagination and unread counts and hides historical rejection reasons', async () => {
    const query = {
      select: jest.fn().mockReturnThis(), sort: jest.fn().mockReturnThis(), skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(), lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([
        { _id: id, type: NotificationType.BusinessRejected, message: 'private', link: '//outside.test' },
        { _id: id, type: NotificationType.CampaignFunded, link: `/campaigns/${id.toHexString()}` },
        { _id: id, type: NotificationType.CampaignFunded, link: `/business/campaigns/${id.toHexString()}` },
      ]),
    };
    const model = {
      find: jest.fn().mockReturnValue(query), countDocuments: jest.fn().mockReturnValue({ exec: async () => 61 }),
    };
    const inbox = new NotificationInbox(model as unknown as Model<Notification>);
    const result = await inbox.list(recipientId, { unreadOnly: true, page: 3 });
    expect(model.find).toHaveBeenCalledWith({ recipientId, readAt: null });
    expect(model.countDocuments).toHaveBeenCalledWith({ recipientId, readAt: null });
    expect(query.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
    expect(query.skip).toHaveBeenCalledWith(40);
    expect(query.limit).toHaveBeenCalledWith(21);
    expect(result.items[0]).toMatchObject({ message: businessRejectionMessage, link: '/notifications', readAt: null });
    expect(result.unreadCount).toBe(61);
    expect(result.hasNext).toBe(false);
    expect(result.items[1].link).toBe('/investor/wallet');
    expect(result.items[2].link).toBe(`/business/campaigns/${id.toHexString()}`);
  });

  it('preserves timestamps for already-read notifications and returns 404 for unmatched owners', async () => {
    const model = {
      updateOne: jest.fn().mockReturnValue({ exec: async () => ({ matchedCount: 0 }) }),
      exists: jest.fn().mockResolvedValueOnce({ _id: id }).mockResolvedValueOnce(null),
      updateMany: jest.fn().mockReturnValue({ exec: async () => ({ matchedCount: 1 }) }),
    };
    const inbox = new NotificationInbox(model as unknown as Model<Notification>);
    await inbox.markRead(recipientId, id);
    await expect(inbox.markRead(recipientId, id)).rejects.toThrow(NotFoundException);
    expect(model.updateOne).toHaveBeenCalledWith({ _id: id, recipientId, readAt: null }, { $set: { readAt: expect.any(Date) } });
    expect(model.exists).toHaveBeenCalledWith({ _id: id, recipientId });
    await inbox.markAllRead(recipientId);
    expect(model.updateMany).toHaveBeenCalledWith({ recipientId, readAt: null }, { $set: { readAt: expect.any(Date) } });
  });
});
