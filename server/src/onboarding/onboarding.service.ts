import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, Model, Types } from 'mongoose';
import { AuditWriter } from '../audit/audit-writer.service';
import type { AuthenticatedRequest } from '../auth/session.guard';
import { BusinessesService } from '../businesses/businesses.service';
import { Business, BusinessDocument } from '../businesses/schemas/business.schema';
import {
  ApplicationStatus, AuditAction, DocumentReviewDecision, DocumentStatus, NotificationType,
  ReviewDecision, UserRole, VerificationStatus,
} from '../common/enums';
import { User } from '../users/schemas/user.schema';
import { NotificationDelivery } from '../notifications/notification-delivery.service';
import { businessRejectionMessage } from '../notifications/notifications.service';
import { ApplicationQueueDto } from './dto/application-queue.dto';
import { DecideApplicationDto } from './dto/decide-application.dto';
import { ReviewDocumentDto } from './dto/review-document.dto';
import { DocumentType, EDITABLE_BUSINESS_STATUSES, REQUIRED_DOCUMENT_TYPES, UploadedDocument } from './document-types';
import { UploadDocumentDto } from './dto/upload-document.dto';
import { DocumentReview } from './schemas/document-review.schema';
import { BusinessApplication, VerificationDocument, VerificationDocumentRecord } from './schemas/onboarding.schema';
import { documentFileName, StorageService, validateDocument } from './storage.service';

type Actor = AuthenticatedRequest['user'];

export function documentMetadata(document: VerificationDocumentRecord) {
  return {
    _id: document._id.toString(), businessId: document.businessId.toString(),
    type: document.type, originalName: document.originalName, mimeType: document.mimeType,
    sizeBytes: document.sizeBytes, status: document.status, isCurrent: document.isCurrent,
    replacesDocumentId: document.replacesDocumentId?.toString(),
    reviewNote: document.reviewNote, createdAt: document.createdAt,
  };
}

// # Application eligibility check
export function calculateEligibility(business: Business, documents: VerificationDocument[]) {
  const requiredFields: (keyof Business)[] = [
    'officialName', 'businessType', 'sector', 'size', 'establishedYear',
    'employeeCount', 'division', 'district', 'address', 'description', 'businessEmail', 'contactPhone',
  ];
  const missingFields = requiredFields.filter(field => business[field] === undefined || business[field] === null || String(business[field]).trim() === '');
  const current = documents.filter(document => document.isCurrent && !document.deletedAt);
  const missingDocuments = REQUIRED_DOCUMENT_TYPES.filter(type => !current.some(document => document.type === type));
  const rejectedDocuments = current.filter(document => ['rejected', 'replacement_requested'].includes(document.status)).map(document => document.type);
  return { eligible: missingFields.length === 0 && missingDocuments.length === 0 && rejectedDocuments.length === 0, missingFields, missingDocuments, rejectedDocuments };
}

