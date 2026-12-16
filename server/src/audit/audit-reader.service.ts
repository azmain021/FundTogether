import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, type QueryFilter } from 'mongoose';
import { auditEntityTypes, auditReason, safeAuditChanges } from './audit-details';
import type { AuditQueryDto } from './dto/audit-query.dto';
import { AuditEvent } from './schemas/audit-event.schema';

const pageSize = 20;

@Injectable()
export class AuditReader {
  constructor(@InjectModel(AuditEvent.name) private readonly events: Model<AuditEvent>) {}

  list(query: AuditQueryDto) {
    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to.length === 10 ? `${query.to}T23:59:59.999Z` : query.to) : undefined;
    if ((from && !Number.isFinite(from.getTime())) || (to && !Number.isFinite(to.getTime())) || (from && to && from > to)) {
      throw new BadRequestException('Provide a valid date range with from on or before to');
    }
    const filter: QueryFilter<AuditEvent> = {};
    if (query.actorId) filter.actorId = new Types.ObjectId(query.actorId);
    if (query.action) filter.action = query.action;
    if (query.entityType) filter.entityType = query.entityType;
    if (query.entityId) filter.entityId = new Types.ObjectId(query.entityId);
    if (from || to) filter.createdAt = { ...(from && { $gte: from }), ...(to && { $lte: to }) };
    return this.page(filter, query.page);
  }

  timeline(entityType: string, entityId: Types.ObjectId, page?: number) {
    if (!auditEntityTypes.some(type => type === entityType)) throw new BadRequestException('Invalid audit entity type');
    const target = { entityType, entityId };
    const filter = entityType === 'business_application' ? { $or: [target, { applicationId: entityId }] } : target;
    return this.page(filter, page);
  }

  private async page(filter: QueryFilter<AuditEvent>, page = 1) {
    const rows = await this.events.find(filter)
      .select('_id actorId actorRole action entityType entityId applicationId changes createdAt')
      .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * pageSize).limit(pageSize + 1).lean().exec();
    const items = rows.slice(0, pageSize).map(row => {
      const changes = safeAuditChanges(row.changes);
      return {
        _id: row._id, actorId: row.actorId, actorRole: row.actorRole, action: row.action,
        entityType: auditEntityTypes.some(type => type === row.entityType) ? row.entityType : 'unknown',
        entityId: row.entityId, applicationId: row.applicationId, createdAt: row.createdAt, reason: auditReason(row.action, changes), changes,
      };
    });
    return { items, page, pageSize, hasNext: rows.length > pageSize };
  }
}
