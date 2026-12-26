// @vitest-environment node
import { readFileSync } from 'node:fs';
import {
  categorySchema,
  productSummarySchema,
  type Category,
  type Pack,
  type ProductSummary,
  type SegmentCode,
} from '@app/contracts';
import { describe, expect, it } from 'vitest';
import {
  BULK_EXAMPLES,
  FITTING_KINDS,
  KIND_CATEGORY,
  STORY_CHOICES,
  type FittingKind,
  type StoryChoiceCode,
} from '~/site/landing-story';
import { SEGMENTS } from '~/site/navigation';
import { formatMoney } from './format';
import {
  assembleStory,
  bulkExample,
  chapterNumber,
  DEMO_PRICE_NOTE,
  DEMO_WORD,
  demoOnPage,
  EVERYTHING_NOTE,
  PACK_PICTURE_MAX_PIECES,
  packPicture,
  QUOTATION_NOTE,
  shopLinkText,
  STORY_PRODUCTS,
  storyPlaceOf,
  storyProductsIn,
  storyRow,
  symbolOfCategory,
  symbolOfProduct,
  type Story,
  type StoryChapter,
} from './landing';

// The cabinet story as the page tells it, from what the API sent and from nothing else. The
// categories and products below are the store's launch categories and sample products as
// its API lists them: their names, packs and prices are the API's, not the web app's.

const NBSP = '\u00A0';
const inr = (rupees: number) => ({ amountMinor: rupees * 100, currency: 'INR' as const });
const pieces = (quantity: number): Pack => ({ quantity, unit: 'piece' });

function category(slug: string, name: string, navLabel: string, segments: SegmentCode[]): Category {
  return {
    slug,
    name,
    navLabel,
    description: `${name}.`,
    includes: [],
    segments,
    parentSlug: null,
  };
}

const EVERYONE: SegmentCode[] = ['home', 'office', 'business'];
const CATEGORIES: Category[] = [
  category('door-window-fittings', 'Door and window fittings', 'Door & window', EVERYONE),
  category(
    'cabinet-furniture-hardware',
    'Cabinet and furniture hardware',
    'Cabinet & furniture',
    EVERYONE,
  ),
  category('kitchen-organisers', 'Kitchen organisers', 'Kitchen', ['home']),
  category('plumbing-fittings', 'Plumbing fittings', 'Plumbing', EVERYONE),
  category('fasteners-fixings', 'Fasteners and fixings', 'Fasteners', EVERYONE),
  category('bathroom-accessories', 'Bathroom accessories', 'Bathroom', ['home', 'office']),
  category('storage-shelving', 'Storage and shelving', 'Storage', EVERYONE),
  category('office-maintenance', 'Office maintenance', 'Office', ['office', 'business']),
];

function product(
  slug: string,
  title: string,
  categorySlug: string,
  pack: Pack,
  rupees: number,
  more: Partial<ProductSummary> = {},
): ProductSummary {
  const name = CATEGORIES.find((entry) => entry.slug === categorySlug)?.name ?? 'Other';
  return {
    slug,
    title,
    sku: `DEMO-${slug.slice(0, 12).toUpperCase().replace(/-+$/, '')}`,
    category: { slug: categorySlug, name },
    brand: null,
    variantCount: 1,
    pack,
    price: inr(rupees),
    saleMode: 'buy',
    demo: true,
    ...more,
  };
}

const HINGE = product(
  'soft-close-concealed-hinge-full-overlay',
  'Soft-close concealed hinge, full overlay',
  'cabinet-furniture-hardware',
  pieces(2),
  220,
  { variantCount: 2 },
);
const HANDLE = product(
  'cabinet-bar-handle-160mm',
  'Cabinet bar handle, 160 mm centres',
  'cabinet-furniture-hardware',
  pieces(5),
  450,
);
const TRAY = product(
  'cutlery-tray-450mm-drawer',
  'Cutlery tray for 450 mm drawer',
  'kitchen-organisers',
  pieces(1),
  650,
);
const ELBOW = product(
  'cpvc-elbow-90-20mm',
  'CPVC elbow 90°, 20 mm',
  'plumbing-fittings',
  pieces(10),
  160,
);
const HOSE = product(
  'braided-connection-hose-450mm',
  'Braided connection hose, 450 mm',
  'plumbing-fittings',
  pieces(1),
  120,
);
const BRACKET = product(
  'shelf-bracket-200x250mm',
  'Shelf bracket, 200 × 250 mm, powder coated',
  'storage-shelving',
  { quantity: 1, unit: 'pair' },
  260,
);
const RAIL = product(
  'towel-rail-600mm-stainless',
  'Towel rail, 600 mm, stainless steel',
  'bathroom-accessories',
  pieces(1),
  780,
);
const BOLT = product(
  'hex-bolt-m8-40mm-zinc',
  'Hex bolt M8 × 40 mm, zinc plated',
  'fasteners-fixings',
  pieces(50),
  240,
  { variantCount: 2 },
);
/** The two sample products of the home page's grid that the story does not name. */
const BUTT_HINGE = product(
  'stainless-steel-butt-hinge-100mm',
  'Stainless steel butt hinge, 100 mm',
  'door-window-fittings',
  pieces(2),
  180,
  { variantCount: 2 },
);
const CLOSER = product(
  'hydraulic-door-closer-silver',
  'Hydraulic door closer, silver finish',
  'office-maintenance',
  pieces(1),
  1250,
);

/** The story's products, in the order it names them. */
const SENT = [HINGE, HANDLE, TRAY, ELBOW, HOSE, BRACKET, RAIL, BOLT];
const SLUGS = SENT.map((entry) => entry.slug);

