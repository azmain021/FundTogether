# Pseudo-banking and investment repayment system

Approved for development on `pseudo-bank-repayment-system`, based on commit `98cc53c`.

## Approved business rules

- All amounts and transfers are simulated, using the internal pseudo-bank. External business income is represented by administrator-approved simulated business deposits. Investor top-ups remain prohibited.
- Each investor retains the existing one-time starter credit. Each business has one account starting at zero. Each repayment campaign has separate escrow.
- Existing campaigns retain their original financial behavior. Preserve all historical purchases, receipts, ledger entries and balances. All new repayment campaigns use the new financial model.
- Cancellation requires administrator approval and a recorded reason. Settled campaigns cannot be cancelled. Closure follows completion of refunds or repayment obligations.
- Agreements use annual simple returns from 0–30%, with up to two decimal places, a 3–36 month duration, and monthly, quarterly, semiannual or annual installments. Duration must divide evenly by frequency. Principal is repaid at maturity. The agreement starts at successful funding settlement and financial terms lock at approval.
- A campaign installment becomes overdue if the business cannot cover the entire installment. Retries use the same obligation and transfer references. An administrator may classify a default after documented review.
- Keep the current interface and unrelated functionality intact.

## Implementation phases

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Inspection and plan | Approved |
| 2 | Extend wallet accounts, transfer ledger, migration, secure reads and business wallet page | Implemented and verified |
| 3 | Escrow purchases, settlement, cancellation and refunds through the existing campaign lifecycle | Implemented and verified |
| 4 | Agreement fields, revision locks, deterministic repayment calculations and schedule generation | Implemented and verified |
| 5 | Scheduled return and principal transfers, overdue handling and retries | Awaiting approval |
| 6 | Investor portfolio, owner account and admin dashboard/report integration | Awaiting approval |
| 7 | Admin-approved simulated business deposit workflow | Awaiting approval |
| 8 | Complete regression testing, specification and diagram updates, demonstration | Awaiting approval |

## Phase 2 implementation and manual testing

The existing investor wallet routes remain available. An approved business owner can open `/business/wallet` using the workspace navigation. The account is provisioned on first access and shows an available balance of zero. The ledger displays positive amounts, direction, balance after the operation and transaction reference. Business wallet reads and receipts derive the business from the authenticated owner.

Internal services `WalletAccountsService` and `WalletTransferService` provision escrow and perform transfers. The transfer service supports composition inside a MongoDB transaction and standalone execution with idempotent references. Purchases continue to use their original flow during Phase 2. Campaign settlement, funding, repayments and deposits are implemented in their approved later phases.

Use a disposable local MongoDB replica set. During implementation, a local MongoDB 8.0.17 replica set named `ftphase2` was initialized on port 27028 in the temporary directory. If the temporary files are still available, start it in a separate PowerShell terminal:

```powershell
$mongoTestDir = Join-Path $env:TEMP 'fundtogether-f23-mongo'
& (Join-Path $mongoTestDir 'mongod.exe') --dbpath (Join-Path $mongoTestDir 'data') --replSet ftphase2 --bind_ip 127.0.0.1 --port 27028
```

Use a fresh manual demo database so it begins with zero business account balance. From the `server` directory:

```powershell
$env:MONGODB_URI = 'mongodb://127.0.0.1:27028/?replicaSet=ftphase2'
$env:MONGODB_DATABASE = 'fundtogether_phase2_manual'
$env:STARTER_CREDIT = '100000'
$env:SEED_ADMIN_PASSWORD = 'Local-demo-admin-2026'
$env:SEED_DEMO_PASSWORD = 'Local-demo-owner-2026'
npm.cmd run db:migrate
npm.cmd run db:verify
npm.cmd run seed
npm.cmd run dev
```

From `client`, run `npm.cmd run dev`. Sign in as `ft-demo-owner@example.test` using the local demo password and open **Wallet**. Refresh to confirm the balance stays zero. Sign in as `ft-demo-investor-1@example.test` to confirm the existing starter balance and wallet ledger. Business accounts require an approved business. The transfer service has no public write endpoint. The integration suite exercises account provisioning, successful transfers, duplicate references, insufficient funds, concurrency and rollback using synthetic records.

