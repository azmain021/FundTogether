export const sample = {
  name: 'Shobuj Bazar',
  href: '/campaigns/shobuj-bazar',
  target: 5_000_000,
  raised: 3_420_000,
  unitPrice: 500,
  allocations: [
    { key: 'inventory', name: 'Inventory and stock', share: 40 },
    { key: 'setup', name: 'Store setup', share: 30 },
    { key: 'equipment', name: 'Equipment', share: 20 },
    { key: 'operations', name: 'Operations', share: 10 },
  ],
};

export function sampleBudget(virtualAmount: number) {
  const budget = Math.max(0, Math.min(sample.target, virtualAmount));
  const units = Math.floor(budget / sample.unitPrice);
  return { units, allocated: units * sample.unitPrice };
}
