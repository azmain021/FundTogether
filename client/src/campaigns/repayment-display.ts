import { useEffect, useState } from 'react';
import { previewRepayment, type RepaymentAgreement, type RepaymentPreview } from '../api/repayments';

export const frequencyLabels: Record<number, string> = { 1: 'Monthly', 3: 'Every 3 months', 6: 'Every 6 months', 12: 'Annually' };
export const returnRateLabel = (rate: number) => `${(rate / 100).toFixed(2).replace(/\.?0+$/, '')}%`;

export function validTerms(agreement: RepaymentAgreement | undefined) {
  return !!agreement && Number.isInteger(agreement.annualReturnRateBps) && agreement.annualReturnRateBps >= 0 && agreement.annualReturnRateBps <= 3000 &&
    Number.isInteger(agreement.investmentDurationMonths) && agreement.investmentDurationMonths >= 3 && agreement.investmentDurationMonths <= 36 &&
    [1, 3, 6, 12].includes(agreement.repaymentFrequencyMonths) && agreement.investmentDurationMonths % agreement.repaymentFrequencyMonths === 0;
}

export function equalTerms(left: RepaymentAgreement | undefined, right: RepaymentAgreement | undefined) {
  return left?.annualReturnRateBps === right?.annualReturnRateBps && left?.investmentDurationMonths === right?.investmentDurationMonths &&
    left?.repaymentFrequencyMonths === right?.repaymentFrequencyMonths && left?.principalRepaymentType === right?.principalRepaymentType;
}

export function useRepaymentPreview(agreement: RepaymentAgreement | undefined, principal: number | undefined) {
  const rate = agreement?.annualReturnRateBps;
  const duration = agreement?.investmentDurationMonths;
  const frequency = agreement?.repaymentFrequencyMonths;
  const key = validTerms(agreement) && principal && Number.isSafeInteger(principal) && principal > 0 ? `${principal}:${rate}:${duration}:${frequency}` : '';
  const [result, setResult] = useState<{ key: string; preview?: RepaymentPreview; error?: string }>();
  useEffect(() => {
    if (!key || principal === undefined || rate === undefined || duration === undefined || frequency === undefined) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      previewRepayment(principal, { annualReturnRateBps: rate, investmentDurationMonths: duration, repaymentFrequencyMonths: frequency, principalRepaymentType: 'at_maturity' }, controller.signal)
        .then(preview => { if (!controller.signal.aborted) setResult({ key, preview }); })
        .catch((error: unknown) => { if (!controller.signal.aborted) setResult({ key, error: error instanceof Error ? error.message : 'Unable to calculate repayment preview.' }); });
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [key, principal, rate, duration, frequency]);
  const current = result?.key === key ? result : undefined;
  return { preview: current?.preview, error: current?.error, loading: !!key && !current };
}
