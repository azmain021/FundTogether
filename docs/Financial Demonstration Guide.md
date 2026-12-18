# FundTogether — final pseudo-banking demonstration

All amounts and external income are simulated virtual taka. The final demonstration uses an isolated replica set and a dedicated database. The shared Atlas database is outside this workflow.

## Local setup (Windows PowerShell)

Install the existing dependencies with `pnpm.cmd install` from the repository root. Use an installed MongoDB executable (the earlier phases use MongoDB 8.0.17 under the temporary directory).

```powershell
$mongoRoot = Join-Path $env:TEMP 'fundtogether-f23-mongo'
$mongoExe = Join-Path $mongoRoot 'mongod.exe'
$mongoData = Join-Path $mongoRoot 'data'
New-Item -ItemType Directory -Force -Path $mongoData | Out-Null
# If the local replica set is already running on 27028, skip this step.
Start-Process -FilePath $mongoExe -ArgumentList @('--dbpath', ('"' + $mongoData + '"'), '--port', '27028', '--bind_ip', '127.0.0.1', '--replSet', 'ftphase2', '--logpath', ('"' + (Join-Path $mongoRoot 'mongod-final.log') + '"'), '--logappend') -WindowStyle Hidden
```

The existing data directory already contains the initialized `ftphase2` replica set. For a fresh empty local data directory, run `mongosh mongodb://127.0.0.1:27028/admin --eval 'rs.initiate({_id:"ftphase2",members:[{_id:0,host:"127.0.0.1:27028"}]})'` once and wait for it to become primary. Set the database name and URI explicitly before running any database command.

From the repository root:

```powershell
Set-Location server
$env:MONGODB_URI = 'mongodb://127.0.0.1:27028/?replicaSet=ftphase2'
$env:MONGODB_DATABASE = 'fundtogether_final_demo'
$env:SEED_DEMO_PASSWORD = 'Synthetic-Final-Investor-2026'
$env:SEED_ADMIN_PASSWORD = 'Synthetic-Final-Admin-2026'
$env:STARTER_CREDIT = '100000'
pnpm.cmd build
node dist/database/database-cli.js migrate
node dist/database/database-cli.js verify
node dist/database/database-cli.js seed
node test/create-final-demo.cjs
pnpm.cmd start:prod
```

The final demo already exists after successful fixture creation. Skip the seed and fixture creation commands when reusing it. To create another demo, use a new database name such as `fundtogether_final_demo_second`. The script refuses to overwrite existing repayment fixtures.

In a separate PowerShell terminal from the repository root:

```powershell
Set-Location client
pnpm.cmd dev --host 127.0.0.1 --port 5173 --strictPort
```

Open http://127.0.0.1:5173/. The API runs at http://127.0.0.1:3000/api. Keep the explicit local URI and database environment in the backend terminal. Ctrl+C stops each web process.

## Synthetic accounts

| Role | Email | Password |
| --- | --- | --- |
| Administrator | ft-demo-admin@example.test | Synthetic-Final-Admin-2026 |
| Business owner | ft-demo-owner@example.test | Synthetic-Final-Investor-2026 |
| Investor 1 | ft-demo-investor-1@example.test | Synthetic-Final-Investor-2026 |
| Investor 2 | ft-demo-investor-2@example.test | Synthetic-Final-Investor-2026 |

## Role walkthrough

1. **Investor:** sign in as investor 1, open the marketplace, inspect active escrow fundraising, agreed annual return and maturity terms. Open portfolio and filter installments by overdue or paid. History preserves expired/refunded and fully repaid purchases. Inspect the original receipt and wallet ledger for actual refund and repayment credit entries. Investor 2 purchased more units and receives proportionally larger repayments.
2. **Owner:** sign in as the owner, open the overview and wallet. The overview shows outstanding principal and returns, paid/overdue counts, payment dates, settled funding and virtual balance. The wallet displays an approved 120-taka simulated deposit and a pending 13,000-taka deposit. Request a positive whole-taka simulated deposit with a reason. The balance increases only after administrator approval.
3. **Administrator:** sign in as admin, review pending deposits on the overview. Approve the 13,000-taka request with a reason to cover outstanding maturity principal. Repeated approval attempts retain the original decision and credit. The scheduler retries every minute; the admin can also use the repayment retry control. Classify an overdue installment as defaulted with a documented reason if desired. View ledger, audit records, notifications and date-filtered reports. Reject a separate request to observe zero credit.
4. **Closure:** after all credits post, the originally overdue campaign has a completed repayment schedule and its investment principal is returned. The owner can close it in campaign details. The matured demo is already eligible for closure. The expired demo shows the original refund and remains historically visible.

