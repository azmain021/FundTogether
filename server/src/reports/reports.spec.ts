import { BadRequestException } from '@nestjs/common';
import { overviewCsv } from './overview-csv';
import { dateFilter, reportRange, reviewRates, statusBreakdown } from './report-calculations';
import type { ReportsOverview } from './reports.service';

describe('Platform report calculations', () => {
  it('uses inclusive UTC days, accepts open bounds, and rejects reversed ranges', () => {
    const day = reportRange({ from: '2026-03-01', to: '2026-03-01' });
    expect(dateFilter('submittedAt', day)).toEqual({
      submittedAt: { $gte: new Date('2026-03-01T00:00:00.000Z'), $lte: new Date('2026-03-01T23:59:59.999Z') },
    });
    expect(dateFilter('createdAt', reportRange({ from: '2026-03-01T07:00:00+06:00' })))
      .toEqual({ createdAt: { $gte: new Date('2026-03-01T01:00:00Z') } });
    expect(dateFilter('createdAt', reportRange({}))).toEqual({});
    expect(() => reportRange({ from: '2026-03-02', to: '2026-03-01' })).toThrow(BadRequestException);
    expect(() => reportRange({ to: 'invalid' })).toThrow(BadRequestException);
  });

  it('preserves zero status buckets and treats an empty decision denominator as unavailable', () => {
    expect(statusBreakdown(['pending', 'approved'], [{ _id: 'approved', count: 2 }, { _id: 'legacy', count: 1 }]))
      .toEqual([{ status: 'pending', count: 0 }, { status: 'approved', count: 2 }, { status: 'unknown', count: 1 }]);
    expect(reviewRates(3, 1)).toEqual({ approved: 3, rejected: 1, approvalRate: 75, rejectionRate: 25 });
    expect(reviewRates(0, 0)).toEqual({ approved: 0, rejected: 0, approvalRate: null, rejectionRate: null });
  });

  it('exports the same exact currency, counts, durations, percentages, and bounds', () => {
    const report: ReportsOverview = {
      financial: { settledFunding: '1000', refundedPrincipal: '100', recoveredPrincipal: '300', actualReturns: '36', approvedDeposits: '120' },
      generatedAt: '2026-03-02T00:00:00.000Z', range: { from: '2026-03-01T00:00:00.000Z', to: null },
      businesses: [{ status: 'approved', count: 1 }], campaigns: [{ status: 'funded', count: 1 }],
      backlog: { pendingCount: 0, oldestPendingAgeMs: null, averageTurnaroundMs: 3_600_000, decidedCount: 1,
        byStatus: [{ status: 'submitted', count: 0, oldestAgeMs: null }] },
      campaignReviews: reviewRates(1, 0), activeInvestors: 2,
      investments: { amount: '9007199254740993', count: 2, daily: [{ date: '2026-03-01', amount: '9007199254740993', count: 2 }] },
      topSectors: [{ sector: 'agriculture', amount: '9007199254740993' }],
    };
    expect(overviewCsv(report).split('\r\n')).toEqual(expect.arrayContaining([
      'report,from,,2026-03-01T00:00:00.000Z,utc', 'businesses,status,approved,1,count', 'campaigns,status,funded,1,count',
      'applications,average_turnaround,,3600000,milliseconds', 'campaign_reviews,approval_rate,,100,percent',
      'investments,active_investors,,2,count', 'investments_daily,purchases,2026-03-01,2,count',
      'investments_daily,volume,2026-03-01,9007199254740993,virtual_taka', 'funding_by_sector,volume,agriculture,9007199254740993,virtual_taka',
        'financial,actualReturns,,36,virtual_taka',
    ]));
  });
});