function chapterOf(story: Story, id: string): StoryChapter {
  const found = story.chapters.find((chapter) => chapter.id === id);
  if (found === undefined) throw new Error(`The story has no chapter "${id}".`);
  return found;
}

const rowSlugs = (story: Story): string[][] =>
  story.chapters.map((chapter) => chapter.rows.map((row) => row.slug));

/** The kinds a choice lights. */
const litBy = (story: Story, code: StoryChoiceCode): FittingKind[] =>
  FITTING_KINDS.filter((kind) => !story.unlit[code].kinds.includes(kind));

/** Every amount of money printed anywhere in a value. */
const moneyIn = (value: unknown): string[] => JSON.stringify(value).match(/₹[\d,.]*\d/g) ?? [];

const sourceOf = (file: string): string =>
  readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');

/** The behaviour of the approved design, kept in the repository as text. */
const DESIGN = readFileSync(
  new URL('../../../../docs/design/landing/logic.js.txt', import.meta.url),
  'utf8',
);

describe('what these tests stand on', () => {
  it('has the shape the API sends', () => {
    for (const entry of CATEGORIES) expect(categorySchema.safeParse(entry).success).toBe(true);
    for (const entry of [...SENT, BUTT_HINGE, CLOSER]) {
      expect(productSummarySchema.safeParse(entry).success, entry.slug).toBe(true);
    }
  });
});

describe('the products the story asks for', () => {
  it('are eight places in the order of the chapters: the own product, then the sample', () => {
    expect(STORY_PRODUCTS).toHaveLength(16);
    expect(STORY_PRODUCTS.filter((_, index) => index % 2 === 1)).toEqual(SLUGS);
  });

  it('count out the own bolt where the store shows it, in its own pack', () => {
    const own = { ...BOLT, slug: 'hex-bolt-zinc-plated', demo: false };
    expect(assembleStory(CATEGORIES, [own]).bolts).toMatchObject({ variant: 'counted', count: 50 });
    const loose = { ...own, pack: pieces(20) };
    expect(assembleStory(CATEGORIES, [loose]).bolts).toEqual({ variant: 'general' });
  });

  it('are read from an answer in the written order, whatever order it has', () => {
    expect(storyProductsIn([...SENT].reverse())).toEqual(SENT);
    expect(storyProductsIn([BOLT, HINGE])).toEqual([HINGE, BOLT]);
    expect(storyProductsIn([])).toEqual([]);
  });

  it('leave out a product the story does not name, and one named twice', () => {
    const again = { ...BOLT, title: 'The same bolt, sent again', price: inr(999) };
    expect(storyProductsIn([CLOSER, BOLT, BUTT_HINGE, again, HINGE])).toEqual([HINGE, BOLT]);
  });
});

describe('a row', () => {
  it('shows what the API sent: the name, the pack, the price, and that it is a sample', () => {
    expect(storyRow(BOLT)).toEqual({
      slug: 'hex-bolt-m8-40mm-zinc',
      to: '/p/hex-bolt-m8-40mm-zinc',
      demo: true,
      title: `Hex bolt M8${NBSP}×${NBSP}40${NBSP}mm, zinc plated`,
      pack: 'Pack of 50',
      price: '₹240',
      priceNote: 'demo price',
    });
    expect(storyRow(BRACKET)).toMatchObject({ pack: '1 pair', price: '₹260' });
    expect(storyRow({ ...ELBOW, price: { amountMinor: 9_950, currency: 'INR' } }).price).toBe(
      '₹99.50',
    );
  });

  it('carries no "Demo" and no "demo price" for a product that is not a sample', () => {
    expect(storyRow({ ...BOLT, demo: false })).toMatchObject({
      demo: false,
      price: '₹240',
      priceNote: null,
    });
  });

  it('says "Price on quotation" and shows no figure for a product sold by quotation only', () => {
    // The API sends zero for such a product. Whatever it sends, none of it is printed.
    for (const price of [inr(0), inr(240)]) {
      const row = storyRow({ ...BOLT, saleMode: 'quote_only', price });
      expect(row.price).toBeNull();
      expect(row.priceNote).toBe('Price on quotation');
      expect(row.demo).toBe(true);
      expect(moneyIn(row)).toEqual([]);
      expect(JSON.stringify(row)).not.toMatch(/240|demo price/);
    }
  });

  it('uses the words the rest of the store uses', () => {
    expect([DEMO_WORD, DEMO_PRICE_NOTE, QUOTATION_NOTE]).toEqual([
      'Demo',
      'demo price',
      'Price on quotation',
    ]);
  });
});

