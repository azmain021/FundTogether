import { calculateRepayment, repaymentDueDate, type RepaymentAgreement, validRepaymentAgreement } from './repayment-calculator';

const agreement: RepaymentAgreement = { annualReturnRateBps: 1200, investmentDurationMonths: 12, repaymentFrequencyMonths: 3, principalRepaymentType: 'at_maturity' };

describe('Simple return repayment calculator', () => {
  it.each([[10000, 300, 1200], [50000, 1500, 6000], [500000, 15000, 60000]])('calculates proportional quarterly payments for %i taka', (principal, quarterly, annual) => {
    const result = calculateRepayment(principal, agreement);
    expect(result.totalReturn).toBe(annual);
    expect(result.totalObligation).toBe(principal + annual);
    expect(result.installments.map(row => row.returnAmount)).toEqual(Array(4).fill(quarterly));
    expect(result.installments.map(row => row.principalAmount)).toEqual([0, 0, 0, principal]);
  });

  it.each([1, 3, 6, 12])('calculates %i-month installment schedules', frequency => {
    const result = calculateRepayment(12000, { ...agreement, investmentDurationMonths: 24, repaymentFrequencyMonths: frequency });
    expect(result.installments).toHaveLength(24 / frequency);
    expect(result.totalReturn).toBe(2880);
    expect(result.installments.at(-1)).toMatchObject({ monthsAfterSettlement: 24, principalAmount: 12000, totalAmount: 12000 + 120 * frequency });
  });

  it('rounds cumulative whole-taka returns without accumulating period rounding, including zero-rate agreements', () => {
    const result = calculateRepayment(101, { ...agreement, annualReturnRateBps: 1234, repaymentFrequencyMonths: 1 });
    expect(result.totalReturn).toBe(12);
    expect(result.installments.reduce((sum, row) => sum + row.returnAmount, 0)).toBe(12);
    expect(result.installments.reduce((sum, row) => sum + row.totalAmount, 0)).toBe(113);
    const tiny = calculateRepayment(100, { ...agreement, annualReturnRateBps: 1000, repaymentFrequencyMonths: 1 });
    expect(tiny.installments[0].returnAmount).toBe(0);
    expect(tiny.installments.reduce((sum, row) => sum + row.returnAmount, 0)).toBe(10);
    const zero = calculateRepayment(100, { ...agreement, annualReturnRateBps: 0 });
    expect(zero.installments.map(row => row.totalAmount)).toEqual([0, 0, 0, 100]);
  });

  it.each([
    { annualReturnRateBps: -1 }, { annualReturnRateBps: 3001 }, { annualReturnRateBps: 1200.5 },
    { investmentDurationMonths: 2 }, { investmentDurationMonths: 37 }, { repaymentFrequencyMonths: 2 },
    { investmentDurationMonths: 10, repaymentFrequencyMonths: 3 }, { principalRepaymentType: 'monthly' },
  ])('rejects invalid terms %j', fields => {
    const invalid = { ...agreement, ...fields } as RepaymentAgreement;
    expect(validRepaymentAgreement(invalid)).toBe(false);
    expect(() => calculateRepayment(1000, invalid)).toThrow(RangeError);
  });

  it('handles boundaries and rejects unsafe sums', () => {
    expect(calculateRepayment(100, { ...agreement, annualReturnRateBps: 3000, investmentDurationMonths: 36, repaymentFrequencyMonths: 12 }).totalObligation).toBe(190);
    expect(calculateRepayment(Number.MAX_SAFE_INTEGER, { ...agreement, annualReturnRateBps: 0 }).totalObligation).toBe(Number.MAX_SAFE_INTEGER);
    expect(() => calculateRepayment(Number.MAX_SAFE_INTEGER, agreement)).toThrow('exceeds');
    expect(() => calculateRepayment(0.1, agreement)).toThrow(RangeError);
  });
});

describe('Calendar-month repayment dates', () => {
  it('anchors to settlement and clamps shorter months without drifting', () => {
    const settled = new Date('2028-01-31T14:20:30.123Z');
    expect(repaymentDueDate(settled, 1).toISOString()).toBe('2028-02-29T14:20:30.123Z');
    expect(repaymentDueDate(settled, 2).toISOString()).toBe('2028-03-31T14:20:30.123Z');
    expect(repaymentDueDate(settled, 3).toISOString()).toBe('2028-04-30T14:20:30.123Z');
    expect(repaymentDueDate(settled, 6).toISOString()).toBe('2028-07-31T14:20:30.123Z');
    expect(repaymentDueDate(settled, 12).toISOString()).toBe('2029-01-31T14:20:30.123Z');
    expect(repaymentDueDate(new Date('2028-02-29T00:00:00Z'), 12).toISOString()).toBe('2029-02-28T00:00:00.000Z');
    expect(repaymentDueDate(new Date('2026-01-31T00:00:00Z'), 1).toISOString()).toBe('2026-02-28T00:00:00.000Z');
  });
});
