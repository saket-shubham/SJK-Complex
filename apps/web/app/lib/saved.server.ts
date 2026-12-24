// Server only: the wish list, purchase lists and the comparison, as the pages ask the API for
// them, and the changes that more than one page makes.
import {
  cartAdditionsSchema,
  compareResponseSchema,
  idParamSchema,
  purchaseListSchema,
  purchaseListsSchema,
  removedSchema,
  slugSchema,
  wishlistItemSchema,
  wishlistSchema,
  wishlistStateSchema,
  type CompareResponse,
  type PurchaseList,
  type PurchaseLists,
  type PurchaseListSummary,
  type SessionResponse,
  type Wishlist,
  type WishlistState,
} from '@app/contracts';
import { data } from 'react-router';
import type { ServerContext } from '~/server-context';
import { goTo } from './answers';
import type { ApiResult } from './api-result';
import { apiGet, apiSend } from './api.server';
import { cartLineRefFormSchema } from './form-schemas';
import { checkForm, failure, refused, rejected, success, type SubmittedForm } from './forms.server';
import { notFound } from './not-found';
import {
  additionsTitle,
  KEEP_INTENTS,
  productListAddFormSchema,
  wishlistSaveFormSchema,
  type CartAdditionsSuccess,
} from './saved-forms';
import { carryNext, requireUser, safeNext } from './session.server';

export function getWishlist(server: ServerContext): Promise<ApiResult<Wishlist>> {
  return apiGet(server, '/me/wishlist', wishlistSchema);
}

/** Whether the signed-in account has saved this product. */
export function getWishlistState(
  server: ServerContext,
  slug: string,
): Promise<ApiResult<WishlistState>> {
  if (!slugSchema.safeParse(slug).success) return Promise.resolve({ status: 'not_found' });
  return apiGet(server, `/me/wishlist/saved?slug=${slug}`, wishlistStateSchema);
}

export function getPurchaseLists(server: ServerContext): Promise<ApiResult<PurchaseLists>> {
  return apiGet(server, '/me/purchase-lists', purchaseListsSchema);
}

/** One of the buyer's lists. An id that is not one is "not found" without asking. */
export function getPurchaseList(
  server: ServerContext,
  id: string | undefined,
): Promise<ApiResult<PurchaseList>> {
  const parsed = idParamSchema.safeParse(id);
  if (!parsed.success) return Promise.resolve({ status: 'not_found' });
  return apiGet(server, `/me/purchase-lists/${parsed.data}`, purchaseListSchema);
}

/**
 * The products side by side. `slugs` come from `readCompared`, which keeps only text that can
 * be a product's address. With none there is nothing to ask.
 */
export function getComparison(
  server: ServerContext,
  slugs: readonly string[],
): Promise<ApiResult<CompareResponse>> {
  if (slugs.length === 0) {
    return Promise.resolve({ status: 'ok', data: { products: [], rows: [], dropped: [] } });
  }
  const query = new URLSearchParams(slugs.map((slug) => ['slug', slug])).toString();
  return apiGet(server, `/compare?${query}`, compareResponseSchema);
}

/** What the "Keep for later" part of a product page knows about the visitor. */
export type ProductSaves =
  /** `signInTo` is the sign-in page, which comes back to this product afterwards. */
  | { state: 'signed_out'; signInTo: string }
  | { state: 'unavailable' }
  | {
      state: 'ready';
      /** The wish-list entry of this product; `null` when it is not saved. */
      saved: { itemId: string; savedSku: string | null } | null;
      lists: readonly PurchaseListSummary[];
      /** What a change just made came to. */
      done: { text: string; to: string; link: string } | null;
    };

const DONE_PARAM = 'kept';
const LIST_PARAM = 'list';
/** The choices of a product page that stay when a change comes back to it. */
const PRODUCT_CHOICES = ['variant', 'image', 'pin', 'compare'];

/** The product page as the visitor had it, without the message about an earlier change. */
function productAddress(request: Request, slug: string, extra: Record<string, string>): string {
  const asked = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  for (const name of PRODUCT_CHOICES) {
    const value = asked.get(name);
    if (value !== null) query.set(name, value);
  }
  for (const [name, value] of Object.entries(extra)) query.set(name, value);
  return query.size === 0 ? `/p/${slug}` : `/p/${slug}?${query.toString()}`;
}

/**
 * What the address says was just done, when it is so: an address typed, kept or shared says
 * nothing about this account's wish list.
 */
function doneOf(
  params: URLSearchParams,
  isSaved: boolean,
  lists: readonly PurchaseListSummary[],
): Extract<ProductSaves, { state: 'ready' }>['done'] {
  const wishlist = { to: '/account/wishlist', link: 'See your wish list' };
  switch (params.get(DONE_PARAM)) {
    case 'saved':
      return isSaved ? { text: 'Saved to your wish list.', ...wishlist } : null;
    case 'removed':
      return isSaved ? null : { text: 'Removed from your wish list.', ...wishlist };
    case 'listed': {
      // Named only when it is one of this buyer's lists.
      const list = lists.find((entry) => entry.id === params.get(LIST_PARAM));
      return list === undefined
        ? null
        : {
            text: `Added to your list “${list.name}”.`,
            to: `/account/purchase-lists/${list.id}`,
            link: 'See the list',
          };
    }
    default:
      return null;
  }
}

