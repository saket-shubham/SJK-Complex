import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CART_COOKIE_NAMES,
  MAX_CART_LINES,
  basketDeliverySchema,
  cartCountSchema,
  cartMergeResponseSchema,
  cartSchema,
  type AdminCategory,
  type AdminWarehouse,
  type Cart,
  type CartLine,
} from '@app/contracts';
import { CartService } from '../src/modules/cart/index.js';
import { sha256Hex } from '../src/platform/security/tokens.js';
import {
  hideTestCategories,
  makeCategory,
  makeDraft,
  makePublished,
  ok,
  tag,
  transition,
} from './setup/catalogue.js';
import {
  addToCart,
  cartOf,
  changeSize,
  countStock,
  makeArea,
  makeMethod,
  makeSellable,
  retireCheckoutFixtures,
  testPincode,
} from './setup/checkout.js';
import { TestBrowser, expectProblem, signedIn } from './setup/client.js';
import { makeWarehouse, retireTestWarehouses } from './setup/stock.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

// The cart: what a visitor or a signed-in buyer means to buy.
//
// What these tests are about: every price is the server's, a quantity obeys the size's
// minimum, step and stock, a cart tells its owner when something changed under it, a
// visitor's cart becomes the account's on signing in, and nobody reaches another's cart.

/** The one line of a cart that names `sku`. */
function lineOf(cart: Cart, sku: string): CartLine {
  const line = cart.lines.find((candidate) => candidate.sku === sku);
  if (line === undefined) throw new Error(`The cart has no line for ${sku}`);
  return line;
}

const inr = (amountMinor: number) => ({ amountMinor, currency: 'INR' });