The seed creates an active fundraising campaign, an expired/refunded campaign, a funded campaign with future obligations, a due installment, a matured/fully repaid campaign and an overdue maturity campaign. The scheduler may process the due installment immediately after startup. Fixture dates are deliberately backdated only in this local demonstration.

## API additions

All paths are relative to `/api`. Protected paths require a session cookie. Financial writes require same-origin browser requests and explicit role authorization.

| Method | Path | Role |
| --- | --- | --- |
| GET | /business/wallet/me | Owner |
| GET | /business/wallet/me/ledger | Owner |
| GET | /business/wallet/transactions/:id/receipt | Owner |
| GET | /campaigns/:id/settlement | Authorized campaign access |
| POST | /campaigns/:id/cancel | Admin, documented reason |
| POST | /campaigns/repayment-preview | Authenticated investor/owner/admin |
| GET | /investments/:id/receipt | Investor, own records |
| GET | /campaigns/:id/repayments | Owner or admin |
| GET | /business/repayments | Owner |
| GET | /admin/repayments | Admin |
| POST | /admin/repayments/:id/retry | Admin |
| POST | /admin/repayments/:id/default | Admin, reason |
| GET | /business/deposits?page=1&status=pending | Owner |
| POST | /business/deposits | Owner |
| GET | /admin/deposits?page=1&status=pending | Admin |
| POST | /admin/deposits/:id/decision | Admin |
| GET | /financial/overview?page=1&status=overdue | Role-scoped |
| GET | /financial/ledger?page=1 | Admin |
| GET | /admin/reports/overview?from=&to= | Admin |
| GET | /admin/reports/overview.csv?from=&to= | Admin |
| GET | /admin/wallets/accounts/:walletId/reconcile | Admin |

Deposit request body: `{ "amount": 120, "reason": "Simulated business income", "idempotencyKey": "<UUID>" }`. Decision body: `{ "decision": "approved", "reason": "Approved simulated income" }` or `"rejected"`. The two operations are distinct, and the database enforces single credit per request.

## Automated verification

From `server`:

```powershell
$localUri = 'mongodb://127.0.0.1:27028/?replicaSet=ftphase2'
foreach ($feature in @('F8','F9','F10','F18','F19','F20','F21','F22','F23')) {
  [Environment]::SetEnvironmentVariable("${feature}_TEST_MONGODB_URI", $localUri, 'Process')
}
pnpm.cmd test --runInBand
pnpm.cmd test:e2e --runInBand
pnpm.cmd build
pnpm.cmd lint
# Browser check against running final demo; uses installed Chrome.
node test/final-browser-check.cjs
```

Run `pnpm.cmd build` and `pnpm.cmd lint` from `client` as well.

For the maximum-unit load test, choose a fresh, entirely separate database:

```powershell
$env:MONGODB_URI = 'mongodb://127.0.0.1:27028/?replicaSet=ftphase2'
$env:MONGODB_DATABASE = 'fundtogether_load_fresh'
$env:F24_LOAD_INVESTMENTS = '100000'
node test/repayment-load.cjs
node test/verify-financial-ledger.cjs
```

The load fixture synthesizes original purchase records, immutable schedules and paired escrow ledger entries in bounded batches. Settlement, deposit approval, installment reservation, interrupted credit recovery and reconciliation then execute the application services. Use 10000 to repeat the shorter maximum-unit test. A maximum-unit campaign allows 100,000 one-unit investment records.

To reconcile the existing final demo, set `MONGODB_DATABASE=fundtogether_final_demo` in the local server terminal and run `node test/verify-financial-ledger.cjs`. The verifier is read-only. See the [final implementation report](./Financial%20Implementation%20Report.md) for measured results.
