import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { getMyBusiness } from '../api/businesses';
import { createCampaign, deleteCampaign, getCampaign, submitCampaign, updateCampaign } from '../api/campaigns';
import { ApiError } from '../api/client';
import type { Business, Campaign, CampaignInput } from '../api/types';
import OnboardingLayout from '../onboarding/OnboardingLayout';
import { campaignErrorMessage, campaignStatusLabels, isApprovedEditWindow, isDraftEditable, useSecondsUntil } from './campaign-display';
import CampaignLifecyclePanel from './CampaignLifecyclePanel';
import CampaignRevisionHistory from './CampaignRevisionHistory';
import { RepaymentScheduleTable } from './RepaymentTerms';
import { equalTerms, frequencyLabels, useRepaymentPreview, validTerms } from './repayment-display';
import type { RepaymentAgreement } from '../api/repayments';

const listPath = '/business/campaigns';
const inputClass = 'mt-2 w-full rounded-xl border border-divider bg-white px-3 py-2.5 text-sm text-ink outline-none focus:border-primary focus:ring-2 focus:ring-focus/20 read-only:bg-canvas';
const unitsFormatter = new Intl.NumberFormat('en-BD');
const textFields = [
  { name: 'title', label: 'Campaign title', min: 1, max: 120 },
  { name: 'description', label: 'Description', min: 50, max: 5000 },
  { name: 'purpose', label: 'Funding purpose', min: 1, max: 1000 },
  { name: 'useOfFunds', label: 'Use of funds', min: 1, max: 2000 },
] as const;
const numericFields = [
  { name: 'fundingTarget', label: 'Funding target (৳)', min: 1, max: Number.MAX_SAFE_INTEGER },
  { name: 'unitPrice', label: 'Price per unit (৳)', min: 1, max: Number.MAX_SAFE_INTEGER },
  { name: 'durationDays', label: 'Fundraising duration (days)', min: 7, max: 90 },
] as const;

type DraftFields = Omit<CampaignInput, 'businessId'>;
type DraftForm = Record<keyof Omit<DraftFields, 'repaymentAgreement'>, string> & {
  annualReturnRate: string; investmentDurationMonths: string; repaymentFrequencyMonths: string;
};

function draftValues(campaign: Campaign | null): DraftForm {
  return {
    title: campaign?.title ?? '',
    description: campaign?.description ?? '',
    purpose: campaign?.purpose ?? '',
    useOfFunds: campaign?.useOfFunds ?? '',
    fundingTarget: campaign ? String(campaign.fundingTarget) : '',
    unitPrice: campaign ? String(campaign.unitPrice) : '',
    durationDays: campaign ? String(campaign.durationDays) : '30',
    annualReturnRate: campaign ? (campaign.repaymentAgreement ? String(campaign.repaymentAgreement.annualReturnRateBps / 100) : '') : '12',
    investmentDurationMonths: campaign ? String(campaign.repaymentAgreement?.investmentDurationMonths ?? '') : '12',
    repaymentFrequencyMonths: campaign ? String(campaign.repaymentAgreement?.repaymentFrequencyMonths ?? '') : '3',
  };
}

