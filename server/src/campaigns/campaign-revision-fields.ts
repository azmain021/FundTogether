export const revisionFields = [
  'title', 'description', 'purpose', 'useOfFunds', 'fundingTarget', 'unitPrice', 'durationDays',
] as const;

type SnapshotField = typeof revisionFields[number] | 'totalUnits' | 'remainingUnits';

function fieldValue(snapshot: Record<string, unknown>, field: SnapshotField) {
  const value = snapshot[field];
  return typeof value === 'string' || typeof value === 'number' ? value : null;
}

export function submittedFields(snapshot: Record<string, unknown>) {
  const fields = [...revisionFields, 'totalUnits', 'remainingUnits'] as const;
  return Object.fromEntries(fields.map(field => [field, fieldValue(snapshot, field)]));
}

export function compareRevisions(previous: Record<string, unknown>, current: Record<string, unknown>) {
  return revisionFields.map(field => ({ field, before: fieldValue(previous, field), after: fieldValue(current, field) }))
    .filter(change => change.before !== change.after);
}
