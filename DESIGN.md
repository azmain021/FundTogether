---
name: FundTogether
description: A funding workshop for learning how Bangladeshi businesses raise virtual capital.
colors:
  canvas: "#F8F8F0"
  paper: "#FFFEF5"
  surface: "#FFFFFF"
  quiet: "#EDF0E5"
  ink: "#18281F"
  muted: "#485951"
  rule: "#D4DACE"
  control: "#68796E"
  primary: "#0B5946"
  data: "#14816C"
  highlight: "#F5D658"
  focus: "#086650"
  error: "#A52C28"
typography:
  display:
    fontFamily: "Newsreader"
    fontSize: "clamp(3.1rem, 7.25vw, 6rem)"
    fontWeight: 550
    lineHeight: 1.05
  public-title:
    fontFamily: "Newsreader"
    fontSize: "clamp(2.125rem, 4.3vw, 3.625rem)"
    fontWeight: 550
    lineHeight: 1.04
  page:
    fontFamily: "Source Sans 3"
    fontSize: "clamp(1.9rem, 4vw, 3.25rem)"
    fontWeight: 720
    lineHeight: 1.08
  section:
    fontFamily: "Newsreader"
    fontSize: "clamp(1.95rem, 3.25vw, 2.875rem)"
    fontWeight: 550
    lineHeight: 1.08
  caption:
    fontSize: "0.875rem"
  record:
    fontSize: "1.125rem"
  wordmark:
    fontFamily: "Source Sans 3"
    fontSize: "1.25rem"
  compact-wordmark:
    fontFamily: "Source Sans 3"
    fontSize: "1.0625rem"
  intro:
    fontSize: "clamp(1.125rem, 1.7vw, 1.375rem)"
  total:
    fontSize: "clamp(1.3rem, 3vw, 1.75rem)"
  body:
    fontFamily: "Source Sans 3"
    fontSize: "1rem"
    lineHeight: 1.5
  workspace-title:
    fontFamily: "Source Sans 3"
    fontSize: "clamp(1.6rem, 2.6vw, 2.1rem)"
  figure:
    fontFamily: "Source Sans 3"
    fontSize: "clamp(1.2rem, 1.9vw, 1.5rem)"
  chart-total:
    fontFamily: "Source Sans 3"
    fontSize: "clamp(1.25rem, 2.2vw, 1.5rem)"
  dense:
    fontSize: "0.9375rem"
  meta:
    fontSize: "0.8125rem"
  micro:
    fontSize: "0.75rem"
rounded:
  plot: "2px"
  state: "4px"
  input-track: "6px"
  control: "7px"
  surface: "12px"
  surface-inset: "11px"
  visual: "14px"
  pill: "999px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    height: "44px"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "44px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "44px"
---

# FundTogether design system

FundTogether is a light funding workshop. Pair the warm paper surface and forest-green controls with a golden photographic stage in public discovery. Use olive-tinted table headers, aligned amounts, and teal data marks in operational screens. The public composition pairs a storefront model with an overlapping ticket that lets a visitor calculate a virtual purchase and see how its cost divides across the budget.

## Layout and interaction

