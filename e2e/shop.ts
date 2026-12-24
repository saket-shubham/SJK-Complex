import { randomInt, randomUUID } from 'node:crypto';
import type { APIRequestContext, APIResponse } from '@playwright/test';
import { apiSend, asAccount, siteOrigin } from './accounts.js';
import { DEMO, DEMO_PASSWORD } from './settings.js';

// What a browser test of the cart and the checkout needs, made for that test alone: a
// product of its own with stock in a warehouse of its own, a PIN code the store delivers
// to and one delivery method with one charge.
//
// The store's other tests run beside these and read the sample products, stock, PIN codes
// and methods. Nothing here touches a sample record, and `closeShop` takes everything that
// was made out of use again: the product out of the store, the warehouse out of use, the
// PIN code and the method switched off.

const CATEGORY = 'Storage and shelving';
const CITY = 'Cartpur';
const STATE = 'Test State';

/** How long an order waits for payment in the browser tests (playwright.config.ts). */
export const PAYMENT_WINDOW_SECONDS = 90;

/** A few letters and digits that no other test, and no earlier run, has used. */
export function tag(): string {
  return randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
}

const asCatalogueStaff = <T>(work: (context: APIRequestContext) => Promise<T>): Promise<T> =>
  asAccount(DEMO.catalogue.email, DEMO_PASSWORD, work);
const asInventoryStaff = <T>(work: (context: APIRequestContext) => Promise<T>): Promise<T> =>
  asAccount(DEMO.inventory.email, DEMO_PASSWORD, work);

type Method = 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Sends a change through the site's own `/api` path, with the form token. */
export async function send(
  context: APIRequestContext,
  method: Method,
  path: string,
  data?: unknown,
  headers: Record<string, string> = {},
): Promise<APIResponse> {
  if (method !== 'PATCH' && Object.keys(headers).length === 0) {
    return apiSend(context, method, path, data);
  }
  const origin = siteOrigin();
  const issued = await context.get(`${origin}/api/v1/auth/csrf`);
  const { csrfToken } = (await issued.json()) as { csrfToken: string };
  return context.fetch(`${origin}/api/v1${path}`, {
    method,
    headers: { Origin: origin, 'X-CSRF-Token': csrfToken, ...headers },
    ...(data === undefined ? {} : { data }),
  });
}

/** Sends a change and reads the answer, or says what was refused. */
export async function sent<T>(
  context: APIRequestContext,
  method: Method,
  path: string,
  data?: unknown,
  expected = 200,
): Promise<T> {
  const response = await send(context, method, path, data);
  if (response.status() !== expected) {
    throw new Error(`${method} ${path}: ${response.status()} ${await response.text()}`);
  }
  return (await response.json()) as T;
}

export async function read<T>(context: APIRequestContext, path: string): Promise<T> {
  const response = await context.get(`${siteOrigin()}/api/v1${path}`);
  if (response.status() !== 200) {
    throw new Error(`GET ${path}: ${response.status()} ${await response.text()}`);
  }
  return (await response.json()) as T;
}

interface AdminVariant {
  id: string;
  sku: string;
  name: string | null;
  attributes: unknown;
  pack: { quantity: number; unit: string };
  priceMinor: number;
  minQuantity: number;
  quantityStep: number;
  saleMode: string;
  sortOrder: number;
  status: string;
}

export interface Shop {
  product: { id: string; slug: string; title: string; sku: string; variantId: string };
  priceMinor: number;
  warehouse: { id: string; code: string; name: string };
  stockRecordId: string;
  /** A PIN code the store delivers to, with one method. */
  pincode: string;
  zone: string;
  method: { id: string; code: string; name: string };
  chargeMinor: number;
}

interface ShopOptions {
  /** Packs in the warehouse. */
  stock?: number;
  priceMinor?: number;
  chargeMinor?: number;
  minQuantity?: number;
  quantityStep?: number;
  /** A lower price of one pack from this many packs. */
  tier?: { minQuantity: number; priceMinor: number };
}

