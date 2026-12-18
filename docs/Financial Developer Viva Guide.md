# Financial developer viva guide

## What the project demonstrates

FundTogether is an educational simulated debt-based funding platform. Investors purchase virtual units, businesses receive settled campaign funding, and repayment agreements define expected simple returns and principal due at maturity. Every payment remains virtual.

## Important services

| Service | Responsibility |
| --- | --- |
| `InvestmentsService` | Verifies investor, campaign availability and idempotency; atomically reserves units and creates investment/receipt |
| `WalletTransferService` | Validates accounts and whole-taka balances; creates paired ledger entries with one unique transfer reference |
| `WalletAccountsService` | Provisions zero-balance business and escrow accounts; scopes business access |
| `CampaignSettlementService` | Settles successful escrow into the business wallet and processes original-investment refunds |
| `CampaignLifecycleService` | Funding, expiry, cancellation and closure transitions; cron reconciliation |
| `RepaymentScheduleService` | Immutable investment schedule and campaign settlement anchor; validates coverage and amounts |
| `RepaymentProcessingService` | Oldest due installment first; reserves full amount, posts credits, retries overdue, classifies defaults |
| `BusinessDepositService` | Owner request, admin decision, exact-once virtual credit, audit and outbox |
| `FinancialOverviewService` | Role-scoped financial projections and date-filtered actual activity |
| `NotificationDelivery`, `AuditWriter` | Durable notification delivery and transactional administrative audit |

## Walk through a purchase

An approved business publishes a campaign with 1,000 taka target and 100 taka unit price. Investor A buys three units and investor B buys seven. The investment purchase transaction decrements remaining units, transfers the purchase amount from the investor to escrow, records the receipt and immutable agreement. The last purchase triggers funding settlement. The same transaction verifies all schedules, transfers the 1,000 taka from escrow into the business account, and sets the settlement date and first due date.

With 12% annual simple return and 12-month duration paid quarterly, A's 300 taka creates four 9-taka return payments, with 300 taka principal in the final installment. B's corresponding returns are 21 taka each, with 700 taka principal at maturity. The expected total return is 120 taka. The cumulative integer-basis-point calculation rounds whole taka at each installment boundary and uses the difference from the previous boundary, preventing rounding drift.

## Explain the repayment transaction

The scheduler identifies a funded campaign whose next due date is past. The payment marker is unique per campaign and installment. A business must cover the whole installment before the processor creates a dedicated reserve wallet and transfers the entire amount into it. Up to 20 credits can be posted in the same transaction. Larger installments post batches of at most 20 investment credits. Each has a unique investment/period record and a transfer reference; the reserve balance, credit and posting cursor are written together. The next period becomes eligible only when the previous installment is fully posted and reconciled. Principal is included in the final installment, after which the individual investment becomes fully repaid.

If a business cannot fund an installment, the processor records one overdue event and no credits occur. It retries automatically. A default classification records the administrator and reason while keeping the outstanding obligation. When approved simulated income arrives, it increases the business balance and the next retry can reserve the full overdue installment.

## Why MongoDB transactions are essential

The financial updates touch multiple collections: wallets, transfers, transactions, investment records and campaign/payment markers. A replica-set transaction commits them together or rolls back all changes. Balance update conditions prevent negative balances; a write conflict retries through MongoDB's transaction helper. Unique indexes guard purchase idempotency, transfer references, schedule identity, payment identity, deposit request identity and individual repayment credits. Existing legacy purchase history remains readable.

The maximum-size campaign can contain 100,000 units. Large installment posting is recoverable and fully funded before posting starts, but actual wallet credits may become visible at different times. Do not describe separate credit batches as simultaneous atomic transfers.

## Deposit explanation

Only a business owner can submit a request for a positive safe whole-taka amount. An admin decision updates the pending record, credits its exact business wallet, inserts a uniquely referenced simulated funding ledger entry, records an audit event and enqueues a durable notification in a single transaction. Rejection changes the decision only. An idempotent repeated approval cannot issue a second ledger credit.

## Questions to practice

- How do settlement and repayment differ? Settlement releases escrow after the funding target is met; repayments return the agreed principal and installment returns over time.
- How do you avoid double spending? Conditional balance updates, unique references and multi-document transactions.
- Why is an unpaid installment retried first? Obligations must be honored in chronological order, so a later period cannot consume funds needed for an older one.
- Why is principal recovery separate from profit? Principal is the original amount lent; return payments are the agreed simulated gain.
- How do you preserve old records? Explicit financial model classification, immutable purchase snapshots and additive database migrations.
- How can the app be demonstrated immediately? Guarded local-only fixture scripts backdate settlement schedules; normal campaign due-date rules stay intact.