describe('the chapters', () => {
  const story = assembleStory(CATEGORIES, SENT);

  it('are the opening and five chapters, numbered with two digits', () => {
    expect(story.chapters.map(({ index, id, name, number }) => [index, id, name, number])).toEqual([
      [0, 'start', 'Start', '00'],
      [1, 'doors', 'Doors', '01'],
      [2, 'drawers', 'Drawers', '02'],
      [3, 'sink-and-wall', 'Sink and wall', '03'],
      [4, 'bolts', 'Bolts', '04'],
      [5, 'your-room', 'Your room', '05'],
    ]);
    expect(story.lastNumber).toBe('05');
    expect(chapterNumber(1)).toBe('01');
  });

  it('carry the id of their chapter, under which a component can write its words', () => {
    // One entry for each chapter and no other: the compiler checks both, and that a
    // chapter's id finds its entry.
    const words: Record<StoryChapter['id'], string> = {
      start: 'the opening',
      doors: 'one',
      drawers: 'two',
      'sink-and-wall': 'three',
      bolts: 'four',
      'your-room': 'five',
    };
    expect(story.chapters.map((chapter): string => words[chapter.id])).toEqual(
      Object.values(words),
    );
  });

  it('show their products in the written order, whatever order the answer has', () => {
    const rows = [
      [],
      [HINGE.slug],
      [HANDLE.slug, TRAY.slug],
      [ELBOW.slug, HOSE.slug, BRACKET.slug, RAIL.slug],
      [BOLT.slug],
      [],
    ];
    expect(rowSlugs(story)).toEqual(rows);
    expect(rowSlugs(assembleStory(CATEGORIES, [...SENT].reverse()))).toEqual(rows);
  });

  it('label every sample product and its price', () => {
    const rows = story.chapters.flatMap((chapter) => chapter.rows);
    expect(rows).toHaveLength(8);
    for (const row of rows) {
      expect(row.demo, row.slug).toBe(true);
      expect(row.priceNote, row.slug).toBe('demo price');
      expect(row.to).toBe(`/p/${row.slug}`);
    }
  });

  it('leave out the row of a product that was not sent, and keep the others in order', () => {
    const without = assembleStory(
      CATEGORIES,
      SENT.filter((entry) => entry !== HOSE && entry !== HINGE),
    );
    expect(rowSlugs(without)).toEqual([
      [],
      [],
      [HANDLE.slug, TRAY.slug],
      [ELBOW.slug, BRACKET.slug, RAIL.slug],
      [BOLT.slug],
      [],
    ]);
    expect(JSON.stringify(without)).not.toContain('Braided');
  });

  it('have no row at all in a store without the sample products, and keep their links', () => {
    const empty = assembleStory(CATEGORIES, []);
    expect(rowSlugs(empty).flat()).toEqual([]);
    expect(chapterOf(empty, 'doors').links).toHaveLength(1);
    expect(empty.choices).toHaveLength(4);
    expect(empty.storyHasDemoProduct).toBe(false);
  });

  it('show nothing of a product the story does not name, and a product sent twice once', () => {
    const again = { ...BOLT, title: 'The same bolt, sent again', price: inr(999) };
    const odd = assembleStory(CATEGORIES, [CLOSER, ...SENT, again, BUTT_HINGE]);
    expect(rowSlugs(odd)).toEqual(rowSlugs(story));
    expect(chapterOf(odd, 'bolts').rows).toEqual([storyRow(BOLT)]);
    expect(JSON.stringify(odd)).not.toMatch(/door closer|butt hinge|sent again|₹999|₹1,250/i);
  });
});

describe('the links of a chapter', () => {
  const story = assembleStory(CATEGORIES, SENT);

  it('are "Shop" and the name the API sent, to the page of the category', () => {
    expect(story.chapters.map((chapter) => chapter.links)).toEqual([
      [],
      [
        {
          slug: 'cabinet-furniture-hardware',
          to: '/c/cabinet-furniture-hardware',
          text: 'Shop cabinet and furniture hardware',
        },
      ],
      [
        {
          slug: 'cabinet-furniture-hardware',
          to: '/c/cabinet-furniture-hardware',
          text: 'Shop cabinet and furniture hardware',
        },
        {
          slug: 'kitchen-organisers',
          to: '/c/kitchen-organisers',
          text: 'Shop kitchen organisers',
        },
      ],
      [
        { slug: 'plumbing-fittings', to: '/c/plumbing-fittings', text: 'Shop plumbing fittings' },
        {
          slug: 'storage-shelving',
          to: '/c/storage-shelving',
          text: 'Shop storage and shelving',
        },
        {
          slug: 'bathroom-accessories',
          to: '/c/bathroom-accessories',
          text: 'Shop bathroom accessories',
        },
      ],
      [
        {
          slug: 'fasteners-fixings',
          to: '/c/fasteners-fixings',
          text: 'Shop fasteners and fixings',
        },
      ],
      [],
    ]);
  });

  it('follow the store when it renames a category', () => {
    const renamed = CATEGORIES.map((entry) =>
      entry.slug === 'plumbing-fittings' ? { ...entry, name: 'Pipes and valves' } : entry,
    );
    const links = chapterOf(assembleStory(renamed, SENT), 'sink-and-wall').links;
    expect(links[0]).toMatchObject({ text: 'Shop pipes and valves', to: '/c/plumbing-fittings' });
  });

  it('lower the capital of an ordinary first word and of nothing else', () => {
    expect(shopLinkText('Plumbing fittings')).toBe('Shop plumbing fittings');
    expect(shopLinkText('Door-closers and stays')).toBe('Shop door-closers and stays');
    expect(shopLinkText('Nuts, bolts and washers')).toBe('Shop nuts, bolts and washers');
    expect(shopLinkText('Fasteners')).toBe('Shop fasteners');
    // Only that one letter: a capital further on in the name is the store's own, and stays.
    expect(shopLinkText('Fittings for CPVC pipe')).toBe('Shop fittings for CPVC pipe');
    expect(shopLinkText('Bolts, M8 to M12')).toBe('Shop bolts, M8 to M12');
    expect(shopLinkText('Fittings for Indian kitchens')).toBe('Shop fittings for Indian kitchens');
    // An abbreviation or a size is not a word that only begins a sentence.
    expect(shopLinkText('CPVC fittings')).toBe('Shop CPVC fittings');
    expect(shopLinkText('M8 bolts and nuts')).toBe('Shop M8 bolts and nuts');
    expect(shopLinkText('Wi-Fi fittings')).toBe('Shop Wi-Fi fittings');
    expect(shopLinkText('3 mm fixings')).toBe('Shop 3 mm fixings');
    // Nor is a first word with a digit in it, wherever the digit stands.
    expect(shopLinkText('Cat6 cables')).toBe('Shop Cat6 cables');
    // Nor is the letter a shape is named after.
    expect(shopLinkText('U-bolts and clamps')).toBe('Shop U-bolts and clamps');
    expect(shopLinkText('L brackets')).toBe('Shop L brackets');
    expect(shopLinkText('plumbing')).toBe('Shop plumbing');
  });

  it('are right for every category the store opens with', () => {
    expect(CATEGORIES.map((entry) => shopLinkText(entry.name))).toEqual([
      'Shop door and window fittings',
      'Shop cabinet and furniture hardware',
      'Shop kitchen organisers',
      'Shop plumbing fittings',
      'Shop fasteners and fixings',
      'Shop bathroom accessories',
      'Shop storage and shelving',
      'Shop office maintenance',
    ]);
  });
});

