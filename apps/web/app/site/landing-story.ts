import type { Pack, SegmentCode } from '@app/contracts';

// The cabinet story of the home page: the choices that are written in the web app.
//
// The page tells how one kitchen cabinet is put together, chapter by chapter. What it says
// about a product or a category (its name, its pack, its price) is what the store's API sent
// when the page was asked for; `lib/landing.ts` puts the two together. Written here is only
// which product stands in which chapter, which categories a chapter links to, which drawing
// stands for which category and product, and which products the example list names.
//
// A product or a category named here that the store does not show is left out of the page:
// nothing here is shown by itself. This is plain data, constants and types only, with no JSX
// and nothing from a `*.server` module, so that loaders, components and tests can all read
// it. The spec beside this file checks every address against the catalogue's own schema.

/** One chapter of the story, as far as the web app writes it. */
export interface ChapterDefinition {
  /** The id of the chapter's section, which the rail links to: `/#doors`. */
  id: string;
  /** The chapter's name on the rail. */
  name: string;
  /**
   * The products whose rows the chapter shows, by slug, in the order of the rows. Each place
   * names the store's own product and then the sample one that stands there in a store filled
   * with samples (development and tests). A store shows one of the two, never both.
   */
  products: readonly string[];
  /**
   * The categories its "Shop" links lead to, by slug, in the order of the links. The first is
   * the one the approved design keeps on a phone; it shows the others on wide screens only.
   */
  categories: readonly string[];
}

/** The opening and the five chapters, in the order they are told. */
export const CHAPTERS = [
  { id: 'start', name: 'Start', products: [], categories: [] },
  {
    id: 'doors',
    name: 'Doors',
    products: ['soft-close-concealed-hinge', 'soft-close-concealed-hinge-full-overlay'],
    categories: ['cabinet-furniture-hardware'],
  },
  {
    id: 'drawers',
    name: 'Drawers',
    products: [
      'cabinet-bar-handle-stainless-steel',
      'cabinet-bar-handle-160mm',
      'cutlery-tray-for-a-drawer',
      'cutlery-tray-450mm-drawer',
    ],
    categories: ['cabinet-furniture-hardware', 'kitchen-organisers'],
  },
  {
    id: 'sink-and-wall',
    name: 'Sink and wall',
    products: [
      'cpvc-elbow-90-degrees',
      'cpvc-elbow-90-20mm',
      'braided-connection-hose',
      'braided-connection-hose-450mm',
      'shelf-bracket',
      'shelf-bracket-200x250mm',
      'towel-rail-stainless-steel',
      'towel-rail-600mm-stainless',
    ],
    categories: ['plumbing-fittings', 'storage-shelving', 'bathroom-accessories'],
  },
  {
    id: 'bolts',
    name: 'Bolts',
    products: ['hex-bolt-zinc-plated', 'hex-bolt-m8-40mm-zinc'],
    categories: ['fasteners-fixings'],
  },
  { id: 'your-room', name: 'Your room', products: [], categories: [] },
] as const satisfies readonly ChapterDefinition[];

export type ChapterId = (typeof CHAPTERS)[number]['id'];

/**
 * The bolt chapter counts one pack out, bolt by bolt, and the scene draws fifty of them. The
 * chapter may say "fifty" only while the store's pack of this product is exactly that. The
 * first of these that the store shows is the one counted.
 */
export const COUNTED_PRODUCTS: readonly string[] = [
  'hex-bolt-zinc-plated',
  'hex-bolt-m8-40mm-zinc',
];
export const COUNTED_PACK = { quantity: 50, unit: 'piece' } as const satisfies Pack;

/** The six kinds of fitting in the cabinet and on the wall behind it. */
export const FITTING_KINDS = ['cab', 'kit', 'plu', 'sto', 'bat', 'fas'] as const;
export type FittingKind = (typeof FITTING_KINDS)[number];

/** The category of the store that each kind stands for, by slug. */
export const KIND_CATEGORY = {
  cab: 'cabinet-furniture-hardware',
  kit: 'kitchen-organisers',
  plu: 'plumbing-fittings',
  sto: 'storage-shelving',
  bat: 'bathroom-accessories',
  fas: 'fasteners-fixings',
} as const satisfies Record<FittingKind, string>;

/** The groups of parts that the scene colours together. */
export const TONE_GROUPS = [
  'hinge',
  'slide',
  'handle',
  'pull',
  'tray',
  'plumb',
  'bracket',
  'rail',
  'bolt',
] as const;
export type ToneGroup = (typeof TONE_GROUPS)[number];