To run the isolated integration suite from `server`:

```powershell
$env:F23_TEST_MONGODB_URI = 'mongodb://127.0.0.1:27028/?replicaSet=ftphase2'
npm.cmd run test:e2e -- --runInBand pseudo-bank
```

### Phase 2 API additions

| Method | Route | Authorization |
| --- | --- | --- |
| GET | `/api/business/wallet/me` | Approved business owner |
| GET | `/api/business/wallet/me/ledger?page=1` | Approved business owner |
| GET | `/api/business/wallet/transactions/:id/receipt` | Owner of the account |
| GET | `/api/transactions/:id/receipt` | Investor owning the account |
| GET | `/api/admin/wallets/accounts/:walletId/reconcile` | Administrator |

### Browser verification

The `/business/wallet` page was rendered in Chrome at 1440 × 900 and 375 × 812. The seeded owner saw the initial zero balance, then an incoming virtual transfer of ৳1,000 and outgoing virtual transfer of ৳250 with a remaining ৳750 in a separate synthetic test database. The phone layout retained its viewport width, and the ledger region scrolled horizontally with the keyboard and displayed its focus outline. The investor ledger showed the original starter credit alongside transfers. An investor opening the business wallet saw the role permission state. An owner without an approved business received the approval-required message. Transfers in this browser demonstration used the internal service in the local test database.

### Verification results

| Check | Result |
| --- | --- |
| Server unit suite | 23 suites, 129 tests passed |
| Local replica-set integration suite including F23 | 8 suites, 27 tests passed |
| Database migration and verification | 20 collections verified; repeat migration and legacy ledger preservation tested |
| Server build | Passed |
| Client build | Passed |
| Server lint | Passed with nine existing warnings in unrelated modules |
| Client lint | Passed |

The temporary frontend, backend and local replica set were stopped after verification. The local test binary and synthetic data are available in the temporary directory for the manual test procedure above.

## Phase 3 implementation and manual testing

Repayment-model campaigns reserve each purchase in a unique campaign escrow account in the same transaction that reserves units and creates the investment. The final purchase transfers the full escrow balance to the business account and commits the funded status, settlement record and ledger entries together. Purchase references use the investment ID; settlement references use the campaign ID. The original investor debit remains an `investment_debit` entry so purchase receipts and idempotent checkout replay retain their original values.

Expiry and administrator cancellation transition the campaign to `refund_pending` before returning funds. The existing five-minute campaign scheduler processes at most 100 investments per pending campaign per run, committing each refund, investment status, audit record and notification delivery record together. Another run resumes from the remaining confirmed investments. Completion requires a zero escrow balance and the exact originally collected amount refunded. Historical unit purchase counts are retained for the final funding outcome; refunded investments are removed from active holdings and remain in investment history, CSV statements and receipts.

### Financial model and migration

- The `campaigns` collection now identifies `legacy` and `repayment` financial models. Repayment campaigns have escrow, settled, refund pending or refunded settlement statuses and record settlement/refund amounts, dates, settlement transfer and cancellation reason.
- The `investments` collection identifies the financial model, records purchase and refund transfer IDs, and supports `refunded` status and timestamp.
- The `transfers` collection optionally links a transfer to an investment. The Phase 2 unique investment-debit and transfer-reference indexes remain in use.
- The migration creates indexes for pending settlements/refunds and investment statuses by campaign. Existing unclassified campaigns and investments become legacy records. Their balances, units, receipts and statuses remain intact. Records with inconsistent new financial metadata require review before classification.
- During Phase 3, repayment-model purchases required isolated fixtures. Phase 4 subsequently introduced agreement-aware creation and per-campaign purchase readiness.
- The existing close operation permits repayment campaigns with completed refunds to close. Funded repayment campaigns remain open for their future obligations.

### Phase 3 API additions

| Method | Route | Authorization |
| --- | --- | --- |
| POST | `/api/campaigns/:id/cancel` with `reason` | Administrator; active underfunded repayment campaigns |
| GET | `/api/campaigns/:id/settlement` | Owning business or administrator |