describe('a category that was not sent', () => {
  const story = assembleStory(
    CATEGORIES.filter((entry) => entry.slug !== 'kitchen-organisers'),
    SENT,
  );

  it('has no link', () => {
    expect(chapterOf(story, 'drawers').links.map((link) => link.text)).toEqual([
      'Shop cabinet and furniture hardware',
    ]);
    expect(JSON.stringify(story)).not.toContain('/c/kitchen-organisers');
  });

  it('lights nothing, whatever is chosen, and has no label', () => {
    for (const { code } of STORY_CHOICES) {
      expect(story.unlit[code].kinds, code).toContain('kit');
      expect(story.unlit[code].groups, code).toContain('tray');
    }
    expect(litBy(story, 'all')).toEqual(['cab', 'plu', 'sto', 'bat', 'fas']);
    expect(story.kindNames.kit).toBeNull();
    expect(story.kindNames.cab).toBe('Cabinet and furniture hardware');
  });

  it('takes no button away: the other five kinds can still be lit', () => {
    expect(story.choices).toEqual(assembleStory(CATEGORIES, SENT).choices);
    expect(story.choices).toHaveLength(4);
  });

  it('leaves the rows of the chapter alone: a row needs only its product', () => {
    expect(chapterOf(story, 'drawers').rows.map((row) => row.slug)).toEqual([
      HANDLE.slug,
      TRAY.slug,
    ]);
  });
});

describe('the bolt chapter', () => {
  const variantWith = (products: ProductSummary[] | null) =>
    assembleStory(CATEGORIES, products).bolts;

  it('counts the pack out when the store sells the bolt in a pack of 50 pieces', () => {
    expect(variantWith(SENT)).toEqual({ variant: 'counted', count: 50, packLabel: 'Pack of 50' });
  });

  it('says only what a pack is when the bolt was not sent', () => {
    expect(variantWith(SENT.filter((entry) => entry !== BOLT))).toEqual({ variant: 'general' });
    expect(variantWith([])).toEqual({ variant: 'general' });
    expect(variantWith(null)).toEqual({ variant: 'general' });
  });

  it('says only what a pack is when the pack is not the fifty pieces of the picture', () => {
    const packs: Pack[] = [
      pieces(200),
      pieces(49),
      pieces(1),
      { quantity: 50, unit: 'pair' },
      { quantity: 50, unit: 'set' },
      { quantity: 50, unit: 'metre' },
    ];
    for (const pack of packs) {
      const story = assembleStory(CATEGORIES, [{ ...BOLT, pack }]);
      expect(story.bolts, JSON.stringify(pack)).toEqual({ variant: 'general' });
      // The row still shows the pack the store sells.
      expect(chapterOf(story, 'bolts').rows).toHaveLength(1);
    }
  });

  it('does not take another product in a pack of 50 for the bolt', () => {
    expect(variantWith([{ ...ELBOW, pack: pieces(50) }])).toEqual({ variant: 'general' });
  });
});