/** A PIN code no sample record and no other browser test uses: these start with 6. */
function newPincode(): string {
  return String(randomInt(600_000, 699_999));
}

/** A PIN code that is on nobody's list: the store does not deliver there. */
export function unlistedPincode(): string {
  return String(randomInt(900_000, 999_999));
}

/**
 * Opens a shop of the test's own: one sample product (a `DEMO-` code, as every product a
 * browser test publishes has) with `stock` packs, and one place to deliver it to.
 */
export async function openShop(options: ShopOptions = {}): Promise<Shop> {
  const id = tag();
  const title = `Zzq crate ${id}`;
  const sku = `DEMO-E2E-${id}`;
  const priceMinor = options.priceMinor ?? 21_000;
  const chargeMinor = options.chargeMinor ?? 6_000;

  const product = await asCatalogueStaff(async (context) => {
    const { items } = await read<{ items: { id: string; name: string }[] }>(
      context,
      '/admin/categories',
    );
    const categoryId = items.find((category) => category.name === CATEGORY)?.id;
    if (categoryId === undefined) throw new Error(`No category "${CATEGORY}"`);

    const draft = await sent<{ id: string; slug: string }>(
      context,
      'POST',
      '/admin/catalogue/products',
      { title, categoryId, demo: true },
    );
    await sent(context, 'PATCH', `/admin/catalogue/products/${draft.id}`, {
      title,
      categoryId,
      demo: true,
      description: 'A made-up storage crate that exists only while a browser test runs.',
      attributes: { material: 'Plastic' },
    });
    await sent(context, 'POST', `/admin/catalogue/products/${draft.id}/variants`, {
      sku,
      packQuantity: 1,
      packUnit: 'piece',
      priceMinor,
      ...(options.minQuantity !== undefined ? { minQuantity: options.minQuantity } : {}),
      ...(options.quantityStep !== undefined ? { quantityStep: options.quantityStep } : {}),
    });
    const { variants } = await read<{ variants: AdminVariant[] }>(
      context,
      `/admin/catalogue/products/${draft.id}`,
    );
    const variantId = variants[0]?.id;
    if (variantId === undefined) throw new Error('The test product has no size');
    if (options.tier !== undefined) {
      await sent(context, 'POST', `/admin/catalogue/variants/${variantId}/price-tiers`, {
        audience: 'all',
        minQuantity: options.tier.minQuantity,
        priceMinor: options.tier.priceMinor,
      });
    }
    for (const transition of ['submit', 'publish']) {
      await sent(context, 'POST', `/admin/catalogue/products/${draft.id}/transition`, {
        transition,
      });
    }
    return { id: draft.id, slug: draft.slug, title, sku, variantId };
  });

  const zone = `e2e-${id.toLowerCase()}`;
  let pincode = newPincode();
  const methodName = `Zzq carrier ${id}`;
  const rest = await asInventoryStaff(async (context) => {
    const code = `E2E-${id}`;
    const name = `Browser test store ${id}`;
    const warehouse = await sent<{ id: string }>(context, 'POST', '/admin/warehouses', {
      code,
      name,
      pincode: '560058',
    });
    const record = await sent<{ id: string }>(context, 'POST', '/admin/inventory', {
      sku,
      warehouseId: warehouse.id,
      openingQuantity: options.stock ?? 20,
      lowStockThreshold: 0,
    });
    // The test database keeps the switched-off PIN codes of every earlier run, and the API
    // leaves a code that is already listed as it is. So a code counts only once the answer
    // says it was added; otherwise another one is drawn.
    for (let attempt = 1; ; attempt += 1) {
      const answer = await sent<{ added: string[] }>(context, 'POST', '/admin/delivery/pincodes', {
        pincodes: [pincode],
        city: CITY,
        state: STATE,
        zone,
      });
      if (answer.added.includes(pincode)) break;
      if (attempt === 10) throw new Error('No unused PIN code was found for the test shop');
      pincode = newPincode();
    }
    const method = await sent<{ id: string }>(context, 'POST', '/admin/delivery/methods', {
      code: `E2E-${id}`,
      name: methodName,
    });
    await sent(context, 'PUT', `/admin/delivery/methods/${method.id}/rates`, {
      zone,
      chargeMinor,
      minOrderMinor: 0,
    });
    return {
      warehouse: { id: warehouse.id, code, name },
      stockRecordId: record.id,
      method: { id: method.id, code: `E2E-${id}`, name: methodName },
    };
  });

  return { product, priceMinor, pincode, zone, chargeMinor, ...rest };
}

