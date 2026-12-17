export const numberFormat = new Intl.NumberFormat('en-BD');
const percentFormat = new Intl.NumberFormat('en-BD', { style: 'percent', maximumFractionDigits: 1 });

// Same South Asian grouping as the wallet formatter (৳1,00,000).
const takaFormat = new Intl.NumberFormat('en-IN');

export function formatVirtualTaka(amount: string) {
  // Whole-taka strings keep exact BigInt precision; averages and medians can arrive with decimals.
  const value = /^-?\d+$/.test(amount) ? BigInt(amount) : Math.round(Number(amount));
  return `৳${takaFormat.format(value)}`;
}

export function formatPercent(value: number | null) {
  return value === null ? '—' : percentFormat.format(value / 100);
}

export function formatAge(milliseconds: number | null) {
  if (milliseconds === null) return '—';
  const minutes = Math.floor(milliseconds / 60_000);
  const hours = Math.floor(minutes / 60);
  if (hours >= 24) return `${numberFormat.format(Math.floor(hours / 24))}d ${hours % 24}h`;
  if (hours) return `${hours}h ${minutes % 60}m`;
  return minutes ? `${minutes}m` : '<1m';
}

export function reportLabel(value: string) {
  const label = value.replaceAll('_', ' ');
  return label.charAt(0).toUpperCase() + label.slice(1);
}
