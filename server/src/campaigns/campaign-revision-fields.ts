const basicRevisionFields = [
  'title', 'description', 'purpose', 'useOfFunds', 'fundingTarget', 'unitPrice', 'durationDays',
] as const;
const agreementRevisionFields = [
  'repaymentAgreement.annualReturnRateBps', 'repaymentAgreement.investmentDurationMonths',
  'repaymentAgreement.repaymentFrequencyMonths', 'repaymentAgreement.principalRepaymentType',
] as const;
export const revisionFields = [...basicRevisionFields, ...agreementRevisionFields] as const;

type SnapshotField = typeof revisionFields[number] | 'totalUnits' | 'remainingUnits';

function fieldValue(snapshot: Record<string, unknown>, field: SnapshotField) {
  const [parent, child] = field.split('.');
  const nested = snapshot[parent];
  const value = child && nested && typeof nested === 'object' ? (nested as Record<string, unknown>)[child] : snapshot[field];
  return typeof value === 'string' || typeof value === 'number' ? value : null;
}

export function submittedFields(snapshot: Record<string, unknown>) {
  const fields = [...basicRevisionFields, ...(snapshot.repaymentAgreement ? agreementRevisionFields : []), 'totalUnits', 'remainingUnits'] as const;
  return Object.fromEntries(fields.map(field => [field, fieldValue(snapshot, field)]));
}

export function compareRevisions(previous: Record<string, unknown>, current: Record<string, unknown>) {
  return revisionFields.map(field => ({ field, before: fieldValue(previous, field), after: fieldValue(current, field) }))
    .filter(change => change.before !== change.after);
}
