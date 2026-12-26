import { expect, test, type Page } from '@playwright/test';
import { addAddress, createSignedInAccount, signInAsDemo } from './accounts.js';
import { isQuotePreparation, prepareQuote, type QuotePreparation } from './quotes.js';
import { isSavedPage, prepareSaved, type SavedPage } from './saved.js';
import {
  isBackOfficePreparation,
  prepareBackOffice,
  type BackOfficePreparation,
} from './backoffice.js';
import { DEMO } from './settings.js';
import {
  addressAt,
  addToCart,
  cancelOrder,
  closeShop,
  deliverOrder,
  openShop,
  payFor,
  placeOrder,
  send,
  sent,
  simulatePayment,
  waitForOrder,
} from './shop.js';
import { expectChapterAtRest, storyReady } from './story.js';
import {
  expectNoAccessibilityViolations,
  horizontalOverflow,
  openPage,
  PRODUCT,
  screenshot,
  watchForProblems,
} from './support.js';

// The visual part of the phase gates: every kind of page, at each of the four widths of
// docs/UI_UX_SPEC.md (360, 768, 1024 and 1440 px; see playwright.config.ts).
//
// A page with `as` is opened signed in as that demo account. The demo accounts are only read
// here, never changed, so every width sees the same page. A page with `prepare` needs
// something of a buyer's own first (a cart, an address, an order): that is made for the test,
// for a visitor or for a new account.
//
// For each page and width: it loads without errors, nothing sticks out sideways, no text is
// cut off, controls do not sit on top of each other, the automatic accessibility rules pass,
// and a picture is saved to test-results/screenshots for a person to look at.

