/**
 * Sample suppliers, for trying the staff screens. Each says "Demo supplier" in its name,
 * which is what a page shows; none has a contact, because a made-up person is still a
 * person's details. The costs are made up, as the prices of the sample products are.
 */
export interface DemoSupplier {
  name: string;
  notes: string;
  status: 'pending' | 'approved';
  items: readonly { sku: string; supplierSku: string; leadTimeDays: number; costMinor: number }[];
}

export const DEMO_SUPPLIERS: readonly DemoSupplier[] = [
  {
    name: 'Demo supplier: Southern Fasteners',
    notes: 'Sample data. Bolts and nuts by the box; the costs are made up.',
    status: 'approved',
    items: [
      { sku: 'DEMO-FF-5001', supplierSku: 'SF-HB-M8-40', leadTimeDays: 7, costMinor: 15_000 },
      { sku: 'DEMO-FF-5004-M8', supplierSku: 'SF-HN-M8', leadTimeDays: 7, costMinor: 8_000 },
      { sku: 'DEMO-FF-5004-M10', supplierSku: 'SF-HN-M10', leadTimeDays: 10, costMinor: 12_000 },
    ],
  },
  {
    name: 'Demo supplier: Shelf Works',
    notes: 'Sample data. Waiting for an administrator, to show what that looks like.',
    status: 'pending',
    items: [],
  },
];
