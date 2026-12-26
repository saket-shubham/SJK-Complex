// The cabinet story of the home page, put together from what the store's API sent.
//
// `site/landing-story.ts` says which product stands in which chapter and which categories a
// chapter links to. What a visitor reads about a product or a category (its name, its pack,
// its price) is what the API sent for it. A product or a category that was not sent is left
// out, so with nothing sent the story is its own words and nothing else. No amount is worked
// out here: a price is shown as it was sent, and a number of packs is never turned into one.
//
// Pure: the same answer gives the same text on the server and in the browser, and what
// `assembleStory` returns is plain data that a loader can send as it is.
import type { Category, Pack, ProductSummary, SegmentCode } from '@app/contracts';
import {
  BULK_EXAMPLES,
  CATEGORY_SYMBOL,
  CHAPTERS,
  COUNTED_PACK,
  COUNTED_PRODUCTS,
  FITTING_KINDS,
  GROUP_KIND,
  KIND_CATEGORY,
  PRODUCT_SYMBOL,
  STORY_CHOICES,
  TONE_GROUPS,
  type ChapterDefinition,
  type ChapterId,
  type FittingKind,
  type PackSymbol,
  type StoryChoiceCode,
  type ToneGroup,
} from '~/site/landing-story';
import { SEGMENTS } from '~/site/navigation';
import { formatMoney, formatPack, keepUnitsTogether } from './format';

/** The word every sample product carries wherever it is shown. */
export const DEMO_WORD = 'Demo';
/** What follows the price of a sample product. */
export const DEMO_PRICE_NOTE = 'demo price';
/** What stands in place of a price for a product that is sold by quotation only. */
export const QUOTATION_NOTE = 'Price on quotation';
/** The line of the last chapter while no segment is chosen. It is about the picture. */
export const EVERYTHING_NOTE = 'Six kinds of fitting in one cabinet and the wall behind it.';

/** What the API sent, or `null` when it could not be read. */
type Sent<Item> = readonly Item[] | null;

/** The chapters as written, read as plain lists. Each keeps its own id. */
const WRITTEN: readonly (ChapterDefinition & { id: ChapterId })[] = CHAPTERS;

/** The first of each slug: an answer that names something twice is read once. */
function firstBySlug<Item extends { slug: string }>(items: readonly Item[]): Map<string, Item> {
  const bySlug = new Map<string, Item>();
  for (const item of items) if (!bySlug.has(item.slug)) bySlug.set(item.slug, item);
  return bySlug;
}

/** A table's own entry. A slug can spell the name of something every object has. */
function entryOf<Value>(table: Readonly<Record<string, Value>>, key: string): Value | null {
  return Object.hasOwn(table, key) ? (table[key] ?? null) : null;
}

function recordOf<Key extends string, Value>(
  keys: readonly Key[],
  valueOf: (key: Key) => Value,
): Record<Key, Value> {
  return Object.fromEntries(keys.map((key) => [key, valueOf(key)])) as Record<Key, Value>;
}

/** A chapter's number as the page writes it: always two digits, "01". */
export function chapterNumber(index: number): string {
  return String(index).padStart(2, '0');
}

// --- The products the story asks for ---------------------------------------------------------

/** Every product the story names, once, in the order of the chapters and of their rows. */
export const STORY_PRODUCTS: readonly string[] = [
  ...new Set(WRITTEN.flatMap((chapter) => chapter.products)),
];

/**
 * The story's products among those an answer holds, in the written order and each once.
 * Anything else in the answer is left out, and so is a product named twice.
 */
export function storyProductsIn(sent: readonly ProductSummary[]): ProductSummary[] {
  const bySlug = firstBySlug(sent);
  return STORY_PRODUCTS.flatMap((slug) => bySlug.get(slug) ?? []);
}

// --- A product's row -------------------------------------------------------------------------

/** One product as a chapter shows it. Every text is the store's own, ready to print. */
export interface StoryRow {
  slug: string;
  /** The product's own page. */
  to: string;
  /** True for a sample product: the row says "Demo" before the name. */
  demo: boolean;
  /** The store's name for it, with each size kept on one line. */
  title: string;
  /** What one pack holds: "Pack of 2", "1 pair". */
  pack: string;
  /** The price of one pack as the store states it. `null`: sold by quotation, no figure. */
  price: string | null;
  /** The words after the figure, or in its place: "demo price", "Price on quotation". */
  priceNote: string | null;
}