/** Takes everything `openShop` made out of use. For the end of a test, pass or fail. */
export async function closeShop(shop: Shop): Promise<void> {
  await asCatalogueStaff(async (context) => {
    await apiSend(context, 'POST', `/admin/catalogue/products/${shop.product.id}/transition`, {
      transition: 'unpublish',
      note: 'End of the browser test',
    });
  });
  await asInventoryStaff(async (context) => {
    await send(context, 'PATCH', `/admin/warehouses/${shop.warehouse.id}`, {
      name: shop.warehouse.name,
      pincode: '560058',
      status: 'inactive',
    });
    await send(context, 'PATCH', `/admin/delivery/pincodes/${shop.pincode}`, {
      city: CITY,
      state: STATE,
      zone: shop.zone,
      active: false,
    });
    await send(context, 'PATCH', `/admin/delivery/methods/${shop.method.id}`, {
      name: shop.method.name,
      maxWeightG: null,
      maxLengthMm: null,
      sortOrder: 0,
      status: 'inactive',
    });
  });
}

/** Changes the price of the shop's one size, as catalogue staff would. */
export async function setPrice(shop: Shop, priceMinor: number): Promise<void> {
  await asCatalogueStaff(async (context) => {
    const { variants } = await read<{ variants: AdminVariant[] }>(
      context,
      `/admin/catalogue/products/${shop.product.id}`,
    );
    const variant = variants.find((entry) => entry.id === shop.product.variantId);
    if (variant === undefined) throw new Error('The test product has lost its size');
    await sent(context, 'PATCH', `/admin/catalogue/variants/${variant.id}`, {
      sku: variant.sku,
      name: variant.name,
      attributes: variant.attributes,
      packQuantity: variant.pack.quantity,
      packUnit: variant.pack.unit,
      priceMinor,
      minQuantity: variant.minQuantity,
      quantityStep: variant.quantityStep,
      saleMode: variant.saleMode,
      sortOrder: variant.sortOrder,
      status: variant.status,
    });
  });
}

/** Sets the packs in the warehouse to a counted number, as inventory staff would. */
export async function countStock(shop: Shop, quantity: number): Promise<void> {
  await asInventoryStaff(async (context) => {
    await sent(context, 'POST', `/admin/inventory/${shop.stockRecordId}/adjust`, {
      kind: 'set',
      quantity,
      reason: 'count_correction',
      note: 'Counted by a browser test',
    });
  });
}

/** An address at the shop's PIN code, for `addAddress` of accounts.ts. */
export function addressAt(pinCode: string, label = 'Site'): Record<string, unknown> {
  return {
    label,
    fullName: 'Asha Verma',
    phone: '9876543210',
    line1: '14 Mill Road',
    city: CITY,
    state: 'KA',
    pinCode,
  };
}

/** Puts packs of a size into the cart of the browser behind `context`. */
export async function addToCart(
  context: APIRequestContext,
  sku: string,
  quantity: number,
): Promise<void> {
  await sent(context, 'POST', '/cart/items', { sku, quantity });
}

export interface PlacedOrder {
  id: string;
  orderNumber: string;
  expiresAt: string;
}