Existing campaign details, published details, portfolio, investment history, receipt and wallet APIs expose the relevant settlement and refund state. Historical purchase reports include refunded purchases in gross purchase activity; settled funding and repayment reporting will be extended in Phase 6.

### Local manual demonstration

Start the local replica set using the Phase 2 instructions above. From the `server` directory, use a fresh isolated demonstration database, distinct from the shared database:

```powershell
$env:MONGODB_URI = 'mongodb://127.0.0.1:27028/?replicaSet=ftphase2'
$env:MONGODB_DATABASE = 'fundtogether_phase3_demo_manual'
$env:SEED_ADMIN_PASSWORD = 'Local-demo-admin-2026'
$env:SEED_DEMO_PASSWORD = 'Local-demo-owner-2026'
$env:STARTER_CREDIT = '100000'
npm.cmd run build
node dist/database/database-cli.js migrate
node dist/database/database-cli.js verify
node dist/database/database-cli.js seed
node test/create-f21-demo.cjs
npm.cmd run dev
```

The test-only fixture script requires a loopback MongoDB URI and the named demo database or an approved suffix, checks replica-set topology, and creates three repayment campaigns using the real investment and lifecycle services. It prints the generated campaign and receipt URLs. Following Phase 4, the script provides approved synthetic agreements and uses the normal purchase path. For a repeat demonstration, select a fresh database suffix before seeding rather than overwriting earlier records.

Start the client in another terminal with `npm.cmd run dev`, then open `http://localhost:5173`.

1. Sign in as `ft-demo-owner@example.test` using the demo password. Open **Wallet** to see the ৳1,000 settlement credit. Open **Campaigns** and the successfully settled campaign to see zero escrow and the transferred amount.
2. Sign in as `ft-demo-investor-1@example.test` using the same demo password. Open **Portfolio**, **History**, the refunded receipt and **Wallet**. The expired campaign shows ৳200 refunded to investor one and ৳300 to investor two; the original receipt shows its original purchase balance.
3. Visit the public URL for the active repayment fixture. It displays ৳300 held in escrow. In Phase 4, its approved synthetic agreement permits normal purchases; cancellation can still be demonstrated before the target is reached.
4. Sign in as `ft-demo-admin@example.test` using the demo admin password. Open the printed admin cancellation URL. Enter a reason, cancel the campaign and verify the refunded amount of ৳300, zero remaining escrow, cancellation reason and completed refund status. The administrator may now close the campaign.

To exercise concurrent requests, insufficient funds, interruption and rollback with fresh fixtures and a temporary database that is removed after testing:

```powershell
$env:F21_TEST_MONGODB_URI = 'mongodb://127.0.0.1:27028/?replicaSet=ftphase2'
npm.cmd run test:e2e -- --runInBand campaign-escrow
```

### Phase 3 verification

The real local replica-set suite exercises gated purchases, legacy migration, multiple investors funding and settling a campaign, original-amount expiry refunds, administrator cancellation with reason, an interrupted refund after transfer writes, safe retries, concurrent final-unit purchases, purchase/cancellation and purchase/expiry races, insufficient balances, failed settlement rollback, receipt preservation and legacy expiry behavior. The database migration and verification commands successfully verified all 20 collections; repeated migration preserved the historical records. Browser checks at 1440 × 900 and 375 × 812 covered the public gate, business funding settlement, investor portfolio and receipt, administrator cancellation, completed refunds, and usable keyboard focus. The normal browser API rejected repayment purchases with `REPAYMENT_AGREEMENT_NOT_READY`.

| Check | Result |
| --- | --- |
| Server unit suite | 23 suites, 130 tests passed |
| Local replica-set integration suite (including 11 F21 tests) | 9 suites, 38 tests passed |
| Migration and database verification | Passed for 20 collections |
| Server and client builds | Passed |
| Server lint | Passed with nine existing warnings |
| Client lint | Passed |
| Browser demo fixture script | Passed in two separate local demo databases |

