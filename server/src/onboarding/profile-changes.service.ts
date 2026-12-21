import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import type { CurrentAccount } from '../auth/current-user.decorator';
import { BusinessesService, PROFILE_REVIEW_FIELDS } from '../businesses/businesses.service';
import { Business } from '../businesses/schemas/business.schema';
import type { ProfileChange, ProfileReplacement } from '../businesses/schemas/profile-change.schema';
import { DocumentStatus, ReviewDecision, VerificationStatus } from '../common/enums';
import type { UploadedDocument } from './document-types';
import { DecideApplicationDto } from './dto/decide-application.dto';
import { RequestProfileChangeDto } from './dto/request-profile-change.dto';
import { VerificationDocument } from './schemas/onboarding.schema';
import { documentFileName, StorageService } from './storage.service';

function contactValues(profile: Partial<Pick<Business, (typeof PROFILE_REVIEW_FIELDS)[number]>>) {
  return Object.fromEntries(PROFILE_REVIEW_FIELDS
    .filter(field => profile[field] !== undefined)
    .map(field => [field, profile[field]]));
}

function requestView(change: ProfileChange) {
  const replacement = change.replacement;
  return {
    id: change._id.toString(),
    status: change.status,
    requestedAt: change.requestedAt,
    decidedAt: change.decidedAt,
    reason: change.reason,
    proposed: contactValues(change),
    replacement: replacement ? { replacesId: replacement.replacesId.toString(), originalName: replacement.originalName } : undefined,
  };
}

// Profile
@Injectable()
export class ProfileChangesService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Business.name) private readonly businesses: Model<Business>,
    @InjectModel(VerificationDocument.name) private readonly documents: Model<VerificationDocument>,
    private readonly businessService: BusinessesService,
    private readonly storage: StorageService,
  ) {}

  async latest(id: Types.ObjectId, owner: CurrentAccount) {
    await this.businessService.findForUser(id, owner);
    const business = await this.businesses.findById(id).select('+profileChange').exec();
    return business?.profileChange ? requestView(business.profileChange) : null;
  }

  // Request
  async request(id: Types.ObjectId, dto: RequestProfileChangeDto, file: UploadedDocument | undefined, owner: CurrentAccount) {
    const business = await this.businessService.assertApproved(id, owner);
    if (Boolean(file) !== Boolean(dto.replacesId)) {
      throw new BadRequestException('Choose both the current document and its replacement file');
    }
    const proposed = Object.fromEntries(PROFILE_REVIEW_FIELDS
      .filter(field => dto[field] !== undefined && dto[field] !== business[field])
      .map(field => [field, dto[field]]));
    if (!file && !Object.keys(proposed).length) {
      throw new BadRequestException('Enter a new address or phone number, or choose a replacement document');
    }

    let replacement: ProfileReplacement | undefined;
    if (file && dto.replacesId) {
      const replacesId = new Types.ObjectId(dto.replacesId);
      const stored = await this.storage.save(file);
      replacement = {
        ...stored, replacesId, sizeBytes: file.buffer.length,
        originalName: documentFileName(file.originalname, stored.mimeType),
      };
    }

    const change = { _id: new Types.ObjectId(), status: 'pending', requestedAt: new Date(), ...proposed, replacement } as const;
    try {
      return await this.connection.transaction(async session => {
        const updated = await this.businesses.findOneAndUpdate({
          _id: id, ownerId: business.ownerId, deletedAt: null, verificationStatus: VerificationStatus.Approved,
          'profileChange.status': { $ne: 'pending' },
          ...contactValues(business),
        }, {
          $set: { profileChange: change },
        }, { session, returnDocument: 'after', runValidators: true }).select('+profileChange').exec();
        if (!updated?.profileChange) {
          throw new ConflictException('A request is already pending or your profile changed. Refresh and try again.');
        }
        if (replacement && !await this.documents.exists({
          _id: replacement.replacesId, businessId: id, isCurrent: true, deletedAt: null,
        }).session(session).exec()) {
          throw new NotFoundException('Current verification document not found');
        }
        const view = requestView(updated.profileChange);
        if (!dto.profileUpdates || !Object.keys(dto.profileUpdates).length) return view;
        const savedBusiness = await this.businessService.update(id, dto.profileUpdates, owner, session);
        return { ...view, business: savedBusiness };
      });
    } catch (error) {
      if (replacement) await this.storage.remove(replacement.storageKey).catch(() => undefined);
      throw error;
    }
  }

  // Queue
  async queue() {
    const businesses = await this.businesses.find({
      verificationStatus: VerificationStatus.Approved, deletedAt: null, 'profileChange.status': 'pending',
    }).select('officialName division district address contactPhone profileChange').sort({ 'profileChange.requestedAt': 1 }).exec();
    return businesses.flatMap(business => business.profileChange ? [{
      businessId: business._id.toString(),
      businessName: business.officialName,
      current: contactValues(business),
      ...requestView(business.profileChange),
    }] : []);
  }

  // Download
  async download(id: Types.ObjectId, changeId: Types.ObjectId) {
    const business = await this.businesses.findOne({
      _id: id, deletedAt: null, 'profileChange._id': changeId, 'profileChange.status': 'pending',
    }).select('+profileChange').exec();
    const replacement = business?.profileChange?.replacement;
    if (!replacement) throw new NotFoundException('Pending replacement document not found');
    return { mimeType: replacement.mimeType, originalName: replacement.originalName, stream: await this.storage.stream(replacement.storageKey) };
  }

  // Approval
  async decide(id: Types.ObjectId, changeId: Types.ObjectId, dto: DecideApplicationDto, admin: CurrentAccount) {
    const approved = dto.decision === ReviewDecision.Approved;
    const reason = dto.reason?.trim();
    if (!approved && !reason) throw new BadRequestException('Explain why this request was declined');

    const rejectedFile = await this.connection.transaction(async session => {
      const filter = {
        _id: id, deletedAt: null, verificationStatus: VerificationStatus.Approved,
        'profileChange._id': changeId, 'profileChange.status': 'pending',
      } as const;
      const business = await this.businesses.findOne(filter).select('+profileChange').session(session).exec();
      if (!business?.profileChange) throw new ConflictException('This profile change is no longer pending');
      const change = business.profileChange;
      const replacement = change.replacement;
      if (approved && replacement) {
        const previous = await this.documents.findOneAndUpdate({
          _id: replacement.replacesId, businessId: id, isCurrent: true, deletedAt: null,
        }, { $set: { status: DocumentStatus.Superseded, isCurrent: false } }, { session }).exec();
        if (!previous) throw new ConflictException('The document to replace is no longer current');
        await this.documents.create([{
          businessId: id, ownerId: business.ownerId, type: previous.type, slot: previous.slot,
          storageKey: replacement.storageKey, originalName: replacement.originalName,
          mimeType: replacement.mimeType, sizeBytes: replacement.sizeBytes,
          replacesDocumentId: previous._id, status: DocumentStatus.Accepted,
        }], { session });
      }
      const result = await this.businesses.updateOne(filter, {
        $set: {
          ...(approved ? contactValues(change) : {}),
          'profileChange.status': dto.decision,
          'profileChange.decidedAt': new Date(),
          'profileChange.decidedBy': new Types.ObjectId(admin.id),
          'profileChange.reason': reason || null,
        },
        $inc: { onboardingVersion: 1 },
      }, { session, runValidators: true }).exec();
      if (result.matchedCount !== 1) throw new ConflictException('This profile change is no longer pending');
      return approved ? undefined : replacement?.storageKey;
    });
    if (rejectedFile) await this.storage.remove(rejectedFile).catch(() => undefined);
  }
}
