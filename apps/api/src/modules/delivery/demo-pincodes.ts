// Sample delivery area for development, tests and demonstrations.
//
// The store has not decided where it delivers (decision D2 in docs/PROJECT_PLAN.md). Until it
// does, these few PIN codes of one city stand in, each stored with `isDemo`, which puts the
// "Demo" label on every answer that comes from them. They are seeded only where demo data is
// allowed; in staging and production the list starts empty and every PIN code is "not served".

export const DEMO_PINCODES = {
  city: 'Bengaluru',
  state: 'Karnataka',
  zone: 'demo-city',
  pincodes: [
    '560001',
    '560002',
    '560003',
    '560004',
    '560008',
    '560011',
    '560025',
    '560034',
    '560038',
    '560076',
  ],
} as const;

/** A PIN code of the same city that is on the list and switched off, to show that state. */
export const DEMO_PAUSED_PINCODE = '560100';