The temporary API, frontend, browser and replica set were stopped after verification. The local replica-set executable and synthetic data remain available for the manual demonstration.

## Phase 4 implementation and manual testing

New campaign drafts created in the normal owner interface include a repayment agreement. Annual rates are stored as integer basis points from 0 to 3000 (0–30%); investment duration is 3–36 calendar months, separate from the 7–90-day fundraising window. The repayment frequency is 1, 3, 6 or 12 months, and it must divide the duration exactly. Full principal is due in the final installment. Defaults in the new form are 12% simple annual return, 12 months and quarterly installments; owners can change these before submitting.

Financial terms and the funding target are validated on draft save, submission and approval. Submitted revision snapshots include the agreement and display its changes. An approved repayment agreement receives a server-controlled approval timestamp and opens escrow. Existing campaigns retain their financial model, and the established campaign financial locks apply to agreement terms. Each repayment-model investment stores the immutable agreement snapshot from purchase.

### Schedule storage and calculation

For principal `P`, annual rate `r` in basis points and elapsed calendar months `m`, the cumulative expected return is `floor(P × r × m / 120000)`. Each installment is the difference between the cumulative amount at its due interval and the previous cumulative amount. Integer arithmetic uses `BigInt` internally, with safe whole-taka bounds on stored amounts and total obligations. Rounding occurs per investment purchase, so a full-target campaign preview is illustrative and the settled campaign totals are the sum of actual investment obligations.

The `repayment_schedules` collection stores one immutable provisional schedule per investment, uniquely indexed by `investmentId`, with installment numbers, relative month offsets, return and principal amounts. The purchase creates this record in the same transaction as unit reservation, escrow transfer and investment creation. At settlement, the service verifies complete coverage and matching terms, principal and installment totals for every confirmed investment. It records the shared calendar due dates, maturity date and aggregate installment totals on the campaign in the same transaction as the business settlement transfer. These dates activate the individual obligations through their installment numbers. This avoids a large per-investor write operation when a campaign reaches its target. Due dates retain the UTC settlement time and anchor to the original calendar day, clamped to the last day of shorter months.

Provisional schedules on refunded investments remain historical records without active repayment dates. Earlier Phase 3 fixtures with settled or active funds and missing agreements receive no fabricated terms or schedules. Ordinary legacy API campaign creation continues to use the legacy model when an agreement is omitted; the normal frontend creation form supplies repayment terms. The Phase 3 global purchase gate has been retired, and the backend rejects repayment campaigns without approved, valid agreements or open escrow state.

### API and interface

| Method | Endpoint | Purpose |
| --- | --- | --- |
| POST | `/api/campaigns/repayment-preview` | Calculate expected virtual-taka installments from a principal and agreement, for authenticated owners, investors and admins. |
| POST/PATCH | `/api/campaigns` and `/api/campaigns/:id` | Save or revise repayment agreements during editable draft states. |
| GET | `/api/campaigns/:id` and `/api/marketplace/campaigns/:id` | Read approved terms and the actual settlement schedule, when available. |
| GET | `/api/investments/:id/receipt` | Read the investor's agreed terms, expected amounts, and dates after settlement. |

The owner creation preview, admin review, marketplace listings, published campaign, purchase confirmation and investor receipt use the shared design system. Expected repayments are labeled as virtual obligations conditional on available business funds, and the receipt shows zero scheduled repayment funds received during Phase 4. Phase 5 will implement actual payment processing and its paid/overdue records.

### Manual testing

Start the local replica set as described in Phase 2. Run the following from `server` using a fresh isolated demonstration database:

```powershell
$env:MONGODB_URI = 'mongodb://127.0.0.1:27028/?replicaSet=ftphase2'
$env:MONGODB_DATABASE = 'fundtogether_phase4_manual'
$env:SEED_ADMIN_PASSWORD = 'Local-demo-admin-2026'
$env:SEED_DEMO_PASSWORD = 'Local-demo-owner-2026'
$env:STARTER_CREDIT = '100000'
npm.cmd run build
node dist/database/database-cli.js migrate
node dist/database/database-cli.js verify
node dist/database/database-cli.js seed
npm.cmd run dev
```

