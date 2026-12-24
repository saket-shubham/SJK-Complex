import { describe, expect, it } from 'vitest';
import { LAUNCH_SYNONYMS } from './launch-synonyms.js';
import {
  compactCode,
  correctableWords,
  correctedText,
  matchesPlan,
  planSearch,
  searchWords,
  singularOf,
  toPhraseQuery,
  toSynonymGroup,
  toTsQuery,
  toUnitQueries,
  type SynonymGroup,
} from './search-terms.js';

const SYNONYMS: SynonymGroup[] = [
  toSynonymGroup(['castor', 'caster']),
  toSynonymGroup(['ss', 'stainless steel']),
  toSynonymGroup(['thread seal tape', 'ptfe tape']),
  toSynonymGroup(['towel rail', 'towel rod']),
];

const query = (text: string, synonyms: readonly SynonymGroup[] = SYNONYMS): string | undefined =>
  toTsQuery(planSearch(text, synonyms));

describe('searchWords', () => {
  it('splits on anything that is not a letter or a digit', () => {
    expect(searchWords('Hex bolt M8 × 40 mm, zinc plated')).toEqual([
      'hex',
      'bolt',
      'm8',
      '40',
      'mm',
      'zinc',
      'plated',
    ]);
    expect(searchWords('DEMO-FF-5001')).toEqual(['demo', 'ff', '5001']);
    expect(searchWords('4.2 mm')).toEqual(['4', '2', 'mm']);
    expect(searchWords('  ---  ')).toEqual([]);
  });

  it('keeps letters of other scripts as words', () => {
    expect(searchWords('कब्ज़ा hinge')).toContain('hinge');
    expect(searchWords('Türgriff')).toEqual(['türgriff']);
  });
});

describe('singularOf', () => {
  it.each([
    ['hinges', 'hinge'],
    ['bolts', 'bolt'],
    ['boxes', 'box'],
    ['brushes', 'brush'],
    ['latches', 'latch'],
    ['accessories', 'accessory'],
    ['castors', 'castor'],
    // Short enough that '-ies' is not a plural of '-y': cable ties, not cable ty.
    ['ties', 'tie'],
  ])('reads %s as %s', (plural, singular) => {
    expect(singularOf(plural)).toBe(singular);
  });

  it.each(['brass', 'stainless', 'chassis', 'radius', 'bolt', 'gas', 'm8s'])(
    'leaves %s alone',
    (word) => {
      expect(singularOf(word)).toBeUndefined();
    },
  );
});

describe('planSearch', () => {
  it('has nothing to find in a search of punctuation only', () => {
    const plan = planSearch(' --- !! ', SYNONYMS);
    expect(plan.units).toEqual([]);
    expect(toTsQuery(plan)).toBeUndefined();
    expect(matchesPlan(plan, 'anything at all')).toBe(false);
  });

  it('drops small words, unless they are all there is', () => {
    expect(planSearch('hinge for the door', []).units.map((unit) => unit.source)).toEqual([
      ['hinge'],
      ['door'],
    ]);
    expect(planSearch('the', []).units.map((unit) => unit.source)).toEqual([['the']]);
  });

  it('looks for the singular of a plural as well', () => {
    expect(planSearch('hinges', []).units[0]?.alternatives).toEqual([['hinges'], ['hinge']]);
  });

  it('reads a phrase with synonyms as one thing, longest phrase first', () => {
    const plan = planSearch('PTFE tape 12 mm', SYNONYMS);
    expect(plan.units[0]).toEqual({
      source: ['ptfe', 'tape'],
      alternatives: [
        ['ptfe', 'tape'],
        ['thread', 'seal', 'tape'],
      ],
      synonym: true,
    });
    expect(plan.units.slice(1).map((unit) => unit.source)).toEqual([['12'], ['mm']]);
  });

  it('finds a synonym for a plural', () => {
    const plan = planSearch('castors', SYNONYMS);
    expect(plan.units[0]?.alternatives).toEqual([['castors'], ['castor'], ['caster']]);
    expect(planSearch('towel rods', SYNONYMS).units[0]?.synonym).toBe(true);
  });

  it('does not apply a phrase synonym to one word of the phrase', () => {
    const plan = planSearch('towel', SYNONYMS);
    expect(plan.units).toEqual([{ source: ['towel'], alternatives: [['towel']], synonym: false }]);
  });

  it('reads the text as a product code where it can be one', () => {
    expect(planSearch('DEMO-FF-5001', []).code).toBe('DEMO-FF-5001');
    expect(planSearch('demo ff 5001', []).code).toBe('DEMO-FF-5001');
    expect(planSearch(' demo_ff/5001 ', []).code).toBe('DEMO-FF-5001');
    expect(planSearch('türgriff', []).code).toBe('');
    expect(planSearch('---', []).code).toBe('');
  });
});

