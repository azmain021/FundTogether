import { compareRevisions, submittedFields } from './campaign-revision-fields';

describe('campaign revision fields', () => {
  const snapshot = {
    businessId: 'business', title: 'Refrigeration', description: 'Cooling for groceries', purpose: 'More space',
    useOfFunds: 'Fridges', fundingTarget: 120000, unitPrice: 1200, durationDays: 30,
    totalUnits: 100, remainingUnits: 100, status: 'pending_review',
  };

  it('returns only changed owner-editable values in field order', () => {
    expect(compareRevisions(snapshot, { ...snapshot, fundingTarget: 240000, purpose: 'More cold storage', totalUnits: 200, remainingUnits: 200, status: 'active' }))
      .toEqual([
        { field: 'purpose', before: 'More space', after: 'More cold storage' },
        { field: 'fundingTarget', before: 120000, after: 240000 },
      ]);
  });

  it('ignores workflow metadata and describes missing legacy values explicitly', () => {
    expect(compareRevisions(snapshot, { ...snapshot, businessId: 'other-business', remainingUnits: 0 })).toEqual([]);
    expect(compareRevisions({ ...snapshot, useOfFunds: undefined }, snapshot)).toEqual([
      { field: 'useOfFunds', before: null, after: 'Fridges' },
    ]);
    const { businessId: _businessId, status: _status, ...expected } = snapshot;
    expect(submittedFields(snapshot)).toEqual(expected);
  });
});