Start the frontend from `client` with `npm.cmd run dev`. Open `http://localhost:5173` and use the seeded accounts:

1. Sign in as `ft-demo-owner@example.test` with the demo owner password. Open **Campaigns → New campaign**. Enter a virtual target of ৳1,000, unit price of ৳100, fundraising duration of 7 days, annual return of 12%, investment duration of 12 months and three-month frequency. Verify the preview shows four expected return payments of ৳30, final principal of ৳1,000, and total expected repayment of ৳1,120. Change the duration to 10 months to verify validation, then restore 12 months. Save and submit.
2. Sign in as `ft-demo-admin@example.test` with the demo admin password. Review the agreement and expected installment preview, then approve publication. The owner can no longer modify the agreed financial terms.
3. Sign in as `ft-demo-investor-1@example.test` using the demo owner password. Open the new campaign, review the agreement and purchase 3 units. Expected total returns are ৳36, with ৳9 installments and principal of ৳300 due in the final installment. The receipt initially shows the relative schedule awaiting settlement.
4. Sign in as `ft-demo-investor-2@example.test` and purchase the remaining 7 units. Funding settles, the business receives ৳1,000, and the investor's expected total returns are ৳84, with ৳21 installments and principal of ৳700 due in the final installment.
5. Reopen both investment receipts. Due dates are based on the actual settlement date, and the scheduled repayments received amount is ৳0. The owner and admin campaign details show the aggregate expected repayment schedule and maturity.

For all automated F22 checks using disposable fixtures:

```powershell
$env:F22_TEST_MONGODB_URI = 'mongodb://127.0.0.1:27028/?replicaSet=ftphase2'
npm.cmd run test:e2e -- --runInBand repayment-agreements
```

### Phase 4 verification

| Check | Result |
| --- | --- |
| Server unit suite | 24 suites, 148 tests passed |
| Local replica-set integration suite (including F21/F22/F23) | 10 suites, 44 tests passed |
| Database migration and verification | 21 collections verified; prior Phase 3 demo records preserved without fabricated schedules |
| Server and client builds | Passed |
| Server lint | Passed with eight pre-existing warnings |
| Client lint | Passed |
| Browser workflow | Passed on 1440 × 900 and 375 × 812 |

The normal browser workflow verified invalid-duration feedback, the agreement preview, owner creation and submission, admin publication, two separate investors' checkout previews, successful funding settlement and actual due-dated receipts. No scheduled repayment payment was executed. Phone page overflow found during verification was corrected, and the workflow was repeated successfully.

The final browser demo database contained two investment schedules, ৳1,000 settled principal, ৳120 expected returns, and ৳1,120 aggregate expected repayment. The business account contained ৳1,000 and the transfer ledger had the two purchases and settlement only. The phone receipt displayed the maturity date, zero received payments and keyboard-accessible installment table. All temporary application and database processes were stopped after verification; the local replica-set files remain available for a fresh manual demo. Phase 5 awaits approval.

## Phase 5 — Scheduled investment repayments (F24)

Implementation is restricted to virtual repayment processing. The existing immutable Phase 4 schedules remain the source of expected principal, return and installment amounts. A one-minute NestJS reconciliation job visits funded repayment campaigns with a due installment. The job processes each campaign from its oldest outstanding installment forward and stops when available business funds cannot cover that installment.

### Financial processing and recovery