const PAGES = [
  { name: 'home', path: '/' },
  // Three chapters of the cabinet story (Phase 15), each looked at where it rests as well
  { name: 'home-drawers', path: '/#drawers', story: 2 },
  { name: 'home-sink-and-wall', path: '/#sink-and-wall', story: 3 },
  { name: 'home-your-room', path: '/#your-room', story: 5 },
  { name: 'categories', path: '/categories' },
  { name: 'category', path: `/c/${PRODUCT.category}` },
  // A list with filters and an order chosen, and one that the filters leave empty (Phase 5)
  {
    name: 'category-filtered',
    path: `/c/${PRODUCT.category}?attr=material%3AMild+steel&attr=thread_size%3AM8&price_max=500&sort=price_asc`,
  },
  {
    name: 'category-no-match',
    path: `/c/${PRODUCT.category}?attr=material%3ANylon&attr=thread_size%3AM10`,
  },
  { name: 'buyer-type', path: '/solutions/business' },
  { name: 'search-results', path: '/search?q=hinge' },
  { name: 'search-two-pages', path: '/search?q=demo' },
  { name: 'search-filtered', path: '/search?q=steel&category=fasteners-fixings&sort=name' },
  { name: 'search-other-spelling', path: '/search?q=hinje' },
  { name: 'search-no-results', path: '/search?q=zzzz' },
  { name: 'search-blank', path: '/search' },
  { name: 'product', path: `/p/${PRODUCT.slug}` },
  { name: 'product-sizes', path: '/p/hex-nut-zinc-plated?variant=DEMO-FF-5004-M8&pin=560001' },
  {
    name: 'product-unavailable-size',
    path: '/p/hex-nut-zinc-plated?variant=DEMO-FF-5004-M12&pin=110001',
  },
  { name: 'product-pin-refused', path: '/p/hex-nut-zinc-plated?pin=12' },
  // Stock and delivery on a product page (Phase 6): a size that is out of stock, one the
  // store keeps no stock record of, and one that is too long for the parcel carrier
  { name: 'product-out-of-stock', path: '/p/hex-nut-zinc-plated?variant=DEMO-FF-5004-M10' },
  { name: 'product-stock-not-kept', path: '/p/thread-seal-tape-12mm?pin=560001' },
  { name: 'product-too-long-to-send', path: '/p/slotted-angle-rack-4-shelf?pin=560001' },
  // Cart, checkout and a placed order (Phase 7)
  { name: 'cart-empty', path: '/cart' },
  { name: 'cart-with-lines', path: '/cart?pin=560001', prepare: 'cart' },
  { name: 'checkout-method-to-choose', path: '/checkout', prepare: 'checkout' },
  { name: 'checkout-ready', path: '/checkout', prepare: 'checkout-ready' },
  { name: 'order-waiting-for-payment', path: '/checkout/order', prepare: 'order' },
  { name: 'help', path: '/help' },
  { name: 'contact', path: '/contact' },
  { name: 'policy', path: '/policy/returns' },
  // The longest page of the suite by far: every component, one under the other. At 360 px it
  // is about 37,000 px long, and its picture at three device pixels to one has about 120
  // million pixels, which takes most of the time of the test. It is given three times the
  // usual limit (`long`); what the test requires of it is the same as of every page.
  { name: 'design-system', path: '/design-system', long: true },
  {
    name: 'design-system-list-controls',
    path: '/design-system?brand=example-one&attr=material%3ABrass&price_min=50&size=m12',
    long: true,
  },
  { name: 'status', path: '/status' },
  { name: 'not-found', path: '/no-such-page', status: 404 },
  // Signing in and the emailed links (Phase 3)
  { name: 'sign-in', path: '/login' },
  { name: 'sign-in-notice', path: '/login?notice=signed-out' },
  { name: 'register', path: '/register' },
  { name: 'forgot-password', path: '/forgot-password' },
  { name: 'verify-email-resend', path: '/verify-email' },
  { name: 'verify-email-link', path: `/verify-email?token=${'A'.repeat(43)}` },
  { name: 'reset-password-link', path: `/reset-password?token=${'A'.repeat(43)}` },
  { name: 'reset-password-refused', path: '/reset-password' },
  { name: 'business-apply-signed-out', path: '/business/apply' },
  // A customer's own pages
  { name: 'business-apply', path: '/business/apply', as: 'customer' },
  { name: 'account-overview', path: '/account', as: 'businessOwner' },
  { name: 'account-profile', path: '/account/profile', as: 'customer' },
  { name: 'account-addresses-empty', path: '/account/addresses', as: 'customer' },
  { name: 'account-address-new', path: '/account/addresses/new', as: 'customer' },
  { name: 'account-business-verified', path: '/account/business', as: 'businessOwner' },
  { name: 'account-business-waiting', path: '/account/business', as: 'applicant' },
  { name: 'account-business-none', path: '/account/business', as: 'customer' },
  // Paying for an order and what follows (Phase 8). Each of these makes an order of its own
  // in a shop of its own; `:id` in the address is that order.
  { name: 'payment-simulator', path: '', prepare: 'pay-page' },
  {
    name: 'payment-result-failed',
    path: '/checkout/payment-result?order=:id',
    prepare: 'payment-failed',
  },
  { name: 'order-confirmed', path: '/order-confirmation/:id', prepare: 'paid' },
  { name: 'order-summary', path: '/account/orders/:id/summary', prepare: 'paid' },
  { name: 'account-order-delivered', path: '/account/orders/:id', prepare: 'delivered' },
  { name: 'account-orders', path: '/account/orders', prepare: 'delivered' },
  { name: 'return-form', path: '/account/returns/new?order=:id', prepare: 'delivered' },
  { name: 'account-returns', path: '/account/returns', prepare: 'returned' },
  // The demo customer has no orders: these are the empty lists.
  { name: 'account-orders-empty', path: '/account/orders', as: 'customer' },
  { name: 'account-returns-empty', path: '/account/returns', as: 'customer' },
  { name: 'sign-out', path: '/logout', as: 'customer' },
  // The back office
  { name: 'staff-dashboard', path: '/admin', as: 'admin' },
  { name: 'staff-businesses', path: '/admin/businesses', as: 'sales' },
  { name: 'staff-settings', path: '/admin/settings', as: 'admin' },
  { name: 'staff-audit', path: '/admin/audit', as: 'admin' },
  { name: 'staff-products', path: '/admin/catalogue', as: 'catalogue' },
  {
    name: 'staff-products-filtered',
    path: '/admin/catalogue?state=published&q=hinge',
    as: 'catalogue',
  },
  { name: 'staff-product-new', path: '/admin/catalogue/new', as: 'catalogue' },
  { name: 'staff-import', path: '/admin/catalogue/import', as: 'catalogue' },
  { name: 'staff-categories', path: '/admin/categories', as: 'admin' },
  { name: 'staff-categories-no-admin', path: '/admin/categories', as: 'catalogue' },
  { name: 'staff-brands', path: '/admin/brands', as: 'catalogue' },
  // Stock, suppliers and delivery (Phase 6). A page with `record` is the page of one record,
  // whose address is looked up first.
  { name: 'staff-inventory', path: '/admin/inventory', as: 'inventory' },
  { name: 'staff-inventory-low', path: '/admin/inventory?state=low', as: 'inventory' },
  { name: 'staff-inventory-no-match', path: '/admin/inventory?q=zzzz&state=out', as: 'inventory' },
  {
    name: 'staff-inventory-untracked',
    path: '/admin/inventory/untracked?sku=DEMO-PF-4005',
    as: 'inventory',
  },
  { name: 'staff-stock-record', path: '/admin/inventory', as: 'inventory', record: 'stock' },
  { name: 'staff-warehouses', path: '/admin/inventory/warehouses', as: 'inventory' },
  { name: 'staff-suppliers', path: '/admin/suppliers', as: 'inventory' },
  { name: 'staff-supplier', path: '/admin/suppliers', as: 'inventory', record: 'supplier' },
  { name: 'staff-supplier-admin', path: '/admin/suppliers', as: 'admin', record: 'supplier' },
  { name: 'staff-delivery-pincodes', path: '/admin/delivery', as: 'inventory' },
  { name: 'staff-delivery-pincode-edit', path: '/admin/delivery?edit=560001', as: 'inventory' },
  { name: 'staff-delivery-methods', path: '/admin/delivery/methods', as: 'inventory' },
  {
    name: 'staff-delivery-method',
    path: '/admin/delivery/methods',
    as: 'inventory',
    record: 'method',
  },
  { name: 'refused-inventory', path: '/admin/inventory', as: 'catalogue', status: 403 },
  // Orders, shipments and returns as staff see them (Phase 8). The two pages of one record
  // are made by a buyer first; then the browser signs in as order staff.
  { name: 'staff-orders', path: '/admin/orders', as: 'orders' },
  { name: 'staff-orders-no-match', path: '/admin/orders?q=ZZZZZ&status=shipped', as: 'orders' },
  { name: 'staff-shipments', path: '/admin/shipments', as: 'support' },
  { name: 'staff-returns', path: '/admin/returns', as: 'support' },
  { name: 'staff-order', path: '/admin/orders/:id', prepare: 'staff-order' },
  { name: 'staff-order-read-only', path: '/admin/orders/:id', prepare: 'support-order' },
  { name: 'staff-return', path: '/admin/returns/:id', prepare: 'staff-return' },
  { name: 'refused-orders', path: '/admin/orders', as: 'sales', status: 403 },
  // Saved things, comparison, brands and collections (Phase 11)
  { name: 'brands', path: '/brands' },
  { name: 'brand', path: '/brands/northfield-demo' },
  { name: 'brand-filtered', path: `/brands/northfield-demo?category=${PRODUCT.category}` },
  { name: 'brand-no-match', path: '/brands/northfield-demo?category=kitchen-organisers' },
  { name: 'collections', path: '/collections' },
  { name: 'collection', path: '/collections/put-up-shelves-demo' },
  { name: 'compare-empty', path: '/compare' },
  {
    name: 'compare-four',
    path: '/compare?slug=hex-bolt-m8-40mm-zinc&slug=lever-door-handle-on-rose&slug=thread-seal-tape-12mm&slug=slotted-angle-rack-4-shelf',
  },
  { name: 'compare-dropped', path: '/compare?slug=hex-nut-zinc-plated&slug=no-such-product' },
  { name: 'category-comparing', path: `/c/${PRODUCT.category}?compare=${PRODUCT.slug}` },
  { name: 'wishlist-empty', path: '/account/wishlist', as: 'customer' },
  { name: 'wishlist', path: '/account/wishlist', prepare: 'wishlist' },
  { name: 'purchase-lists-empty', path: '/account/purchase-lists', as: 'customer' },
  { name: 'purchase-lists', path: '/account/purchase-lists', prepare: 'purchase-lists' },
  { name: 'purchase-list', path: '/account/purchase-lists/:id', prepare: 'purchase-list' },
  {
    name: 'purchase-list-delete',
    path: '/account/purchase-lists/:id?confirm=delete',
    prepare: 'purchase-list',
  },
  { name: 'product-keep-for-later', path: `/p/${PRODUCT.slug}`, prepare: 'keep-for-later' },
  { name: 'staff-collections', path: '/admin/collections', as: 'catalogue' },
  { name: 'staff-collection', path: '/admin/collections', as: 'catalogue', record: 'collection' },
  { name: 'staff-collection-admin', path: '/admin/collections', as: 'admin', record: 'collection' },
  { name: 'refused-collections', path: '/admin/collections', as: 'sales', status: 403 },
  // The complete back office and dispatch (Phase 10)
  { name: 'staff-dashboard-one-role', path: '/admin', as: 'inventory' },
  { name: 'staff-customers', path: '/admin/customers', as: 'support' },
  { name: 'staff-customers-found', path: '/admin/customers?status=active', as: 'admin' },
  { name: 'staff-customers-no-match', path: '/admin/customers?q=zzzz+nobody', as: 'sales' },
  { name: 'staff-customers-too-short', path: '/admin/customers?q=z', as: 'support' },
  { name: 'staff-customer', path: '/admin/customers/:id', prepare: 'staff-customer' },
  { name: 'staff-customer-sales', path: '/admin/customers/:id', prepare: 'sales-customer' },
  { name: 'staff-customer-suspended', path: '/admin/customers/:id', prepare: 'staff-suspended' },
  { name: 'staff-reports', path: '/admin/reports', as: 'admin' },
  { name: 'staff-reports-counted', path: '/admin/reports?report=stock', as: 'inventory' },
  {
    name: 'staff-reports-wrong-days',
    path: '/admin/reports?report=orders&from=2026-05-02&to=2026-05-01',
    as: 'orders',
  },
  { name: 'staff-audit-exports', path: '/admin/audit?targetType=report', as: 'admin' },
  { name: 'staff-settings-no-match', path: '/admin/settings?q=zzzz&role=admin', as: 'admin' },
  { name: 'staff-businesses-no-match', path: '/admin/businesses?q=zzzz', as: 'sales' },
  { name: 'staff-brands-no-match', path: '/admin/brands?q=zzzz', as: 'catalogue' },
  { name: 'staff-categories-no-match', path: '/admin/categories?q=zzzz', as: 'catalogue' },
  { name: 'staff-returns-no-match', path: '/admin/returns?q=zzzz', as: 'support' },
  { name: 'staff-order-hand-over', path: '/admin/orders/:id', prepare: 'staff-hand-over' },
  { name: 'staff-order-on-its-way', path: '/admin/orders/:id', prepare: 'staff-on-its-way' },
  { name: 'staff-order-review', path: '/admin/orders/:id', prepare: 'staff-review' },
  { name: 'staff-order-review-read-only', path: '/admin/orders/:id', prepare: 'support-review' },
  {
    name: 'staff-shipments-review',
    path: '/admin/shipments?state=exception',
    prepare: 'staff-shipments-review',
  },
  { name: 'account-order-tracked', path: '/account/orders/:id', prepare: 'buyer-on-its-way' },
  { name: 'account-order-undelivered', path: '/account/orders/:id', prepare: 'buyer-undelivered' },
  { name: 'refused-customers', path: '/admin/customers', as: 'catalogue', status: 403 },
  { name: 'refused-reports', path: '/admin/reports', as: 'support', status: 403 },
  { name: 'refused-customer', path: '/admin', as: 'customer', status: 403 },
  { name: 'refused-staff', path: '/admin/audit', as: 'sales', status: 403 },
  { name: 'refused-other-role', path: '/admin/catalogue', as: 'sales', status: 403 },
  // Business buying and quotations (Phase 9). Each `prepare` makes a business, a shop and a
  // quotation of its own; `:id` in the address is that quotation.
  { name: 'business-landing', path: '/business' },
  { name: 'quote-request-signed-out', path: '/bulk-quote' },
  { name: 'quote-request', path: '/bulk-quote?sku=DEMO-FF-5001', as: 'customer' },
  { name: 'quote-request-from-cart', path: '/bulk-quote?from=cart', prepare: 'business-cart' },
  { name: 'business-price-product', path: '/p/:slug', prepare: 'business-product' },
  { name: 'business-price-cart', path: '/cart', prepare: 'business-cart' },
  { name: 'account-quotes-empty', path: '/account/quotes', as: 'customer' },
  { name: 'account-quotes', path: '/account/quotes', prepare: 'quote-order' },
  { name: 'account-quote-waiting', path: '/account/quotes/:id', prepare: 'quote-waiting' },
  { name: 'account-quote-to-accept', path: '/account/quotes/:id', prepare: 'quote-order' },
  { name: 'account-quote-assisted', path: '/account/quotes/:id', prepare: 'quote-assisted' },
  { name: 'account-quote-no-address', path: '/account/quotes/:id', prepare: 'quote-no-address' },
  { name: 'account-quote-ordered', path: '/account/quotes/:id', prepare: 'quote-accepted-order' },
  {
    name: 'account-quote-arranged',
    path: '/account/quotes/:id',
    prepare: 'quote-accepted-assisted',
  },
  {
    name: 'quotation-document',
    path: '/account/quotes/:id/revisions/2',
    prepare: 'quote-replaced',
  },
  {
    name: 'quotation-document-replaced',
    path: '/account/quotes/:id/revisions/1',
    prepare: 'quote-replaced',
  },
  { name: 'staff-quotes', path: '/admin/quotes', prepare: 'staff-quote-new' },
  { name: 'staff-quotes-no-match', path: '/admin/quotes?q=ZZZZZ&status=quoted', as: 'sales' },
  { name: 'staff-quote-new', path: '/admin/quotes/:id', prepare: 'staff-quote-new' },
  { name: 'staff-quote-draft', path: '/admin/quotes/:id', prepare: 'staff-quote-draft' },
  { name: 'staff-quote-published', path: '/admin/quotes/:id', prepare: 'staff-quote-published' },
  { name: 'staff-quote-follow-up', path: '/admin/quotes/:id', prepare: 'staff-quote-follow-up' },
  { name: 'staff-quote-read-only', path: '/admin/quotes/:id', prepare: 'staff-quote-read-only' },
  { name: 'refused-quotes', path: '/admin/quotes', as: 'inventory', status: 403 },
] as const;