describe('the choices of the last chapter', () => {
  const story = assembleStory(CATEGORIES, SENT);

  it('are four buttons, each with the line that is read out for it', () => {
    const summary = (code: SegmentCode) => SEGMENTS.find((entry) => entry.code === code)?.summary;
    expect(story.choices).toEqual([
      { code: 'all', label: 'Everything', note: EVERYTHING_NOTE },
      { code: 'home', label: 'A home', note: summary('home') },
      { code: 'office', label: 'An office', note: summary('office') },
      { code: 'project', label: 'A project', note: summary('business') },
    ]);
    for (const choice of story.choices) expect(choice.note.length).toBeGreaterThan(20);
    // The one line that is written here is the approved design's, and counts the kinds.
    expect(EVERYTHING_NOTE).toBe(/this\.NOTES = \{[^}]*?\ball: '([^']+)'/.exec(DESIGN)?.[1]);
    expect(EVERYTHING_NOTE).toMatch(/^Six kinds/);
    expect(FITTING_KINDS).toHaveLength(6);
  });

  it('light a kind when its category is listed for the segment: "A project" is business', () => {
    const only = (kind: FittingKind, segments: SegmentCode[]): Category =>
      category(KIND_CATEGORY[kind], `Category of ${kind}`, kind, segments);
    const one = assembleStory(
      [only('cab', ['home']), only('kit', ['office']), only('plu', ['business'])],
      null,
    );
    expect(litBy(one, 'home')).toEqual(['cab']);
    expect(litBy(one, 'office')).toEqual(['kit']);
    expect(litBy(one, 'project')).toEqual(['plu']);
    // "Everything" lights what the store has a category for, and nothing else.
    expect(litBy(one, 'all')).toEqual(['cab', 'kit', 'plu']);
    expect(one.unlit.all.kinds).toEqual(['sto', 'bat', 'fas']);
  });

  it('leave grey what the approved design leaves grey, with the categories of the store', () => {
    const table = /this\.OFF = \{(.*)\};/.exec(DESIGN)?.[1] ?? '';
    const designed = [...table.matchAll(/(\w+): \{([^}]*)\}/g)].map((match) => [
      match[1],
      [...(match[2] ?? '').matchAll(/(\w+): 1/g)].map((kind) => kind[1]),
    ]);
    expect(designed).toEqual([
      ['all', []],
      ['home', []],
      ['office', ['kit']],
      ['project', ['kit', 'bat']],
    ]);
    expect(STORY_CHOICES.map(({ code }) => [code, story.unlit[code].kinds])).toEqual(designed);
  });

  it('name the groups of parts of the scene that stay grey', () => {
    expect(story.unlit.all.groups).toEqual([]);
    expect(story.unlit.home.groups).toEqual([]);
    expect(story.unlit.office.groups).toEqual(['tray']);
    expect(story.unlit.project.groups).toEqual(['tray', 'rail']);
    // A kind of several groups goes grey as a whole.
    const noCabinet = assembleStory(
      CATEGORIES.filter((entry) => entry.slug !== 'cabinet-furniture-hardware'),
      SENT,
    );
    expect(noCabinet.unlit.all.groups).toEqual(['hinge', 'slide', 'handle', 'pull']);
  });

  it('label each kind with the name the API sent for its category', () => {
    expect(story.kindNames).toEqual({
      cab: 'Cabinet and furniture hardware',
      kit: 'Kitchen organisers',
      plu: 'Plumbing fittings',
      sto: 'Storage and shelving',
      bat: 'Bathroom accessories',
      fas: 'Fasteners and fixings',
    });
  });

  it('have the short name of the menu as well, for the labels on a phone', () => {
    for (const kind of FITTING_KINDS) {
      const sent = CATEGORIES.find((entry) => entry.name === story.kindNames[kind]);
      expect(sent, kind).toBeDefined();
      expect(story.kindShortNames[kind]).toBe(sent?.navLabel);
    }
  });

  it('are all offered as soon as the store sent one category of the cabinet', () => {
    for (const kind of FITTING_KINDS) {
      const alone = CATEGORIES.filter((entry) => entry.slug === KIND_CATEGORY[kind]);
      const others = CATEGORIES.filter((entry) => entry.slug !== KIND_CATEGORY[kind]);
      expect(alone, kind).toHaveLength(1);
      // One of the six, and all but one of them: the same four buttons as with all six.
      expect(assembleStory(alone, SENT).choices, kind).toEqual(story.choices);
      expect(assembleStory(others, SENT).choices, kind).toEqual(story.choices);
    }
    expect(story.choices).toHaveLength(4);
  });

  it('light one kind and no other when the store sent only its category', () => {
    /** The choices that list each category, as the store opens with them. */
    const listedFor: Record<FittingKind, StoryChoiceCode[]> = {
      cab: ['all', 'home', 'office', 'project'],
      kit: ['all', 'home'],
      plu: ['all', 'home', 'office', 'project'],
      sto: ['all', 'home', 'office', 'project'],
      bat: ['all', 'home', 'office'],
      fas: ['all', 'home', 'office', 'project'],
    };
    for (const kind of FITTING_KINDS) {
      const alone = assembleStory(
        CATEGORIES.filter((entry) => entry.slug === KIND_CATEGORY[kind]),
        SENT,
      );
      for (const { code } of STORY_CHOICES) {
        // The five kinds whose category was not sent stay grey, whatever is chosen.
        expect(litBy(alone, code), `${kind}, ${code}`).toEqual(
          listedFor[kind].includes(code) ? [kind] : [],
        );
      }
    }
  });

  it('are not offered when the store sent no category of the cabinet, and nothing then goes grey', () => {
    const office = CATEGORIES.filter((entry) => entry.slug === 'office-maintenance');
    for (const categories of [office, [], null]) {
      const none = assembleStory(categories, SENT);
      expect(none.choices).toEqual([]);
      expect(Object.values(none.kindNames)).toEqual([null, null, null, null, null, null]);
      // No button, no label and no line: the page then says nothing about the picture of
      // the last chapter, and the picture stays as it was drawn, under every choice.
      expect(Object.keys(none.unlit)).toEqual(STORY_CHOICES.map(({ code }) => code));
      for (const { code } of STORY_CHOICES) {
        expect(none.unlit[code], code).toEqual({ kinds: [], groups: [] });
      }
    }
  });
});

/** The story's products as a store without sample data would sell them. */
const REAL = SENT.map((entry) => ({ ...entry, demo: false }));
/**
 * The products below the story as the store opens: the eight that staff marked for the home
 * page. The butt hinge and the door closer are among them, and no chapter names those two.
 */
const GRID = [BUTT_HINGE, HINGE, TRAY, ELBOW, BOLT, RAIL, BRACKET, CLOSER];

describe('the sample products of the story', () => {
  it('are noted when a chapter shows one', () => {
    expect(assembleStory(CATEGORIES, SENT).storyHasDemoProduct).toBe(true);
    expect(assembleStory(CATEGORIES, [...REAL.slice(1), HINGE]).storyHasDemoProduct).toBe(true);
  });

  it('are not noted when no chapter shows one', () => {
    expect(assembleStory(CATEGORIES, REAL).storyHasDemoProduct).toBe(false);
    // A sample product that the story does not show is not on this part of the page.
    expect(assembleStory(CATEGORIES, [...REAL, CLOSER]).storyHasDemoProduct).toBe(false);
    expect(assembleStory(CATEGORIES, null).storyHasDemoProduct).toBe(false);
  });

  it('are noted under a name that speaks for the chapters and not for the page', () => {
    // The page shows products below the story too: what is on the page is `demoOnPage`.
    expect(assembleStory(CATEGORIES, SENT)).not.toHaveProperty('hasDemoProduct');
  });
});

