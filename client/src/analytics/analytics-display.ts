import { ApiError } from '../api/client';

const number = new Intl.NumberFormat('en-BD');
const date = new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium', timeZone: 'Asia/Dhaka' });
const dateTime = new Intl.DateTimeFormat('en-BD', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' });
const isoDate = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Dhaka' });

export function analyticsError(error: unknown) {
  return error instanceof ApiError ? error.details[0] ?? error.message : 'Something went wrong. Please try again.';
}

export function defaultAnalyticsDates() {
  const now = Date.now();
  function day(value: number) {
    const parts = Object.fromEntries(isoDate.formatToParts(value).map(part => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  }
  return { from: day(now - 29 * 86_400_000), to: day(now) };
}

export function formatAnalyticsDate(value: string) {
  return date.format(new Date(`${value}T00:00:00+06:00`));
}

export function formatAnalyticsTime(value: string) {
  return dateTime.format(new Date(value));
}

export function formatCount(value: number) {
  return number.format(value);
}

export function formatAmount(value: string | null) {
  if (value === null) return '—';
  const [whole, decimals] = value.split('.');
  const fraction = decimals?.replace(/0+$/, '');
  return `৳${number.format(BigInt(whole))}${fraction ? `.${fraction.padEnd(2, '0')}` : ''}`;
}

export const analyticsControl = 'min-h-11 rounded-md border border-[#768278] bg-white px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';
export const analyticsButton = 'inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-[#174b36] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-65';
export const analyticsLink = 'font-semibold text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';
export const analyticsPanel = 'rounded-[10px] border border-divider bg-white p-4 sm:p-6';
