# FundTogether UI audit

## Dashboard routing

Sign-in and the signed-in FundTogether wordmark lead to the role dashboard. The owner overview keeps the verification status and next action in view. Chromium verified live sign-ins and both wordmarks for admins, owners, and investors at 390px and 1440px. Fixtures covered all owner verification states, retry, guest redirects, and failed login at 320px. Client build and lint passed.

## Admin overview

The admin landing page shows platform metrics, three review queues, and recent audit activity using the existing admin APIs. Chromium fixtures verified the queue and report links, loading, refresh and keyboard focus, partial failures, empty activity, and investor access denial. Layouts fit from 320px to 1440px, including 200% text size at 768px. A signed-in check against the live API verified the dashboard at 390px and 1440px. Client build and lint passed.

Removed the repeated simulation notices from public pages, onboarding, purchase screens, receipts, and analytics. Virtual amounts and sample campaigns remain labeled. Chromium fixtures checked nine routes at 390px and 1440px, including the sample calculator and checkout entry.

The original light palette is restored. The homepage funding band and shared footer use light olive, the funding example uses warm paper, and the storefront uses its original colors. Chromium fixtures verified the homepage and marketplace at 390px and 1440px, including text contrast and keyboard navigation between the footer and workflow. Client build and lint passed.

## Admin document review

Application documents no longer embed a PDF viewer. Verification documents form one ruled list. On desktop, each row shows the document, file details, and Preview and Download links beside its decision, reviewer note, and Save control, under a single column header. Rows stack with visible labels on phones. The placeholder marks the note as required for replacement or rejection. Chromium fixtures verified keyboard focus, the new-tab preview request, the attachment download, row layout at 320, 390, 768, and 1440px with no horizontal overflow, the required note on rejection, a failed save, and a successful retry. Client build and lint passed. Live documents and other browser engines remain release checks.

## Dashboards and compact review

The admin overview adds four chart panels: virtual purchases over the last 30 days, the campaigns closest to target, campaigns by status, and virtual funding by sector. The business overview now shows a full dashboard for verified owners. It includes a funding snapshot, funds raised over the last 30 days, campaign progress, a list of campaigns needing action, campaigns by status, and investor interest. Unverified owners see a four-step verification progress panel with the remaining document tasks. The application decision form now uses a single compact row.

Client build, lint, and Impeccable's detector passed. Chromium fixtures with synthetic API data rendered the admin overview, the verified owner dashboard, and the owner's changes-requested state at 390 and 1440px with no horizontal overflow or page errors. The admin chart showed 30 daily bars, a hover tooltip, and an arrow-key readout in its live region. The document and application decision check also passed at 320, 390, 768, and 1440px. Live analytics data, empty dashboards for new owners, and other browser engines remain release checks.

## Investor overview

The investor account page is now an overview dashboard. It shows the wallet balance, the total invested with its share of the virtual budget, campaigns backed, and the purchase count over the last 30 days. Panels cover daily purchases, holdings with campaign funding progress, allocation by sector, the watchlist, and the five most recent purchases with receipt links. Report and dashboard taka figures now use the same South Asian grouping as the wallet.

Client build, lint, and Impeccable's detector passed. Chromium fixtures with synthetic data rendered an active investor with 26 purchases across two history pages and a new investor with no activity at 390 and 1440px, with no horizontal overflow or page errors. The admin, owner, and document review checks were rerun after the formatter change and passed. Live data and other browser engines remain release checks.

## Admin queue filters

The business application and campaign review filters offer All statuses. Application review keeps Awaiting review as its default. Campaign review keeps Pending review as its default, adds a Rejected filter, and lists every non-draft campaign under All, newest first. Each row offers Review only while a decision is pending and View otherwise. Client build and lint, the server build, and 40 campaign and onboarding unit tests passed. A signed-in admin check against the live API returned 20 campaigns under All and showed both filters at 1440px.

## Compact dashboards

The admin, business, and investor overviews use a compact title, an eight-figure statistic strip with changes from the previous 30 days, and a three-column panel grid. The daily chart switches between amount and purchase count. New panels show business verification by status for admins, each campaign's funding over the last 30 days for owners, and investment by campaign status for investors. Recent activity omits admin sign-ins. Report amounts with decimals, such as average purchase, are now rounded. Previously they crashed the business overview.

Client build, lint, and Impeccable's detector passed. Signed-in Chromium checks against the live API and seeded data covered all three dashboards at 390, 1024, and 1440px with no horizontal overflow or page errors, including the measure switch.

## Printable platform report