/**
 * From this length on (in CSS pixels, at the width of the test) a page may be marked `long`
 * in PAGES and gets three times the usual time: the picture of the whole page is what takes
 * it. /design-system is 24,900 px at 1440 and 37,600 px at 360; no other page comes near.
 */
const LONG_PAGE_PX = 20_000;

type Preparation =
  | BackOfficePreparation
  | QuotePreparation
  | SavedPage
  | 'cart'
  | 'checkout'
  | 'checkout-ready'
  | 'order'
  | 'pay-page'
  | 'payment-failed'
  | 'paid'
  | 'delivered'
  | 'returned'
  | 'staff-order'
  | 'support-order'
  | 'staff-return';

/**
 * Makes an order of the test's own and takes it as far as a page of Phase 8 needs: waiting
 * with a payment begun or failed, paid for, delivered, or delivered with a return asked
 * for. For a staff page the browser is then signed in as that member of staff.
 */
async function prepareOrder(
  page: Page,
  kind: Exclude<
    Preparation,
    BackOfficePreparation | 'cart' | 'checkout' | 'checkout-ready' | 'order'
  >,
  path: string,
  undo: (() => Promise<void>)[],
): Promise<string> {
  const shop = await openShop();
  undo.push(() => closeShop(shop));
  await addAddress(page.request, addressAt(shop.pincode));
  await addToCart(page.request, shop.product.sku, 3);
  const order = await placeOrder(page.request);
  const address = path.replace(':id', order.id);

  if (kind === 'pay-page' || kind === 'payment-failed') {
    undo.unshift(() => cancelOrder(page.request, order.id));
    if (kind === 'pay-page') {
      const started = await sent<{ redirectTo: string }>(
        page.request,
        'POST',
        `/me/orders/${order.id}/payment`,
      );
      return started.redirectTo;
    }
    await simulatePayment(page.request, order.id, 'failure');
    await waitForOrder(page.request, order.id, (seen) => seen.payment.state === 'failed', 'failed');
    return address;
  }

  await payFor(page.request, order.id);
  if (kind === 'paid') {
    undo.unshift(() => cancelOrder(page.request, order.id));
    return address;
  }
  if (kind === 'staff-order' || kind === 'support-order') {
    // Paid for and waiting to be packed. Staff cancel it when the test ends.
    await signInAsDemo(page, DEMO.orders);
    undo.unshift(async () => {
      await signInAsDemo(page, DEMO.orders);
      await send(page.request, 'POST', `/admin/orders/${order.id}/cancel`, {
        reason: 'End of the browser test',
      });
    });
    if (kind === 'support-order') await signInAsDemo(page, DEMO.support);
    return address;
  }

  // An order that was sent stays, as every such order does.
  await deliverOrder(order.id);
  if (kind === 'delivered') return address;
  const asked = await sent<{ id: string }>(
    page.request,
    'POST',
    `/me/orders/${order.id}/returns`,
    {
      lines: [{ lineNo: 1, quantity: 2 }],
      reason: 'damaged',
      note: 'Two crates arrived cracked at one corner.',
    },
    201,
  );
  if (kind === 'returned') return address;
  await signInAsDemo(page, DEMO.orders);
  return path.replace(':id', asked.id);
}

