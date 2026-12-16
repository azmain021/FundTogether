import type { CampaignRevisionDiff } from '../api/types';
import { formatCampaignDate, formatRevisionValue, revisionFieldLabels } from './campaign-display';

export default function CampaignRevisionComparison({ diff }: { diff: CampaignRevisionDiff }) {
  const { previousReview, currentVersion, comparisonStatus, changes } = diff;

  return (
    <section className="mt-6 border-t border-divider pt-5 text-ink" aria-labelledby="revision-comparison">
      <h3 id="revision-comparison" className="text-xl font-semibold">
        {previousReview ? `Changes since version ${previousReview.version}` : 'Submission comparison'}
      </h3>
      {previousReview && <div className="mt-3 rounded-md bg-canvas px-4 py-3 text-sm">
        <h4 className="font-semibold">Version {previousReview.version} review</h4>
        <p className="mt-1 text-muted">
          {previousReview.decision === 'rejected' ? 'Rejected' : 'Approved'}
          {previousReview.reviewedAt && <> · <time dateTime={previousReview.reviewedAt}>{formatCampaignDate(previousReview.reviewedAt)}</time></>}
        </p>
        {previousReview.feedback && <p className="mt-2 whitespace-pre-wrap wrap-anywhere">{previousReview.feedback}</p>}
      </div>}
      {comparisonStatus === 'first_submission' && <p className="mt-3 text-sm text-muted">This is the first submission.</p>}
      {comparisonStatus === 'baseline_unavailable' && <p className="mt-3 text-sm text-muted">An earlier reviewed submission is unavailable for comparison.</p>}
      {comparisonStatus === 'compared' && changes.length === 0 && <p className="mt-3 text-sm text-muted">No submitted fields changed since version {previousReview?.version}.</p>}
      {changes.length > 0 && <ul className="mt-2 divide-y divide-divider">
        {changes.map(({ field, before, after }) => <li key={field} className="py-3 text-sm">
          <h4 className="font-semibold">{revisionFieldLabels[field]}</h4>
          <dl className="mt-2 grid gap-3 sm:grid-cols-2 sm:gap-6">
            <div className="min-w-0">
              <dt className="font-semibold text-muted">Before · Version {previousReview?.version}</dt>
              <dd className="mt-1 whitespace-pre-wrap wrap-anywhere tabular-nums">{formatRevisionValue(field, before)}</dd>
            </div>
            <div className="min-w-0">
              <dt className="font-semibold text-muted">After · Version {currentVersion}</dt>
              <dd className="mt-1 whitespace-pre-wrap wrap-anywhere tabular-nums">{formatRevisionValue(field, after)}</dd>
            </div>
          </dl>
        </li>)}
      </ul>}
    </section>
  );
}
