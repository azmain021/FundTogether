const taka = new Intl.NumberFormat('en-IN');

export function formatTaka(amount: number) {
  return `৳${taka.format(amount)}`;
}