export function storyRow(product: ProductSummary): StoryRow {
  const quoted = product.saleMode === 'quote_only';
  return {
    slug: product.slug,
    to: `/p/${product.slug}`,
    demo: product.demo,
    title: keepUnitsTogether(product.title),
    pack: formatPack(product.pack),
    price: quoted ? null : formatMoney(product.price),
    priceNote: quoted ? QUOTATION_NOTE : product.demo ? DEMO_PRICE_NOTE : null,
  };
}

// --- A chapter's links -----------------------------------------------------------------------

/**
 * A name as it reads inside a sentence: the capital of an ordinary first word is lowered
 * ("Plumbing fittings" becomes "plumbing fittings"). An ordinary word is a capital, a small
 * letter, and no digit or further capital after them. Anything else is a size, an
 * abbreviation or the letter a shape is named after, and stays as the store wrote it ("M8
 * bolts", "CPVC fittings", "U-bolts").
 */
function inSentence(name: string): string {
  return /^\p{Lu}\p{Ll}[^\p{Lu}\p{N}\s]*(?:\s|$)/u.test(name)
    ? name.replace(/^\p{Lu}/u, (letter) => letter.toLowerCase())
    : name;
}

/** The words of a chapter's link to a category: "Shop plumbing fittings". */
export function shopLinkText(categoryName: string): string {
  return `Shop ${inSentence(categoryName)}`;
}

export interface StoryLink {
  slug: string;
  /** The category's own page. */
  to: string;
  text: string;
}

// --- The story -------------------------------------------------------------------------------

export interface StoryChapter {
  /** 0 for the opening, then 1 to 5. */
  index: number;
  /** The id of the chapter's section, which the rail links to. */
  id: ChapterId;
  /** Its name on the rail. */
  name: string;
  /** Its number, always with two digits: "1 / 5" would read as a rating. */
  number: string;
  /** The products of the chapter that the store shows now. Often fewer than are written. */
  rows: readonly StoryRow[];
  /** Links to the chapter's categories that the store shows now. */
  links: readonly StoryLink[];
}

/**
 * How the bolt chapter is told.
 *
 *   counted   the store's pack of the bolt is the fifty that the scene counts out: the
 *             chapter may say "fifty", run its counter to `count` and label the pack
 *   general   anything else: it says what a pack is, without a counter and without a label
 */
export type BoltChapter =
  { variant: 'counted'; count: number; packLabel: string } | { variant: 'general' };

/** A button of the last chapter. */
export interface StoryChoice {
  code: StoryChoiceCode;
  label: string;
  /** The line shown, and read out, while it is chosen. */
  note: string;
}

/** What stays grey: kinds of fitting, and the same as the scene's groups of parts. */
export interface Unlit {
  kinds: readonly FittingKind[];
  groups: readonly ToneGroup[];
}

export interface Story {
  /** The opening and the five chapters, in order. */
  chapters: readonly StoryChapter[];
  /** The number of the last chapter, for the line "01 / 05". */
  lastNumber: string;
  /**
   * True when a row of a chapter is a sample product. It speaks for the chapters only: the
   * page shows products below the story too, and some of those no chapter names. Whether
   * the opening carries the demo note is `demoOnPage`.
   */
  storyHasDemoProduct: boolean;
  bolts: BoltChapter;
  /**
   * The buttons of the last chapter. None when the store sent no category of the cabinet: a
   * button that could light nothing is not shown.
   */
  choices: readonly StoryChoice[];
  /**
   * What each choice leaves grey. A kind is lit when the store sent its category and lists
   * that category for the choice's segment; `all` asks for no segment, and is how the last
   * chapter stands before a visitor chooses. While the store sent at least one category of
   * the cabinet, a kind whose category was not sent is lit by no choice.
   *
   * With no category of the cabinet sent, as on the page of an API that is down or in a
   * store that shows none of the six, nothing is grey under any choice. The last chapter
   * then has no button, no label and no line, so the page says nothing about its picture,
   * and the picture stays as it was drawn.
   */
  unlit: Readonly<Record<StoryChoiceCode, Unlit>>;
  /** The store's name of each kind's category, for the scene's labels. `null`: no label. */
  kindNames: Readonly<Record<FittingKind, string | null>>;
  /** The short names of the same categories, as in the menu: for the labels on a phone. */
  kindShortNames: Readonly<Record<FittingKind, string | null>>;
}