describe('the demo note of the opening', () => {
  it('is due when a chapter shows a sample product, whatever stands below the story', () => {
    const story = assembleStory(CATEGORIES, SENT);
    expect(story.storyHasDemoProduct).toBe(true);
    for (const shown of [GRID, REAL, [], null]) expect(demoOnPage(story, shown)).toBe(true);
  });

  it('is due with samples only in the grid', () => {
    // The rows of the story are all real, or the story has no row at all, and the grid
    // still shows sample products.
    const stories = [
      assembleStory(CATEGORIES, REAL),
      assembleStory(CATEGORIES, []),
      assembleStory(CATEGORIES, null),
      assembleStory(null, null),
    ];
    for (const story of stories) {
      expect(story.storyHasDemoProduct).toBe(false);
      expect(demoOnPage(story, GRID)).toBe(true);
      // The two that no chapter names are enough, and so is one sample among real products.
      expect(demoOnPage(story, [BUTT_HINGE, CLOSER])).toBe(true);
      expect(demoOnPage(story, [...REAL, CLOSER])).toBe(true);
    }
    // It needs the flag of the story and the marks of the products, and nothing else.
    const marks = [{ demo: false }, { demo: true }];
    expect(demoOnPage({ storyHasDemoProduct: false }, marks)).toBe(true);
  });

  it('is not due when neither the chapters nor the grid show a sample product', () => {
    for (const story of [assembleStory(CATEGORIES, REAL), assembleStory(null, null)]) {
      expect(demoOnPage(story, REAL)).toBe(false);
      expect(demoOnPage(story, [{ ...CLOSER, demo: false }])).toBe(false);
      expect(demoOnPage(story, [])).toBe(false);
      // `null`: the list did not come, so the page shows nothing of it.
      expect(demoOnPage(story, null)).toBe(false);
    }
  });
});

describe('the story of an API that did not answer', () => {
  const story = assembleStory(null, null);

  it('keeps what the web app writes: six chapters under their names', () => {
    expect(story.chapters.map(({ id, name, number }) => [id, name, number])).toEqual([
      ['start', 'Start', '00'],
      ['doors', 'Doors', '01'],
      ['drawers', 'Drawers', '02'],
      ['sink-and-wall', 'Sink and wall', '03'],
      ['bolts', 'Bolts', '04'],
      ['your-room', 'Your room', '05'],
    ]);
  });

  it('has no row, no price, no link to a category and no choice', () => {
    for (const chapter of story.chapters) {
      expect(chapter.rows, chapter.id).toEqual([]);
      expect(chapter.links, chapter.id).toEqual([]);
    }
    expect(story.choices).toEqual([]);
    expect(story.bolts).toEqual({ variant: 'general' });
    expect(story.storyHasDemoProduct).toBe(false);
    expect(Object.values(story.kindNames)).toEqual([null, null, null, null, null, null]);
    expect(JSON.stringify(story)).not.toMatch(/₹|\/p\/|\/c\/|"Demo"|demo price|quotation/);
  });

  it('keeps the picture of the last chapter as it was drawn: nothing in it goes grey', () => {
    // With no button, no label and no line the page says nothing about that picture. A
    // cabinet with every fitting grey would be one more thing that the page cannot explain.
    for (const { code } of STORY_CHOICES) {
      expect(story.unlit[code], code).toEqual({ kinds: [], groups: [] });
    }
    // Which is how the last chapter of the whole store stands before a visitor chooses.
    expect(story.unlit.all).toEqual(assembleStory(CATEGORIES, SENT).unlit.all);
  });

  it('is the same when the API sent nothing as when it could not be asked', () => {
    expect(assembleStory([], [])).toEqual(story);
  });

  it('keeps each part that has its own answer', () => {
    const noCategories = assembleStory(null, SENT);
    expect(rowSlugs(noCategories).flat()).toEqual(SLUGS);
    expect(noCategories.bolts.variant).toBe('counted');
    expect(noCategories.chapters.flatMap((chapter) => chapter.links)).toEqual([]);
    expect(noCategories.choices).toEqual([]);

    const noProducts = assembleStory(CATEGORIES, null);
    expect(rowSlugs(noProducts).flat()).toEqual([]);
    expect(noProducts.chapters.flatMap((chapter) => chapter.links)).toHaveLength(7);
    expect(noProducts.choices).toHaveLength(4);
  });
});

describe('what a loader can do with the story', () => {
  it('send it as it is: plain data, the same on the server and in the browser', () => {
    const story = assembleStory(CATEGORIES, SENT);
    expect(JSON.parse(JSON.stringify(story))).toEqual(story);
    expect(assembleStory(CATEGORIES, SENT)).toEqual(story);
  });
});