- A unique campaign and installment payment record tracks the full scheduled amount, funding commitment, progress, overdue history, default classification and completion. A unique investment and installment credit records each actual posted amount, timestamp and transfer.
- The entire installment must be covered by the business account before any investor payment is issued. A dedicated repayment reserve holds that amount. The business debit, reserve credit and funding marker commit together. Small installments (20 or fewer investment records) also credit all investors and complete in that transaction.
- Larger installments use bounded transactions of up to 20 investor credits, backed by the complete committed reserve. Every investor's entitlement is covered at the funding commitment. Individual wallet postings may be visible at different times while the installment is processing. The outstanding reserve cannot be used for subsequent business spending or other installments. The immutable schedule, durable posting cursor and unique transfer/credit records allow recovery after interruption. The campaign advances only when all credits reconcile and the reserve is empty. This approach avoids a single unbounded MongoDB transaction.
- Insufficient funds create an overdue event once, with zero investor transfers for that installment. The scheduler retries in chronological order. Administrators can retry or record a documented default on an overdue installment. A default preserves the original outstanding obligation and automatic retry.
- Final installment credits include principal. Fully repaid investments leave the active portfolio but remain in investment history, receipts and historical reporting. A repayment campaign may close only once all installments are paid (or the original unsuccessful funding refunds have completed).
- Persistent paid and overdue notification delivery uses the existing notification writer with deterministic recipient/event IDs and resumable delivery cursors. Financial transitions and their audit records share a database transaction. Delivery is asynchronous and can resume independently.

### Database and API changes

The migration adds `repayment_payments` and `repayment_credits`, a partial unique repayment reserve wallet identity, a due-campaign index and the repayment credit ledger classification. Previously settled Phase 4 schedules receive initial progress markers and their first due date. Historical legacy balances, receipts and earlier refund records remain intact. Synthetic income is permitted only in explicitly guarded local fixture code, with an individually referenced ledger credit. There is no production deposit endpoint in Phase 5.

| Endpoint | Access and purpose |
| --- | --- |
| GET `/api/campaigns/:id/repayments` | Owner of campaign or administrator; installment status and total credited |
| GET `/api/business/repayments?page=1` | Owner-scoped installment list |
| GET `/api/admin/repayments?page=1` | Administrator installment list |
| POST `/api/admin/repayments/:id/retry` | Administrator, same-origin session; retry the oldest outstanding installment |
| POST `/api/admin/repayments/:id/default` | Administrator, same-origin session; record a reason on an overdue installment |
| GET `/api/investments/:id/receipt` | Investor's original receipt with actual paid amounts, reserved amounts and installment statuses |

The existing owner and administrator campaign lifecycle panels show basic repayment status. Investor history and receipts show repayment completion and actual received amounts. The wallet ledger distinguishes repayment credits from refunds. Full dashboards remain assigned to Phase 6.

### Local demonstration

With the isolated replica set running, use PowerShell from `server`:

```powershell
$env:MONGODB_URI = 'mongodb://127.0.0.1:27028/?replicaSet=ftphase2'
$env:MONGODB_DATABASE = 'fundtogether_phase5_demo'
$env:SEED_ADMIN_PASSWORD = 'Synthetic-F24-Admin-2026'
$env:SEED_DEMO_PASSWORD = 'Synthetic-F24-Investor-2026'
pnpm.cmd build
node dist/database/database-cli.js migrate
node dist/database/database-cli.js verify
node dist/database/database-cli.js seed
node test/create-f24-demo.cjs
```

The fixture requires a local replica set and an empty repayment demo database; use a fresh suffix for another run. It creates three funded campaigns with explicit synthetic dates derived from calendar-month settlement rules and a recorded 120-taka synthetic business income credit. It prints links for a matured and fully paid campaign, a campaign with overdue principal, and a campaign with its first installment due. The due installment will be processed automatically after the API starts. Sign in using the seeded owner, investor and administrator accounts listed in Phase 4 (use the Phase 5 passwords above). Inspect receipts, wallet credits, the business and admin campaign status panels, notifications, default classification, and closure eligibility.

Run the Phase 5 integration and Phase 4 agreement regression tests:

```powershell
$env:F22_TEST_MONGODB_URI = 'mongodb://127.0.0.1:27028/?replicaSet=ftphase2'
pnpm.cmd test:e2e --runInBand repayment-agreements.e2e-spec.ts
```

### Phase 5 verification

| Check | Result |
| --- | --- |
| Backend unit suite | 24 suites, 149 tests passed |
| All local replica-set integration suites | 10 suites, 47 tests passed |
| Database migration and verification | 23 collections verified; repeated migration passed |
| Synthetic demo reconciliation | 12 wallets, 27 paired transfers and 57 ledger entries reconciled; no negative balances |
| Backend and frontend builds | Passed |
| Backend lint | Passed with eight existing warnings |
| Frontend lint | Passed |

