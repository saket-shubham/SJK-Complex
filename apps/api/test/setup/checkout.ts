import { randomBytes, randomInt } from 'node:crypto';
import { expect } from 'vitest';
import {
  IDEMPOTENCY_HEADER,
  cartSchema,
  checkoutSchema,
  orderSchema,
  type Address,
  type AdminDeliveryMethodDetail,
  type AdminProduct,
  type Cart,
  type Checkout,
  type Order,
} from '@app/contracts';
import { ok, tag, variantBody } from './catalogue.js';
import type { TestBrowser } from './client.js';
import { makeStocked, type Stocked } from './stock.js';
import type { TestApp } from './test-app.js';

// Helpers for the cart, checkout and order tests.
//
// As everywhere, a test makes what it needs and counts on nothing else: its own products
// and stock, a delivery area of its own with PIN codes that are neither the sample ones nor
// another test's, its own method and its own buyers.

const usedPincodes = new Set<string>();

/** A PIN code no other test of this run has used. They start with 8. */
export function testPincode(): string {
  for (;;) {
    const candidate = String(randomInt(800_000, 900_000));
    if (!usedPincodes.has(candidate)) {
      usedPincodes.add(candidate);
      return candidate;
    }
  }
}

export const CHECKOUT_TEST_CITY = 'Cartpur';
export const CHECKOUT_TEST_CARRIER = 'Cart test carrier';

export interface DeliveryArea {
  zone: string;
  pincode: string;
  method: AdminDeliveryMethodDetail;
  chargeMinor: number;
}

/** Adds a method with one charge for an area. */
export async function makeMethod(
  staff: TestBrowser,
  zone: string,
  chargeMinor: number,
  more: Record<string, unknown> = {},
  minOrderMinor = 0,
): Promise<AdminDeliveryMethodDetail> {
  const method = await ok<AdminDeliveryMethodDetail>(
    await staff.post('/admin/delivery/methods', {
      code: `T${tag()}`,
      name: CHECKOUT_TEST_CARRIER,
      ...more,
    }),
  );
  return ok<AdminDeliveryMethodDetail>(
    await staff.put(`/admin/delivery/methods/${method.id}/rates`, {
      zone,
      chargeMinor,
      minOrderMinor,
    }),
  );
}

/** An area of the test's own: one PIN code, one method that charges `chargeMinor`. */
export async function makeArea(staff: TestBrowser, chargeMinor = 4_900): Promise<DeliveryArea> {
  const zone = `cart-${tag().toLowerCase()}`;
  const pincode = testPincode();
  await ok(
    await staff.post('/admin/delivery/pincodes', {
      pincodes: [pincode],
      city: CHECKOUT_TEST_CITY,
      state: 'Test State',
      zone,
    }),
  );
  return { zone, pincode, method: await makeMethod(staff, zone, chargeMinor), chargeMinor };
}

/** Switches off what these helpers configured, this run's and any an earlier run left. */
export async function retireCheckoutFixtures(testApp: TestApp): Promise<void> {
  await testApp.prisma.deliveryMethod.updateMany({
    where: { name: CHECKOUT_TEST_CARRIER, isDemo: false },
    data: { status: 'inactive' },
  });
  await testApp.prisma.serviceablePincode.updateMany({
    where: { city: CHECKOUT_TEST_CITY },
    data: { isActive: false },
  });
}

export interface Sellable extends Stocked {
  variantId: string;
  priceMinor: number;
}

/**
 * A published product with stock, whose one size is changed as `terms` says: its price,
 * its minimum and step, what a packed pack weighs and measures.
 */
export async function makeSellable(
  staff: TestBrowser,
  categoryId: string,
  warehouseId: string,
  quantity: number,
  terms: Record<string, unknown> = {},
): Promise<Sellable> {
  const stocked = await makeStocked(staff, categoryId, warehouseId, quantity);
  const product =
    Object.keys(terms).length === 0
      ? stocked.product
      : await changeSize(staff, stocked.product, terms);
  const [variant] = product.variants;
  if (variant === undefined) throw new Error('The test product has no size');
  return { ...stocked, product, variantId: variant.id, priceMinor: variant.priceMinor };
}

/** Changes the one size of a product as staff would, and answers with the product. */
export async function changeSize(
  staff: TestBrowser,
  product: AdminProduct,
  changes: Record<string, unknown>,
): Promise<AdminProduct> {
  const current = await ok<AdminProduct>(
    await staff.get(`/admin/catalogue/products/${product.id}`),
  );
  const [variant] = current.variants;
  if (variant === undefined) throw new Error('The test product has no size');
  return ok<AdminProduct>(
    await staff.patch(`/admin/catalogue/variants/${variant.id}`, {
      ...variantBody(variant),
      ...changes,
    }),
  );
}

/** Sets the packs on hand of a stock record to a counted number. */
export async function countStock(
  staff: TestBrowser,
  recordId: string,
  quantity: number,
): Promise<void> {
  await ok(
    await staff.post(`/admin/inventory/${recordId}/adjust`, {
      kind: 'set',
      quantity,
      reason: 'count_correction',
      note: 'Counted by an integration test',
    }),
  );
}

/** Saves an address for the signed-in buyer. */
export async function addAddress(
  browser: TestBrowser,
  pinCode: string,
  more: Record<string, unknown> = {},
): Promise<Address> {
  const response = await browser.post('/me/addresses', {
    label: 'Site',
    fullName: 'Test Buyer',
    phone: '9876543210',
    line1: '12 Test Road',
    city: CHECKOUT_TEST_CITY,
    state: 'KA',
    pinCode,
    ...more,
  });
  expect(response.status, 'address').toBe(201);
  return (await response.json()) as Address;
}

export async function cartOf(browser: TestBrowser): Promise<Cart> {
  return cartSchema.parse(await ok(await browser.get('/cart')));
}

/** Puts packs of a size into the browser's cart and fails the test if that is refused. */
export async function addToCart(browser: TestBrowser, sku: string, quantity = 1): Promise<Cart> {
  return cartSchema.parse(await ok(await browser.post('/cart/items', { sku, quantity })));
}

export async function checkoutOf(browser: TestBrowser): Promise<Checkout> {
  return checkoutSchema.parse(await ok(await browser.get('/checkout')));
}

/** A key for one attempt to place an order. */
export const attemptKey = (): string => randomBytes(18).toString('base64url');

/** Sends the order. The answer is returned as it came, for the test to judge. */
export function sendOrder(
  browser: TestBrowser,
  pricingHash: string | null,
  key: string = attemptKey(),
  body: Record<string, unknown> = {},
): Promise<Response> {
  return browser.post(
    '/orders',
    { pricingHash, termsAccepted: true, ...body },
    { headers: { [IDEMPOTENCY_HEADER]: key } },
  );
}

/** Places the order the checkout shows now, and fails the test if that is refused. */
export async function placeOrder(browser: TestBrowser): Promise<Order> {
  const checkout = await checkoutOf(browser);
  expect(checkout.issues, 'checkout issues').toEqual([]);
  const response = await sendOrder(browser, checkout.pricingHash);
  const text = await response.text();
  expect(response.status, text).toBe(201);
  return orderSchema.parse(JSON.parse(text));
}