function samePack(pack: Pack, other: Pack): boolean {
  return pack.quantity === other.quantity && pack.unit === other.unit;
}

function boltChapter(bolt: ProductSummary | undefined): BoltChapter {
  if (bolt === undefined || !samePack(bolt.pack, COUNTED_PACK)) return { variant: 'general' };
  return { variant: 'counted', count: bolt.pack.quantity, packLabel: formatPack(bolt.pack) };
}

function noteOf(segment: SegmentCode | null): string {
  if (segment === null) return EVERYTHING_NOTE;
  return SEGMENTS.find((entry) => entry.code === segment)?.summary ?? '';
}

/**
 * The story as the page tells it, from the top-level categories and the story's products as
 * the API sent them. `null` stands for an answer that did not come.
 *
 * Each part needs only its own answer: rows and the bolt chapter need the products; links,
 * choices and the names of the kinds need the categories. With neither (`assembleStory(null,
 * null)`, the page of an API that is down) the story keeps what the web app writes and has no
 * row, no price, no link to a category and no choice, and the picture of its last chapter
 * stays as it was drawn.
 */
export function assembleStory(categories: Sent<Category>, products: Sent<ProductSummary>): Story {
  const categoryOf = firstBySlug(categories ?? []);
  const productOf = firstBySlug(products ?? []);

  const chapters = WRITTEN.map((chapter, index): StoryChapter => ({
    index,
    id: chapter.id,
    name: chapter.name,
    number: chapterNumber(index),
    rows: chapter.products.flatMap((slug) => {
      const product = productOf.get(slug);
      return product === undefined ? [] : [storyRow(product)];
    }),
    links: chapter.categories.flatMap((slug) => {
      const category = categoryOf.get(slug);
      return category === undefined
        ? []
        : [{ slug, to: `/c/${slug}`, text: shopLinkText(category.name) }];
    }),
  }));

  const categoryOfKind = (kind: FittingKind) => categoryOf.get(KIND_CATEGORY[kind]);
  // The last chapter has something to choose when the store sent a category of the cabinet.
  const offered = FITTING_KINDS.some((kind) => categoryOfKind(kind) !== undefined);
  const unlitFor = (segment: SegmentCode | null): Unlit => {
    // Without one it has no button, no label and no line. Nothing is then said about the
    // picture, so nothing in it goes grey.
    if (!offered) return { kinds: [], groups: [] };
    const kinds = FITTING_KINDS.filter((kind) => {
      const category = categoryOfKind(kind);
      if (category === undefined) return true;
      return segment !== null && !category.segments.includes(segment);
    });
    return { kinds, groups: TONE_GROUPS.filter((group) => kinds.includes(GROUP_KIND[group])) };
  };
  const segmentOf = (code: StoryChoiceCode) =>
    STORY_CHOICES.find((choice) => choice.code === code)?.segment ?? null;

  return {
    chapters,
    lastNumber: chapterNumber(chapters.length - 1),
    storyHasDemoProduct: chapters.some((chapter) => chapter.rows.some((row) => row.demo)),
    bolts: boltChapter(COUNTED_PRODUCTS.map((slug) => productOf.get(slug)).find((bolt) => bolt)),
    choices: offered
      ? STORY_CHOICES.map(({ code, label, segment }) => ({ code, label, note: noteOf(segment) }))
      : [],
    unlit: recordOf(
      STORY_CHOICES.map((choice) => choice.code),
      (code) => unlitFor(segmentOf(code)),
    ),
    kindNames: recordOf(FITTING_KINDS, (kind) => categoryOfKind(kind)?.name ?? null),
    kindShortNames: recordOf(FITTING_KINDS, (kind) => categoryOfKind(kind)?.navLabel ?? null),
  };
}

/**
 * Whether a sample product is on the page, which is when the opening carries the demo note.
 * One is there when a row of the story is a sample, or when one of `shown` is: the products
 * that the page shows below the story. Its grid can hold samples that no chapter names, and
 * can still show them when the story has no row left. `null` stands for a list that did not
 * come: the page then shows nothing of it.
 */
export function demoOnPage(
  story: Pick<Story, 'storyHasDemoProduct'>,
  shown: Sent<Pick<ProductSummary, 'demo'>>,
): boolean {
  return story.storyHasDemoProduct || (shown ?? []).some((product) => product.demo);
}