function CampaignForm({ business, initialCampaign }: { business: Business | null; initialCampaign: Campaign | null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [campaign, setCampaign] = useState(initialCampaign);
  const [values, setValues] = useState(() => draftValues(initialCampaign));
  const [busy, setBusy] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(location.state?.created ? 'Campaign draft created.' : '');
  const canArchive = !!campaign && isDraftEditable(campaign.status);
  const active = campaign?.status === 'active';
  const seconds = useSecondsUntil(active ? campaign.endsAt : undefined);
  const status = active && seconds === 0 ? 'expired' : campaign?.status ?? 'draft';
  const canEditPublished = !!campaign && status === 'active' && isApprovedEditWindow(campaign);
  const canEdit = business?.verificationStatus === 'approved' &&
    (!campaign || ((canArchive || canEditPublished) && campaign.businessId === business._id));
  const canSubmit = canEdit && campaign?.status === 'draft';
  const savedFields = draftValues(campaign);
  const hasChanges = (Object.keys(values) as (keyof DraftForm)[]).some(key => values[key] !== savedFields[key]);
  const target = Number(values.fundingTarget);
  const price = Number(values.unitPrice);
  const validAmounts = Number.isSafeInteger(target) && Number.isSafeInteger(price) && target > 0 && price > 0;
  const units = validAmounts ? target / price : NaN;
  const validUnits = Number.isInteger(units) && units >= 1 && units <= 100_000;
  const repayment = !campaign || campaign.financialModel === 'repayment';
  const editableTerms = repayment && canEdit && !canEditPublished;
  const agreement: RepaymentAgreement | undefined = repayment ? {
    annualReturnRateBps: /^\d{1,2}(?:\.\d{1,2})?$/.test(values.annualReturnRate) ? Math.round(Number(values.annualReturnRate) * 100) : NaN,
    investmentDurationMonths: Number(values.investmentDurationMonths),
    repaymentFrequencyMonths: Number(values.repaymentFrequencyMonths), principalRepaymentType: 'at_maturity',
  } : undefined;
  const repaymentPreview = useRepaymentPreview(campaign?.repaymentSchedule ? undefined : agreement, validUnits ? target : undefined);

  function setField(name: keyof DraftForm, value: string) {
    setValues(previous => ({ ...previous, [name]: value }));
    setError('');
    setSuccess('');
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || !business || busy) return;
    setError('');
    setSuccess('');
    const fields: DraftFields = {
      title: values.title.trim(), description: values.description.trim(), purpose: values.purpose.trim(),
      useOfFunds: values.useOfFunds.trim(), fundingTarget: target, unitPrice: price,
      durationDays: Number(values.durationDays),
    };
    if (!validUnits) {
      setError('Enter a whole-taka target and price that produce between 1 and 100,000 whole units.');
      return;
    }
    if (editableTerms) {
      if (!validTerms(agreement)) {
        setError('Enter a rate from 0% to 30% with up to two decimal places, a 3–36 month investment duration, and a frequency that divides the duration exactly.');
        return;
      }
      fields.repaymentAgreement = agreement;
    }
    const invalidText = textFields.find(field => fields[field.name].length < field.min);
    if (invalidText) {
      setError(`${invalidText.label} must contain at least ${invalidText.min} characters.`);
      return;
    }
    setBusy(true);
    try {
      if (campaign) {
        const changes = Object.fromEntries(Object.entries(fields).filter(([key, value]) =>
          key === 'repaymentAgreement' ? !equalTerms(campaign.repaymentAgreement, fields.repaymentAgreement) : campaign[key as keyof DraftFields] !== value,
        )) as Partial<DraftFields>;
        if (Object.keys(changes).length === 0) {
          setSuccess('No changes to save.');
          return;
        }
        const saved = await updateCampaign(campaign._id, changes);
        setCampaign({ ...saved, latestReview: campaign.latestReview });
        setValues(draftValues(saved));
        setSuccess(canEditPublished ? 'Campaign details updated.' : 'Campaign draft saved.');
      } else {
        const saved = await createCampaign({ ...fields, businessId: business._id });
        void navigate(`${listPath}/${saved._id}`, { replace: true, state: { created: true } });
      }
    } catch (cause) {
      setError(campaignErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function archive() {
    if (!campaign || !canArchive || busy) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      await deleteCampaign(campaign._id);
      void navigate(listPath, { replace: true, state: { archived: true } });
    } catch (cause) {
      setConfirmArchive(false);
      setError(campaignErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!campaign || !canSubmit || hasChanges || busy || confirmArchive) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const submitted = await submitCampaign(campaign._id);
      setCampaign({ ...submitted, latestReview: campaign.latestReview });
      setValues(draftValues(submitted));
      setSuccess(`Version ${submitted.version} submitted for review.`);
    } catch (cause) {
      if (!(cause instanceof ApiError) || cause.status !== 409) {
        setError(campaignErrorMessage(cause));
        return;
      }
      try {
        const current = await getCampaign(campaign._id);
        setCampaign(current);
        setValues(draftValues(current));
        setError(`The campaign changed. Version ${current.version} is now ${campaignStatusLabels[current.status].toLowerCase()}.`);
      } catch (refreshError) {
        setError(campaignErrorMessage(refreshError));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="workspace-card">
      <div className="flex flex-wrap items-center justify-end gap-3">
        <span className="rounded-full bg-canvas px-3 py-1 text-xs font-semibold text-muted">
          {campaignStatusLabels[status]}
        </span>
      </div>
      {campaign?.latestReview?.decision === 'rejected' && <section className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-error-text">
        <h2 className="font-bold">Review feedback for version {campaign.latestReview.version}</h2>
        <p className="mt-2 whitespace-pre-wrap break-words">{campaign.latestReview.feedback}</p>
      </section>}
      {canEdit && canEditPublished && <p className="mt-5 text-sm text-muted">Funding terms are locked. You can edit campaign details until the first investment or the funding deadline.</p>}
      {!canEdit && <p className="mt-5 rounded-xl bg-canvas p-4 text-sm leading-6 text-muted">
        {campaign && !canArchive
          ? status === 'active' && (campaign.firstInvestmentAt || campaign.remainingUnits < campaign.totalUnits)
            ? 'Campaign details are locked after the first investment.'
            : 'This campaign is read-only in its current status.'
          : <>Your business needs approval to {campaign ? 'edit' : 'create'} a campaign.{' '}
            <Link className="font-semibold text-primary underline" to={business ? '/business/review-status' : '/business/profile'}>
              {business ? 'Check verification status' : 'Open business profile'}
            </Link>
          </>}
      </p>}
      {(canEdit || campaign) && <form onSubmit={save} className="mt-6" aria-busy={busy}>
        <fieldset disabled={busy} className="grid min-w-0 grid-cols-1 gap-5">
          {textFields.map(field => <label key={field.name} className="block text-sm font-semibold">
            {field.label}
            {field.name === 'title'
              ? <input className={inputClass} required readOnly={!canEdit} value={values.title} maxLength={field.max} onChange={event => setField(field.name, event.target.value)} />
              : <textarea className={inputClass} required readOnly={!canEdit} value={values[field.name]} minLength={field.min} maxLength={field.max} rows={field.name === 'description' ? 4 : 2} onChange={event => setField(field.name, event.target.value)} />}
          </label>)}
          <div className="grid gap-4 sm:grid-cols-3">
            {numericFields.map(field => <label key={field.name} className="block text-sm font-semibold">
              {field.label}
              <input className={inputClass} type="number" inputMode="numeric" required readOnly={!canEdit || canEditPublished} value={values[field.name]} min={field.min} max={field.max} step={1} onChange={event => setField(field.name, event.target.value)} />
            </label>)}
          </div>
          <div className="rounded-xl bg-capital-quiet px-4 py-3 text-sm text-primary" aria-live="polite">
            <span className="font-bold">{canEdit && !canEditPublished ? 'Unit preview' : 'Total units'}</span>
            {' · '}
            {!canEdit && campaign ? unitsFormatter.format(campaign.totalUnits) : validUnits ? unitsFormatter.format(units) : 'Enter a target and price that divide into 1–100,000 whole units.'}
          </div>
          {/* Repayment */}
          {repayment && <section className="min-w-0 border-t border-divider pt-5">
            <h2 className="text-lg font-bold">Investment repayment agreement</h2>
            <p className="mt-1 text-sm text-muted">The investment duration starts when funding is settled. Financial terms lock at approval.</p>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <label className="block text-sm font-semibold">Annual simple return (%)<input className={inputClass} type="number" min={0} max={30} step={0.01} required={editableTerms} readOnly={!editableTerms} value={values.annualReturnRate} onChange={event => setField('annualReturnRate', event.target.value)} /></label>
              <label className="block text-sm font-semibold">Investment duration (months)<input className={inputClass} type="number" min={3} max={36} step={1} required={editableTerms} readOnly={!editableTerms} value={values.investmentDurationMonths} onChange={event => setField('investmentDurationMonths', event.target.value)} /></label>
              <label className="block text-sm font-semibold">Repayment frequency<select className={`${inputClass} capital-select`} required={editableTerms} disabled={!editableTerms} value={values.repaymentFrequencyMonths} onChange={event => setField('repaymentFrequencyMonths', event.target.value)}><option value="">Select frequency</option>{[1, 3, 6, 12].map(frequency => <option key={frequency} value={frequency}>{frequencyLabels[frequency]}</option>)}</select></label>
            </div>
            <p className="mt-3 text-sm text-muted">Full principal is due in the final installment. Returns use simple, non-compounding calculations.</p>
            {editableTerms && !validTerms(agreement) && <p role="status" className="mt-2 text-sm text-error-text">Choose valid terms so the duration is exactly divisible by the repayment frequency.</p>}
            {campaign?.repaymentSchedule ? <RepaymentScheduleTable preview={campaign.repaymentSchedule} actualDates /> : <>
              {repaymentPreview.loading && <p role="status" className="mt-3 text-sm text-muted">Calculating repayment preview…</p>}
              {repaymentPreview.error && <p role="alert" className="mt-3 text-sm text-error-text">{repaymentPreview.error}</p>}
              {repaymentPreview.preview && <RepaymentScheduleTable preview={repaymentPreview.preview} title="Expected full-target repayment preview" campaignEstimate />}
            </>}
          </section>}
        </fieldset>
        {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">{error}</p>}
        {success && <p role="status" className="mt-5 rounded-xl bg-capital-quiet p-4 text-sm text-primary">{success}</p>}
        {(canEdit || canArchive) && <div className="mt-6 flex flex-wrap gap-3 border-t border-divider pt-5">
          {canEdit && <button type="submit" disabled={busy || confirmArchive} className={`capital-button ${canSubmit ? '' : 'capital-action'}`}>
            {busy && !confirmArchive ? 'Saving…' : campaign ? 'Save changes' : 'Create draft'}
          </button>}
          {canArchive && !confirmArchive && <button type="button" disabled={busy} onClick={() => { setConfirmArchive(true); setSuccess(''); }} className="capital-button text-muted">
            Archive campaign
          </button>}
          {canSubmit && !confirmArchive && <button type="button" disabled={busy || hasChanges} onClick={() => void submit()} className="capital-button capital-action">
            {campaign.submittedAt || campaign.latestReview ? 'Resubmit for review' : 'Submit for review'}
          </button>}
        </div>}
        {canSubmit && hasChanges && <p className="mt-3 text-sm text-muted">Save your changes before submitting.</p>}
        {confirmArchive && <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-error-text">Archive this campaign? It will leave My Campaigns and any review history will be kept.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" disabled={busy} onClick={() => void archive()} className="capital-button border-error-text bg-error-text text-white hover:bg-ink hover:text-white">{busy ? 'Archiving…' : 'Confirm archive'}</button>
            <button type="button" disabled={busy} onClick={() => setConfirmArchive(false)} className="capital-button">Cancel</button>
          </div>
        </div>}
      </form>}
      {campaign && (status === 'active' || status === 'funded' || status === 'expired' || status === 'cancelled' || status === 'closed') &&
        <CampaignLifecyclePanel campaign={campaign} onClosed={closed => setCampaign({ ...closed, latestReview: campaign.latestReview })} />}
      {campaign && <CampaignRevisionHistory campaign={campaign} />}
    </div>
  );
}

type DraftState = {
  requestKey: string;
  business: Business | null;
  campaign: Campaign | null;
  error: string;
};

export default function CampaignDraftPage() {
  const { id } = useParams();
  const [retry, setRetry] = useState(0);
  const requestKey = `${id ?? 'new'}:${retry}`;
  const [state, setState] = useState<DraftState>();
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([getMyBusiness(controller.signal), id ? getCampaign(id, controller.signal) : null])
      .then(([business, campaign]) => {
        if (!controller.signal.aborted) setState({ requestKey, business, campaign, error: '' });
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setState({ requestKey, business: null, campaign: null, error: campaignErrorMessage(cause) });
      });
    return () => controller.abort();
  }, [id, requestKey]);

  const result = state?.requestKey === requestKey ? state : undefined;
  return (
    <OnboardingLayout title={id ? 'Campaign details' : 'Create campaign'} back={{ to: listPath, label: 'My campaigns' }} description={id ? 'Review the funding terms and campaign status.' : 'Set the fundraising target, unit price and repayment terms for your virtual campaign.'}>
      {!result && <p role="status" className="rounded-xl border border-divider bg-white p-6 text-sm">Loading campaign…</p>}
      {result?.error && <div role="alert" className="rounded-xl border border-red-200 bg-white p-6 text-sm text-red-800">
        <p>{result.error}</p>
        <div className="mt-4 flex flex-wrap gap-4">
          <button className="font-semibold underline" type="button" onClick={() => setRetry(value => value + 1)}>Try again</button>
          <Link to={listPath} className="font-semibold text-primary">Back to My Campaigns</Link>
        </div>
      </div>}
      {result && !result.error && <CampaignForm key={requestKey} business={result.business} initialCampaign={result.campaign} />}
    </OnboardingLayout>
  );
}