/**
 * What the visitor has kept of this product. The session is the one the page's loader read.
 * Nobody signed in is asked about nothing: the page then offers to sign in.
 */
export async function getProductSaves(
  server: ServerContext,
  request: Request,
  session: ApiResult<SessionResponse>,
  slug: string,
): Promise<ProductSaves> {
  if (session.status !== 'ok') return { state: 'unavailable' };
  if (!session.data.authenticated || session.data.mfaPending) {
    const back = safeNext(productAddress(request, slug, {}), `/p/${slug}`);
    return { state: 'signed_out', signInTo: carryNext('/login', back) };
  }
  const [wishlist, lists] = await Promise.all([
    getWishlistState(server, slug),
    getPurchaseLists(server),
  ]);
  if (wishlist.status !== 'ok' || lists.status !== 'ok') return { state: 'unavailable' };
  const { items } = lists.data;
  const entry = wishlist.data.saved.find((saved) => saved.slug === slug);
  return {
    state: 'ready',
    saved: entry === undefined ? null : { itemId: entry.itemId, savedSku: entry.savedSku },
    lists: items,
    done: doneOf(new URL(request.url).searchParams, entry !== undefined, items),
  };
}

/** Removes an entry of the wish list. An entry that is already gone was removed. */
export async function removeFromWishlist(server: ServerContext, form: SubmittedForm, id: string) {
  const result = await apiSend(server, {
    method: 'DELETE',
    path: `/me/wishlist/${id}`,
    csrfToken: form.csrfToken,
    schema: removedSchema,
  });
  if (result.status === 'refused' && result.problem.code === 'NOT_FOUND') return undefined;
  return result.status === 'ok' ? undefined : result;
}

/**
 * The changes of the "Keep for later" part of a product page: saving the product, removing
 * it, and adding the chosen size to a purchase list. Each comes back to the product as the
 * visitor had it.
 */
export async function keepProduct(
  server: ServerContext,
  request: Request,
  form: SubmittedForm,
  slug: string,
) {
  await requireUser(server, request);
  if (!slugSchema.safeParse(slug).success) notFound();
  const comeBack = (extra: Record<string, string>): never =>
    goTo(`${productAddress(request, slug, extra)}#keep`);

  if (form.intent === KEEP_INTENTS.save) {
    const checked = checkForm(wishlistSaveFormSchema, form);
    if (!checked.ok) return rejected(checked.failure);
    const result = await apiSend(server, {
      method: 'POST',
      path: '/me/wishlist',
      body: { slug, ...checked.data },
      csrfToken: form.csrfToken,
      schema: wishlistItemSchema,
    });
    if (result.status !== 'ok') return refused(server, form, result);
    return comeBack({ [DONE_PARAM]: 'saved' });
  }

  if (form.intent === KEEP_INTENTS.remove) {
    const checked = checkForm(cartLineRefFormSchema, form);
    if (!checked.ok) return rejected(checked.failure);
    const problem = await removeFromWishlist(server, form, checked.data.id);
    if (problem !== undefined) return refused(server, form, problem);
    return comeBack({ [DONE_PARAM]: 'removed' });
  }

  const checked = checkForm(productListAddFormSchema, form);
  if (!checked.ok) return rejected(checked.failure);
  const { list, sku, quantity } = checked.data;
  const result = await apiSend(server, {
    method: 'POST',
    path: `/me/purchase-lists/${list}/items`,
    body: { sku, quantity },
    csrfToken: form.csrfToken,
    schema: purchaseListSchema,
  });
  if (result.status !== 'ok') {
    return refused(server, form, result, {
      messages: { NOT_FOUND: 'That list is no longer there. Choose another.' },
    });
  }
  return comeBack({ [DONE_PARAM]: 'listed', [LIST_PARAM]: list });
}

/**
 * Puts the lines of an order or of a purchase list into the cart and answers with what
 * happened to each. The answer stays on the page that asked: opening another page that asked
 * again would add everything twice.
 *
 * `path` is made of a reference the caller has checked. No amount is sent, no order is
 * placed and nothing is charged.
 */
export async function putLinesInCart(server: ServerContext, form: SubmittedForm, path: string) {
  const result = await apiSend(server, {
    method: 'POST',
    path,
    csrfToken: form.csrfToken,
    schema: cartAdditionsSchema,
  });
  if (result.status === 'unavailable') {
    return data(
      failure(form, {
        message:
          'The answer did not arrive, so some lines may be in your cart already. Look at your cart before you try again. Nothing was ordered and nothing was charged.',
        reference: result.reference,
      }),
      { status: 503 },
    );
  }
  if (result.status !== 'ok') return refused(server, form, result);
  const answer: CartAdditionsSuccess = {
    ...success(form, additionsTitle(result.data)),
    additions: result.data,
  };
  return data(answer);
}