Platform reports offer **Download PDF** next to **Download CSV**. The button opens `/admin/reports/print` with the selected dates and the Save as PDF dialog. The A4 report includes a masthead with the range and generation time, eight summary figures, a purchase volume chart, campaign and verification breakdowns, review outcomes, the application backlog, funding by sector, and daily totals. Its page footer reads "FundTogether platform report" with the page number. The browser suggests a file name containing the report dates.

Client build, lint, and Impeccable's detector passed. Chromium's print engine rendered the all-time and 1–18 Dec reports against the live API as two A4 pages each, with the taka symbol, chart colours, and the repeating table header preserved. Other browsers' print engines remain release checks.

## Workspace page pass

All admin, business, and investor pages share the compact workspace shell. The pass replaced oversized titles, removed redundant back links, reduced card padding, and dropped the public footer from signed-in pages. It also mapped 445 legacy colour classes to design tokens, styled the remaining native selects, and rewrote all-caps table headers in sentence case. Owner and admin campaign lists show funding progress and status chips. The admin campaign review has a figure strip and a single-row decision form. Application profiles show readable labels, and audit rows are compact.

Client build, lint, and Impeccable's detector passed with no findings beyond existing advisories. Signed-in Chromium checks against the live API and seeded data covered 23 routes across admin, owner, and investor accounts at 390 and 1440px, with no horizontal overflow.

## Audit fixes

These fixes follow the December 18 audit (15/20).

- **Contrast:** onboarding sidebars use light text on the dark panel, restoring contrast that dropped to 1.11:1 during the colour-token mapping.
- **Keyboard and voice access:** scrollable tables are focusable named regions. Campaign list actions and the watchlist button have accessible names that begin with their visible text, and the watchlist heart is an SVG icon instead of a glyph.
- **Layout:** decision forms use flexible columns, so the application detail no longer overflows at 200% text.
- **Targets:** header account links, small text actions, and checkboxes meet the 44px target or sit inside full-height labels.
- **Onboarding type:** the onboarding screens drop eyebrow labels, decorative blur and ring shapes, heavy shadows, and 24px corners. They use sentence-case headings and labels, the shared select, and type-scale sizes.
- **Tokens and data loading:** status chip tones derive from the error and highlight tokens, and DESIGN.md records the compact workspace type and radius steps. The investor overview loads history pages in parallel.

Client build, lint, and Impeccable's detector passed, with 0 findings and 0 advisories. axe-core 4.14 (WCAG 2.2 AA tags) reported no violations across 48 renders of 24 routes at 390 and 1440px for guest, admin, owner, and investor sessions, plus the pending-owner onboarding page. No route overflowed at 200% text size on a 768px viewport. The remaining sub-24px controls are 20px checkboxes inside 44px labels and inline text links, which WCAG 2.5.8 exempts. Screen readers, other browser engines, and physical devices remain release checks.

## Marketplace pickers and route motion

Sector and Sort by use styled native selects, with a browser-native menu fallback. More filters retains its disclosure state as values change. The route reveal applies to new paths and initial loads, while marketplace filter updates retain focus and avoid restarting the page animation.

Client build and lint passed. Chromium fixtures checked mouse, emulated touch, Escape, URL persistence, filter clearing, first entry, lazy campaign navigation, browser back, and reduced motion at 390px and 1440px. The route reveal was sampled across its 340ms duration. Native selection changes retained focus and scroll in the fixture. The styled picker fallback remains to be checked in other browser engines.

## Public discovery and footer

The homepage now presents How funding works before Published campaigns. The workflow uses the same fictional Shobuj Bazar amounts as the calculator and places its sample link after the three steps. Campaign amounts reflow when the available space narrows. Marketplace visitors can choose a funding status directly, and the desktop records align identity, funding, and status across rows. The shared footer groups discovery and role-appropriate account links.

Client build, lint, and Impeccable's layout scan passed. Chromium fixtures covered home and marketplace at 320, 390, 768, 1024, and 1440px, plus 200% root text size at 768px. The pass covered one and three records, a long title and a large target, loading, empty and retry states, keyboard focus after anchor navigation and filter reset, funding-status persistence after reload, and reduced motion. Footer checks included guest, investor, and owner sessions, the sample, a published campaign, and business registration. This pass used synthetic API data.

## Typography

Newsreader Display gives the public headlines an editorial tone, with an italic second line in the hero. Source Sans 3 carries the wordmark, workspace titles, prose, controls, and financial figures. The upright and italic display fonts are local WOFF2 files, and the italic loads on the homepage.