/**
 * Makes what a page of the cart or the checkout shows, and answers with the page's address.
 * `undo` collects what must be taken back when the test ends.
 *
 * The cart and the checkout use the sample product and the sample PIN code: a cart holds no
 * stock, so no sample record changes. An order does hold stock, so it is placed in a shop of
 * the test's own.
 */
async function prepare(
  page: Page,
  kind: Preparation,
  path: string,
  undo: (() => Promise<void>)[],
): Promise<string> {
  if (isBackOfficePreparation(kind)) return prepareBackOffice(page, kind, path, undo);
  if (kind === 'cart') {
    // Four packs, which earn the sample product its lower price, and a second line.
    await addToCart(page.request, PRODUCT.sku, 4);
    await addToCart(page.request, 'DEMO-FF-5004-M8', 1);
    return path;
  }
  if (isQuotePreparation(kind)) return prepareQuote(page, kind, path, undo);
  await createSignedInAccount(page);
  if (isSavedPage(kind)) return prepareSaved(page, kind, path, undo);
  if (kind !== 'order' && kind !== 'checkout' && kind !== 'checkout-ready') {
    return prepareOrder(page, kind, path, undo);
  }
  if (kind === 'order') {
    const shop = await openShop();
    undo.push(() => closeShop(shop));
    await addAddress(page.request, addressAt(shop.pincode));
    await addToCart(page.request, shop.product.sku, 3);
    const order = await placeOrder(page.request);
    undo.unshift(() => cancelOrder(page.request, order.id));
    return `${path}/${order.id}`;
  }
  await addAddress(page.request, addressAt('560001'));
  await addToCart(page.request, PRODUCT.sku, 4);
  if (kind === 'checkout-ready') {
    await send(page.request, 'PUT', '/checkout', {
      shipToAddressId: null,
      billToAddressId: null,
      deliveryMethodCode: 'DEMO-PARCEL',
    });
  }
  return path;
}

