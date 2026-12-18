export type RepaymentAgreement = {
  annualReturnRateBps: number;
  investmentDurationMonths: number;
  repaymentFrequencyMonths: number;
  principalRepaymentType: 'at_maturity';
};

export const repaymentFrequencies = [1, 3, 6, 12] as const;

export function validRepaymentAgreement(agreement: RepaymentAgreement | undefined | null): agreement is RepaymentAgreement {
  return !!agreement && Number.isInteger(agreement.annualReturnRateBps) && agreement.annualReturnRateBps >= 0 && agreement.annualReturnRateBps <= 3000 &&
    Number.isInteger(agreement.investmentDurationMonths) && agreement.investmentDurationMonths >= 3 && agreement.investmentDurationMonths <= 36 &&
    repaymentFrequencies.some(frequency => frequency === agreement.repaymentFrequencyMonths) &&
    agreement.investmentDurationMonths % agreement.repaymentFrequencyMonths === 0 && agreement.principalRepaymentType === 'at_maturity';
}

export function agreementSnapshot(agreement: RepaymentAgreement): RepaymentAgreement {
  const { annualReturnRateBps, investmentDurationMonths, repaymentFrequencyMonths, principalRepaymentType } = agreement;
  return { annualReturnRateBps, investmentDurationMonths, repaymentFrequencyMonths, principalRepaymentType };
}

export function sameAgreement(left: RepaymentAgreement, right: RepaymentAgreement) {
  return left.annualReturnRateBps === right.annualReturnRateBps && left.investmentDurationMonths === right.investmentDurationMonths &&
    left.repaymentFrequencyMonths === right.repaymentFrequencyMonths && left.principalRepaymentType === right.principalRepaymentType;
}

export function calculateRepayment(principal: number, agreement: RepaymentAgreement) {
  if (!Number.isSafeInteger(principal) || principal <= 0) throw new RangeError('Principal must be a positive whole-taka amount');
  if (!validRepaymentAgreement(agreement)) throw new RangeError('Use a 0–30% annual rate, a 3–36 month duration, and a supported frequency that divides the duration exactly. Principal is due at maturity.');
  const { annualReturnRateBps, investmentDurationMonths, repaymentFrequencyMonths } = agreement;
  const cumulativeReturn = (months: number) => BigInt(principal) * BigInt(annualReturnRateBps) * BigInt(months) / 120_000n;
  const totalReturn = cumulativeReturn(investmentDurationMonths);
  if (BigInt(principal) + totalReturn > BigInt(Number.MAX_SAFE_INTEGER)) throw new RangeError('Total expected repayment exceeds the supported whole-taka limit');
  // Round the cumulative return down once at each boundary. Subtract the previous
  // cumulative amount instead of rounding individual installments independently.
  const count = investmentDurationMonths / repaymentFrequencyMonths;
  const installments = Array.from({ length: count }, (_, index) => {
    const installmentNumber = index + 1;
    const monthsAfterSettlement = installmentNumber * repaymentFrequencyMonths;
    const returnAmount = Number(cumulativeReturn(monthsAfterSettlement) - cumulativeReturn(monthsAfterSettlement - repaymentFrequencyMonths));
    const principalAmount = installmentNumber === count ? principal : 0;
    return { installmentNumber, monthsAfterSettlement, returnAmount, principalAmount, totalAmount: returnAmount + principalAmount };
  });
  return { principal, totalReturn: Number(totalReturn), totalObligation: principal + Number(totalReturn), installments };
}

// Anchor each date independently to the UTC settlement day, clamping to the
// final day of a shorter month. This avoids drift from February installments.
export function repaymentDueDate(settledAt: Date, months: number): Date {
  if (!Number.isFinite(settledAt.getTime()) || !Number.isInteger(months) || months < 1 || months > 36) throw new RangeError('Invalid settlement date or repayment interval');
  const due = new Date(settledAt.getTime());
  const originalDay = due.getUTCDate();
  due.setUTCDate(1);
  due.setUTCMonth(due.getUTCMonth() + months);
  const lastDay = new Date(due.getTime());
  lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
  due.setUTCDate(Math.min(originalDay, lastDay.getUTCDate()));
  return due;
}
