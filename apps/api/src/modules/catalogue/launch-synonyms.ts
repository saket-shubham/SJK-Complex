// Words and phrases the search treats as meaning the same, to start the store with.
//
// Each line is one group: a search for any term of it also finds the others. Terms are lower
// case, in the singular, letters and digits only. A phrase counts only when the whole phrase
// is typed: "towel rod" finds a towel rail, "rod" alone does not.
//
// The seeder adds a group that is missing (by its first term) and never changes one that
// exists, so what is edited in the database stays. Staff have no screen for this table yet.

export const LAUNCH_SYNONYMS: readonly (readonly [string, string, ...string[]])[] = [
  // Spellings
  ['castor', 'caster'],
  ['aluminium', 'aluminum'],
  ['grey', 'gray'],
  ['colour', 'color'],
  // Trade shorthand
  ['ss', 'stainless steel'],
  ['ms', 'mild steel'],
  // Different words for one thing
  ['tap', 'faucet'],
  ['spanner', 'wrench'],
  ['cupboard', 'cabinet'],
  ['washroom', 'bathroom'],
  ['drawer slide', 'drawer runner', 'drawer channel', 'telescopic channel'],
  ['thread seal tape', 'ptfe tape', 'teflon tape'],
  ['wall plug', 'rawl plug'],
  ['tower bolt', 'door latch'],
  ['door stopper', 'door stop'],
  ['towel rail', 'towel rod', 'towel bar'],
  ['toilet paper holder', 'toilet roll holder', 'tissue holder'],
  ['shelf bracket', 'angle bracket'],
  ['robe hook', 'coat hook'],
];