/** The kind each group of parts belongs to (`KIND` in docs/design/landing/logic.js.txt). */
export const GROUP_KIND = {
  hinge: 'cab',
  slide: 'cab',
  handle: 'cab',
  pull: 'cab',
  tray: 'kit',
  plumb: 'plu',
  bracket: 'sto',
  rail: 'bat',
  bolt: 'fas',
} as const satisfies Record<ToneGroup, FittingKind>;

/**
 * What a visitor can say they are fitting out, in the last chapter. A choice lights the kinds
 * whose category the store lists for its segment; `segment: null` asks for no segment.
 */
export const STORY_CHOICES = [
  { code: 'all', label: 'Everything', segment: null },
  { code: 'home', label: 'A home', segment: 'home' },
  { code: 'office', label: 'An office', segment: 'office' },
  { code: 'project', label: 'A project', segment: 'business' },
] as const satisfies readonly { code: string; label: string; segment: SegmentCode | null }[];
export type StoryChoiceCode = (typeof STORY_CHOICES)[number]['code'];

/** The drawings of the shopping sections, one symbol each. */
export const PACK_SYMBOLS = [
  'hinge',
  'cup',
  'tray',
  'elbow',
  'bolt',
  'rail',
  'bracket',
  'closer',
  'board',
] as const;
export type PackSymbol = (typeof PACK_SYMBOLS)[number];

/**
 * The drawing that stands for a category, by category slug. A category that is not here has
 * none. Read it with `symbolOfCategory` of `lib/landing.ts`.
 */
export const CATEGORY_SYMBOL: Readonly<Record<string, PackSymbol>> = {
  'plywood-boards': 'board',
  'door-window-fittings': 'hinge',
  'cabinet-furniture-hardware': 'cup',
  'kitchen-organisers': 'tray',
  'plumbing-fittings': 'elbow',
  'fasteners-fixings': 'bolt',
  'bathroom-accessories': 'rail',
  'storage-shelving': 'bracket',
  'office-maintenance': 'closer',
};

/**
 * The products that have a drawing of their own, by product slug: each symbol but the board
 * was drawn from one sample product, and stands for the store's own product of that kind. Only these may be shown as so many pieces to a pack; any other
 * product gets its category's drawing, once. Read it with `symbolOfProduct` of
 * `lib/landing.ts`.
 */
export const PRODUCT_SYMBOL: Readonly<Record<string, PackSymbol>> = {
  'butt-hinge-stainless-steel': 'hinge',
  'soft-close-concealed-hinge': 'cup',
  'cutlery-tray-for-a-drawer': 'tray',
  'cpvc-elbow-90-degrees': 'elbow',
  'hex-bolt-zinc-plated': 'bolt',
  'towel-rail-stainless-steel': 'rail',
  'shelf-bracket': 'bracket',
  'door-closer-hydraulic': 'closer',
  'stainless-steel-butt-hinge-100mm': 'hinge',
  'soft-close-concealed-hinge-full-overlay': 'cup',
  'cutlery-tray-450mm-drawer': 'tray',
  'cpvc-elbow-90-20mm': 'elbow',
  'hex-bolt-m8-40mm-zinc': 'bolt',
  'towel-rail-600mm-stainless': 'rail',
  'shelf-bracket-200x250mm': 'bracket',
  'hydraulic-door-closer-silver': 'closer',
};

/** One line of the example list of the bulk-quote band. */
export interface BulkExampleDefinition {
  /** The product, by slug. */
  slug: string;
  /** How many packs of it the example asks for. */
  packs: number;
}

/**
 * The example list of the bulk-quote band, in the order of its lines. It names numbers of
 * packs and never an amount: prices are stated in a quotation. As in the chapters, each of
 * the store's own products is followed by the sample one that stands in its place.
 */
export const BULK_EXAMPLES: readonly BulkExampleDefinition[] = [
  { slug: 'hex-bolt-zinc-plated', packs: 20 },
  { slug: 'hex-bolt-m8-40mm-zinc', packs: 20 },
  { slug: 'butt-hinge-stainless-steel', packs: 50 },
  { slug: 'stainless-steel-butt-hinge-100mm', packs: 50 },
  { slug: 'shelf-bracket', packs: 24 },
  { slug: 'shelf-bracket-200x250mm', packs: 24 },
  { slug: 'cutlery-tray-for-a-drawer', packs: 6 },
  { slug: 'hydraulic-door-closer-silver', packs: 6 },
];