/** Places the order the checkout of the signed-in buyer shows now. */
export async function placeOrder(context: APIRequestContext): Promise<PlacedOrder> {
  const checkout = await read<{ pricingHash: string | null; issues: { message: string }[] }>(
    context,
    '/checkout',
  );
  if (checkout.pricingHash === null) {
    throw new Error(`The order cannot be placed: ${JSON.stringify(checkout.issues)}`);
  }
  const response = await send(
    context,
    'POST',
    '/orders',
    { pricingHash: checkout.pricingHash, termsAccepted: true },
    { 'Idempotency-Key': randomUUID() },
  );
  if (response.status() !== 201) {
    throw new Error(`POST /orders: ${response.status()} ${await response.text()}`);
  }
  return (await response.json()) as PlacedOrder;
}

/**
 * Cancels an order that waits for payment, or one that was paid for and is not yet packed
 * (the simulator then refunds it). An order that was sent stays, as every such order does.
 * For the end of a test, pass or fail.
 */
export async function cancelOrder(context: APIRequestContext, id: string): Promise<void> {
  await send(context, 'POST', `/me/orders/${id}/cancel`);
}

// --- Paying, and what staff do afterwards (Phase 8) ------------------------------------------

/** How late the simulator's "late" report is in the browser tests (playwright.config.ts). */
export const SIMULATOR_LATE_SECONDS = 20;

export type SimulatedOutcome =
  'success' | 'failure' | 'expiry' | 'success_twice' | 'success_late' | 'amount_mismatch';

/** An order as its buyer's API answer gives it; only what the tests read. */
export interface OrderAnswer {
  id: string;
  orderNumber: string;
  status: string;
  payment: { state: string };
  refunds: { status: string; amount: { amountMinor: number } }[];
}

/**
 * Starts a payment for the buyer's order and has the simulated provider report `outcome`,
 * without the pages: the same two requests the "Pay now" button and the simulator's page
 * make. The store hears of the outcome from the provider's signed message, a moment later.
 */
export async function simulatePayment(
  context: APIRequestContext,
  orderId: string,
  outcome: SimulatedOutcome,
): Promise<void> {
  const { redirectTo } = await sent<{ redirectTo: string }>(
    context,
    'POST',
    `/me/orders/${orderId}/payment`,
  );
  const ref = /^\/sandbox\/payment\/([A-Za-z0-9_-]+)$/.exec(redirectTo)?.[1];
  if (ref === undefined) throw new Error(`Not the simulator's page: ${redirectTo}`);
  await sent(context, 'POST', `/payments/simulator/sessions/${ref}/outcome`, { outcome });
}

/** Asks for the buyer's order until `ready` says yes: the store hears of a payment by message. */
export async function waitForOrder(
  context: APIRequestContext,
  orderId: string,
  ready: (order: OrderAnswer) => boolean,
  what: string,
): Promise<OrderAnswer> {
  const until = Date.now() + 30_000;
  for (;;) {
    const order = await read<OrderAnswer>(context, `/me/orders/${orderId}`);
    if (ready(order)) return order;
    if (Date.now() > until) {
      throw new Error(`The order did not become ${what}: ${order.status}, ${order.payment.state}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

/** Pays for the buyer's order through the simulator and waits until the store confirmed it. */
export async function payFor(context: APIRequestContext, orderId: string): Promise<OrderAnswer> {
  await simulatePayment(context, orderId, 'success');
  return waitForOrder(context, orderId, (order) => order.status === 'confirmed', 'confirmed');
}

const asOrderStaff = <T>(work: (context: APIRequestContext) => Promise<T>): Promise<T> =>
  asAccount(DEMO.orders.email, DEMO_PASSWORD, work);

/** Packs, sends and delivers a paid order, as order staff would from its page. */
export async function deliverOrder(orderId: string): Promise<void> {
  await asOrderStaff(async (context) => {
    await sent(context, 'POST', `/admin/orders/${orderId}/start-packing`);
    await sent(context, 'POST', `/admin/orders/${orderId}/ship`, { carrier: 'Zzq Roadways' });
    await sent(context, 'POST', `/admin/orders/${orderId}/deliver`);
  });
}