@Injectable()
export class OnboardingService {
  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Business.name) private readonly businesses: Model<Business>,
    @InjectModel(VerificationDocument.name) private readonly documents: Model<VerificationDocument>,
    @InjectModel(BusinessApplication.name) private readonly applications: Model<BusinessApplication>,
    @InjectModel(DocumentReview.name) private readonly reviews: Model<DocumentReview>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly businessService: BusinessesService,
    private readonly storage: StorageService,
    private readonly audit: AuditWriter,
    private readonly notifications: NotificationDelivery,
  ) {}

  async list(businessId: Types.ObjectId, actor: Actor) {
    await this.businessService.findForUser(businessId, actor);
    const records = await this.documents.find({ businessId, deletedAt: null }).sort({ createdAt: -1 }).exec();
    return records.map(documentMetadata);
  }

  // # Document upload and replacement
  async upload(businessId: Types.ObjectId, dto: UploadDocumentDto, file: UploadedDocument, actor: Actor) {
    const business = await this.businessService.findForUser(businessId, actor);
    this.assertEditable(business);
    validateDocument(file);
    const stored = await this.storage.save(file);
    try {
      return await this.connection.transaction(async session => {
        await this.lockBusiness(businessId, actor, session);
        const current = await this.documents.find({ businessId, type: dto.type, isCurrent: true, deletedAt: null }).session(session).exec();
        let previous = dto.replacesDocumentId ? current.find(item => item._id.toString() === dto.replacesDocumentId) : undefined;
        if (dto.replacesDocumentId && !previous) throw new NotFoundException('The document to replace was not found');
        if (dto.type !== DocumentType.OtherSupporting) previous ??= current[0];
        if (dto.type === DocumentType.OtherSupporting && !previous && current.length >= 3) {
          throw new ConflictException('At most three additional supporting documents are allowed');
        }
        const slot = previous?.slot ?? [0, 1, 2].find(value => !current.some(item => item.slot === value)) ?? 0;
        if (previous) {
          previous.status = 'superseded';
          previous.isCurrent = false;
          await previous.save({ session });
        }
        const [created] = await this.documents.create([{
          businessId, ownerId: new Types.ObjectId(actor.id), type: dto.type,
          ...stored,
          originalName: documentFileName(file.originalname, stored.mimeType),
          sizeBytes: file.buffer.length, slot, replacesDocumentId: previous?._id,
        }], { session });
        return documentMetadata(created);
      });
    } catch (error: unknown) {
      await this.storage.remove(stored.storageKey).catch(() => undefined);
      throw error;
    }
  }

  async remove(documentId: Types.ObjectId, actor: Actor) {
    const document = await this.documents.findOne({ _id: documentId, deletedAt: null }).exec();
    if (!document) throw new NotFoundException('Document not found');
    await this.businessService.findForUser(document.businessId, actor);
    await this.connection.transaction(async session => {
      await this.lockBusiness(document.businessId, actor, session);
      await this.documents.updateOne({ _id: documentId, deletedAt: null }, { $set: { deletedAt: new Date(), isCurrent: false } }, { session });
    });
  }

  // # Protected document download
  async download(documentId: Types.ObjectId, actor: Actor) {
    const document = await this.documents.findOne({ _id: documentId, deletedAt: null }).select('+storageKey').exec();
    if (!document) throw new NotFoundException('Document not found');
    await this.businessService.findForUser(document.businessId, actor);
    return { stream: await this.storage.stream(document.storageKey), originalName: document.originalName, mimeType: document.mimeType };
  }

  async eligibility(businessId: Types.ObjectId, actor: Actor) {
    const business = await this.businessService.findForUser(businessId, actor);
    const records = await this.documents.find({ businessId, isCurrent: true, deletedAt: null }).exec();
    return calculateEligibility(business, records);
  }

  // # Application submission and resubmission
  async submit(businessId: Types.ObjectId, actor: Actor) {
    const owned = await this.businessService.findForUser(businessId, actor);
    this.assertEditable(owned);
    const { application, notificationIds } = await this.connection.transaction(async session => {
      const business = await this.lockBusiness(businessId, actor, session);
      const records = await this.documents.find({ businessId, isCurrent: true, deletedAt: null }).session(session).exec();
      const eligibility = calculateEligibility(business, records);
      if (!eligibility.eligible) {
        throw new UnprocessableEntityException({ code: 'APPLICATION_INCOMPLETE', message: 'Complete the business profile and upload all required documents before submitting', ...eligibility });
      }
      const previous = await this.applications.findOne({ businessId }).sort({ round: -1 }).session(session).exec();
      const snapshot = business.toObject() as unknown as Record<string, unknown>;
      delete snapshot.onboardingVersion;
      const [application] = await this.applications.create([{
        businessId, ownerId: new Types.ObjectId(actor.id), round: (previous?.round ?? 0) + 1,
        checklist: records.map(document => document._id), profileSnapshot: snapshot, submittedAt: new Date(),
      }], { session });
      business.verificationStatus = VerificationStatus.Pending;
      await business.save({ session });
      await this.audit.record({
        actor: { id: new Types.ObjectId(actor.id), role: actor.role },
        action: AuditAction.ApplicationSubmitted,
        entityType: 'business_application',
        entityId: application._id,
        changes: { status: { before: previous?.status, after: ApplicationStatus.Submitted } },
      }, session);
      const admins = await this.users.find({ role: UserRole.Admin, isActive: true }).select('_id').session(session).lean().exec();
      const notificationIds = await this.notifications.enqueue({
        recipientIds: admins.map(admin => admin._id),
        type: NotificationType.ApplicationSubmitted,
        title: 'Business application submitted',
        message: 'A business application is ready for document review.',
        link: `/admin/applications/${application._id.toString()}`,
        entityType: 'business_application',
        entityId: application._id,
      }, session);
      return { application, notificationIds };
    });
    await this.notifications.deliver(notificationIds);
    return application;
  }

  // # Application status
  async current(businessId: Types.ObjectId, actor: Actor) {
    const business = await this.businessService.findForUser(businessId, actor);
    const application = await this.applications.findOne({ businessId }).sort({ round: -1 }).exec();
    const documents = await this.list(businessId, actor);
    return { business, application, documents, eligibility: await this.eligibility(businessId, actor) };
  }

  async history(businessId: Types.ObjectId, actor: Actor) {
    await this.businessService.findForUser(businessId, actor);
    return this.applications.find({ businessId }).sort({ round: -1 }).exec();
  }

  // # Application review queue
  async adminQueue(query: ApplicationQueueDto) {
    const page = query.page ?? 1;
    const limit = 20;
    const all = query.status === 'all';
    const filter = all ? {} : query.status
      ? { status: query.status }
      : { status: { $in: [ApplicationStatus.Submitted, ApplicationStatus.UnderReview] } };
    // The full list reads newest first; review queues keep oldest first.
    const order = all ? -1 : 1;
    const [items, total] = await Promise.all([
      this.applications.find(filter).sort({ submittedAt: order, _id: order })
        .skip((page - 1) * limit).limit(limit)
        .populate('businessId', 'officialName verificationStatus').lean().exec(),
      this.applications.countDocuments(filter).exec(),
    ]);
    return { items, page, limit, total };
  }

  // # Application review details
  async adminDetail(id: Types.ObjectId, admin: Actor) {
    this.assertAdmin(admin);
    let application = await this.applications.findById(id).exec();
    if (!application) throw new NotFoundException('Business application not found');
    if (application.status === ApplicationStatus.Submitted) {
      application = await this.connection.transaction(async session => {
        const updated = await this.applications.findOneAndUpdate(
          { _id: id, status: ApplicationStatus.Submitted },
          { $set: { status: ApplicationStatus.UnderReview } },
          { returnDocument: 'after', session },
        ).exec();
        if (!updated) return this.applications.findById(id).session(session).exec();
        await this.audit.record({
          actor: { id: new Types.ObjectId(admin.id), role: admin.role },
          action: AuditAction.ApplicationReviewStarted, entityType: 'business_application', entityId: id,
          changes: { status: { before: ApplicationStatus.Submitted, after: ApplicationStatus.UnderReview } },
        }, session);
        return updated;
      });
    }
    if (!application) throw new NotFoundException('Business application not found');
    const documents = await this.documents.find({
      _id: { $in: application.checklist },
      deletedAt: null,
    }).sort({ createdAt: 1 }).exec();
    const reviews = await this.reviews.find({
      documentId: { $in: documents.map(document => document._id) },
    }).sort({ createdAt: 1 }).exec();
    return {
      application,
      business: application.profileSnapshot,
      documents: documents.map(document => ({
        ...documentMetadata(document),
        reviews: reviews.filter(review => review.documentId.toString() === document._id.toString()),
      })),
    };
  }

  // # Document review
  async reviewDocument(documentId: Types.ObjectId, dto: ReviewDocumentDto, admin: Actor) {
    this.assertAdmin(admin);
    const note = dto.note?.trim();
    if (dto.decision !== DocumentReviewDecision.Accepted && !note) {
      throw new BadRequestException('A note is required when requesting a replacement or rejecting a document');
    }
    const { review, notificationIds } = await this.connection.transaction(async session => {
      const document = await this.documents.findOne({
        _id: documentId, isCurrent: true, deletedAt: null,
      }).session(session).exec();
      if (!document) throw new NotFoundException('Current document not found');
      const application = await this.applications.findOne({
        businessId: document.businessId,
        status: { $in: [ApplicationStatus.Submitted, ApplicationStatus.UnderReview] },
        checklist: documentId,
      }).sort({ round: -1 }).session(session).exec();
      if (!application) throw new ConflictException('This document is not part of an application awaiting review');

      const previousStatus = document.status;
      const fields: Record<string, unknown> = {
        status: dto.decision,
      };
      if (note) fields.reviewNote = note;
      const update = await this.documents.updateOne(
        { _id: documentId, isCurrent: true, deletedAt: null },
        { $set: fields, ...(note ? {} : { $unset: { reviewNote: 1 } }) },
        { session, runValidators: true },
      ).exec();
      if (!update.modifiedCount) throw new ConflictException('The document changed. Reload the application and try again');

      const [created] = await this.reviews.create([{
        documentId,
        applicationId: application._id,
        reviewerId: new Types.ObjectId(admin.id),
        decision: dto.decision,
        note,
      }], { session });
      await this.audit.record({
        actor: { id: new Types.ObjectId(admin.id), role: admin.role },
        action: AuditAction.DocumentReviewed,
        entityType: 'document',
        entityId: documentId,
        applicationId: application._id,
        changes: { status: { before: previousStatus, after: dto.decision } },
      }, session);
      const notificationIds = dto.decision === DocumentReviewDecision.Accepted || previousStatus === dto.decision
        ? []
        : await this.notifications.enqueue({
          recipientIds: [application.ownerId],
          type: NotificationType.DocumentReplacementRequested,
          title: dto.decision === DocumentReviewDecision.Rejected ? 'Document rejected' : 'Document replacement requested',
          message: 'Review the document decision on your application status page.',
          link: '/business/review-status',
          entityType: 'document',
          entityId: documentId,
        }, session);
      return { review: created, notificationIds };
    });
    await this.notifications.deliver(notificationIds);
    return review;
  }

  // # Request document corrections
  async requestChanges(id: Types.ObjectId, admin: Actor) {
    this.assertAdmin(admin);
    const { application, notificationIds } = await this.connection.transaction(async session => {
      const current = await this.applications.findOne({
        _id: id,
        status: { $in: [ApplicationStatus.Submitted, ApplicationStatus.UnderReview] },
      }).session(session).exec();
      if (!current) throw new ConflictException('This application is no longer awaiting review');
      const flagged = await this.documents.findOne({
        _id: { $in: current.checklist },
        isCurrent: true,
        deletedAt: null,
        status: { $in: [DocumentStatus.ReplacementRequested, DocumentStatus.Rejected] },
      }).session(session).exec();
      if (!flagged) throw new ConflictException('Request changes only after flagging a document for correction');

      const updated = await this.applications.findOneAndUpdate(
        { _id: id, status: { $in: [ApplicationStatus.Submitted, ApplicationStatus.UnderReview] } },
        { $set: { status: ApplicationStatus.ChangesRequested } },
        { session, new: true },
      ).exec();
      if (!updated) throw new ConflictException('The application changed. Reload and try again');
      const business = await this.businesses.findOneAndUpdate(
        { _id: current.businessId, verificationStatus: VerificationStatus.Pending, deletedAt: null },
        { $set: { verificationStatus: VerificationStatus.ChangesRequested } },
        { session, new: true, runValidators: true },
      ).exec();
      if (!business) throw new ConflictException('The business status changed. Reload and try again');

      await this.audit.record({
        actor: { id: new Types.ObjectId(admin.id), role: admin.role },
        action: AuditAction.ChangesRequested,
        entityType: 'business_application',
        entityId: id,
        changes: {
          status: { before: current.status, after: ApplicationStatus.ChangesRequested },
          businessVerificationStatus: { before: VerificationStatus.Pending, after: VerificationStatus.ChangesRequested },
        },
      }, session);
      const notificationIds = await this.notifications.enqueue({
        recipientIds: [updated.ownerId],
        type: NotificationType.DocumentReplacementRequested,
        title: 'Business application needs changes',
        message: 'Review the document feedback, upload replacements, and resubmit your application.',
        link: '/business/review-status',
        entityType: 'business_application',
        entityId: updated._id,
      }, session);
      return { application: updated, notificationIds };
    });
    await this.notifications.deliver(notificationIds);
    return application;
  }

  // # Business approval and rejection
  async decide(id: Types.ObjectId, dto: DecideApplicationDto, admin: Actor) {
    this.assertAdmin(admin);
    const reason = dto.reason?.trim();
    const approved = dto.decision === ReviewDecision.Approved;
    if (!approved && !reason) throw new BadRequestException('A reason is required when rejecting a business');
    const { application, notificationIds } = await this.connection.transaction(async session => {
      const application = await this.applications.findOne({
        _id: id,
        status: { $in: [ApplicationStatus.Submitted, ApplicationStatus.UnderReview] },
      }).session(session).exec();
      if (!application) throw new ConflictException('This application is no longer awaiting a decision');
      if (approved) {
        const currentDocuments = await this.documents.find({
          businessId: application.businessId,
          isCurrent: true,
          deletedAt: null,
          _id: { $in: application.checklist },
        }).session(session).exec();
        const allRequiredAccepted = REQUIRED_DOCUMENT_TYPES.every(type =>
          currentDocuments.some(document => document.type === type && document.status === DocumentStatus.Accepted),
        );
        if (!allRequiredAccepted) {
          throw new UnprocessableEntityException({
            code: 'APPLICATION_DOCUMENTS_INCOMPLETE',
            message: 'Every required document must be accepted before approving this business',
          });
        }
      }

      const nextStatus = approved ? ApplicationStatus.Approved : ApplicationStatus.Rejected;
      const updated = await this.applications.findOneAndUpdate(
        { _id: id, status: { $in: [ApplicationStatus.Submitted, ApplicationStatus.UnderReview] } },
        { $set: {
          status: nextStatus,
          decision: dto.decision,
          decisionReason: reason,
          decidedBy: new Types.ObjectId(admin.id),
          decidedAt: new Date(),
        } },
        { session, new: true, runValidators: true },
      ).exec();
      if (!updated) throw new ConflictException('The application changed. Reload and try again');

      const changes: Record<string, unknown> = {
        verificationStatus: approved ? VerificationStatus.Approved : VerificationStatus.Rejected,
      };
      if (approved) changes.verifiedAt = updated.decidedAt;
      if (!approved) changes.rejectionReason = reason;
      const businessUpdate = await this.businesses.findOneAndUpdate(
        { _id: application.businessId, verificationStatus: VerificationStatus.Pending, deletedAt: null },
        { $set: changes, ...(!approved ? {} : { $unset: { rejectionReason: 1 } }) },
        { session, new: true, runValidators: true },
      ).exec();
      if (!businessUpdate) throw new ConflictException('The business status changed. Reload and try again');

      await this.audit.record({
        actor: { id: new Types.ObjectId(admin.id), role: admin.role },
        action: approved ? AuditAction.BusinessApproved : AuditAction.BusinessRejected,
        entityType: 'business_application',
        entityId: id,
        changes: {
          status: { before: application.status, after: nextStatus },
          businessVerificationStatus: {
            before: VerificationStatus.Pending,
            after: approved ? VerificationStatus.Approved : VerificationStatus.Rejected,
          },
        },
      }, session);
      const notificationIds = await this.notifications.enqueue({
        recipientIds: [updated.ownerId],
        type: approved ? NotificationType.BusinessApproved : NotificationType.BusinessRejected,
        title: approved ? 'Business approved' : 'Business application rejected',
        message: approved ? 'Your business is approved and may create campaigns.' : businessRejectionMessage,
        link: '/business/review-status',
        entityType: 'business_application',
        entityId: updated._id,
      }, session);
      return { application: updated, notificationIds };
    });
    await this.notifications.deliver(notificationIds);
    return application;
  }

  private assertEditable(business: Business) {
    if (!EDITABLE_BUSINESS_STATUSES.includes(business.verificationStatus)) {
      throw new ConflictException('Documents cannot be changed or submitted while the business is pending review or approved');
    }
  }

  private assertAdmin(actor: Actor) {
    if (actor.role !== UserRole.Admin) throw new ForbiddenException('An administrator account is required');
  }

  private async lockBusiness(businessId: Types.ObjectId, actor: Actor, session: ClientSession): Promise<BusinessDocument> {
    // Every upload, deletion and submission writes this same record inside its
    // transaction, preventing races between file replacement and submission.
    const business = await this.businesses.findOneAndUpdate({
      _id: businessId, ownerId: new Types.ObjectId(actor.id), deletedAt: null,
      verificationStatus: { $in: EDITABLE_BUSINESS_STATUSES },
    }, { $inc: { onboardingVersion: 1 } }, { new: true, session }).exec();
    if (!business) throw new ConflictException('The application status changed. Reload the page before continuing');
    return business;
  }
}
