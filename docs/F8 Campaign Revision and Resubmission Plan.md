# F8 Campaign Revision and Resubmission

F8 lets a business owner revise a rejected campaign, resubmit it under the same campaign ID, and see what they submitted and what feedback they received in each round. It gives the admin a field-by-field comparison of the pending submission with the last reviewed submission before they decide whether to publish it. F8 depends on the existing F7 review workflow. [Feature specification](FundTogether%20Feature%20Plan.md#f8--campaign-revision-and-resubmission)

## Current state on `main`

At `bf51e75`, the existing workflow already moves a rejected campaign back to draft on save, validates a resubmission, and creates a new version with an immutable snapshot. The local feature audit verified that submitting after a rejection produced version 2, kept version 1 and its feedback in MongoDB, and rejected an admin decision for the stale version with `409`. The owner currently sees the latest rejection and the admin sees the pending submission and latest decision. The three F8 read endpoints, owner revision timeline, and admin comparison are still missing. [Campaign writes](../server/src/campaigns/campaigns.service.ts) · [Review service](../server/src/campaigns/campaign-review.service.ts) · [Owner page](../client/src/campaigns/CampaignDraftPage.tsx) · [Review page](../client/src/campaigns/AdminCampaignReview.tsx)

## Where it appears

| Surface | What the user does or sees |
| --- | --- |
| **Business owner → Campaigns → campaign**, `/business/campaigns/:id` | Read the rejection beside the editor, save corrections, and select **Resubmit for review**. Below the editor, **Submission history** lists versions from newest to oldest with the date, outcome, and feedback. **View submission** opens the saved round in a read-only section. The current draft remains intact while the owner reads an older version. |
| **Admin → Campaign review queue → campaign**, `/admin/campaigns/:id` | See the pending version and its full submitted values. **Changes since version 1** shows the exact fields changed, their before and after values, and the feedback attached to version 1. The existing approve or reject form follows this evidence and acts on the version shown. |

For example, if version 1 was rejected with “Explain how much goes toward equipment,” and the owner then changes **Use of funds** and the **Virtual funding target**, those are the two rows the admin sees when reviewing version 2. The owner can still open version 1 and read its original figures and feedback. Version 2 shows **Awaiting review** in the timeline until a decision is saved.

Follow the shared campaign, form, and admin decision patterns in `DESIGN.md`. Use a divided list for history and a comparison with clear **Before** and **After** labels. On narrow screens, stack both values under their field label. Keep long feedback and descriptions readable, reuse the app’s date and virtual taka formatting, and make the disclosure and status updates accessible by keyboard and screen reader.

## State and storage

| Step | Campaign record | History |
| --- | --- | --- |
| Owner saves the initial draft | `draft` | No submitted version yet. |
| Owner submits the draft | `pending_review`, version 1 | One immutable version 1 snapshot. |
| Admin rejects version 1 | `rejected`, version 1 | Version 1 review records the decision and required feedback. |
| Owner saves edits | `draft`, version 1 | Version 1 and its review remain available. Repeated saves create zero snapshots. |
| Owner resubmits | `pending_review`, version 2 | One new version 2 snapshot. The earlier snapshot and review are retained. |
| Admin decides on version 2 | `active` on approval, `rejected` on rejection | Version 2 gets its own review. Another rejection repeats the cycle. |

- Keep the existing `PATCH /api/campaigns/:id`, `POST /api/campaigns/:id/submit`, and `PATCH /api/admin/campaigns/:id/review` write paths. Preserve approved-business checks, transaction boundaries, and the existing submission audit, decision audit, and decision notification behavior. The existing approval path publishes the approved campaign. [Campaign controller](../server/src/campaigns/campaigns.controller.ts) · [Admin controller](../server/src/campaigns/admin-campaigns.controller.ts)
- Join `campaign_revisions` and `campaign_reviews` by `(campaignId, version)`. Use the stored snapshot as submitted content and the review row for that version as feedback. Keep the unique revision index and existing review lookup index. Existing rows can serve the feature as stored. [Revision schema](../server/src/campaigns/schemas/campaign-revision.schema.ts) · [Review schema](../server/src/campaigns/schemas/campaign-review.schema.ts) · [Model registration](../server/src/database/model-definitions.ts)
- Preserve historical version numbers, including gaps. When a legacy record has a review but lacks the matching snapshot, show the saved feedback and mark the snapshot unavailable. Snapshot detail returns `404` for that version.

## API contract

| Endpoint | Access | Response |
| --- | --- | --- |
| `GET /api/campaigns/:id/revisions` | Campaign owner or admin | Descending version list. Each item includes `version`, `submittedAt`, `snapshotAvailable`, and `review` with `decision`, `feedback`, and `reviewedAt`, or `null` if the round is waiting for a decision. Before the first submission, return an empty list. A review-only row has a `null` submission date. |
| `GET /api/campaigns/:id/revisions/:version` | Campaign owner or admin | The selected version’s submitted timestamp, saved `snapshot`, stored `changedFields`, and same-version `review`. Return a typed projection of campaign fields and review metadata. |
| `GET /api/admin/campaigns/:id/diff` | Admin | `currentVersion`, `previousReview` with its `version`, `decision`, `feedback`, and `reviewedAt` when present, `comparisonStatus`, and `changes` as `{ field, before, after }[]`. The current version is the pending round. |

Apply session and role guards, reuse campaign ownership and archived-record visibility checks, and send `Cache-Control: no-store` on these reads. Return `400` for malformed campaign IDs or a version outside the positive safe-integer range, `401` for an absent or invalid session, `403` for a wrong role or a business owner accessing another owner’s record, and `404` for a missing or archived campaign or missing snapshot under the selected campaign. Keep the responses private to the review workflow and project only the fields these screens need.

### Comparison rules

1. Load the pending round’s snapshot by `(campaignId, campaign.version)`. Return `409` when a review is no longer pending or the pending snapshot is missing. Preserve the decision endpoint’s exact-version check.
2. Find the highest reviewed version strictly older than the pending version, then load its matching snapshot. Use that version’s decision and feedback. This works when historical version numbers have gaps.
3. Compare the saved values of `title`, `description`, `purpose`, `useOfFunds`, `fundingTarget`, `unitPrice`, and `durationDays` in that order. Use the same field comparison for new `changedFields` records, with the previous submitted snapshot as that write path’s baseline. The admin endpoint computes its comparison against the previous **reviewed** round. Derived unit counts can appear in the snapshot summary. Availability, status, timestamps, and other workflow metadata stay outside the field comparison.
4. Return `first_submission` for the first round, `baseline_unavailable` if a later round has no readable reviewed baseline, and `compared` when both snapshots are available. An empty `changes` array with `compared` means the owner resubmitted with the same values. Keep the prior feedback visible for that case and for a missing baseline where the review row still exists.

## Implementation phases

### Phase 1 · Confirm the existing write flow

- Trace draft updates, submission, and review decisions in [CampaignsService](../server/src/campaigns/campaigns.service.ts) and [CampaignReviewService](../server/src/campaigns/campaign-review.service.ts). Check the saved field types and indexes against a development replica set with synthetic records.
- Reproduce submit → reject → edit → resubmit. Confirm version allocation, unchanged version 1 content, preservation of feedback, and atomic submission. Record the API contract and baseline rules here before starting the read work.

**Exit check.** One campaign ID has two submitted snapshots, one review attached to version 1, and a pending version 2 decision guarded by its version number.

### Phase 2 · Add protected history and comparison APIs

- Add the two history reads to [CampaignsController](../server/src/campaigns/campaigns.controller.ts) and the comparison read to [AdminCampaignsController](../server/src/campaigns/admin-campaigns.controller.ts). Put snapshot selection, review pairing, and the field comparison alongside the existing [review service](../server/src/campaigns/campaign-review.service.ts).
- Validate route parameters, apply access checks before reading revision data, and return typed responses. Compare immutable snapshots and use an explicit allowlist for fields. Add targeted service tests for multiple rounds, unchanged content, missing baselines, and correct feedback pairing.

**Exit check.** The owner and admin can retrieve version 1, the admin can retrieve the exact version 2 changes, and wrong-role, wrong-owner, and invalid-parameter requests return the agreed errors.

### Phase 3 · Add owner history and resubmission feedback

- Add the typed fetch methods in [campaigns.ts](../client/src/api/campaigns.ts) and response types in [types.ts](../client/src/api/types.ts). Use the existing client request and error conventions.
- Add **Submission history** to [CampaignDraftPage.tsx](../client/src/campaigns/CampaignDraftPage.tsx). Load the snapshot when a version is opened and keep its data separate from editable fields. Keep rejection feedback near the form and explain why the owner must save unsaved changes before resubmitting.
- On success, update from the returned campaign version and refresh history. Announce “Version 2 submitted for review.” Give the history and snapshot requests their own loading, empty, and retry states so a read failure leaves draft editing usable. If submission conflicts with another tab, refresh campaign status and show the saved round before offering another action.

**Exit check.** After a rejection, the owner can save edits, reopen version 1 without losing input, submit version 2, and see both rounds after refreshing the page.

### Phase 4 · Add the admin comparison and stale-review recovery

- Add the comparison in [AdminCampaignReview.tsx](../client/src/campaigns/AdminCampaignReview.tsx) before the existing decision form. Show both version numbers and the earlier feedback beside the changed fields. Render explicit first-submission, no-change, and unavailable-baseline states.
- Tie requests to the campaign ID and pending version. Cancel obsolete requests and discard any comparison for a different version. On `409`, refresh the campaign and review context. If a newer round is pending, show that round and require a fresh decision. If the campaign has already been decided, show the saved outcome. If the current snapshot is missing, show the existing unavailable-submission message and keep the decision disabled.

**Exit check.** The admin sees the old and new values and the matching feedback, and a stale browser tab cannot apply a decision to a newer round.

### Phase 5 · Verify both roles and prepare the feature PR

- Add a Supertest flow under [server/test](../server/test) against a disposable MongoDB replica set. Cover the owner, a second owner, an investor, and the admin. Use realistic synthetic campaigns and exercise the existing write routes and the three new reads.
- Verify version 1 rejection → repeated draft saves → version 2 submission → admin comparison → version 2 approval. Assert exact changed fields, earlier snapshot and feedback, one snapshot per successful submit, and publication through the existing public route. Verify stale decisions return `409` with no review or publication for the wrong version.
- Cover invalid and missing versions, a version that only exists on a different campaign, first submissions, same-value resubmissions, gaps between reviewed versions, and missing historical snapshots. Include a repeat or competing submission to confirm that one successful write produces one snapshot and one submission audit entry.
- Walk the owner and admin routes in the real browser at desktop and phone widths, including 320px. Check keyboard focus, long feedback, loading and error recovery, and the two-tab stale case. Verify the same persisted data after browser refresh and API restart. For read verification, use seeded historical variants in the test database so the comparison reflects the saved inputs.
- Run `pnpm build`, `pnpm lint`, the focused backend tests, and `pnpm --dir server test:e2e`. Attach request and response examples and persistence evidence to the PR on `feature/F8-campaign-revisions`, flag existing suite failures separately, and send it through review. [Project definition of done](FundTogether%20Feature%20Plan.md#7-definition-of-done-applies-to-every-feature)

**Exit check.** The owner can retrieve version 1 and its feedback after submitting version 2, the admin sees exactly what changed between the correct rounds, and the implementation has been reviewed and merged.

### Run the F8 tests

Set `F8_TEST_MONGODB_URI` to a disposable development replica set. The F8 Supertest suite creates its own database with synthetic records, restarts the API, then drops that database. Without the variable the suite is skipped.

```sh
pnpm --dir server test --runInBand campaign-revision-fields
F8_TEST_MONGODB_URI='mongodb://127.0.0.1:27017/?replicaSet=rs0' \
  pnpm --dir server test:e2e --runInBand campaign-revisions
```
