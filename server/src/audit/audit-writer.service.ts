import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model } from 'mongoose';
import type { AuditService } from './audit-service.contract';
import { auditReason, safeAuditChanges } from './audit-details';
import { AuditEvent } from './schemas/audit-event.schema';

@Injectable()
export class AuditWriter implements AuditService {
  constructor(@InjectModel(AuditEvent.name) private readonly events: Model<AuditEvent>) {}

  async record(event: Parameters<AuditService['record']>[0], session?: ClientSession): Promise<void> {
    const { actor, action, entityType, entityId, applicationId } = event;
    // Only the protected source review stores free-form notes and feedback.
    const changes = safeAuditChanges(event.changes);
    await this.events.create([{
      action, entityType, entityId, applicationId, changes, reason: auditReason(action, changes),
      actorRole: actor.role, actorId: 'id' in actor ? actor.id : undefined,
    }], { session });
  }
}
