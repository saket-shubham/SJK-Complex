import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { apiSend, asAccount, siteOrigin } from './accounts.js';
import { DEMO, DEMO_PASSWORD } from './settings.js';
import { closeShop, countStock, openShop, read, sent, tag, type Shop } from './shop.js';
import { PRODUCT } from './support.js';

// What the browser tests of Phase 11 need: saved products, purchase lists, and collections
// that staff put together. Everything is made for one test through the site's own `/api`
// path; what the pages themselves do with it is what the tests look at.

// --- What an account keeps -------------------------------------------------------------------

export interface WishlistAnswer {
  items: {
    id: string;
    product: { slug: string } | null;
    savedSku: string | null;
    sizeNoLongerSold: boolean;
  }[];
  limit: number;
}

export interface PurchaseListAnswer {
  id: string;
  name: string;
  businessName: string | null;
  canAddToCart: boolean;
  lines: { id: string; sku: string; quantity: number; state: string }[];
}

export interface CartAnswer {
  lines: {
    sku: string;
    quantity: number;
    unitPrice: { amountMinor: number } | null;
    lineTotal: { amountMinor: number } | null;
  }[];
  openOrder: unknown;
}

export const wishlistOf = (context: APIRequestContext): Promise<WishlistAnswer> =>
  read(context, '/me/wishlist');

export const cartOf = (context: APIRequestContext): Promise<CartAnswer> => read(context, '/cart');

/** Saves a product for the account signed in on `context`; returns the entry's id. */
export async function saveProduct(
  context: APIRequestContext,
  slug: string,
  sku?: string,
): Promise<string> {
  const entry = await sent<{ id: string }>(context, 'POST', '/me/wishlist', {
    slug,
    ...(sku === undefined ? {} : { sku }),
  });
  return entry.id;
}

/** Makes a purchase list with these sizes and packs; returns its id. */
export async function makeList(
  context: APIRequestContext,
  name: string,
  lines: readonly (readonly [sku: string, quantity: number])[] = [],
): Promise<string> {
  const list = await sent<{ id: string }>(context, 'POST', '/me/purchase-lists', { name }, 201);
  for (const [sku, quantity] of lines) {
    await sent(context, 'POST', `/me/purchase-lists/${list.id}/items`, { sku, quantity });
  }
  return list.id;
}

// --- Collections, as staff make them ---------------------------------------------------------

const asCatalogueStaff = <T>(work: (context: APIRequestContext) => Promise<T>): Promise<T> =>
  asAccount(DEMO.catalogue.email, DEMO_PASSWORD, work);

export interface MadeCollection {
  id: string;
  slug: string;
  title: string;
}

/** Shows or hides a collection as the administrator, who alone may. */
export function setCollectionStatus(id: string, status: 'shown' | 'hidden'): Promise<void> {
  return asAccount(DEMO.admin.email, DEMO_PASSWORD, async (context) => {
    const response = await apiSend(context, 'POST', `/admin/collections/${id}/visibility`, {
      status,
      reason: 'A browser test of collections',
    });
    // 409: it has that state already, which is what was wanted.
    if (![200, 409].includes(response.status())) {
      throw new Error(`Collection to ${status}: ${response.status()} ${await response.text()}`);
    }
  });
}

/**
 * Makes a collection of sample data with these products. It starts hidden, and a collection
 * cannot be deleted: a test that shows it hides it again when it ends.
 */
export function makeCollection(
  title: string,
  skus: readonly string[] = [],
): Promise<MadeCollection> {
  return asCatalogueStaff(async (context) => {
    const made = await sent<{ id: string; slug: string }>(
      context,
      'POST',
      '/admin/collections',
      {
        title,
        summary: 'Made by a browser test and hidden when it ends.',
        sortOrder: 999,
        demo: true,
      },
      201,
    );
    for (const sku of skus) {
      await sent(context, 'POST', `/admin/collections/${made.id}/products`, { sku });
    }
    return { id: made.id, slug: made.slug, title };
  });
}

/** Files a shop's product under a new brand of its own; returns the brand. */
export function giveBrand(shop: Shop): Promise<{ slug: string; name: string }> {
  return asCatalogueStaff(async (context) => {
    const name = `Zzq brand ${tag()}`;
    const brand = await sent<{ id: string; slug: string }>(context, 'POST', '/admin/brands', {
      name,
    });
    const record = await read<{ category: { id: string }; attributes: unknown }>(
      context,
      `/admin/catalogue/products/${shop.product.id}`,
    );
    await sent(context, 'PATCH', `/admin/catalogue/products/${shop.product.id}`, {
      title: shop.product.title,
      categoryId: record.category.id,
      brandId: brand.id,
      demo: true,
      description: 'A made-up storage crate that exists only while a browser test runs.',
      attributes: record.attributes,
    });
    return { slug: brand.slug, name };
  });
}