type RecordKind = 'stock' | 'supplier' | 'method' | 'collection';

/** The address of one sample record, for the member of staff who is signed in. */
async function recordAddress(page: Page, kind: RecordKind): Promise<string> {
  const read = async (path: string) => {
    const response = await page.request.get(`/api/v1${path}`);
    expect(response.status(), path).toBe(200);
    return (
      (await response.json()) as {
        items: { id: string; code?: string; name?: string; slug?: string }[];
      }
    ).items;
  };
  const idOf = (record: { id: string } | undefined): string => {
    if (record === undefined) throw new Error(`No sample ${kind} record`);
    return record.id;
  };
  switch (kind) {
    case 'collection': {
      const collections = await read('/admin/collections');
      return `/admin/collections/${idOf(collections.find(({ slug }) => slug === 'put-up-shelves-demo'))}`;
    }
    case 'stock':
      return `/admin/inventory/${idOf((await read('/admin/inventory?q=DEMO-FF-5004-M8'))[0])}`;
    case 'supplier': {
      const suppliers = await read('/admin/suppliers?q=Demo%20supplier%3A%20Southern');
      return `/admin/suppliers/${idOf(suppliers[0])}`;
    }
    case 'method': {
      const methods = await read('/admin/delivery/methods');
      return `/admin/delivery/methods/${idOf(methods.find((method) => method.code === 'DEMO-PARCEL'))}`;
    }
  }
}