The integration checks cover proportional payments, failed-transaction rollback, concurrent requests, missed payments and administrator-authorized retries, documented defaults, final principal repayment, historical receipt access, active-portfolio removal, repeated actual scheduler reconciliation, duplicate notification protection, and interruption and recovery of a 21-investment installment. The other integration suites cover legacy campaigns, financial records and earlier functionality.

The local demo database contains a matured campaign with 1,120 taka fully credited; an overdue campaign with two installments of 3,000 taka credited and its 13,000-taka maturity installment outstanding; and a campaign whose first 30-taka installment is due. Its synthetic income is recorded once in the business ledger. A full browser walkthrough and maximum-size load test have not been performed. Larger installments are fully financially reserved before credits begin, but ledger posting may span several transactions. Phase 6 remains pending approval.

## Phase 7 — Admin-approved simulated business deposits (F25)

The owner wallet page accepts a whole-taka deposit request and a reason, protected by a unique business/idempotency key. The admin overview shows pending and prior requests, with confirmable approval or rejection and recorded reasons. Approval checks the verified business and exact business wallet, validates the stored balance and upper limit, and commits the deposit status, virtual external funding credit, unique ledger reference, administrative audit and notification outbox in one transaction. Rejection has no ledger impact. Repeated approvals replay the original decision. Owner and investor sessions cannot approve requests. The existing repayment scheduler can consume approved funding on its next chronological retry.

The new `business_deposits` collection preserves request and decision history. The `business_deposit` ledger classification is separately reconciled from starter credits, repayments and transfers.

## Phase 6 — Dashboard and reporting integration

The existing business and admin overview pages and investor portfolio display role-scoped repayment summaries and paginated installment status. The investor portfolio shows actual returns and recovered principal independently, expected returns, repayment dates and agreed percentage, overdue amounts, refund history and fully repaid campaigns. The owner overview links to deposits and ledger; the admin overview links to campaign settlement, refunds, credit records, retries/defaults and audit. Financial activity reporting and CSV use the actual settlement, refund, credit and deposit decision times. The dashboard sums financial values with MongoDB decimal accumulation and formats whole-taka strings without floating-point conversion. A single read snapshot combines financial totals and repayment rows.

## Phase 8 — Final verification and demonstration

The full financial lifecycle and earlier feature suites run against disposable local databases. The final synthetic demonstration uses real application purchase, settlement, refund, deposit and repayment operations. Only local fixture dates are backdated. The maximum-unit load script can seed 100,000 one-unit investments with paired purchase ledger records and uses the real settlement, deposit and repayment services. It deliberately interrupts the second credit batch, then proves complete financial reservation, recovery, final credit totals and wallet reconciliation. The independent read-only ledger check verifies transfer pairs, approved deposit references and individual schedule amounts.

See the [final demonstration guide](./Financial%20Demonstration%20Guide.md) for commands, role credentials and API endpoints and the [financial implementation report](./Financial%20Implementation%20Report.md) for implementation logic.

Final verification completed with 150 unit tests and 48 integration tests, both production builds and lint checks, desktop and mobile browser checks, and repeat verification of 24 database collections. The maximum size test processed all 100,000 one-unit investments with 10,300,000 virtual taka posted after an intentionally interrupted batch. Independent ledger reconciliation verified 200,002 paired transfers and 400,007 ledger entries in that database. See the [final implementation report](./Financial%20Implementation%20Report.md) for detailed results, scope and limitations.

## Migration

Stop the API before migration. The database migration explicitly classifies historical wallets as investor accounts, creates partial unique owner indexes and an investment-debit-only unique index, then removes the corresponding obsolete indexes after verification. It preserves balances, IDs, ledger entries and unrelated indexes. The `transfers` collection has a unique reference, and transfer ledger entries have unique `(transferId, type)` pairs. Run migration and verification on a local database during development. The shared Atlas database is outside the development and testing environment.