Client build and lint passed, and Impeccable's typography scan returned no findings for the changed surfaces. Chromium fixtures checked the homepage, marketplace, sample, published campaign, investor account, and admin audit trail at 320, 390, 768, 960, and 1440px. All six routes also fit at 200% root text size on a 768px viewport. The pass checked keyboard focus on the header and menu, marketplace loading, empty and error states, and the fallback when the display font failed to load. Other browsers remain release checks.

The header no longer includes How it works or the role links that duplicate the workspace tabs. Marketplace sits beside the wordmark. Signed-in users see notifications, their name, and Log out. Chromium fixtures verified guest, investor, owner, and admin headers at 390, 1024, and 1440px, including the mobile menu, with no horizontal overflow. Client build and lint passed.

## Earlier homepage campaign preview pass

The published campaign preview now groups virtual raised amount, target, unit price, and progress in a compact record. The business name appears separately when it differs from the title. The funding workflow runs across wide screens and stacks on phones, with a direct link to the public sample.

Client build and lint passed. Chromium rendered zero, one, and three campaigns at 320, 390, 768, and 1440px, including a long title and large amounts. At 200% text size on a 768px viewport, the funding figures stacked below the campaign title. The pass verified keyboard navigation, loading, empty, and retry states with focus restoration. The existing localhost app also showed one campaign from the live public feed.

## Funding allocation refinement

The homepage ticket now shows how its simulated total splits among inventory, setup, equipment, and operations. The chart and exact amounts update together. The full sample carries the selected amount and matches the category order, while sample and published funding progress show a labeled percentage ruler.

Client build and lint passed. Twenty Chromium fixture renders covered home, sample, public campaign, investor checkout, and marketplace at 320, 390, 768, and 1440px. Keyboard and emulated touch changed units, the sample carried the amount forward, and clearing the sample input cleared the allocation. A rapid reversal settled on the latest selection. Frame captures confirmed immediate slider feedback and a 340 ms budget transition in normal motion, with an instant update in reduced motion. Fixture testing leaves live data writes and additional browser engines for release verification.

## December 18 redesign

The clean main branch showed a promotional hero with a grid background, fixed example figures, and separate navigation on many pages. The redesign replaces the first impression with a working virtual-unit ticket layered over an illustrated local shop. It brings the published records into the homepage and keeps campaign creation equally prominent.

| Surface | Current treatment |
| --- | --- |
| Home, sample, marketplace, published campaign | Illustrated funding ticket, linked budget example, comparable marketplace rows, visible funding status, and an in-page virtual purchase link. |
| Login, recovery, registration, and account security | Shared navigation and light form surfaces. Investor and business registration remain separate. |
| Investor account, holdings, history, wallet, receipts | Shared workspace links and tabular virtual-taka figures. The purchase dialog handles uncertain outcomes and retains the retry path. |
| Owner account, profile, documents, campaigns, analytics | Verification-aware entry from main, shared workspace links, compact application steps, and readable campaign progress. |
| Admin applications, profile changes, campaign reviews, reports, audit trail | Shared role navigation preserves the latest profile change queue and review actions. |

## Verification

- Client build, lint, and `git diff --check` passed. Impeccable's source scan found 25 advisories and zero primary findings.
- Chromium fixtures covered 34 route and state combinations across 111 renders at 320, 390, 768, and 1440px. The pass found no page-wide overflow or uncaught browser errors.
- Verified an intermediate funding animation frame, instant reduced-motion updates, keyboard and emulated touch input, the amount carried into the public sample, marketplace empty and failed states, checkout validation and Escape focus return, and access to the new profile review actions. At 390×844 the ticket amount fits on screen and the sample calculator appears before the image. Four main surfaces also passed a 200% root text-size smoke check at 768px.
- The browser checks used synthetic API responses. Live Atlas writes, the remaining browser engines, physical devices, browser-native zoom, and screen-reader use remain release checks.

## Artwork

The storefront is an original illustrative image generated with the built-in ImageGen tool for the fictional Shobuj Bazar campaign. The prompt specified a hand-built miniature Dhaka grocery with teal shutters, produce crates, a yellow studio stage, and dramatic afternoon shadow, with no signage or text. [Large WebP](../client/public/images/shobuj-bazar-model.webp) · [Small WebP](../client/public/images/shobuj-bazar-model-small.webp)

## Release review

1. Replay the owner verification and profile change flow through the administrator's decision. Publish a campaign and follow it as a guest and an investor.
2. Check mobile focus, empty data, availability changes, uncertain purchase, receipt print, and stale review states against a test database.
3. Run build and lint, inspect motion with and without reduced motion, and verify narrow layouts and long records. Repeat on Safari, Firefox, a physical phone, and a screen reader.
