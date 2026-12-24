// What a visitor typed, turned into something the search can run. Nothing here touches the
// database: the functions are plain, so every rule can be tested on its own.
//
// The steps, in order:
//   1. Words: lower case, with everything that is not a letter or a digit read as a space.
//      The database stores product text the same way (`search_normalise` in the `discovery`
//      migration), so both sides compare the same words.
//   2. Small words that say nothing ("for", "with") are dropped.
//   3. A word in the plural also looks for its singular.
//   4. A word or phrase that has synonyms looks for each of them.
//   5. Every word must be found; a word may be the beginning of a longer one, a number must
//      be the whole number.
//
// The order of what is found is the search engine's (search.provider.ts). It ranks with
// three more forms of the same plan, made here: the product code without its punctuation,
// the words as a phrase, and one query for each thing asked for.

/** Lower-case words of a text. "Hex bolt M8 × 40 mm" becomes hex, bolt, m8, 40, mm. */
export function searchWords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '');
}

const STOP_WORDS = new Set(['a', 'an', 'and', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with']);

/**
 * The singular of an English plural, where the word looks like one. "hinges" gives "hinge",
 * "boxes" gives "box", "accessories" gives "accessory"; "brass" and "m8" give nothing.
 */
export function singularOf(word: string): string | undefined {
  if (word.length <= 3 || !/^[a-z]+$/.test(word)) return undefined;
  if (word.endsWith('ies') && word.length > 4) return `${word.slice(0, -3)}y`;
  if (/(?:ss|us|is)$/.test(word)) return undefined;
  if (/(?:ses|xes|zes|ches|shes)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s')) return word.slice(0, -1);
  return undefined;
}

/** A word, or a phrase as its words in order. */
export type Term = readonly string[];

/** Terms that stand for one another: [["castor"], ["caster"]]. */
export type SynonymGroup = readonly Term[];

/** Reads the stored form of a group ("drawer slide", "telescopic channel") into terms. */
export function toSynonymGroup(terms: readonly string[]): SynonymGroup {
  return terms.map((term) => searchWords(term)).filter((words) => words.length > 0);
}

/** One thing the search must find: any one of its alternatives will do. */
export interface SearchUnit {
  /** The words of the search text this stands for. */
  source: Term;
  alternatives: readonly Term[];
  /** True when the alternatives came from a synonym group. */
  synonym: boolean;
}

export interface SearchPlan {
  /** Every word of the search text, small words included. */
  words: readonly string[];
  units: readonly SearchUnit[];
  /**
   * The text read as a product code: its words in capitals, joined by hyphens. Typing
   * "demo ff 5001" or "DEMO-FF-5001" both give `DEMO-FF-5001`. Empty when the text cannot
   * be a code.
   */
  code: string;
}

const key = (term: Term): string => term.map((word) => singularOf(word) ?? word).join(' ');

function sameTerm(a: Term, b: Term): boolean {
  return a.length === b.length && a.every((word, index) => word === b[index]);
}

function addTerm(terms: Term[], term: Term): void {
  if (!terms.some((existing) => sameTerm(existing, term))) terms.push(term);
}

/**
 * Plans a search. `synonyms` are the active groups of the `search_synonyms` table.
 *
 * A search of punctuation only has no words and therefore no units: it must find nothing,
 * never everything.
 */
export function planSearch(text: string, synonyms: readonly SynonymGroup[]): SearchPlan {
  const words = searchWords(text);
  const meaningful = words.filter((word) => !STOP_WORDS.has(word));
  // "The" alone is still a search for "the".
  const kept = meaningful.length > 0 ? meaningful : words;

  const groupsByKey = new Map<string, SynonymGroup>();
  let longest = 1;
  for (const group of synonyms) {
    for (const term of group) {
      groupsByKey.set(key(term), group);
      longest = Math.max(longest, term.length);
    }
  }

  const units: SearchUnit[] = [];
  let index = 0;
  while (index < kept.length) {
    let unit: SearchUnit | undefined;
    // The longest phrase first, so "thread seal tape" is not read as three separate words.
    for (let length = Math.min(longest, kept.length - index); length >= 1; length -= 1) {
      const source = kept.slice(index, index + length);
      const group = groupsByKey.get(key(source));
      if (group === undefined) continue;
      const alternatives: Term[] = [source];
      for (const term of group) addTerm(alternatives, term);
      unit = { source, alternatives, synonym: true };
      break;
    }
    if (unit === undefined) {
      const word = kept[index] as string;
      const alternatives: Term[] = [[word]];
      const singular = singularOf(word);
      if (singular !== undefined) alternatives.push([singular]);
      unit = { source: [word], alternatives, synonym: false };
    }
    units.push(unit);
    index += unit.source.length;
  }

  const joined = words.join('-').toUpperCase();
  return { words, units, code: /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/.test(joined) ? joined : '' };
}

/**
 * The plan's product code as it is compared when typed without punctuation: "demoff5001",
 * "demo ff 5001" and "DEMO-FF-5001" all give `DEMOFF5001`. The database stores every code
 * the same way (`search_compact` in the `search_ranking` migration, built on
 * `search_normalise`). Empty when the text cannot be a code.
 */
export function compactCode(plan: SearchPlan): string {
  return plan.code.replaceAll('-', '');
}

const isNumber = (word: string): boolean => /^\p{N}+$/u.test(word);

// A number must be the whole number: 45 is not 450. A word may be the start of one.
const lastWord = (word: string): string => (isNumber(word) ? word : `${word}:*`);

const termQuery = (words: Term): string =>
  words.map((word, index) => (index === words.length - 1 ? lastWord(word) : word)).join(' <-> ');

function unitQuery(unit: SearchUnit): string {
  const alternatives = unit.alternatives.map((words) =>
    words.length > 1 ? `(${termQuery(words)})` : termQuery(words),
  );
  return alternatives.length > 1 ? `(${alternatives.join(' | ')})` : (alternatives[0] ?? '');
}

/**
 * The plan as a PostgreSQL text search query for `to_tsquery('simple', …)`.
 *
 * Safe to pass as it is: every word is letters and digits only, because `searchWords`
 * removed everything else, and the operators are the ones written here. `undefined` for a
 * plan with nothing to find.
 */
export function toTsQuery(plan: SearchPlan): string | undefined {
  if (plan.units.length === 0) return undefined;
  return plan.units.map(unitQuery).join(' & ');
}

/**
 * One query for each thing the plan asks for, in the form of `toTsQuery`. The ranking
 * counts how many of them a title answers.
 */
export function toUnitQueries(plan: SearchPlan): string[] {
  return plan.units.map(unitQuery);
}

/**
 * The words as they were typed, next to each other and in that order, small words
 * included: "hinge for doors" as a phrase. A plural also stands for its singular, and the
 * last word may be the beginning of a longer one. The ranking uses it to put a title that
 * says what was typed above a title that merely holds the same words. Safe to pass for
 * the same reason as `toTsQuery`; `undefined` when there are no words.
 */
export function toPhraseQuery(plan: SearchPlan): string | undefined {
  if (plan.words.length === 0) return undefined;
  return plan.words
    .map((word, index) => {
      const form = index === plan.words.length - 1 ? lastWord : (same: string): string => same;
      const singular = singularOf(word);
      return singular === undefined ? form(word) : `(${form(word)} | ${form(singular)})`;
    })
    .join(' <-> ');
}

function wordMatches(searched: string, word: string): boolean {
  return isNumber(searched) ? word === searched : word.startsWith(searched);
}

function termMatches(term: Term, words: readonly string[]): boolean {
  if (term.length === 0) return false;
  for (let start = 0; start + term.length <= words.length; start += 1) {
    const found = term.every((searched, offset) => {
      const word = words[start + offset] as string;
      return offset === term.length - 1 ? wordMatches(searched, word) : word === searched;
    });
    if (found) return true;
  }
  return false;
}

/**
 * True when a text holds everything the plan asks for, by the same rules as the database
 * query. Used for category names, which are few and are matched here.
 */
export function matchesPlan(plan: SearchPlan, text: string): boolean {
  if (plan.units.length === 0) return false;
  const words = searchWords(text);
  return plan.units.every((unit) => unit.alternatives.some((term) => termMatches(term, words)));
}

/** A word whose spelling may be corrected, with the number of changes allowed. */
export interface Correctable {
  word: string;
  /** Most letters that may be added, removed or changed. */
  distance: number;
}

/**
 * The words of a plan that a spelling correction may be tried on: plain words of four
 * letters or more that are not already known through a synonym. A short word is left
 * alone, because one changed letter turns it into too many others, and so is anything with
 * a digit in it: a size or a code is never "nearly right".
 */
export function correctableWords(plan: SearchPlan): Correctable[] {
  return plan.units.flatMap((unit) => {
    const [word] = unit.source;
    if (unit.synonym || word === undefined || unit.source.length !== 1) return [];
    if (word.length < 4 || !/^\p{L}+$/u.test(word)) return [];
    return [{ word, distance: word.length <= 5 ? 1 : 2 }];
  });
}

/** The search text with corrected words in place of the ones that were typed. */
export function correctedText(plan: SearchPlan, corrections: ReadonlyMap<string, string>): string {
  return plan.words.map((word) => corrections.get(word) ?? word).join(' ');
}