describe('the picture of a product in the grid', () => {
  it('draws a product with a drawing of its own as the pieces of one pack', () => {
    expect(packPicture(BOLT)).toEqual({ symbol: 'bolt', pieces: 50 });
    expect(packPicture(HINGE)).toEqual({ symbol: 'cup', pieces: 2 });
    expect(packPicture(BUTT_HINGE)).toEqual({ symbol: 'hinge', pieces: 2 });
    expect(packPicture(ELBOW)).toEqual({ symbol: 'elbow', pieces: 10 });
    expect(packPicture(TRAY)).toEqual({ symbol: 'tray', pieces: 1 });
    expect(packPicture(RAIL)).toEqual({ symbol: 'rail', pieces: 1 });
    expect(packPicture(CLOSER)).toEqual({ symbol: 'closer', pieces: 1 });
  });

  it('counts a pair as two pieces', () => {
    expect(packPicture(BRACKET)).toEqual({ symbol: 'bracket', pieces: 2 });
    expect(packPicture({ ...BRACKET, pack: { quantity: 25, unit: 'pair' } }).pieces).toBe(50);
  });

  it('draws every number of pieces up to fifty, and no number above it', () => {
    expect(PACK_PICTURE_MAX_PIECES).toBe(50);
    for (const quantity of [1, 2, 3, 5, 7, 25, 49, 50]) {
      expect(packPicture({ ...BOLT, pack: pieces(quantity) })).toEqual({
        symbol: 'bolt',
        pieces: quantity,
      });
    }
    for (const pack of [pieces(51), pieces(200), { quantity: 26, unit: 'pair' }] as Pack[]) {
      // The drawing of its category, once, and no number.
      expect(packPicture({ ...BOLT, pack })).toEqual({ symbol: 'bolt', pieces: null });
    }
  });

  it('states no number of pieces for a set or a length', () => {
    for (const unit of ['set', 'metre'] as const) {
      expect(packPicture({ ...BOLT, pack: { quantity: 2, unit } }).pieces).toBeNull();
    }
  });

  it("keeps the two drawings apart: the product's own with a number, the category's without", () => {
    // As the store opens, every product with a drawing of its own is in the category that
    // the same drawing stands for, so the two tables give one answer. The rule does not
    // depend on that. Here the bolt stands in other categories.
    const plumbing = { slug: 'plumbing-fittings', name: 'Plumbing fittings' };
    const unknown = { slug: 'garden-tools', name: 'Garden tools' };
    const uncounted: Pack[] = [
      pieces(51),
      pieces(200),
      { quantity: 26, unit: 'pair' },
      { quantity: 2, unit: 'set' },
      { quantity: 3, unit: 'metre' },
    ];
    for (const pack of uncounted) {
      // No number: the drawing of the category it is in, or a plain box. Never its own.
      expect(packPicture({ ...BOLT, pack, category: plumbing }), JSON.stringify(pack)).toEqual({
        symbol: 'elbow',
        pieces: null,
      });
      expect(packPicture({ ...BOLT, pack, category: unknown }), JSON.stringify(pack)).toEqual({
        symbol: null,
        pieces: null,
      });
    }
    // A number: its own drawing, whatever category it is in.
    expect(packPicture({ ...BOLT, category: plumbing })).toEqual({ symbol: 'bolt', pieces: 50 });
    expect(packPicture({ ...BOLT, category: unknown })).toEqual({ symbol: 'bolt', pieces: 50 });
  });

  it('never draws the pieces of a product with the drawing of another', () => {
    // The bar handle is a product of the story. Its category's drawing is the cup of a
    // concealed hinge: drawn five times, it would show hinges where the pack holds handles.
    expect(packPicture(HANDLE)).toEqual({ symbol: 'cup', pieces: null });
    expect(packPicture(HOSE)).toEqual({ symbol: 'elbow', pieces: null });
    expect(symbolOfProduct(HANDLE.slug)).toBeNull();
  });

  it('gives a plain box to a product of a category without a drawing', () => {
    const other = { ...HOSE, category: { slug: 'garden-tools', name: 'Garden tools' } };
    expect(packPicture(other)).toEqual({ symbol: null, pieces: null });
  });

  it('knows the drawing of every category the store opens with', () => {
    expect(CATEGORIES.map((entry) => symbolOfCategory(entry.slug))).toEqual([
      'hinge',
      'cup',
      'tray',
      'elbow',
      'bolt',
      'rail',
      'bracket',
      'closer',
    ]);
  });

  it('takes no slug for the name of something every object has', () => {
    for (const slug of ['constructor', 'tostring', 'valueof', 'hasownproperty']) {
      expect(symbolOfCategory(slug), slug).toBeNull();
      expect(symbolOfProduct(slug), slug).toBeNull();
    }
    const odd = { ...HOSE, slug: 'constructor', category: { slug: 'constructor', name: 'Odd' } };
    expect(packPicture(odd)).toEqual({ symbol: null, pieces: null });
  });
});

describe('the place of a product in the story', () => {
  it('is the chapter that names it, as a link within the home page', () => {
    expect(storyPlaceOf(TRAY.slug)).toEqual({
      index: 2,
      to: '#drawers',
      text: 'In the cabinet: 02 Drawers',
    });
    expect(storyPlaceOf(HINGE.slug)?.text).toBe('In the cabinet: 01 Doors');
    expect(storyPlaceOf(RAIL.slug)?.text).toBe('In the cabinet: 03 Sink and wall');
    expect(storyPlaceOf(BOLT.slug)?.text).toBe('In the cabinet: 04 Bolts');
  });

  it('is nowhere for a product the story does not name', () => {
    expect(storyPlaceOf(BUTT_HINGE.slug)).toBeNull();
    expect(storyPlaceOf(CLOSER.slug)).toBeNull();
    expect(storyPlaceOf('constructor')).toBeNull();
  });

  it('leads to a chapter for every product the story asks for', () => {
    const story = assembleStory(CATEGORIES, SENT);
    for (const slug of STORY_PRODUCTS) {
      const place = storyPlaceOf(slug);
      expect(chapterOf(story, place?.to.slice(1) ?? '').index, slug).toBe(place?.index);
    }
  });
});

