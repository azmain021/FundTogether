import { AnalyticsReport, AnalyticsReportSchema } from '../analytics/schemas/analytics-report.schema';
import { AuditEvent, AuditEventSchema } from '../audit/schemas/audit-event.schema';
import { CampaignReview, CampaignReviewSchema } from '../campaigns/schemas/campaign-review.schema';
import { CampaignLifecycleNotification, CampaignLifecycleNotificationSchema } from '../campaigns/schemas/campaign-lifecycle-notification.schema';
import { CampaignRevision, CampaignRevisionSchema } from '../campaigns/schemas/campaign-revision.schema';
import { Investment, InvestmentSchema } from '../investments/schemas/investment.schema';
import { RepaymentSchedule, RepaymentScheduleSchema } from '../repayments/schemas/repayment-schedule.schema';
import { RepaymentPayment, RepaymentPaymentSchema, RepaymentCredit, RepaymentCreditSchema } from '../repayments/schemas/repayment-payment.schema';
import { Notification, NotificationSchema } from '../notifications/schemas/notification.schema';
import { PendingNotification, PendingNotificationSchema } from '../notifications/schemas/notification-delivery.schema';
import { DocumentReview, DocumentReviewSchema } from '../onboarding/schemas/document-review.schema';
import { Transaction, TransactionSchema } from '../wallets/schemas/transaction.schema';
import { Wallet, WalletSchema } from '../wallets/schemas/wallet.schema';
import { WalletTransfer, WalletTransferSchema } from '../wallets/schemas/transfer.schema';
import { BusinessDeposit, BusinessDepositSchema } from '../wallets/schemas/business-deposit.schema';
import { Watchlist, WatchlistSchema } from '../watchlists/schemas/watchlist.schema';
import { PasswordReset, PasswordResetSchema } from '../auth/schemas/password-reset.schema';
import { Session, SessionSchema } from '../auth/schemas/session.schema';
import { Business, BusinessSchema } from '../businesses/schemas/business.schema';
import { Campaign, CampaignSchema } from '../campaigns/schemas/campaign.schema';
import {
  BusinessApplication, BusinessApplicationSchema, VerificationDocument, VerificationDocumentSchema,
} from '../onboarding/schemas/onboarding.schema';
import { User, UserSchema } from '../users/schemas/user.schema';

export const authModels = [
  { name: Session.name, schema: SessionSchema },
  { name: PasswordReset.name, schema: PasswordResetSchema },
];
export const businessModels = [{ name: Business.name, schema: BusinessSchema }];
export const campaignModels = [{ name: Campaign.name, schema: CampaignSchema }];
export const onboardingModels = [
  { name: VerificationDocument.name, schema: VerificationDocumentSchema },
  { name: BusinessApplication.name, schema: BusinessApplicationSchema },
];
export const userModels = [{ name: User.name, schema: UserSchema }];
export const featureModels = [
  { name: AnalyticsReport.name, schema: AnalyticsReportSchema },
  { name: AuditEvent.name, schema: AuditEventSchema },
  { name: CampaignLifecycleNotification.name, schema: CampaignLifecycleNotificationSchema },
  { name: CampaignReview.name, schema: CampaignReviewSchema },
  { name: CampaignRevision.name, schema: CampaignRevisionSchema },
  { name: DocumentReview.name, schema: DocumentReviewSchema },
  { name: Investment.name, schema: InvestmentSchema },
  { name: RepaymentSchedule.name, schema: RepaymentScheduleSchema },
  { name: RepaymentPayment.name, schema: RepaymentPaymentSchema },
  { name: RepaymentCredit.name, schema: RepaymentCreditSchema },
  { name: Notification.name, schema: NotificationSchema },
  { name: PendingNotification.name, schema: PendingNotificationSchema },
  { name: Transaction.name, schema: TransactionSchema },
  { name: Wallet.name, schema: WalletSchema },
  { name: WalletTransfer.name, schema: WalletTransferSchema },
  { name: BusinessDeposit.name, schema: BusinessDepositSchema },
  { name: Watchlist.name, schema: WatchlistSchema },
];

export const databaseModels = [
  ...userModels, ...authModels, ...businessModels, ...campaignModels, ...onboardingModels, ...featureModels,
];
