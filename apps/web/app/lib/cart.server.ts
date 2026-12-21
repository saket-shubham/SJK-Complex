// Server only: the cart, the checkout and orders, as the pages ask the API for them.
import {
  CART_COOKIE_NAMES,
  SESSION_COOKIE_NAMES,
  basketDeliverySchema,
  cartCountSchema,
  cartMergeResponseSchema,
  cartSchema,
  checkoutSchema,
  idParamSchema,
  orderSchema,
  pincodeSchema,
  type BasketDelivery,
  type Cart,
  type Checkout,
  type Order,
} from '@app/contracts';
import type { ServerContext } from '~/server-context';
import type { ApiResult } from './api-result';
import { apiGet, apiSend } from './api.server';
import { getSession } from './session.server';

function hasCookie(server: ServerContext, names: { http: string; https: string }): boolean {
  const { cookies } = server.browser;
  return cookies.has(names.http) || cookies.has(names.https);
}

/** True when the browser carries a cart from before anybody signed in. */
export function hasCartCookie(server: ServerContext): boolean {
  return hasCookie(server, CART_COOKIE_NAMES);
}

export function getCart(server: ServerContext): Promise<ApiResult<Cart>> {
  return apiGet(server, '/cart', cartSchema);
}

/**
 * How many lines the visitor's cart has, for the header. A browser with neither a cart
 * cookie nor a session cannot have a cart, and is not asked about. `null` when there is
 * nothing to show or the API cannot say: the header then shows the cart link without a number.
 */
export async function getCartCount(server: ServerContext): Promise<number | null> {
  if (!hasCartCookie(server) && !hasCookie(server, SESSION_COOKIE_NAMES)) return null;
  const count = await apiGet(server, '/cart/count', cartCountSchema);
  return count.status === 'ok' && count.data.lines > 0 ? count.data.lines : null;
}

/**
 * What delivering the cart to a PIN code would cost. The text comes from the address, so
 * it is checked first: anything but a PIN code is "not found" without asking the API.
 */
export function getCartDelivery(
  server: ServerContext,
  pincode: string,
): Promise<ApiResult<BasketDelivery>> {
  if (!pincodeSchema.safeParse(pincode).success) return Promise.resolve({ status: 'not_found' });
  return apiGet(server, `/cart/delivery?pincode=${pincode}`, basketDeliverySchema);
}

export function getCheckout(server: ServerContext): Promise<ApiResult<Checkout>> {
  return apiGet(server, '/checkout', checkoutSchema);
}

/** One of the signed-in buyer's orders. An id that is not one is "not found" without asking. */
export function getOrder(server: ServerContext, id: string | undefined): Promise<ApiResult<Order>> {
  const parsed = idParamSchema.safeParse(id);
  if (!parsed.success) return Promise.resolve({ status: 'not_found' });
  return apiGet(server, `/me/orders/${parsed.data}`, orderSchema);
}

/**
 * Called when somebody has just signed in: adds the cart their browser carried to their
 * account's cart. The form that signed them in carried a token for the visitor they were;
 * the change needs the token of the session they now have, so that is asked for first.
 *
 * It never fails the sign-in. If it does not happen now, the cart page offers it.
 */
export async function mergeCartAfterSignIn(server: ServerContext): Promise<void> {
  if (!hasCartCookie(server)) return;
  const session = await getSession(server);
  if (session.status !== 'ok' || !session.data.authenticated || session.data.mfaPending) return;
  await apiSend(server, {
    method: 'POST',
    path: '/cart/merge',
    csrfToken: session.data.csrfToken,
    schema: cartMergeResponseSchema,
  });
}
