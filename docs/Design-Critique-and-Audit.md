# FundTogether design critique and audit

December 18, 2026 · branch `work/main-sync`

This document records the design critique and technical audit of the whole client app, and the agreed plan for fixing every finding. Nothing here has been implemented yet.

**Decisions so far**

- Fix all 34 findings, in the order under [Action plan](#action-plan).
- Carry the public side's product identity into the signed-in pages. Reuse the funding ticket and the budget split on receipts, live campaigns, and the purchase confirmation. Keep the dashboards calm.

## Scores

| Review | Score | Band |
|---|---|---|
| Technical audit | 16/20 (up from 15) | Good |
| Design critique (Nielsen heuristics) | 24/40 | Acceptable |

## How it was checked

- **Design review.** One reviewer examined every route as a guest, an admin, a verified owner, an unverified owner, and an investor, at 1440×900 and 390×844, and read the source. The reviewer did not see the detector output.
- **Detector and browser evidence.** A second reviewer ran Impeccable's detector over 90 source files and over 6 public pages at both widths. The detector's overlay was injected into a headless browser, and the reviewer measured signed-in pages for overflow, small targets, console errors, and failed requests.
- **Accessibility.** axe-core 4.14 ran the WCAG 2.2 AA rules on 48 renders: 24 routes at 390px and 1440px. Each route was also checked at 200% text size on a 768px viewport.
- **Data.** No data was changed. Login throttling (30 attempts per 15 minutes) delayed the signed-in checks, but every role was covered.
- **Not covered:** screen readers, Safari and Firefox, physical devices, slow networks, and the success and error states of actions that write data. Those states were reviewed from source only.

## Technical audit

| # | Dimension | Score | Key finding |
|---|---|---|---|
| 1 | Accessibility | 3 | axe found nothing on 48 renders. Purchase success and the insufficient-funds message are not announced, and the funding-bar track is 1.43:1. |
| 2 | Performance | 3 | The main bundle is 81 KB gzipped, routes load as 50 lazy chunks, and images are WebP. Slow networks were not tested. |
| 3 | Theming | 3 | Workspace pages use the colour tokens. About 25 literal colours remain, mostly error and warning boxes. |
| 4 | Responsive | 4 | No overflow in 48 renders or at 200% text. Every target meets WCAG 2.5.8. |
| 5 | Implementation integrity | 3 | No source findings. Live pages show only intended choices and minor single-word lines. The signed-in side looks generic. |

## Design critique

| # | Heuristic | Score | Key issue | Findings that earn the next point |
|---|---|---|---|---|
| 1 | Visibility of system status | 2 | Owner progress is shown three contradictory ways. Purchase success is not announced. Opening an application silently changes its status. | F4, F14, F17 |
| 2 | Match with the real world | 3 | Database IDs are used as references, dates use US order, and audit filters ask for an "Actor ID". | F10, F11 |
| 3 | User control and freedom | 3 | Logging in from a campaign loses the campaign. Admin decisions are final in one click. | F1, F5 |
| 4 | Consistency and standards | 2 | There are three step models, three admin decision patterns, and two taka formats. Onboarding uses a different shell from the workspace. | F4, F8, F9, F18 |
| 5 | Error prevention | 2 | Approve is preselected. A business can be approved with an unreviewed document. Publish has no confirmation. Locked fields look editable. | F1, F2, F7 |
| 6 | Recognition rather than recall | 3 | Wallet debits don't name the campaign. Workspace tabs vanish on public pages. | F12, F30 |
| 7 | Flexibility and efficiency | 2 | Admins have no age sort, bulk actions, or "next application". The audit trail is mostly logins. | F28, F31 |
| 8 | Aesthetic and minimalist design | 3 | Dashboards repeat figures. Application review has five equal green buttons. | F15, F16, F25 |
| 9 | Error recognition and recovery | 2 | Users see raw server errors. Insufficient funds is a dead end. There is no 404 page. | F3, F13, F19 |
| 10 | Help and documentation | 2 | Owners get no help with review time, next steps, or unit price. | F5, F32 |

### Design specificity

The public side is authored for this product. It has the Dhaka storefront with the overlapping funding ticket, lakh grouping, "virtual" on every amount, and a worked example shared with the calculator.

The signed-in side is generic. The dashboards use a stock layout of a figure strip and panels, and the onboarding screens use a common dark-rail stepper.

The moments that should teach the most look like ordinary forms. These are buying units, an owner's live campaign, and an admin's decision.

### What's working

- **Homepage funding ticket:** it teaches by doing. The budget split updates live on a fixed taka scale, and its figures match "How funding works" and the sample calculator.
- **Admin campaign re-review:** it shows what changed since version 1 next to the earlier feedback.
- **Printable platform report:** the most finished piece in the app.

### Detector evidence

- **Source scan:** 0 findings across 90 files. These rules match patterns in the code only.
- **Public pages:** URL scans covered 6 routes at 1280×800 and 390×844.
  - The cream background and the italic hero heading were flagged, but both are deliberate choices in DESIGN.md.
  - Single-word last lines appear on the footer line of every public page. At 390px they also appear on marketplace cards, the sample introduction, the register subtitle, and campaign locations. These are real but minor (F34).
- **Overlay:** the overlay injected on /marketplace and reported the same two patterns.
- **Signed-in pages:** no overflow, console errors, or failed requests.

## Findings

34 findings: 0 blocking (P0), 6 major (P1), 15 minor (P2), 13 polish (P3). In the H column, a number refers to the heuristic of that number.

| ID | P | H | Where | Problem | Fix |
|---|---|---|---|---|---|
| F1 | P1 | 5, 3 | `onboarding/AdminBusinessApplications.tsx:148`, `:252-262` | Business approval defaults to Approve, the reason is optional, and one click finalises it. A document still at "Uploaded" already reads "Accept". | Start with no decision. Use separate Approve and Reject buttons. Block Approve until every document has a saved decision. Confirm with a summary. |
| F2 | P1 | 5 | `campaigns/AdminCampaignReview.tsx:22`, `:55-66` | "Approve and publish" is preselected and publishes immediately. | Use the same decision pattern, plus a confirmation that names the campaign, target, units, and duration. |
| F3 | P1 | 9 | `Login.tsx:58`, `api/client.ts:47-54`, `campaigns/PublishedCampaignPage.tsx:33`, `:72` | Users see raw server messages such as "ThrottlerException: Too Many Requests" and "Invalid ObjectId…". | Map 429, 400, and 404 to plain messages. Add a "Campaign not found" state. |
| F4 | P1 | 1, 4 | `BusinessProfileSetup.tsx:172-200`, `:566`; `onboarding/RegistrationStatus.tsx:27`; `auth/BusinessOwnerHome.tsx` | Three progress trackers disagree, and two status words ("Submitted" and "Under review") describe the same state. | Build one step component driven by the application state, with admin review as its own step. |
| F5 | P1 | 3, 6, 10 | `campaigns/PublishedCampaignPage.tsx:238-247`, `Login.tsx` | The guest buy panel offers only "Log in as an investor", and login then lands on /investor instead of the campaign. | Return to the campaign after login. Offer "Create investor account" and explain the ৳1,00,000 virtual budget. |
| F6 | P1 | 1, 8 | `campaigns/CampaignDraftPage.tsx:170-200`, `:255` | A live campaign is shown as a greyed-out locked form. | Show a campaign summary with the funding bar, raised and target, units sold, investors, and deadline, plus links to the public page and analytics. |
| F7 | P2 | 5 | `BusinessProfileSetup.tsx:577` | Locked fields look editable, and "Save changes" stays primary. | Show locked fields as read-only text and hide Save. |
| F8 | P2 | 4 | `onboarding/AdminProfileChanges.tsx:66-75` | Profile changes use a third, ad-hoc admin decision pattern. | Use one shared review-decision component for applications, campaigns, and profile changes. |
| F9 | P2 | 4 | `analytics/analytics-display.ts:3`, `:37` | Analytics shows ৳150,000 and ৳8,333.33. | Use the shared ৳1,50,000 formatter and round to whole taka. |
| F10 | P2 | 2, 4 | `investments/InvestmentReceiptPage.tsx:29`, `onboarding/RegistrationStatus.tsx:36`, `campaigns/PublishedCampaignPage.tsx:222`, `onboarding/AdminProfileChanges.tsx:44` | Date formats (12/16/2026 vs 16 Dec 2026) and timezones are mixed. | Use one formatter, e.g. "16 Dec 2026, 10:25 AM (Dhaka)". |
| F11 | P2 | 2 | Receipts, application reference, audit filters | Database IDs appear as user-facing references. | Use short references such as FT-2026-0058. Filter the audit trail by actor and entity name. |
| F12 | P2 | 6 | `wallet/WalletLedgerPage.tsx:46` | Debits read only "Investment debit". | Show the campaign and units on each debit, with a link to its receipt. |
| F13 | P2 | 9, 10 | `campaigns/InvestmentCheckout.tsx:148-150` | Insufficient funds is a dead end and is not announced. | Show the affordable quantity with a set-to-max action. Explain the budget and use a live region. |
| F14 | P2 | 1 | `campaigns/InvestmentCheckout.tsx:158-171` | Purchase success is neither focused nor announced. | Move focus to the result and set role=status. Show the new funding percentage and the investor's stake. |
| F15 | P2 | 8 | `auth/AdminOverview.tsx` | Review queues sit below the figures, about 1,000px down on phones. Turnaround is unexplained. | Lead with the queues. Explain how many decisions turnaround covers. |
| F16 | P2 | 8 | `onboarding/AdminBusinessApplications.tsx:103` | Four equal green Save buttons sit beside Approve, and small files show "0.00 MB". | Make Save secondary or autosave. Show sizes in KB. |
| F17 | P2 | 1 | Admin applications | Opening a submitted application silently starts its review. | Add an explicit "Start review" action, or a notice in the queue. |
| F18 | P2 | 4 | `BusinessRegistration.tsx`, `BusinessProfileSetup.tsx`, `onboarding/RegistrationStatus.tsx` | Onboarding uses its own shell, shows the public footer on signed-in pages, and uses Title Case. | Move onboarding into the workspace shell and use sentence case. |
| F19 | P2 | 9 | `AppRouter.tsx:392` | Unknown URLs show the homepage. | Add a not-found page. |
| F20 | P2 | Trust | Homepage and marketplace default | Test-named campaigns at 0% lead the listings. | Curate the homepage preview and clean the data. |
| F21 | P2 | 2 | `campaigns/PublishedCampaignPage.tsx:205-223` | An empty verified-documents block sits beside the "Verified business" badge. The location repeats, and the sector label differs from the marketplace. | Hide the empty block, de-duplicate the location, and use the shared sector label. |
| F22 | P3 | 4 | Login, `Marketplace.tsx:341`, InvestmentCheckout, and others | About 25 literal colours bypass the tokens. | Add error, warning, and success tokens. |
| F23 | P3 | 5 | `Marketplace.tsx` | Division and district are free text, and the empty state shows two reset actions. | Use selects and one reset action. |
| F24 | P3 | 4 | Header and campaign flows | The create actions have many names. | Use one verb per action. |
| F25 | P3 | 8 | `auth/AccountHome.tsx`, `auth/BusinessOwnerHome.tsx` | Dashboards repeat equal figures, and small counts are drawn as identical bars. | Collapse equal tiles and show small counts as numbers. |
| F26 | P3 | 4 | `CampaignDetails.tsx` | The sample needs a button press while the homepage ticket updates live. | Update the sample live. |
| F27 | P3 | Accessibility | `funding/FundingBar.tsx`, `funding/AllocationBar.tsx` | The bar track is 1.43:1 and the yellow segment is 1.42:1 (WCAG 1.4.11). | Darken the track or outline it, and outline the yellow segment. |
| F28 | P3 | 7 | Admin queues, audit trail | There is no age sort, bulk action, or "next application". Logins flood the audit trail. | Add decide-and-next and an age sort. Hide sign-ins by default. |
| F29 | P3 | 8 | `reports/AdminReports.tsx` | The volume chart is clipped at 1440px. | Fit it to the panel or add a scroll shadow. |
| F30 | P3 | 6 | `layout/SiteHeader.tsx:29-30` | Workspace tabs vanish on public pages. | Keep the tabs, or add a wallet chip for investors. |
| F31 | P3 | 8 | Admin navigation | Six tabs sit alongside duplicate links. | Remove the duplicates and group the business reviews. |
| F32 | P3 | 10 | `auth/BusinessOwnerHome.tsx` | Owners under review get no review-time expectation or next step. | Show the expected time, a notification promise, and something useful to do meanwhile. |
| F33 | P3 | 4 | `analytics/BusinessAnalytics.tsx` | The selects are unstyled, the AI tab is unexplained, and an empty conversion row still shows. | Use the shared select, add a one-line explanation, and hide empty rows. |
| F34 | P3 | 8 | Public footer, marketplace cards, sample, register | Single words fall onto the last line at 390px. | Apply `text-wrap: pretty` to body copy and balance card headings. |

## Personas

- **First-time investor**
  - A campaign offers no sign-up and no explanation of the virtual budget.
  - At ৳1,100 left, "insufficient funds" is a dead end.
  - The receipt shows a 32-character reference and a US-format date.
- **Keyboard and screen-reader user**
  - Purchase success and the funds message are not announced.
  - Irreversible admin actions show no summary first.
  - The bar track and the yellow segment fall below 3:1.
- **Admin power user**
  - There is no decide-and-next, age sort, or bulk action.
  - The audit trail is mostly logins, and the queues sit below the figures.
  - Publish takes one click.
- **Phone user**
  - The buy panel is about 1,500px down, with no sticky bar.
  - The admin tabs wrap onto two rows.
  - Application review is a 3,000px scroll.
- **First-time business owner** (PRODUCT.md)
  - Three different trackers appear.
  - "Step 2 of 4" sits next to locked fields that look editable.
  - There is no review-time expectation.
  - The live campaign is shown as a locked form.
  - Analytics uses a different taka format.
- **Administrator processing the queue** (PRODUCT.md)
  - Opening an application silently starts its review.
  - An unreviewed document already reads "Accept" while "Approve business" is preselected.
  - Profile changes use a different decision pattern.

## Questions to consider

- Why does buying units end in a small box in a sidebar instead of showing what the money did to the campaign and the portfolio?
- What would "your campaign is live" look like if it were designed first rather than derived from the edit form?
- How far should the ticket and budget-split ideas reach into receipts, live campaigns, and purchases? (The direction is decided: bring them in.)
- Would admins decide better if every decision started empty and required a reason for either outcome?

## Action plan

Work through these in order. Each step names the Impeccable command and the findings it covers. Every step should be checked against the method above before moving on.

1. **Admin decision safety** (`/impeccable harden`): F1, F2, F8, F17, F16.
   - Build one shared review-decision component that starts empty.
   - Give it explicit Approve and Reject buttons, require a reason to reject, and show a confirmation summary.
   - Block Approve until every document has a decision.
   - Make starting a review an explicit action.
2. **Error messages and recovery** (`/impeccable clarify`): F3, F13, F19, F21, F24.
   - Map server errors to plain messages.
   - Add the "Campaign not found" state and a 404 page.
   - Make the insufficient-funds path recoverable.
   - Use one verb per create action.
3. **Investor path** (`/impeccable onboard`): F5, F14, F12, F30.
   - Return users to the campaign after login, and offer a sign-up option with the virtual budget explained.
   - Announce purchase success and show the new funding percentage and stake.
   - Name the campaign on each ledger debit.
   - Add a wallet chip on public pages.
4. **Owner flow** (`/impeccable shape`, then `/impeccable layout`): F4, F6, F7, F18, F32.
   - Build one state-driven progress tracker.
   - Design a "your campaign is live" summary page.
   - Show locked fields as read-only.
   - Move onboarding into the workspace shell.
   - Give review-time guidance.
5. **Product identity in the signed-in pages** (`/impeccable shape`, then `/impeccable bolder`): F6, F14, plus receipts.
   - Bring the funding ticket and budget split into the purchase confirmation, receipts, and the live-campaign page.
   - Keep dashboards calm, and reorder the admin overview so the queues come first (F15).
6. **Formats and references** (`/impeccable clarify`): F9, F10, F11.
   - Use one taka formatter and one Dhaka date formatter.
   - Replace database IDs with short human references.
7. **Admin efficiency** (`/impeccable layout`): F28, F31, F29.
   - Add decide-and-next and an age sort.
   - Hide sign-ins in the audit trail by default.
   - Remove duplicate navigation and fix the clipped report chart.
8. **Colour and contrast** (`/impeccable colorize`): F22, F27.
   - Add error, warning, and success tokens.
   - Raise the funding-bar track and the yellow segment to 3:1.
9. **Content and dashboards** (`/impeccable distill`): F20, F25, F33, F23, F26.
   - Curate the homepage preview and clean the test data.
   - Collapse repeated figures.
   - Tidy analytics and the marketplace filters.
   - Make the sample update live.
10. **Typesetting** (`/impeccable typeset`): F34. Apply `text-wrap: pretty` to body copy and balance card headings.
11. **Final pass** (`/impeccable polish`): then re-run `/impeccable audit` and `/impeccable critique` to measure the change.

## Saved records

- Critique snapshot: `client/.impeccable/critique/2026-12-17T21-59-07Z__src.md`
- Audit report: `.impeccable/audit/2026-12-17T21-59-07Z__project.md`
- Earlier evidence and fixes: [UI-Audit.md](UI-Audit.md)