for (const { name, path, ...rest } of PAGES) {
  test(`${name}: fits the width, is readable and passes the accessibility rules`, async ({
    page,
  }) => {
    // More time for a page whose picture alone takes most of the usual limit (see PAGES).
    if ('long' in rest || 'story' in rest) test.slow();
    const problems = watchForProblems(page);
    const expectedStatus = 'status' in rest ? rest.status : 200;
    if ('as' in rest) await signInAsDemo(page, DEMO[rest.as]);
    const undo: (() => Promise<void>)[] = [];
    try {
      const address =
        'record' in rest
          ? await recordAddress(page, rest.record)
          : 'prepare' in rest
            ? await prepare(page, rest.prepare, path, undo)
            : path;
      await checkLayout(page, name, address, expectedStatus, problems);
      if ('story' in rest) {
        // Opened again: the picture of the whole page has moved the window.
        await openPage(page, '/');
        await openPage(page, address);
        await storyReady(page);
        await expectChapterAtRest(page, rest.story);
        expect(problems).toEqual([]);
      }
      // The longer limit is for a long page only. A page that has got short loses the mark.
      if ('long' in rest) {
        const length = await page.evaluate(() => document.documentElement.scrollHeight);
        expect(length, 'a page marked long').toBeGreaterThan(LONG_PAGE_PX);
      }
    } finally {
      for (const step of undo) await step();
    }
  });
}

