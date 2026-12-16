import { BadRequestException, ConflictException, ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import { ClientSession, Connection, Model, Types } from 'mongoose';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { BusinessesService } from '../businesses/businesses.service';
import { Business } from '../businesses/schemas/business.schema';
import {
  ApplicationStatus, BusinessSector, BusinessSize, BusinessType, DocumentReviewDecision,
  ReviewDecision, UserRole, VerificationStatus,
} from '../common/enums';
import { DocumentType, REQUIRED_DOCUMENT_TYPES, UploadedDocument } from './document-types';
import { DecideApplicationDto } from './dto/decide-application.dto';
import { ReviewDocumentDto } from './dto/review-document.dto';
import { calculateEligibility, OnboardingService } from './onboarding.service';
import { DocumentReview } from './schemas/document-review.schema';
import { BusinessApplication, VerificationDocument } from './schemas/onboarding.schema';
import { StorageService } from './storage.service';

const actor = { id: new Types.ObjectId().toString(), displayName: 'Test Owner', email: 'test@example.com', phone: '01712345678', role: UserRole.BusinessOwner, isActive: true };
const businessId = new Types.ObjectId();
const fixture: UploadedDocument = { buffer: Buffer.from('%PDF-1.4\nsynthetic course document'), originalname: 'synthetic.pdf', mimetype: 'application/pdf', size: 34 };
const admin = { id: new Types.ObjectId().toString(), role: UserRole.Admin, email: 'admin@example.com', displayName: 'Test Admin', phone: '01712345678', isActive: true };

// These in-memory model doubles exercise the workflow without writing test
// registrations or documents into the user's Atlas database.
function setup() {
  const business = {
    _id: businessId, ownerId: new Types.ObjectId(actor.id), officialName: 'Synthetic Test Business',
    businessType: BusinessType.SoleProprietorship, sector: BusinessSector.GroceryRetail, size: BusinessSize.Micro,
    establishedYear: 2020, employeeCount: 0, division: 'Dhaka', district: 'Dhaka', address: 'Synthetic test address',
    description: 'A synthetic profile used for automated registration tests.', businessEmail: actor.email,
    contactPhone: actor.phone, verificationStatus: VerificationStatus.Draft,
    onboardingVersion: 0,
    save: jest.fn().mockImplementation(async () => business),
    toObject: () => ({ officialName: 'Synthetic Test Business', verificationStatus: business.verificationStatus }),
  };
  type TestDocument = Record<string, any>;
  const savedDocuments: TestDocument[] = [];
  const savedApplications: TestDocument[] = [];
  const savedReviews: TestDocument[] = [];
  const bytes = new Map<string, Buffer>();
  function query<T>(value: () => T) {
    // Mongoose queries support both direct await and explicit exec().
    const promise = Promise.resolve().then(value);
    type Query = Promise<T> & { exec: () => Promise<T>; session: (session: unknown) => Query; sort: (sort: unknown) => Query; select: (select: unknown) => Query; lean: () => Query; skip: (_skip: number) => Query; limit: (_limit: number) => Query; populate: (_path: string, _select?: string) => Query };
    const result: Query = Object.assign(promise, {
      exec: () => promise,
      session: (_session: unknown) => result,
      sort: (_sort: unknown) => result,
      select: (_select: unknown) => result,
      lean: () => result,
      skip: (_skip: number) => result,
      limit: (_limit: number) => result,
      populate: (_path: string, _select?: string) => result,
    });
    return result;
  }
  function matches(document: TestDocument, filter: TestDocument) {
    return Object.entries(filter).every(([key, expected]) => {
      const actual = document[key];
      if (expected && typeof expected === 'object' && '$in' in expected) {
        return (expected.$in as unknown[]).some(value => Array.isArray(actual)
          ? actual.some(item => String(item) === String(value))
          : String(actual) === String(value));
      }
      if (Array.isArray(actual)) return actual.some(value => String(value) === String(expected));
      return expected == null ? actual == null : String(actual) === String(expected);
    });
  }
  const documents = {
    find: jest.fn().mockImplementation((filter: TestDocument) => query(() => savedDocuments.filter(document => matches(document, filter)))),
    findOne: jest.fn().mockImplementation((filter: TestDocument) => query(() => savedDocuments.find(document => matches(document, filter)) ?? null)),
    create: jest.fn().mockImplementation(async (records: TestDocument[]) => records.map(record => {
      const document: TestDocument = { _id: new Types.ObjectId(), createdAt: new Date(), status: 'uploaded', isCurrent: true, deletedAt: null, ...record };
      document.save = async () => document;
      savedDocuments.push(document);
      return document;
    })),
    updateOne: jest.fn().mockImplementation((filter: TestDocument, update: { $set: TestDocument; $unset?: TestDocument }) => query(() => {
      const found = savedDocuments.find(document => matches(document, filter));
      if (found) {
        Object.assign(found, update.$set);
        for (const key of Object.keys(update.$unset ?? {})) delete found[key];
      }
      return { modifiedCount: found ? 1 : 0 };
    })),
  };
  const applications = {
    findOne: jest.fn().mockImplementation((filter: TestDocument) => query(() => savedApplications.find(application => matches(application, filter)) ?? null)),
    find: jest.fn().mockImplementation((filter: TestDocument) => query(() => savedApplications.filter(application => matches(application, filter)))),
    findOneAndUpdate: jest.fn().mockImplementation((filter: TestDocument, update: { $set: TestDocument }) => query(() => {
      const found = savedApplications.find(application => matches(application, filter));
      if (found) Object.assign(found, update.$set);
      return found ?? null;
    })),
    create: jest.fn().mockImplementation(async (records: TestDocument[]) => records.map(record => {
      const application = { _id: new Types.ObjectId(), status: 'submitted', ...record };
      savedApplications.push(application);
      return application;
    })),
  };
  const reviews = {
    find: jest.fn().mockImplementation((filter: TestDocument) => query(() => savedReviews.filter(review => matches(review, filter)))),
    create: jest.fn().mockImplementation(async (records: TestDocument[]) => records.map(record => {
      const review = { _id: new Types.ObjectId(), createdAt: new Date(), ...record };
      savedReviews.push(review);
      return review;
    })),
  };
  const users = {
    find: jest.fn().mockImplementation(() => query(() => [])),
  };
  const businessService = {
    findForUser: jest.fn().mockImplementation(async (_id: unknown, user: typeof actor) => {
      if (user.id !== actor.id) throw new ForbiddenException();
      return business;
    }),
  };
  const businesses = { findOneAndUpdate: jest.fn().mockImplementation((_filter: TestDocument, update: { $set?: TestDocument }) => query(() => {
    if (update.$set) Object.assign(business, update.$set);
    return business;
  })) };
  const connection = { transaction: async (operation: (session: ClientSession) => Promise<unknown>) => operation({} as ClientSession) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const notifications = { enqueue: jest.fn().mockResolvedValue([new Types.ObjectId()]), deliver: jest.fn().mockResolvedValue(undefined) };
  const storage = {
    save: jest.fn().mockImplementation(async (file: UploadedDocument) => {
      const storageKey = `${new Types.ObjectId()}.pdf`;
      bytes.set(storageKey, file.buffer);
      return { storageKey, mimeType: 'application/pdf' };
    }),
    stream: jest.fn().mockImplementation(async (key: string) => Readable.from(bytes.get(key) ?? [])),
    remove: jest.fn().mockImplementation(async (key: string) => { bytes.delete(key); }),
  };
  const service = new OnboardingService(
    connection as unknown as Connection,
    businesses as unknown as Model<Business>,
    documents as unknown as Model<VerificationDocument>,
    applications as unknown as Model<BusinessApplication>,
    reviews as unknown as Model<DocumentReview>,
    users as never,
    businessService as unknown as BusinessesService,
    storage as unknown as StorageService,
    audit as never,
    notifications as never,
  );
  return { service, business, savedDocuments, savedApplications, savedReviews, documents, applications, businesses, storage, audit, notifications };
}

describe('Business onboarding workflow', () => {
  it('saves uploads, lists safe metadata and downloads the original bytes', async () => {
    const { service } = setup();
    const uploaded = await service.upload(businessId, { type: DocumentType.TradeLicence }, fixture, actor);
    expect(uploaded).not.toHaveProperty('storageKey');
    const reloaded = await service.list(businessId, actor);
    expect(reloaded[0]._id).toBe(uploaded._id);
    expect(reloaded[0]).not.toHaveProperty('storageKey');
    const download = await service.download(new Types.ObjectId(uploaded._id), actor);
    expect(await buffer(download.stream)).toEqual(fixture.buffer);
  });

  it('keeps replaced versions and exposes only the replacement as current', async () => {
    const { service } = setup();
    const first = await service.upload(businessId, { type: DocumentType.TradeLicence }, fixture, actor);
    const second = await service.upload(businessId, { type: DocumentType.TradeLicence }, fixture, actor);
    const list = await service.list(businessId, actor);
    expect(list).toHaveLength(2);
    expect(list.find(document => document._id === first._id)).toMatchObject({ status: 'superseded', isCurrent: false });
    expect(second).toMatchObject({ replacesDocumentId: first._id, isCurrent: true });
  });

  it('refuses submission when bank account evidence is missing', async () => {
    const { service, applications, business } = setup();
    for (const type of REQUIRED_DOCUMENT_TYPES.filter(type => type !== DocumentType.BankAccountEvidence)) {
      await service.upload(businessId, { type }, fixture, actor);
    }
    expect(await service.eligibility(businessId, actor)).toMatchObject({ eligible: false, missingDocuments: ['bank_account_evidence'] });
    await expect(service.submit(businessId, actor)).rejects.toThrow(UnprocessableEntityException);
    expect(applications.create).not.toHaveBeenCalled();
    expect(business.verificationStatus).toBe(VerificationStatus.Draft);
  });

  it('submits a complete application and locks further uploads and resubmission', async () => {
    const { service, business, savedApplications } = setup();
    for (const type of REQUIRED_DOCUMENT_TYPES) await service.upload(businessId, { type }, fixture, actor);
    expect(await service.eligibility(businessId, actor)).toMatchObject({ eligible: true });
    const application = await service.submit(businessId, actor);
    expect(application).toMatchObject({ round: 1, status: 'submitted' });
    expect(savedApplications[0].checklist).toHaveLength(4);
    expect(business.verificationStatus).toBe(VerificationStatus.Pending);
    await expect(service.upload(businessId, { type: DocumentType.TradeLicence }, fixture, actor)).rejects.toThrow(ConflictException);
    await expect(service.submit(businessId, actor)).rejects.toThrow(ConflictException);
    const status = await service.current(businessId, actor);
    expect(status.application?.status).toBe('submitted');
  });

  it('prevents another owner from listing, downloading or uploading documents', async () => {
    const { service, storage } = setup();
    const uploaded = await service.upload(businessId, { type: DocumentType.TradeLicence }, fixture, actor);
    const other = { ...actor, id: new Types.ObjectId().toString() };
    await expect(service.list(businessId, other)).rejects.toThrow(ForbiddenException);
    await expect(service.download(new Types.ObjectId(uploaded._id), other)).rejects.toThrow(ForbiddenException);
    await expect(service.upload(businessId, { type: DocumentType.TaxEvidence }, fixture, other)).rejects.toThrow(ForbiddenException);
    expect(storage.save).toHaveBeenCalledTimes(1);
  });

  it('limits optional supporting documents to three', async () => {
    const { service, savedDocuments } = setup();
    for (let i = 0; i < 3; i++) await service.upload(businessId, { type: DocumentType.OtherSupporting }, fixture, actor);
    await expect(service.upload(businessId, { type: DocumentType.OtherSupporting }, fixture, actor)).rejects.toThrow(ConflictException);
    expect(savedDocuments).toHaveLength(3);
  });

  it('excludes removed documents from eligibility', async () => {
    const { service } = setup();
    const uploaded = await service.upload(businessId, { type: DocumentType.TradeLicence }, fixture, actor);
    await service.remove(new Types.ObjectId(uploaded._id), actor);
    expect(await service.list(businessId, actor)).toHaveLength(0);
    expect((await service.eligibility(businessId, actor)).missingDocuments).toContain(DocumentType.TradeLicence);
  });

  it('recognizes replacement requests even when all required types exist', () => {
    const { business } = setup();
    const documents = REQUIRED_DOCUMENT_TYPES.map(type => ({ type, isCurrent: true, status: type === DocumentType.OwnerIdentity ? 'replacement_requested' : 'accepted' }));
    expect(calculateEligibility(business, documents as VerificationDocument[])).toMatchObject({ eligible: false, rejectedDocuments: ['owner_identity'] });
  });

  it('requires review notes for rejected documents and records accepted reviews', async () => {
    const { service, savedDocuments, savedReviews } = setup();
    for (const type of REQUIRED_DOCUMENT_TYPES) await service.upload(businessId, { type }, fixture, actor);
    const application = await service.submit(businessId, actor);
    const target = savedDocuments.find(document => document.type === DocumentType.TradeLicence)!;
    await expect(service.reviewDocument(target._id, {
      decision: DocumentReviewDecision.Rejected,
    } as ReviewDocumentDto, admin)).rejects.toThrow(BadRequestException);

    await service.reviewDocument(target._id, {
      decision: DocumentReviewDecision.Accepted,
    }, admin);
    expect(target.status).toBe(DocumentReviewDecision.Accepted);
    expect(savedReviews).toHaveLength(1);
    expect(savedReviews[0].applicationId.toString()).toBe(application._id.toString());
  });

  it('returns changes-requested status so owners can replace flagged documents', async () => {
    const { service, savedDocuments, savedApplications, business, notifications } = setup();
    for (const type of REQUIRED_DOCUMENT_TYPES) await service.upload(businessId, { type }, fixture, actor);
    const application = await service.submit(businessId, actor);
    const target = savedDocuments.find(document => document.type === DocumentType.OwnerIdentity)!;
    await service.reviewDocument(target._id, {
      decision: DocumentReviewDecision.ReplacementRequested,
      note: 'Upload a clearer synthetic scan.',
    }, admin);

    const updated = await service.requestChanges(application._id, admin);
    expect(updated.status).toBe(ApplicationStatus.ChangesRequested);
    expect(business.verificationStatus).toBe(VerificationStatus.ChangesRequested);
    expect(notifications.enqueue).toHaveBeenCalledWith(expect.objectContaining({
      recipientIds: [new Types.ObjectId(actor.id)],
      entityId: application._id,
    }), expect.anything());
    await expect(service.upload(businessId, { type: DocumentType.OwnerIdentity }, fixture, actor)).resolves.toMatchObject({
      replacesDocumentId: target._id.toString(),
    });
    expect(savedApplications).toHaveLength(1);
  });

  it('blocks approval until all required documents are accepted, then approves atomically', async () => {
    const { service, savedDocuments, savedApplications, business, audit } = setup();
    for (const type of REQUIRED_DOCUMENT_TYPES) await service.upload(businessId, { type }, fixture, actor);
    const application = await service.submit(businessId, actor);
    await expect(service.decide(application._id, { decision: ReviewDecision.Approved }, admin))
      .rejects.toThrow(UnprocessableEntityException);

    for (const document of savedDocuments) {
      await service.reviewDocument(document._id, { decision: DocumentReviewDecision.Accepted }, admin);
    }
    const decision = await service.decide(application._id, { decision: ReviewDecision.Approved }, admin);
    expect(decision.status).toBe(ApplicationStatus.Approved);
    expect(business.verificationStatus).toBe(VerificationStatus.Approved);
    expect(business.verifiedAt).toBeInstanceOf(Date);
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'BUSINESS_APPROVED' }), expect.anything());
    await expect(service.decide(application._id, { decision: ReviewDecision.Rejected, reason: 'No' }, admin))
      .rejects.toThrow(ConflictException);
  });

  it('requires a reason to reject a business application', async () => {
    const { service } = setup();
    await expect(service.decide(new Types.ObjectId(), { decision: ReviewDecision.Rejected }, admin))
      .rejects.toThrow(BadRequestException);
  });
});
