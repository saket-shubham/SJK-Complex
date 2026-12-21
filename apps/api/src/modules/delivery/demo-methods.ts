// Sample delivery methods for development, tests and demonstrations.
//
// The store has not chosen its carriers or its charges (decision D7 in
// docs/PROJECT_PLAN.md). Until it does, two made-up methods with made-up charges stand in
// for the sample delivery area. Each is stored with `isDemo`, which puts the "Demo" label
// on every answer that names it, and none is seeded where demo data is not allowed. No
// delivery time is given for either, because the store has none to give.

export interface DemoDeliveryMethod {
  code: string;
  name: string;
  /** The heaviest parcel it takes, in grams. `null` for no limit. */
  maxWeightG: number | null;
  /** The longest parcel it takes, in millimetres. `null` for no limit. */
  maxLengthMm: number | null;
  /** Made-up charges, in paise, each from an order value. */
  charges: readonly { fromOrderValueMinor: number; chargeMinor: number }[];
}

export const DEMO_DELIVERY_METHODS: readonly DemoDeliveryMethod[] = [
  {
    code: 'DEMO-PARCEL',
    name: 'Parcel carrier',
    maxWeightG: 20_000,
    maxLengthMm: 1_200,
    charges: [
      { fromOrderValueMinor: 0, chargeMinor: 8_000 },
      { fromOrderValueMinor: 200_000, chargeMinor: 4_000 },
    ],
  },
  {
    code: 'DEMO-GOODS',
    name: 'Goods carrier',
    maxWeightG: null,
    maxLengthMm: null,
    charges: [{ fromOrderValueMinor: 0, chargeMinor: 45_000 }],
  },
];