async function checkLayout(
  page: Page,
  name: string,
  address: string,
  expectedStatus: number,
  problems: string[],
): Promise<void> {
  {
    const response = await openPage(page, address);
    expect(response?.status()).toBe(expectedStatus);
    // Fonts change the width of every word; measure only once they are in.
    await page.evaluate(() => document.fonts.ready);

    // Nothing sticks out of the window sideways.
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

    // No heading, link, button, label or table cell has text wider than its own box.
    const clipped = await page.evaluate(() => {
      const found: string[] = [];
      const selector = 'h1, h2, h3, a, button, label, summary, dt, dd, th, td, p, li > span';
      for (const element of document.querySelectorAll<HTMLElement>(selector)) {
        const style = getComputedStyle(element);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        // Text for screen readers only is clipped on purpose.
        if (element.closest('.sr-only') !== null) continue;
        if (element.offsetWidth === 0 || element.offsetHeight === 0) continue;
        if (element.scrollWidth > element.clientWidth + 1 && style.overflowX !== 'visible') {
          found.push(
            `${element.tagName.toLowerCase()}: ${element.textContent?.trim().slice(0, 60)}`,
          );
        }
      }
      return found;
    });
    expect(clipped).toEqual([]);

    // Exactly one main heading, and the landmarks a screen reader user moves by.
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    for (const landmark of ['banner', 'main', 'contentinfo'] as const) {
      await expect(page.getByRole(landmark)).toHaveCount(1);
    }

    // The controls of the top bar are all inside the window and none covers another.
    const boxes = await page
      .getByRole('banner')
      .locator('a:visible, button:visible, input:visible, summary:visible')
      .evaluateAll((elements) =>
        elements.map((element) => {
          const { left, right, top, bottom } = element.getBoundingClientRect();
          const label = element.textContent?.trim() ?? '';
          return { label: label === '' ? element.tagName : label, left, right, top, bottom };
        }),
      );
    const viewportWidth = page.viewportSize()?.width ?? 0;
    for (const box of boxes) {
      expect(box.left, `${box.label} starts inside the window`).toBeGreaterThanOrEqual(0);
      expect(box.right, `${box.label} ends inside the window`).toBeLessThanOrEqual(viewportWidth);
    }
    const overlaps: string[] = [];
    boxes.forEach((a, index) => {
      for (const b of boxes.slice(index + 1)) {
        const apart =
          a.right <= b.left + 0.5 ||
          b.right <= a.left + 0.5 ||
          a.bottom <= b.top + 0.5 ||
          b.bottom <= a.top + 0.5;
        if (!apart) overlaps.push(`${a.label} / ${b.label}`);
      }
    });
    expect(overlaps).toEqual([]);

    // On a phone the words of a chapter pass under the rail, where the rule measures only the
    // part of a link that is not covered: `expectChapterAtRest` asks for their whole size.
    const underRail = await page
      .locator('.kps[data-story]')
      .evaluateAll(
        (stories) =>
          stories.some((story) => story.querySelector('.kps-chapter:not([data-pin])') !== null) &&
          window.location.hash !== '',
      );
    await expectNoAccessibilityViolations(page, underRail ? ['target-size'] : []);
    await screenshot(page, name);

    // Nothing was blocked by the Content Security Policy and nothing failed while loading.
    // A page that is "not found" or refused makes the browser log that status itself; that
    // one is expected.
    const unexpected = problems.filter(
      (problem) => !(expectedStatus >= 400 && problem.includes(String(expectedStatus))),
    );
    expect(unexpected).toEqual([]);
  }
}