describe('cart', () => {
  let testApp: TestApp;
  let admin: TestBrowser;
  let category: AdminCategory;
  let warehouse: AdminWarehouse;

  const visitor = (): TestBrowser => new TestBrowser(testApp.url);
  const sellable = (quantity: number, terms: Record<string, unknown> = {}) =>
    makeSellable(admin, category.id, warehouse.id, quantity, terms);

  beforeAll(async () => {
    testApp = await createTestApp();
    ({ browser: admin } = await signedIn(testApp, { roles: ['admin'] }));
    category = await makeCategory(admin);
    warehouse = await makeWarehouse(admin);
  });

  afterAll(async () => {
    await retireCheckoutFixtures(testApp);
    await retireTestWarehouses(testApp);
    await hideTestCategories(testApp);
    await testApp.close();
  });

  describe('prices', () => {
    it('prices a line on the server, whatever the request says about a price', async () => {
      const item = await sellable(20);
      const browser = visitor();

      const cart = cartSchema.parse(
        await ok(
          await browser.post('/cart/items', {
            sku: item.sku,
            quantity: 3,
            unitPriceMinor: 1,
            priceMinor: 1,
            lineTotal: { amountMinor: 1, currency: 'INR' },
          }),
        ),
      );

      expect(lineOf(cart, item.sku)).toMatchObject({
        quantity: 3,
        unitPrice: inr(item.priceMinor),
        lineTotal: inr(item.priceMinor * 3),
        quantityPrice: false,
        priceWas: null,
        issue: null,
        demo: false,
      });
      expect(cart.subtotal).toEqual(inr(item.priceMinor * 3));
      expect(cart.canCheckOut).toBe(true);
      // Nothing a browser sent was kept as a price.
      const stored = await testApp.prisma.cartItem.findFirstOrThrow({
        where: { offer: { variant: { canonicalSku: item.sku } } },
      });
      expect(Number(stored.seenPriceMinor)).toBe(item.priceMinor);
    });

    it('gives the lower price of a quantity band from the quantity it starts at, and not before', async () => {
      const item = await sellable(50);
      await ok(
        await admin.post(`/admin/catalogue/variants/${item.variantId}/price-tiers`, {
          audience: 'all',
          minQuantity: 5,
          maxQuantity: 9,
          priceMinor: 15_000,
        }),
      );
      await ok(
        await admin.post(`/admin/catalogue/variants/${item.variantId}/price-tiers`, {
          audience: 'all',
          minQuantity: 10,
          priceMinor: 12_000,
        }),
      );
      const browser = visitor();

      const four = lineOf(await addToCart(browser, item.sku, 4), item.sku);
      expect(four).toMatchObject({ unitPrice: inr(item.priceMinor), quantityPrice: false });

      const update = async (quantity: number): Promise<CartLine> =>
        lineOf(
          cartSchema.parse(await ok(await browser.patch(`/cart/items/${four.id}`, { quantity }))),
          item.sku,
        );
      expect(await update(5)).toMatchObject({
        unitPrice: inr(15_000),
        lineTotal: inr(75_000),
        quantityPrice: true,
        priceWas: null,
      });
      expect(await update(9)).toMatchObject({ unitPrice: inr(15_000), lineTotal: inr(135_000) });
      expect(await update(10)).toMatchObject({ unitPrice: inr(12_000), lineTotal: inr(120_000) });
      expect(await update(2)).toMatchObject({
        unitPrice: inr(item.priceMinor),
        quantityPrice: false,
      });
    });

    it('gives nobody a price that is for verified businesses only', async () => {
      const item = await sellable(50);
      await ok(
        await admin.post(`/admin/catalogue/variants/${item.variantId}/price-tiers`, {
          audience: 'business',
          minQuantity: 2,
          priceMinor: 100,
        }),
      );
      const { browser } = await signedIn(testApp);

      const line = lineOf(await addToCart(browser, item.sku, 6), item.sku);

      expect(line.unitPrice).toEqual(inr(item.priceMinor));
      expect(line.quantityPrice).toBe(false);
    });

    it('tells the buyer when a price is not the one they were last shown, and charges the new one', async () => {
      const item = await sellable(20);
      const browser = visitor();
      await addToCart(browser, item.sku, 2);

      await changeSize(admin, item.product, { priceMinor: item.priceMinor + 2_500 });
      const changed = await cartOf(browser);

      expect(lineOf(changed, item.sku)).toMatchObject({
        unitPrice: inr(item.priceMinor + 2_500),
        lineTotal: inr((item.priceMinor + 2_500) * 2),
        priceWas: inr(item.priceMinor),
        issue: null,
      });
      expect(changed.subtotal).toEqual(inr((item.priceMinor + 2_500) * 2));
      // Reading does not clear the notice: the buyer has to say that they saw it.
      expect(lineOf(await cartOf(browser), item.sku).priceWas).toEqual(inr(item.priceMinor));

      const seen = cartSchema.parse(await ok(await browser.post('/cart/prices-seen')));
      expect(lineOf(seen, item.sku)).toMatchObject({
        unitPrice: inr(item.priceMinor + 2_500),
        priceWas: null,
      });
    });
  });

  describe('quantities', () => {
    it('takes a quantity the size is sold in and refuses one that breaks its minimum or step', async () => {
      const item = await sellable(200, { minQuantity: 10, quantityStep: 5 });
      const browser = visitor();

      for (const [quantity, code] of [
        [5, 'BELOW_MINIMUM'],
        [12, 'OFF_STEP'],
      ] as const) {
        const problem = await expectProblem(
          await browser.post('/cart/items', { sku: item.sku, quantity }),
          422,
          'VALIDATION_FAILED',
        );
        expect(problem.errors).toEqual([
          {
            path: 'quantity',
            code,
            message: 'This size is sold from 10 packs, in steps of 5.',
          },
        ]);
      }
      expect((await cartOf(browser)).lines).toEqual([]);

      const line = lineOf(await addToCart(browser, item.sku, 10), item.sku);
      expect(line).toMatchObject({ quantity: 10, minQuantity: 10, quantityStep: 5, issue: null });

      // Adding is counted with what is already there: 10 and 5 make 15, 15 and 3 make 18.
      expect(lineOf(await addToCart(browser, item.sku, 5), item.sku).quantity).toBe(15);
      const problem = await expectProblem(
        await browser.post('/cart/items', { sku: item.sku, quantity: 3 }),
        422,
        'VALIDATION_FAILED',
      );
      expect(problem.errors?.[0]?.code).toBe('OFF_STEP');

      expect(
        lineOf(
          cartSchema.parse(
            await ok(await browser.patch(`/cart/items/${line.id}`, { quantity: 25 })),
          ),
          item.sku,
        ).quantity,
      ).toBe(25);
      for (const quantity of [7, 26]) {
        await expectProblem(
          await browser.patch(`/cart/items/${line.id}`, { quantity }),
          422,
          'VALIDATION_FAILED',
        );
      }
      expect(lineOf(await cartOf(browser), item.sku).quantity).toBe(25);
    });

    it('refuses a quantity that is not a whole number of packs between 1 and 9,999', async () => {
      const item = await sellable(20);
      const browser = visitor();

      for (const quantity of [0, -1, 1.5, 10_000, '2', null]) {
        await expectProblem(
          await browser.post('/cart/items', { sku: item.sku, quantity }),
          422,
          'VALIDATION_FAILED',
        );
      }
      await expectProblem(
        await browser.post('/cart/items', { sku: item.sku }),
        422,
        'VALIDATION_FAILED',
      );
      expect((await cartOf(browser)).lines).toEqual([]);
    });

    it('refuses more packs than the store could supply, without saying how many there are', async () => {
      const item = await sellable(4);
      const browser = visitor();

      const tooMany = await browser.post('/cart/items', { sku: item.sku, quantity: 5 });
      const text = await tooMany.clone().text();
      await expectProblem(tooMany, 409, 'INSUFFICIENT_STOCK');
      expect(text).not.toMatch(/\b4\b/);

      await addToCart(browser, item.sku, 3);
      // Three are in the cart; two more would be five.
      await expectProblem(
        await browser.post('/cart/items', { sku: item.sku, quantity: 2 }),
        409,
        'INSUFFICIENT_STOCK',
      );
      expect(lineOf(await addToCart(browser, item.sku, 1), item.sku).quantity).toBe(4);
    });

    it('refuses a size that is out of stock, and one the store keeps no stock record of', async () => {
      const empty = await sellable(0);
      const browser = visitor();
      await expectProblem(
        await browser.post('/cart/items', { sku: empty.sku, quantity: 1 }),
        409,
        'INSUFFICIENT_STOCK',
      );

      const untracked = await makePublished(admin, category.id);
      const problem = await expectProblem(
        await browser.post('/cart/items', { sku: untracked.variants[0]?.sku, quantity: 1 }),
        409,
        'CONFLICT',
      );
      expect(problem.detail).toMatch(/no stock record/);
      expect((await cartOf(browser)).lines).toEqual([]);
    });

    it('refuses what is not on sale: an unknown code, a draft, a size sold on quotation only', async () => {
      const browser = visitor();
      await expectProblem(
        await browser.post('/cart/items', { sku: 'TNOSUCH-A', quantity: 1 }),
        404,
        'NOT_FOUND',
      );

      const withdrawn = await sellable(5);
      await ok(await transition(admin, withdrawn.product.id, 'unpublish', 'Integration test'));
      await expectProblem(
        await browser.post('/cart/items', { sku: withdrawn.sku, quantity: 1 }),
        404,
        'NOT_FOUND',
      );

      const onQuotation = await sellable(5, { saleMode: 'quote_only' });
      await expectProblem(
        await browser.post('/cart/items', { sku: onQuotation.sku, quantity: 1 }),
        409,
        'CONFLICT',
      );
    });

    it(`holds at most ${MAX_CART_LINES} different sizes`, async () => {
      const item = await sellable(5);
      const extra = await sellable(5);
      const browser = visitor();
      await addToCart(browser, item.sku, 1);
      // The rest of the lines are written straight in, for the sizes of one draft made
      // here: fifty products would take a minute, and no test may count on what else the
      // database holds. What limits a cart is the number of its lines, sold or not.
      const cart = await testApp.prisma.cart.findFirstOrThrow({
        where: { items: { some: { offer: { variant: { canonicalSku: item.sku } } } } },
      });
      const draft = await makeDraft(admin, category.id);
      const stem = tag();
      for (let size = 1; size < MAX_CART_LINES; size += 1) {
        await ok(
          await admin.post(`/admin/catalogue/products/${draft.id}/variants`, {
            sku: `T${stem}-${size}`,
            name: `Size ${size}`,
            packQuantity: 1,
            packUnit: 'piece',
            priceMinor: 1_000,
          }),
        );
      }
      const offers = await testApp.prisma.offer.findMany({
        where: { variant: { productId: draft.id } },
        select: { id: true },
      });
      expect(offers).toHaveLength(MAX_CART_LINES - 1);
      await testApp.prisma.cartItem.createMany({
        data: offers.map((offer) => ({
          cartId: cart.id,
          offerId: offer.id,
          quantity: 1,
          seenPriceMinor: 0n,
        })),
      });

      const problem = await expectProblem(
        await browser.post('/cart/items', { sku: extra.sku, quantity: 1 }),
        409,
        'CONFLICT',
      );
      expect(problem.detail).toMatch(/at most 50/);
      // A size that is already in the cart can still be added to.
      expect(lineOf(await addToCart(browser, item.sku, 1), item.sku).quantity).toBe(2);
    });
  });

  describe('a cart whose goods changed under it', () => {
    it('marks a line whose size is no longer sold in its quantity, and lets the buyer put it right', async () => {
      const item = await sellable(100);
      const browser = visitor();
      const line = lineOf(await addToCart(browser, item.sku, 3), item.sku);

      await changeSize(admin, item.product, { minQuantity: 6, quantityStep: 6 });
      const changed = await cartOf(browser);

      expect(lineOf(changed, item.sku)).toMatchObject({
        quantity: 3,
        minQuantity: 6,
        quantityStep: 6,
        issue: 'QUANTITY_NOT_SOLD',
      });
      expect(changed.canCheckOut).toBe(false);
      // What cannot be ordered is not counted.
      expect(changed.subtotal).toEqual(inr(0));

      const fixed = cartSchema.parse(
        await ok(await browser.patch(`/cart/items/${line.id}`, { quantity: 12 })),
      );
      expect(lineOf(fixed, item.sku).issue).toBeNull();
      expect(fixed.canCheckOut).toBe(true);
    });

    it('marks a line when the stock falls below it or runs out, in words and never with a number', async () => {
      const item = await sellable(10);
      const browser = visitor();
      await addToCart(browser, item.sku, 6);

      await countStock(admin, item.record.id, 4);
      const short = await browser.get('/cart');
      const shortText = await short.clone().text();
      expect(lineOf(cartSchema.parse(await ok(short)), item.sku).issue).toBe('NOT_ENOUGH_STOCK');
      expect(shortText).not.toMatch(/onHand|reserved|available|"stock"/i);

      await countStock(admin, item.record.id, 0);
      const none = await cartOf(browser);
      expect(lineOf(none, item.sku).issue).toBe('OUT_OF_STOCK');
      expect(none.canCheckOut).toBe(false);

      await countStock(admin, item.record.id, 6);
      expect(lineOf(await cartOf(browser), item.sku).issue).toBeNull();
    });

    it('marks a line whose size left the store, states no price for it, and lets it be removed only', async () => {
      const item = await sellable(10);
      const other = await sellable(10);
      const browser = visitor();
      await addToCart(browser, item.sku, 2);
      await addToCart(browser, other.sku, 1);

      await ok(await transition(admin, item.product.id, 'unpublish', 'Integration test'));
      const cart = await cartOf(browser);
      const line = lineOf(cart, item.sku);

      expect(line).toMatchObject({
        issue: 'NO_LONGER_SOLD',
        unitPrice: null,
        lineTotal: null,
        minQuantity: null,
        quantityStep: null,
        priceWas: null,
      });
      expect(cart.canCheckOut).toBe(false);
      expect(cart.subtotal).toEqual(inr(other.priceMinor));
      await expectProblem(
        await browser.patch(`/cart/items/${line.id}`, { quantity: 1 }),
        409,
        'CONFLICT',
      );

      const after = cartSchema.parse(await ok(await browser.delete(`/cart/items/${line.id}`)));
      expect(after.lines.map((candidate) => candidate.sku)).toEqual([other.sku]);
      expect(after.canCheckOut).toBe(true);
    });
  });

  describe("a visitor's cart", () => {
    it('is named by a cookie that scripts cannot read, of which the server keeps only a hash', async () => {
      const item = await sellable(10);
      const browser = visitor();

      const response = await browser.post('/cart/items', { sku: item.sku, quantity: 1 });
      const cookie = response.headers
        .getSetCookie()
        .find((line) => line.startsWith(`${CART_COOKIE_NAMES.http}=`));

      expect(cookie).toMatch(/; HttpOnly/);
      expect(cookie).toMatch(/; SameSite=Lax/);
      expect(cookie).toMatch(/; Path=\//);
      expect(cookie).toMatch(/; Max-Age=2592000/);
      const token = browser.cookies.get(CART_COOKIE_NAMES.http) ?? '';
      expect(token.length).toBeGreaterThanOrEqual(43);
      const stored = await testApp.prisma.cart.findUniqueOrThrow({
        where: { guestTokenHash: sha256Hex(token) },
      });
      expect(stored.userId).toBeNull();
      expect(stored.expiresAt?.getTime()).toBeGreaterThan(Date.now() + 29 * 86_400_000);
      expect(JSON.stringify(stored)).not.toContain(token);
    });

    it('is empty for a browser without the cookie, and reading makes no cart', async () => {
      const before = await testApp.prisma.cart.count();
      const browser = visitor();

      const response = await browser.get('/cart');
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(cartSchema.parse(await ok(response))).toEqual({
        lines: [],
        subtotal: inr(0),
        canCheckOut: false,
        guestCartWaiting: false,
        openOrder: null,
        buyingAs: { audience: 'all', business: null },
      });
      expect(cartCountSchema.parse(await ok(await browser.get('/cart/count')))).toEqual({
        lines: 0,
      });
      expect(response.headers.getSetCookie()).toEqual([]);
      expect(await testApp.prisma.cart.count()).toBe(before);
    });

    it('counts its lines for the header', async () => {
      const first = await sellable(10);
      const second = await sellable(10);
      const browser = visitor();
      await addToCart(browser, first.sku, 3);
      await addToCart(browser, second.sku, 1);

      expect(cartCountSchema.parse(await ok(await browser.get('/cart/count')))).toEqual({
        lines: 2,
      });
    });

    it('is forgotten when its time is up', async () => {
      const item = await sellable(10);
      const browser = visitor();
      await addToCart(browser, item.sku, 1);
      const token = browser.cookies.get(CART_COOKIE_NAMES.http) ?? '';
      const stillThere = (): Promise<number> =>
        testApp.prisma.cart.count({ where: { guestTokenHash: sha256Hex(token) } });
      const carts = testApp.app.get(CartService);

      await carts.forgetExpired(new Date(Date.now() + 29 * 86_400_000));
      expect(await stillThere()).toBe(1);

      await carts.forgetExpired(new Date(Date.now() + 31 * 86_400_000));
      expect(await stillThere()).toBe(0);
      expect((await cartOf(browser)).lines).toEqual([]);
    });

    it('needs the form token to be changed, as every change does', async () => {
      const item = await sellable(10);
      const browser = visitor();

      await expectProblem(
        await browser.post('/cart/items', { sku: item.sku, quantity: 1 }, { csrf: 'none' }),
        403,
        'CSRF_FAILED',
      );
    });
  });

  describe("nobody reaches another's cart", () => {
    it("answers 'not found' for a line of another visitor's cart, and of another account's", async () => {
      const item = await sellable(20);
      const owner = visitor();
      const line = lineOf(await addToCart(owner, item.sku, 2), item.sku);
      const { browser: member } = await signedIn(testApp);
      const memberLine = lineOf(await addToCart(member, item.sku, 2), item.sku);

      const stranger = visitor();
      const { browser: otherMember } = await signedIn(testApp);
      // A stranger with a cart of their own, so that "no cart" is not what refuses them.
      await addToCart(stranger, item.sku, 1);
      await addToCart(otherMember, item.sku, 1);

      for (const intruder of [stranger, otherMember, visitor()]) {
        for (const id of [line.id, memberLine.id]) {
          await expectProblem(
            await intruder.patch(`/cart/items/${id}`, { quantity: 1 }),
            404,
            'NOT_FOUND',
          );
          await expectProblem(await intruder.delete(`/cart/items/${id}`), 404, 'NOT_FOUND');
        }
      }
      expect(lineOf(await cartOf(owner), item.sku).quantity).toBe(2);
      expect(lineOf(await cartOf(member), item.sku).quantity).toBe(2);
    });

    it("does not show a visitor's cart to a browser that makes up, or lacks, the cookie", async () => {
      const item = await sellable(10);
      const owner = visitor();
      await addToCart(owner, item.sku, 1);
      const token = owner.cookies.get(CART_COOKIE_NAMES.http) ?? '';

      for (const guess of ['x', 'a'.repeat(43), sha256Hex(token), 'z'.repeat(5_000)]) {
        const stranger = visitor();
        stranger.cookies.set(CART_COOKIE_NAMES.http, guess);
        expect((await cartOf(stranger)).lines).toEqual([]);
      }
      expect((await cartOf(owner)).lines).toHaveLength(1);
    });

    it("shows a signed-in buyer their account's cart, not the one their browser carried", async () => {
      const mine = await sellable(10);
      const theirs = await sellable(10);
      const { browser: member, user } = await signedIn(testApp);
      await addToCart(member, mine.sku, 1);

      // Someone else used this browser before and left a cart in it.
      const shared = visitor();
      await addToCart(shared, theirs.sku, 4);
      await shared.signIn(user.email, user.password);

      const cart = await cartOf(shared);
      expect(cart.lines.map((line) => line.sku)).toEqual([mine.sku]);
      expect(cart.guestCartWaiting).toBe(true);
    });
  });

  describe('signing in with a cart', () => {
    it("adds the visitor's lines to the account's cart, keeps the larger quantity of a size both hold, and does it once", async () => {
      const both = await sellable(50);
      const larger = await sellable(50);
      const onlyGuest = await sellable(50);
      const onlyAccount = await sellable(50);
      const { browser: member, user } = await signedIn(testApp);
      await addToCart(member, both.sku, 5);
      await addToCart(member, larger.sku, 1);
      await addToCart(member, onlyAccount.sku, 2);

      const browser = visitor();
      await addToCart(browser, both.sku, 2);
      await addToCart(browser, larger.sku, 7);
      await addToCart(browser, onlyGuest.sku, 3);
      const token = browser.cookies.get(CART_COOKIE_NAMES.http) ?? '';
      await browser.signIn(user.email, user.password);

      const response = await browser.post('/cart/merge');
      const merged = cartMergeResponseSchema.parse(await ok(response));

      expect({ added: merged.added, combined: merged.combined, skipped: merged.skipped }).toEqual({
        added: 1,
        combined: 2,
        skipped: 0,
      });
      expect(
        Object.fromEntries(merged.cart.lines.map((line) => [line.sku, line.quantity])),
      ).toEqual({
        [both.sku]: 5,
        [larger.sku]: 7,
        [onlyAccount.sku]: 2,
        [onlyGuest.sku]: 3,
      });
      expect(merged.cart.guestCartWaiting).toBe(false);
      // The browser is told to forget the visitor's cart, and the server has closed it.
      expect(browser.cookies.has(CART_COOKIE_NAMES.http)).toBe(false);
      const closed = await testApp.prisma.cart.findUniqueOrThrow({
        where: { guestTokenHash: sha256Hex(token) },
        include: { items: true },
      });
      expect(closed).toMatchObject({ status: 'merged', items: [] });

      // Again, even with the old cookie put back: nothing more is added.
      browser.cookies.set(CART_COOKIE_NAMES.http, token);
      const again = cartMergeResponseSchema.parse(await ok(await browser.post('/cart/merge')));
      expect({ added: again.added, combined: again.combined, skipped: again.skipped }).toEqual({
        added: 0,
        combined: 0,
        skipped: 0,
      });
      expect(again.cart.lines).toHaveLength(4);
      // The other browser of the same account sees the same cart.
      expect((await cartOf(member)).lines).toHaveLength(4);
    });

    it('gives a buyer who had no cart the one they filled as a visitor', async () => {
      const item = await sellable(20, { minQuantity: 2, quantityStep: 2 });
      const { user } = await signedIn(testApp);
      const browser = visitor();
      await addToCart(browser, item.sku, 4);
      await browser.signIn(user.email, user.password);

      expect(await cartOf(browser)).toMatchObject({ lines: [], guestCartWaiting: true });
      const merged = cartMergeResponseSchema.parse(await ok(await browser.post('/cart/merge')));

      expect(merged).toMatchObject({ added: 1, combined: 0, skipped: 0 });
      expect(lineOf(merged.cart, item.sku)).toMatchObject({
        quantity: 4,
        lineTotal: inr(item.priceMinor * 4),
        issue: null,
      });
    });

    it('does nothing when the browser carried no cart, and is not open to a visitor', async () => {
      const { browser } = await signedIn(testApp);
      expect(
        cartMergeResponseSchema.parse(await ok(await browser.post('/cart/merge'))),
      ).toMatchObject({ added: 0, combined: 0, skipped: 0, cart: { lines: [] } });

      await expectProblem(await visitor().post('/cart/merge'), 401, 'UNAUTHENTICATED');
    });

    it("never merges a visitor's cart into two accounts", async () => {
      const item = await sellable(20);
      const first = await signedIn(testApp);
      const second = await signedIn(testApp);
      const browser = visitor();
      await addToCart(browser, item.sku, 2);
      const token = browser.cookies.get(CART_COOKIE_NAMES.http) ?? '';
      first.browser.cookies.set(CART_COOKIE_NAMES.http, token);
      second.browser.cookies.set(CART_COOKIE_NAMES.http, token);

      const answers = await Promise.all([
        first.browser.post('/cart/merge'),
        second.browser.post('/cart/merge'),
      ]);
      const added = await Promise.all(
        answers.map(async (answer) => cartMergeResponseSchema.parse(await ok(answer)).added),
      );

      expect(added.sort()).toEqual([0, 1]);
    });
  });

  describe('what delivering a cart would cost', () => {
    it('gives the charge for the cart’s value, and refuses a method the whole cart does not fit', async () => {
      const area = await makeArea(admin, 4_900);
      // A second charge from 1,000 rupees, and a method that takes at most 1 kg.
      await ok(
        await admin.put(`/admin/delivery/methods/${area.method.id}/rates`, {
          zone: area.zone,
          chargeMinor: 1_000,
          minOrderMinor: 100_000,
        }),
      );
      const light = await makeMethod(admin, area.zone, 2_000, { maxWeightG: 1_000 });
      const item = await sellable(50, { shippingWeightG: 300, shippingLengthMm: 200 });
      const browser = visitor();
      const estimate = async () =>
        basketDeliverySchema.parse(
          await ok(await browser.get(`/cart/delivery?pincode=${area.pincode}`)),
        );
      const methodOf = (delivery: Awaited<ReturnType<typeof estimate>>, code: string) =>
        delivery.methods.find((method) => method.code === code);

      await addToCart(browser, item.sku, 3);
      const small = await estimate();
      expect(small).toMatchObject({ serviceable: true, demo: false });
      expect(methodOf(small, area.method.code)).toMatchObject({
        fits: 'yes',
        charge: inr(4_900),
        selectable: true,
      });
      expect(methodOf(small, light.code)).toMatchObject({
        fits: 'yes',
        charge: inr(2_000),
        selectable: true,
      });

      // Six packs weigh 1.8 kg and come to 1,080 rupees.
      await addToCart(browser, item.sku, 3);
      const large = await estimate();
      expect(methodOf(large, area.method.code)).toMatchObject({
        charge: inr(1_000),
        selectable: true,
      });
      expect(methodOf(large, light.code)).toMatchObject({
        fits: 'too_heavy',
        selectable: false,
      });
      // No answer gives a delivery time.
      expect(JSON.stringify(large)).not.toMatch(/day|hour|eta|deliver(y|ed) (by|in|within)/i);
    });

    it('cannot tell whether a cart fits a method with a limit when a packed weight is missing', async () => {
      const area = await makeArea(admin);
      const limited = await makeMethod(admin, area.zone, 2_000, { maxWeightG: 5_000 });
      const unweighed = await sellable(10);
      const browser = visitor();
      await addToCart(browser, unweighed.sku, 1);

      const delivery = basketDeliverySchema.parse(
        await ok(await browser.get(`/cart/delivery?pincode=${area.pincode}`)),
      );

      expect(delivery.methods.find((method) => method.code === limited.code)).toMatchObject({
        fits: 'unknown',
        selectable: false,
      });
      // A method without limits takes it.
      expect(delivery.methods.find((method) => method.code === area.method.code)).toMatchObject({
        fits: 'yes',
        selectable: true,
      });
    });

    it('says so for a PIN code the store does not deliver to, and refuses a malformed one', async () => {
      const item = await sellable(10);
      const browser = visitor();
      await addToCart(browser, item.sku, 1);
      const unlisted = testPincode();

      expect(
        basketDeliverySchema.parse(
          await ok(await browser.get(`/cart/delivery?pincode=${unlisted}`)),
        ),
      ).toEqual({ pincode: unlisted, serviceable: false, area: null, demo: false, methods: [] });
      await expectProblem(await browser.get('/cart/delivery?pincode=12'), 422, 'VALIDATION_FAILED');
    });
  });
});
