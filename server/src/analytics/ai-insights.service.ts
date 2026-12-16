import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AnalyticsMetrics } from './analytics-metrics.service';
import type { AnalyticsInsights } from './schemas/analytics-report.schema';

export const PROMPT_VERSION = 'funding-insights-v3';

const listFields = ['highlights', 'concerns', 'suggestions'] as const;
const suggestions = [
  'Review daily funding totals to see when purchases were recorded.',
  'Check which campaign recorded the most activity in the selected dates.',
  'Compare lifetime funding progress with the time elapsed on each campaign.',
  'Review how many current watchlist saves led to a virtual purchase in this period.',
  'Use a different date range to compare virtual funding activity across periods.',
];
const insightsSchema = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    highlights: { type: 'array', items: { type: 'string' } },
    concerns: { type: 'array', items: { type: 'string' } },
    suggestions: { type: 'array', items: { type: 'string', enum: suggestions } },
  },
  required: ['summary', ...listFields],
  additionalProperties: false,
};

function promptMetrics(metrics: AnalyticsMetrics) {
  const activeDays = metrics.daily.filter(day => day.purchases > 0);
  const peak = activeDays.reduce<(typeof activeDays)[number] | undefined>(
    (best, day) => !best || BigInt(day.amount) > BigInt(best.amount) ? day : best,
    undefined,
  );
  const byActivity = [...metrics.campaigns].sort((a, b) => {
    const difference = BigInt(b.period.amount) - BigInt(a.period.amount);
    return difference > 0n ? 1 : difference < 0n ? -1 : 0;
  });
  const activityPattern = !activeDays.length
    ? 'No date in the period had a confirmed purchase.'
    : activeDays.length === metrics.daily.length
      ? 'Every included date had a confirmed purchase. This describes frequency, with no implication about the amounts.'
      : 'Some dates had confirmed purchases and other dates had none.';

  // Construct the provider payload here so adding fields to the private snapshot cannot expose them.
  return {
    range: metrics.range,
    totals: metrics.totals,
    watchlist: metrics.watchlist,
    daysInPeriod: metrics.daily.length,
    daysWithPurchases: activeDays.length,
    activityPattern,
    highestFundingDay: peak ? { date: peak.date, amount: peak.amount, units: peak.units } : null,
    campaignCount: metrics.campaigns.length,
    campaignsByPeriodFunding: byActivity.slice(0, 8).map(campaign => ({
      status: campaign.status,
      target: campaign.target,
      fundedPercent: campaign.fundedPercent,
      elapsedPercent: campaign.elapsedPercent,
      period: {
        amount: campaign.period.amount,
        purchases: campaign.period.purchases,
        units: campaign.period.units,
      },
    })),
  };
}

function validateInsights(value: unknown): AnalyticsInsights {
  const financialClaims = /\p{N}|[৳$€£]|\b(?:revenues?|profits?|returns?|dividends?|guarantee\w*|roi|yields?|valuation|buy|sell|advice)\b/iu;
  const unsupportedClaims = /\b(?:steady|consistent|balanced|moderate|benchmark|momentum|trending|first[- ]time|new (?:investors|buyers|participants|contributors))\b/iu;
  const safeLine = (line: unknown, max: number): line is string =>
    typeof line === 'string' && line.trim().length > 0 && line.length <= max && !financialClaims.test(line);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid insights');
  const data = value as Record<string, unknown>;
  if (Object.keys(data).length !== 4 || !safeLine(data.summary, 500) || unsupportedClaims.test(data.summary)) {
    throw new Error('Invalid insights');
  }
  const lists = listFields.map(field => {
    const lines = data[field];
    if (!Array.isArray(lines) || lines.length > 3 || !lines.every(line => safeLine(line, 240))) {
      throw new Error('Invalid insights');
    }
    const normalized = (lines as string[]).map(line => line.trim());
    if (field === 'suggestions' && normalized.some(line => !suggestions.includes(line))) throw new Error('Invalid insights');
    return [...new Set(normalized.filter(line => !unsupportedClaims.test(line)))];
  });
  return { summary: data.summary.trim(), highlights: lists[0], concerns: lists[1], suggestions: lists[2] };
}

@Injectable()
export class AiInsightsService {
  constructor(private readonly config: ConfigService) {}

  private get key() {
    return this.config.get<string>('AI_API_KEY')?.trim() || this.config.get<string>('GROQ_API_KEY')?.trim();
  }

  get available() {
    return Boolean(this.key);
  }

  get model() {
    return this.config.get<string>('AI_MODEL')?.trim() || 'openai/gpt-oss-20b';
  }

  async generate(metrics: AnalyticsMetrics, model: string) {
    const key = this.key;
    if (!key) throw new Error('AI insights unavailable');
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({
        model,
        max_completion_tokens: 1800,
        reasoning_effort: 'low',
        temperature: 0.2,
        response_format: {
          type: 'json_schema',
          json_schema: { name: 'funding_insights', strict: true, schema: insightsSchema },
        },
        messages: [
          { role: 'system', content: [
            'Explain the supplied campaign funding aggregates to the business owner in plain English.',
            'All funding and purchases are simulated. Never infer causes, forecast outcomes, or discuss revenue, profit, returns, valuation or investment advice.',
            'Keep exact amounts, counts (including numbers written in words), dates, percentages, currency symbols, and campaign identifiers out of the response. The interface shows exact figures.',
            'Describe purchase frequency using the wording of activityPattern. Describe only the selected period.',
            'Repeat investors made multiple confirmed purchases in this date range. The data does not identify when anyone began investing.',
            'The watchlist counts current saves with a confirmed purchase after saving and inside the selected dates. You may describe whether any current saves led to purchases. Use descriptive facts only.',
            'Distinguish selected-period purchases from lifetime funding and scheduled time. Pick relevant suggestions from the schema.',
            'Example: “Virtual purchases were recorded on some dates in the selected period. Investors also made repeat purchases. Review daily totals to see when the funding arrived.” Use only statements supported by the actual data.',
            'Write a summary within 500 characters and up to three entries per list within 240 characters each. Leave a list empty if the data does not support an entry.',
          ].join(' ') },
          { role: 'user', content: JSON.stringify(promptMetrics(metrics)) },
        ],
      }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('AI provider request failed');
    }
    const result = await response.json() as { choices?: Array<{ finish_reason?: string; message?: { content?: string } }> };
    const choice = result.choices?.[0];
    if (choice?.finish_reason !== 'stop' || !choice.message?.content) throw new Error('Incomplete insights');
    return validateInsights(JSON.parse(choice.message.content));
  }
}
