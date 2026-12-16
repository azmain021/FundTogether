import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { ClientSession } from 'mongoose';
import { NotificationWriter } from './notification-writer.service';
import type { NotificationsService } from './notifications-service.contract';
import { PendingNotification } from './schemas/notification-delivery.schema';

const retryInterval = 15_000;
const batchSize = 25;

@Injectable()
export class NotificationDelivery implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationDelivery.name);
  private timer?: NodeJS.Timeout;
  private pendingRetry?: Promise<void>;

  constructor(
    @InjectModel(PendingNotification.name) private readonly pending: Model<PendingNotification>,
    private readonly writer: NotificationWriter,
  ) {}

  onModuleInit() {
    const tick = () => {
      this.pendingRetry ??= this.retryPending().finally(() => { this.pendingRetry = undefined; });
    };
    this.timer = setInterval(tick, retryInterval);
    this.timer.unref();
  }

  async onModuleDestroy() {
    clearInterval(this.timer);
    await this.pendingRetry;
  }

  async enqueue(payload: Parameters<NotificationsService['notify']>[0], session: ClientSession) {
    const { recipientIds, ...fields } = payload;
    const unique = new Map(recipientIds.map(id => [id.toHexString(), id]));
    if (!unique.size) return [];
    const rows = await this.pending.insertMany(
      [...unique.values()].map(recipientId => ({ ...fields, recipientId })), { session },
    );
    return rows.map(row => row._id);
  }

  // The records become visible here only after the source transaction commits.
  async deliver(ids: readonly Types.ObjectId[]) {
    if (!ids.length) return;
    try {
      const rows = await this.pending.find({ _id: { $in: ids.slice(0, batchSize) }, deliveredAt: null }).lean().exec();
      for (const row of rows) await this.deliverOne(row);
    } catch {
      this.logger.warn('Notifications are pending retry');
    }
  }

  private async deliverOne(row: PendingNotification & { _id: Types.ObjectId }) {
    const { _id, recipientId, title, message, link, type, entityType, entityId } = row;
    const scope = { _id, deliveredAt: null };
    try {
      await this.writer.notify({ recipientIds: [recipientId], title, message, link, type, entityType, entityId }, _id);
      await this.pending.updateOne(scope, { $set: { deliveredAt: new Date() } }).exec();
    } catch {
      await this.pending.updateOne(scope, { $set: { nextAttemptAt: new Date(Date.now() + retryInterval) } }).exec();
      this.logger.warn(`Notification ${_id.toHexString()} is pending retry`);
    }
  }

  private async retryPending() {
    try {
      const rows = await this.pending.find({ deliveredAt: null, nextAttemptAt: { $lte: new Date() } })
        .sort({ nextAttemptAt: 1, _id: 1 }).limit(batchSize).lean().exec();
      for (const row of rows) await this.deliverOne(row);
    } catch {
      this.logger.warn('Could not process pending notifications');
    }
  }
}