describe('toTsQuery', () => {
  it('asks for every word, each as the beginning of a word', () => {
    expect(query('hex bolt')).toBe('hex:* & bolt:*');
  });

  it('asks for a number as the whole number', () => {
    expect(query('bolt 40')).toBe('bolt:* & 40');
    expect(query('m8')).toBe('m8:*');
  });

  it('offers the singular and the synonyms as alternatives', () => {
    expect(query('hinges')).toBe('(hinges:* | hinge:*)');
    expect(query('ss hinge')).toBe('(ss:* | (stainless <-> steel:*)) & hinge:*');
    expect(query('thread seal tape')).toBe('((thread <-> seal <-> tape:*) | (ptfe <-> tape:*))');
  });

  it('is made of letters, digits and its own operators only, whatever was typed', () => {
    const hostile = [
      "'; DROP TABLE products; --",
      'a & b | !c <-> d:*',
      '((((',
      '\\ " \' : * ! & | < > ( )',
      '<script>alert(1)</script>',
      'bolt:*A',
    ];
    for (const text of hostile) {
      const made = query(text, []);
      if (made !== undefined) expect(made, text).toMatch(/^[\p{L}\p{N}:*&|()<> -]+$/u);
      // What was typed can only ever arrive as plain words.
      for (const unit of planSearch(text, []).units) {
        for (const term of unit.alternatives) {
          for (const word of term) expect(word, text).toMatch(/^[\p{L}\p{N}]+$/u);
        }
      }
    }
    expect(query("'; DROP TABLE products; --", [])).toBe(
      'drop:* & table:* & (products:* | product:*)',
    );
  });

  it('accepts every launch synonym', () => {
    const groups = LAUNCH_SYNONYMS.map((terms) => toSynonymGroup(terms));
    for (const [index, terms] of LAUNCH_SYNONYMS.entries()) {
      expect(groups[index], terms.join(', ')).toHaveLength(terms.length);
      for (const term of terms) {
        // Lower case, letters and digits, single spaces: what the table's CHECK and the
        // planner both expect.
        expect(term).toMatch(/^[a-z0-9]+( [a-z0-9]+)*$/);
        const plan = planSearch(term, groups);
        expect(plan.units, term).toHaveLength(1);
        expect(plan.units[0]?.synonym, term).toBe(true);
        expect(plan.units[0]?.alternatives.length, term).toBe(terms.length);
      }
    }
    const first = LAUNCH_SYNONYMS.map((terms) => terms[0]);
    expect(new Set(first).size).toBe(first.length);
  });
});