describe('the example list of the bulk card', () => {
  /** What the home page has read: its grid of featured products and the story's products. */
  const PAGE = [BUTT_HINGE, HINGE, TRAY, ELBOW, BOLT, RAIL, BRACKET, CLOSER, ...SENT];

  it('names the four products as the API names them, each with its number of packs', () => {
    expect(bulkExample(PAGE)).toEqual({
      lines: [
        {
          slug: BOLT.slug,
          title: `Hex bolt M8${NBSP}×${NBSP}40${NBSP}mm, zinc plated`,
          packs: '20 packs',
          label: null,
        },
        {
          slug: BUTT_HINGE.slug,
          title: `Stainless steel butt hinge, 100${NBSP}mm`,
          packs: '50 packs',
          label: null,
        },
        {
          slug: BRACKET.slug,
          title: `Shelf bracket, 200${NBSP}×${NBSP}250${NBSP}mm, powder coated`,
          packs: '24 packs',
          label: null,
        },
        {
          slug: CLOSER.slug,
          title: 'Hydraulic door closer, silver finish',
          packs: '6 packs',
          label: null,
        },
      ],
      note: 'Demo products. Prices are stated in the quotation.',
    });
  });

  it('keeps the written order and leaves out a product that was not sent', () => {
    // The story's products alone hold two of the four.
    expect(bulkExample([...SENT].reverse())?.lines.map((line) => [line.slug, line.packs])).toEqual([
      [BOLT.slug, '20 packs'],
      [BRACKET.slug, '24 packs'],
    ]);
  });

  it('is left out when fewer than two of its products were sent', () => {
    expect(bulkExample([BOLT, HINGE, TRAY])).toBeNull();
    expect(bulkExample([CLOSER])).toBeNull();
    expect(bulkExample([])).toBeNull();
    expect(bulkExample(null)).toBeNull();
  });

  it('says "Demo products." only when every line is one', () => {
    const real = PAGE.map((entry) => ({ ...entry, demo: false }));
    const none = bulkExample(real);
    expect(none?.note).toBe('Prices are stated in the quotation.');
    expect(none?.lines.map((line) => line.label)).toEqual([null, null, null, null]);

    // One real product among samples: the samples then say "Demo" themselves.
    const mixed = bulkExample([{ ...BOLT, demo: false }, BUTT_HINGE, BRACKET, CLOSER]);
    expect(mixed?.note).toBe('Prices are stated in the quotation.');
    expect(mixed?.lines.map((line) => line.label)).toEqual([null, 'Demo', 'Demo', 'Demo']);
  });

  it('reads a product that was sent twice once', () => {
    const again = { ...BOLT, title: 'The same bolt, sent again' };
    expect(bulkExample([BOLT, again, CLOSER])?.lines.map((line) => line.title)).toEqual([
      `Hex bolt M8${NBSP}×${NBSP}40${NBSP}mm, zinc plated`,
      'Hydraulic door closer, silver finish',
    ]);
  });

  it('states numbers of packs and no amount', () => {
    const example = bulkExample(PAGE);
    expect(moneyIn(example)).toEqual([]);
    // Not the price of a pack, and not what twenty packs of it would come to.
    expect(JSON.stringify(example)).not.toMatch(/240|4,?800|24000|480000/);
    expect(BULK_EXAMPLES.map((entry) => entry.packs)).toEqual([20, 20, 50, 50, 24, 24, 6, 6]);
  });
});

describe('money', () => {
  /** Prices that no sum or product of the others gives, in rupees and paise. */
  const odd = SENT.map((entry, index) => ({
    ...entry,
    price: { amountMinor: 10_007 + index * 1_301, currency: 'INR' as const },
  }));

  it('is printed as the API sent it, once for each row, and nowhere else', () => {
    const story = assembleStory(CATEGORIES, odd);
    expect(moneyIn(story)).toEqual(odd.map((entry) => formatMoney(entry.price)));
    expect(moneyIn(story)[0]).toBe('₹100.07');
    expect(moneyIn([storyPlaceOf(BOLT.slug), packPicture(BOLT), bulkExample(odd)])).toEqual([]);
  });

  it('is never worked out: these modules read a price once, to print it', () => {
    const pure = sourceOf('landing.ts');
    expect(pure.match(/\.price\b/g)).toEqual(['.price']);
    expect(pure).toContain('formatMoney(product.price)');
    for (const file of ['landing.ts', 'landing.server.ts']) {
      expect(sourceOf(file), file).not.toMatch(/amountMinor|Minor\b|₹/);
    }
    expect(sourceOf('landing.server.ts')).not.toMatch(/\.price\b/);
  });
});

describe('the module', () => {
  it('takes nothing from a server-only module, so that a component may import it', () => {
    const source = sourceOf('landing.ts');
    const imports = source.match(/^import\b[^;]*;/gm) ?? [];
    expect(imports.length).toBeGreaterThan(0);
    for (const statement of imports) expect(statement).not.toMatch(/\.server/);
    // `export … from` names a module as well, and is no `import` statement. A value handed
    // on from a server-only module would break the build of every component that reads this
    // file, and nothing but the build would say so. So the module after every `from` is
    // read, in whichever statement it stands.
    const named = [...source.matchAll(/\bfrom\s*['"]([^'"]+)['"]/g)].map((match) => match[1] ?? '');
    expect(named.length).toBeGreaterThanOrEqual(imports.length);
    for (const name of named) expect(name, name).not.toMatch(/\.server\b/);
    // And nothing here loads a module while it runs: a pure module has no need to.
    expect(source).not.toMatch(/\brequire\s*\(|\bimport\s*\(/);
  });
});
