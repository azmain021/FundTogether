import { BadRequestException } from '@nestjs/common';
import { Model, Types, type ClientSession } from 'mongoose';
import { AuditAction, UserRole } from '../common/enums';
import { AuditReader } from './audit-reader.service';
import { AuditWriter } from './audit-writer.service';
import { AuditEvent } from './schemas/audit-event.schema';

describe('Audit trail services', () => {
  const actorId = new Types.ObjectId();
  const entityId = new Types.ObjectId();

  it('writes only approved values and uses the caller’s transaction session', async () => {
    const model = { create: jest.fn().mockResolvedValue([]) };
    const writer = new AuditWriter(model as unknown as Model<AuditEvent>);
    const session = {} as ClientSession;
    await writer.record({
      actor: { id: actorId, role: UserRole.Admin }, entityId, entityType: 'document', action: AuditAction.DocumentReviewed,
      reason: 'private note with credentials', changes: {
        status: { before: 'uploaded', after: 'rejected' }, version: { before: 2, after: 2 },
        password: { after: 'secret' }, businessVerificationStatus: { after: 'private identity number' },
      },
    }, session);
    expect(model.create).toHaveBeenCalledWith([expect.objectContaining({
      actorId, actorRole: UserRole.Admin, entityId, action: AuditAction.DocumentReviewed,
      reason: expect.stringContaining('document decision'), changes: { status: { before: 'uploaded', after: 'rejected' } },
    })], { session });
  });

  it('builds exact filters, uses inclusive dates, and redacts legacy records', async () => {
    const row = { _id: new Types.ObjectId(), actorId, entityId, entityType: 'document', action: AuditAction.DocumentReviewed,
      createdAt: new Date(), reason: 'legacy secret', changes: { identityNumber: { after: '123' }, status: { before: 'uploaded', after: 'rejected' } },
    };
    const query = { select: jest.fn().mockReturnThis(), sort: jest.fn().mockReturnThis(), skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(), lean: jest.fn().mockReturnThis(), exec: jest.fn().mockResolvedValue(Array(21).fill(row)),
    };
    const model = { find: jest.fn().mockReturnValue(query) };
    const reader = new AuditReader(model as unknown as Model<AuditEvent>);
    const results = await reader.list({ actorId: actorId.toHexString(), entityId: entityId.toHexString(), entityType: 'document',
      action: AuditAction.DocumentReviewed, from: '2026-01-02', to: '2026-01-02', page: 2 });
    expect(model.find).toHaveBeenCalledWith({ actorId, entityId, entityType: 'document', action: AuditAction.DocumentReviewed,
      createdAt: { $gte: new Date('2026-01-02T00:00:00.000Z'), $lte: new Date('2026-01-02T23:59:59.999Z') } });
    expect(query.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
    expect(query.skip).toHaveBeenCalledWith(20);
    expect(results).toMatchObject({ page: 2, hasNext: true });
    expect(results.items).toHaveLength(20);
    expect(results.items[0].changes).toEqual({ status: { before: 'uploaded', after: 'rejected' } });
    expect(results.items[0].reason).not.toContain('legacy secret');
    expect(() => reader.list({ from: '2026-01-03', to: '2026-01-02' })).toThrow(BadRequestException);
    expect(() => reader.timeline('unknown', entityId)).toThrow(BadRequestException);
    await reader.timeline('business_application', entityId);
    expect(model.find).toHaveBeenLastCalledWith({ $or: [{ entityType: 'business_application', entityId }, { applicationId: entityId }] });
  });
});