// --- The shopping sections below the story ---------------------------------------------------

/** The drawing that stands for a category. `null`: it has none, and gets a plain box. */
export function symbolOfCategory(slug: string): PackSymbol | null {
  return entryOf(CATEGORY_SYMBOL, slug);
}

/** A product's own drawing. `null` for a product that has none. */
export function symbolOfProduct(slug: string): PackSymbol | null {
  return entryOf(PRODUCT_SYMBOL, slug);
}

/** The most pieces a picture draws one by one. */
export const PACK_PICTURE_MAX_PIECES = 50;

/** How many separate pieces one pack holds; a pair is two. `null` for a set or a length. */
function piecesIn(pack: Pack): number | null {
  if (pack.unit === 'piece') return pack.quantity;
  if (pack.unit === 'pair') return pack.quantity * 2;
  return null;
}

export interface PackPicture {
  /** The drawing. `null`: a plain box. */
  symbol: PackSymbol | null;
  /** How many times it is drawn: the pieces of one pack. `null`: once, stating no number. */
  pieces: number | null;
}

/**
 * The picture of a product in the grid. Only a product with a drawing of its own is shown as
 * the pieces of its pack, and only up to `PACK_PICTURE_MAX_PIECES`: another product's drawing
 * repeated would show pieces that are not its own. Every other product gets the drawing of
 * its category, once.
 */
export function packPicture(
  product: Pick<ProductSummary, 'slug' | 'pack' | 'category'>,
): PackPicture {
  const own = symbolOfProduct(product.slug);
  const pieces = piecesIn(product.pack);
  if (own !== null && pieces !== null && pieces <= PACK_PICTURE_MAX_PIECES) {
    return { symbol: own, pieces };
  }
  return { symbol: symbolOfCategory(product.category.slug), pieces: null };
}

/** Where the story shows a product. */
export interface StoryPlace {
  /** The chapter's index. */
  index: number;
  /** The chapter on the home page itself: "#drawers". */
  to: string;
  /** The words of the link: "In the cabinet: 02 Drawers". */
  text: string;
}

/** The first chapter that names the product, or `null` for a product the story does not. */
export function storyPlaceOf(slug: string): StoryPlace | null {
  const index = WRITTEN.findIndex((chapter) => chapter.products.includes(slug));
  const chapter = WRITTEN[index];
  if (chapter === undefined) return null;
  return {
    index,
    to: `#${chapter.id}`,
    text: `In the cabinet: ${chapterNumber(index)} ${chapter.name}`,
  };
}

/** The example list is shown only with at least this many of its lines. */
export const BULK_EXAMPLE_MIN_LINES = 2;

export interface BulkExampleLine {
  slug: string;
  /** The store's name for the product, with each size kept on one line. */
  title: string;
  /** How many packs the example asks for: "20 packs". Never an amount. */
  packs: string;
  /**
   * "Demo" where the line has to say so itself: a sample product in a list that is not all
   * samples. `null` where the note under the list says it for every line, or it is not one.
   */
  label: string | null;
}

export interface BulkExample {
  lines: readonly BulkExampleLine[];
  /** The line under the list. It says "Demo products." when every line is one. */
  note: string;
}

/**
 * The example list of the bulk-quote band: those of its products that are among `products`
 * (whatever the page has read, the featured list and the story's products together), in the
 * written order, each with the written number of packs. `null` when fewer than two were
 * sent: one line is not a list.
 */
export function bulkExample(products: Sent<ProductSummary>): BulkExample | null {
  const productOf = firstBySlug(products ?? []);
  const found = BULK_EXAMPLES.flatMap(({ slug, packs }) => {
    const product = productOf.get(slug);
    return product === undefined ? [] : [{ product, packs }];
  });
  if (found.length < BULK_EXAMPLE_MIN_LINES) return null;

  const allDemo = found.every(({ product }) => product.demo);
  return {
    lines: found.map(({ product, packs }) => ({
      slug: product.slug,
      title: keepUnitsTogether(product.title),
      packs: packs === 1 ? '1 pack' : `${packs} packs`,
      label: product.demo && !allDemo ? DEMO_WORD : null,
    })),
    note: allDemo
      ? 'Demo products. Prices are stated in the quotation.'
      : 'Prices are stated in the quotation.',
  };
}