// --- The public catalogue, as its own answers give it ----------------------------------------

/** The sample products, whose codes look like `DEMO-FF-5001`. Other tests' are left out. */
const SAMPLE_CODE = /^DEMO-[A-Z]{2}-\d{4}/;

/** The first product code of `count` sample products. */
export async function sampleCodes(context: APIRequestContext, count: number): Promise<string[]> {
  const { items } = await read<{ items: { sku: string }[] }>(context, '/products?pageSize=100');
  const codes = items.map((item) => item.sku).filter((sku) => SAMPLE_CODE.test(sku));
  expect(codes.length, 'sample products').toBeGreaterThanOrEqual(count);
  return codes.slice(0, count);
}

/** Every size on sale of the sample products, with its smallest order, up to `count`. */
export async function sampleSizes(
  context: APIRequestContext,
  count: number,
): Promise<[sku: string, quantity: number][]> {
  const { items } = await read<{ items: { slug: string; sku: string }[] }>(
    context,
    '/products?pageSize=100',
  );
  const sizes: [string, number][] = [];
  for (const { slug, sku } of items) {
    if (!SAMPLE_CODE.test(sku)) continue;
    const { variants } = await read<{
      variants: { sku: string; minQuantity: number; saleMode: string }[];
    }>(context, `/products/${slug}`);
    for (const variant of variants) {
      if (variant.saleMode === 'buy') sizes.push([variant.sku, variant.minQuantity]);
    }
    if (sizes.length >= count) return sizes.slice(0, count);
  }
  throw new Error(`Only ${sizes.length} sample sizes are on sale`);
}

// --- For the layout tests --------------------------------------------------------------------

const SAVED_PAGES = ['wishlist', 'purchase-lists', 'purchase-list', 'keep-for-later'] as const;
export type SavedPage = (typeof SAVED_PAGES)[number];

export function isSavedPage(kind: string): kind is SavedPage {
  return (SAVED_PAGES as readonly string[]).includes(kind);
}

/**
 * Makes what a page of saved things shows for the account signed in on `page`, in as many of
 * its states as one page can hold, and answers with the page's address. `:id` in `path` is
 * the list that was made.
 */
export async function prepareSaved(
  page: Page,
  kind: SavedPage,
  path: string,
  undo: (() => Promise<void>)[],
): Promise<string> {
  const context = page.request;
  if (kind === 'keep-for-later') {
    await makeList(context, 'Workshop shelves');
    await saveProduct(context, PRODUCT.slug, PRODUCT.sku);
    return path;
  }

  // One product that is about to leave the store.
  const leaving = await openShop();
  undo.push(() => closeShop(leaving));
  if (kind === 'wishlist') {
    await saveProduct(context, leaving.product.slug);
    await saveProduct(context, PRODUCT.slug, 'DEMO-FF-5001-P200');
    await saveProduct(context, 'hex-nut-zinc-plated');
    await saveProduct(context, 'slotted-angle-rack-4-shelf');
    await closeShop(leaving);
    return path;
  }

  const empty = await openShop();
  undo.push(() => closeShop(empty));
  const id = await makeList(context, 'Fit-out of the second floor, monthly order', [
    [PRODUCT.sku, 4],
    ['DEMO-SS-7002', 1],
    [empty.product.sku, 3],
    [leaving.product.sku, 2],
  ]);
  if (kind === 'purchase-lists') await makeList(context, 'Workshop shelves');
  await countStock(empty, 0);
  await closeShop(leaving);
  return path.replace(':id', id);
}

/** Posts one of a page's own forms directly, as a forged page would, with a valid token. */
export async function postForm(
  page: Page,
  path: string,
  fields: Record<string, string>,
): Promise<{ status: number; text: string; location: string | undefined }> {
  const issued = await page.request.get(`${siteOrigin()}/api/v1/auth/csrf`);
  const { csrfToken } = (await issued.json()) as { csrfToken: string };
  const response = await page.request.post(path, {
    maxRedirects: 0,
    headers: { Origin: siteOrigin() },
    form: { _csrf: csrfToken, ...fields },
  });
  return {
    status: response.status(),
    text: await response.text(),
    location: response.headers().location,
  };
}