- Give **Explore campaigns** and **Start a campaign** equal size and prominence. Signed-in owners can resume from their verification-aware account overview. Keep the virtual money context in the first screen.
- Use the shared site header and role navigation. Place **Marketplace** beside the wordmark, followed by **Start a campaign** for guests. The homepage workflow is linked from the footer, not the header. Signed-in users see only notifications, their name (linking to their dashboard), and **Log out** at the far end. Role pages are reached through the workspace tabs, so the header does not repeat them. Use a compact wordmark at widths up to 360px and let the controls wrap if the text size requires it. Keep the compact menu usable by touch and keyboard, including Escape and focus return. Skip to the page's main content.
- Send each role to its dashboard after sign-in. Business owners see their verification status and next action on the overview. The FundTogether wordmark opens the role dashboard for signed-in users and the public homepage for guests.
- On the homepage, show **How funding works** immediately after the hero and before **Published campaigns**. Use a ruled funding example with three ordered steps, a labeled fictional campaign, and a link to the sample calculator after the final step. Derive the example figures from the same sample data as the calculator.
- Put the marketplace funding-status control in the masthead. Keep search, sector, sort, and result count together, with location and funding range in the secondary filter disclosure. Preserve the filters in the URL. On wide screens, align campaign identity, progress, and status under matching column labels.
- Use labeled native selects with inset chevrons. Style the picker where supported and keep the native picker available elsewhere. The filter disclosure shows its expanded state and indicates applied filters even when collapsed.
- Keep the homepage campaign preview compact with as few as one record. Group raised amount, target, unit price, and percent funded together. Reflow the figures into fewer columns when space is tight. Show a matching title and business name once, and keep distinct business names and locations visible.
- Use the light olive surface for **How funding works** and the shared footer. Keep the funding example on warm paper and use the shared green focus outline.
- Group existing discovery routes and session-appropriate account actions beside the footer wordmark on public discovery and onboarding pages. Move focus to the workflow heading when a visitor follows its anchor.
- Give a published campaign its own purpose, status, target, and price. Place purchase controls within easy reach. Keep confirmation, unavailable state, and retry tied to the actual campaign and wallet. The simulated calculator has its own route and requires no account.
- Use quiet surfaces for forms and data. Keep review round, source evidence, and current action visible together. Preserve the profile change request and decision workflow. Use labels as well as color for status.
- List verification documents as ruled rows in one bordered table. On wide screens each row places the document, its file details, and **Preview** and **Download** links beside its decision, reviewer note, and **Save**, under one column header. Rows stack with visible labels on narrow screens. Open the preview in a new tab. The application decision uses the same single-row form, with **Request changes** beside its heading.
- Workspace pages share one compact shell. Each page has a 2.1rem maximum title with a one-line description, `workspace-page` padding, and `workspace-card` panels with 12px corners. Detail pages carry a small back link to their list. Top-level pages rely on the workspace tabs. Signed-in pages omit the public footer. Tables use sentence-case headers. Colours come from the design tokens (ink, muted, divider, primary, quiet, error) rather than literal hex values.
- Campaign lists for owners and admins use the same row: title and terms, funding progress with percentage and amount for live campaigns, a status chip, and one action. Status chips pair a label with a tone (live, waiting, needs changes, or neutral). Stored option codes display as words.
- Use the admin overview to show the platform snapshot, the last 30 days of virtual purchases, the campaigns closest to target, campaigns by status, funding by sector, actionable review queue counts, and recent audit events. Link to the full queues and reports. Keep an unavailable count distinct from zero and keep unrelated panels readable when one data source fails.
- Use the business overview to show verification progress until the business is verified. After verification, show the owner's funding snapshot, the last 30 days of funds raised, campaign funding progress, campaigns that need action, campaigns by status, and investor interest. The same partial-failure rule applies.
- Use the investor overview to show the wallet balance, the total invested against the virtual budget, campaigns backed, and the last 30 days of purchases. Also show holdings with each campaign's funding progress, allocation by sector, the watchlist, and recent purchases linked to their receipts. A new investor sees an empty-state prompt in each panel.
- Keep dashboards compact. Use a 2.1rem maximum title and an eight-figure statistic strip, where each 30-day figure states its change from the previous 30 days in words. Panels sit in three columns from 72rem, two from 52rem, and one on phones. The daily chart spans two columns and switches between amount and purchase count. Recent activity omits sign-in events, and long lists show at most five rows with a link to the full page.
- The admin platform report prints as an A4 document from `/admin/reports/print`. **Download PDF** opens it in a new tab with the browser's Save as PDF dialog. Each report has a branded masthead with the range, generation time, and a virtual-taka note, an eight-figure summary, a volume chart grouped by week for long ranges, and status breakdowns and tables that stay unbroken across pages. A daily totals table repeats its header, and each page carries a footer number. The CSV remains the data export.
- Draw dashboard charts in the single data teal on white, with text in the text inks. Use daily bars with a peak reference line, hover and arrow-key readouts, and a table of daily totals. Draw ranked horizontal bars with their values beside them, and use the shared funding bar for progress toward a target. Each chart shows one measure, so it needs no legend or categorical palette.
- Identify virtual amounts and actions in their labels. Format taka with the shared formatter and South Asian grouping (৳1,00,000), including report and dashboard figures. Use tabular figures and preserve labels on narrow screens.
- The business virtual account presents simulated deposits and withdrawals as separate workspace cards above its ledger. Withdrawals display the available virtual balance, use whole-taka amounts, and remain pending until an administrator approves or rejects them. Both owner and admin see the request status, and refreshing the account retrieves the updated balance and transaction history.
- A budget allocation uses the same order, color, share, and named category in the ticket and full example. The ticket's taka scale runs to the maximum amount available on the slider. Published campaign progress uses a separate 0–100% scale and a visible funded percentage.
- Use Newsreader Display for the homepage hero, homepage section headings, marketplace title, and public campaign titles. Set the second phrase of the hero in the true italic at weight 500. Use Source Sans 3 for the wordmark, workspace titles, prose, controls, listings, and figures. Serve both families locally with Bengali-capable fallbacks. Keep readable widths on work screens, 44px primary controls, and a visible 2px keyboard focus outline.

## Motion

On first entry and pathname changes, give the route content a 340ms reveal with a short vertical offset and a partially visible first frame. Keep the shared header visually still. Marketplace filter changes retain focus and scroll position without replaying the route entrance. Picker and disclosure entrances use 160–180ms. Reduced motion skips these entrances while preserving the selected and expanded states.

The homepage opens with a single shop reveal and the funding ticket settling over it. The slider fill stays with its thumb, and changing the virtual units immediately updates the price and all four budget amounts. The allocation segments move together on a fixed taka scale, preserving their relative shares while the total changes. The sample route carries the selected amount forward. A highlight sweeps across marketplace funding bars with their endpoints fixed at the displayed percentage. Checkout uses a short confirmation entrance.

Use roughly 150–360ms for control feedback and 680–760ms for the opening. Prefer geometry already present in the interaction, such as fill, mask, and position. Keep motion bounded and interruptible. With reduced motion enabled, present the same content and state change immediately.

## Images

The yellow-stage storefront is an ImageGen illustration of the fictional Shobuj Bazar sample. Use it alongside the labeled example only. It depicts a miniature Dhaka grocery facade with teal shutters, produce crates, and diagonal afternoon shadows. The site serves two WebP sizes. [Image asset](client/public/images/shobuj-bazar-model.webp)

## References

[Homepage](client/src/App.tsx) · [Marketplace](client/src/Marketplace.tsx) · [Funding bar](client/src/funding/FundingBar.tsx) · [Shared header](client/src/layout/SiteHeader.tsx) · [Shared footer](client/src/layout/PublicFooter.tsx) · [Styles](client/src/index.css) · [Newsreader license](client/public/fonts/newsreader-OFL.txt) · [Source Sans 3 license](client/public/fonts/source-sans-3-OFL.txt) · [UI audit](docs/UI-Audit.md)