describe('what the ranking reads from a plan', () => {
  it('reads a product code without its punctuation, however it was typed', () => {
    for (const typed of ['DEMO-FF-5001', 'demo ff 5001', 'demoff5001', ' demo_ff/5001 ']) {
      expect(compactCode(planSearch(typed, [])), typed).toBe('DEMOFF5001');
    }
    expect(compactCode(planSearch('türgriff', []))).toBe('');
    expect(compactCode(planSearch('---', []))).toBe('');
  });

  it('gives one query for each thing asked for, which together are the whole query', () => {
    const plan = planSearch('SS hinges for doors 45', SYNONYMS);
    expect(toUnitQueries(plan)).toEqual([
      '(ss:* | (stainless <-> steel:*))',
      '(hinges:* | hinge:*)',
      '(doors:* | door:*)',
      '45',
    ]);
    expect(toUnitQueries(plan).join(' & ')).toBe(toTsQuery(plan));
    expect(toUnitQueries(planSearch('!!', SYNONYMS))).toEqual([]);
  });

  it('reads the words as a phrase: in order, small words kept, the last one open', () => {
    const phrase = (text: string): string | undefined => toPhraseQuery(planSearch(text, SYNONYMS));
    expect(phrase('Brass hinge')).toBe('brass <-> hinge:*');
    expect(phrase('hinge for doors')).toBe('hinge <-> for <-> (doors:* | door:*)');
    expect(phrase('hinges 45')).toBe('(hinges | hinge) <-> 45');
    expect(phrase('castor')).toBe('castor:*');
    expect(phrase('!!')).toBeUndefined();
  });

  it('is made of letters, digits and its own operators only, whatever was typed', () => {
    for (const typed of ["a' | b:* & !c", 'x <-> y', '(boxes) & :*', '\\ " ; --']) {
      const plan = planSearch(typed, SYNONYMS);
      for (const made of [toPhraseQuery(plan) ?? '', ...toUnitQueries(plan)]) {
        expect(made, typed).toMatch(/^[\p{L}\p{N}:*|()<> &-]*$/u);
        expect(made.replaceAll(/<->|:\*/g, ''), typed).not.toMatch(/[<>:*-]/);
      }
    }
  });
});

describe('matchesPlan', () => {
  const matches = (text: string, target: string): boolean =>
    matchesPlan(planSearch(text, SYNONYMS), target);

  it('needs every word to begin a word of the text', () => {
    expect(matches('bolt', 'Bolts and nuts')).toBe(true);
    expect(matches('hex bol', 'Hex bolt M8')).toBe(true);
    expect(matches('hex screw', 'Hex bolt M8')).toBe(false);
    // The middle of a word does not count: "less" must not find "stainless".
    expect(matches('less', 'Stainless steel')).toBe(false);
  });

  it('matches a number only as the whole number', () => {
    expect(matches('45', 'Drawer slide 450 mm')).toBe(false);
    expect(matches('450', 'Drawer slide 450 mm')).toBe(true);
  });

  it('finds a plural by its singular and a term by its synonym', () => {
    expect(matches('hinges', 'Butt hinge')).toBe(true);
    expect(matches('caster', 'Chair castor wheel')).toBe(true);
    expect(matches('ss', 'Stainless steel butt hinge')).toBe(true);
    expect(matches('ss', 'Steel, stainless')).toBe(false);
  });
});

describe('correctableWords', () => {
  const words = (text: string) => correctableWords(planSearch(text, SYNONYMS));

  it('allows one changed letter in a short word and two in a longer one', () => {
    expect(words('hinje')).toEqual([{ word: 'hinje', distance: 1 }]);
    expect(words('stainles')).toEqual([{ word: 'stainles', distance: 2 }]);
  });

  it('leaves short words, sizes, codes and known synonyms alone', () => {
    expect(words('nut')).toEqual([]);
    expect(words('m8 450 5001')).toEqual([]);
    expect(words('demo2')).toEqual([]);
    expect(words('caster')).toEqual([]);
    expect(words('towel rod')).toEqual([]);
  });
});

describe('correctedText', () => {
  it('puts the corrected words in place and keeps the rest', () => {
    const plan = planSearch('Hinje for the Door', []);
    expect(correctedText(plan, new Map([['hinje', 'hinge']]))).toBe('hinge for the door');
  });
});
