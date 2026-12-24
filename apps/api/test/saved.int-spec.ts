import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CART_ADDITION_ADDED_TEXT,
  PURCHASE_LIST_LINE_STATE_TEXT,
  PURCHASE_LIST_MAX_LINES,
  PURCHASE_LIST_MAX_LISTS,
  WISHLIST_MAX_ITEMS,
  cartAdditionsSchema,
  purchaseListSchema,
  purchaseListsSchema,
  wishlistItemSchema,
  wishlistSchema,
  wishlistStateSchema,
  type AdminCategory,
  type AdminWarehouse,
  type CartAdditions,
  type PurchaseList,
  type Wishlist,
  type WishlistItem,
} from '@app/contracts';
import { hideTestCategories, makeCategory, ok, tag, transition } from './setup/catalogue.js';
import {
  addAddress,
  addToCart,
  cartOf,
  changeSize,
  countStock,
  makeArea,
  makeSellable,
  placeOrder,
  retireCheckoutFixtures,
  type DeliveryArea,
  type Sellable,
} from './setup/checkout.js';
import { TestBrowser, expectProblem, signedIn } from './setup/client.js';
import { makeWarehouse, retireTestWarehouses } from './setup/stock.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

// What a buyer keeps for later (Phase 11): the wish list, purchase lists, and the two ways of
// putting lines back into a cart.
//
// What these tests are about: a saved thing belongs to one account and nobody else reaches
// it; what is shown of it is what the public may see now and nothing more; a list stores no
// price; and "order again" fills a cart and does nothing else: no order, no hold on stock,
// no payment.

const NO_ID = '0198c5a0-0000-7000-8000-00000000dead';

describe('saved lists', () => {
  let testApp: TestApp;
  let admin: TestBrowser;
  let category: AdminCategory;
  let warehouse: AdminWarehouse;
  let area: DeliveryArea;

  const sellable = (quantity: number, terms: Record<string, unknown> = {}): Promise<Sellable> =>
    makeSellable(admin, category.id, warehouse.id, quantity, terms);
  const account = async (): Promise<{ browser: TestBrowser; userId: string }> => {
    const made = await signedIn(testApp);
    return { browser: made.browser, userId: made.user.id };
  };
  const unpublish = async (item: Sellable): Promise<void> => {
    await ok(await transition(admin, item.product.id, 'unpublish', 'Integration test'));
  };

  const wishlistOf = async (browser: TestBrowser): Promise<Wishlist> =>
    wishlistSchema.parse(await ok(await browser.get('/me/wishlist')));
  const save = async (browser: TestBrowser, body: Record<string, unknown>): Promise<WishlistItem> =>
    wishlistItemSchema.parse(await ok(await browser.post('/me/wishlist', body)));

  const makeList = async (browser: TestBrowser, name = `Site ${tag()}`): Promise<PurchaseList> => {
    const response = await browser.post('/me/purchase-lists', { name });
    const text = await response.text();
    expect(response.status, text).toBe(201);
    return purchaseListSchema.parse(JSON.parse(text));
  };
  const listOf = async (browser: TestBrowser, id: string): Promise<PurchaseList> =>
    purchaseListSchema.parse(await ok(await browser.get(`/me/purchase-lists/${id}`)));
  const addLine = async (
    browser: TestBrowser,
    id: string,
    sku: string,
    quantity = 1,
  ): Promise<PurchaseList> =>
    purchaseListSchema.parse(
      await ok(await browser.post(`/me/purchase-lists/${id}/items`, { sku, quantity })),
    );

  /**
   * Draft products with one size each, made only to fill a list up to its limit. They are
   * written straight into the database, are never public, and are deleted by `remove`.
   */
  const fillers = async (count: number) => {
    const id = tag();
    const slug = `test-filler-${id.toLowerCase()}-`;
    await testApp.prisma.product.createMany({
      data: Array.from({ length: count }, (_, index) => ({
        categoryId: category.id,
        slug: `${slug}${String(index)}`,
        title: `Filler ${id} ${String(index)}`,
      })),
    });
    const products = await testApp.prisma.product.findMany({
      where: { slug: { startsWith: slug } },
      select: { id: true },
    });
    const productIds = products.map((product) => product.id);
    await testApp.prisma.variant.createMany({
      data: productIds.map((productId, index) => ({
        productId,
        canonicalSku: `TFILL-${id}-${String(index)}`,
        packUnit: 'piece' as const,
        packQuantity: 1,
      })),
    });
    const variants = await testApp.prisma.variant.findMany({
      where: { productId: { in: productIds } },
      select: { id: true },
    });
    return {
      productIds,
      variantIds: variants.map((variant) => variant.id),
      remove: () => testApp.prisma.product.deleteMany({ where: { id: { in: productIds } } }),
    };
  };

  /** Everything that would exist if something had been ordered, held or charged. */
  const footprint = async (userId: string) => ({
    orders: await testApp.prisma.order.count({ where: { buyerId: userId } }),
    holds: await testApp.prisma.stockReservation.count({ where: { status: 'active' } }),
    payments: await testApp.prisma.paymentAttempt.count(),
    movements: await testApp.prisma.stockMovement.count(),
    idempotencyKeys: await testApp.prisma.idempotencyKey.count({ where: { userId } }),
  });

  beforeAll(async () => {
    testApp = await createTestApp();
    ({ browser: admin } = await signedIn(testApp, { roles: ['admin'] }));
    category = await makeCategory(admin);
    warehouse = await makeWarehouse(admin);
    area = await makeArea(admin);
  });

  afterAll(async () => {
    await retireCheckoutFixtures(testApp);
    await retireTestWarehouses(testApp);
    await hideTestCategories(testApp);
    await testApp.close();
  });

  describe('wish list', () => {
    it('saves a product once, shows its card with the price it has now, and removes it', async () => {
      const item = await sellable(5);
      const { browser } = await account();
      expect((await wishlistOf(browser)).items).toEqual([]);

      const saved = await save(browser, { slug: item.product.slug });
      expect(saved.product).toMatchObject({
        slug: item.product.slug,
        title: item.product.title,
        sku: item.sku,
        price: { amountMinor: item.priceMinor, currency: 'INR' },
        demo: false,
      });
      // One size on sale: that is what "add to cart" would add.
      expect(saved).toMatchObject({ savedSku: null, sizeNoLongerSold: false });
      expect(saved.size).toMatchObject({ sku: item.sku, minQuantity: 1, saleMode: 'buy' });

      // Saving again is the same entry, not a second one.
      const again = await save(browser, { slug: item.product.slug });
      expect(again.id).toBe(saved.id);
      const list = await wishlistOf(browser);
      expect(list.items.map((entry) => entry.id)).toEqual([saved.id]);
      expect(list.limit).toBe(WISHLIST_MAX_ITEMS);

      // The price is read each time: staff change it, and the next read shows the new one.
      await changeSize(admin, item.product, { priceMinor: 21_500 });
      const [later] = (await wishlistOf(browser)).items;
      expect(later?.product?.price.amountMinor).toBe(21_500);
      expect(later?.size?.price.amountMinor).toBe(21_500);

      expect(await ok(await browser.delete(`/me/wishlist/${saved.id}`))).toEqual({ removed: true });
      expect((await wishlistOf(browser)).items).toEqual([]);
      await expectProblem(await browser.delete(`/me/wishlist/${saved.id}`), 404, 'NOT_FOUND');
    });

    it('keeps the size the buyer was looking at, and says when that size is no longer sold', async () => {
      const item = await sellable(5);
      const { browser } = await account();
      const saved = await save(browser, { slug: item.product.slug, sku: item.sku });
      expect(saved).toMatchObject({ savedSku: item.sku, sizeNoLongerSold: false });

      // Saving without a size afterwards keeps the size.
      expect((await save(browser, { slug: item.product.slug })).savedSku).toBe(item.sku);

      const state = wishlistStateSchema.parse(
        await ok(
          await browser.get(`/me/wishlist/saved?slug=${item.product.slug}&slug=no-such-product`),
        ),
      );
      expect(state.saved).toEqual([
        { slug: item.product.slug, itemId: saved.id, savedSku: item.sku },
      ]);

      // A second size goes on sale and the saved one is marked unavailable: the product is
      // still public, the entry says its size is gone and offers nothing to put in a cart.
      const other = await ok<{ variants: { sku: string }[] }>(
        await admin.post(`/admin/catalogue/products/${item.product.id}/variants`, {
          sku: `T${tag()}-B`,
          name: 'Pack of 10',
          packQuantity: 10,
          packUnit: 'piece',
          priceMinor: 80_000,
        }),
      );
      expect(other.variants).toHaveLength(2);
      await changeSize(admin, item.product, { status: 'unavailable' });
      const [entry] = (await wishlistOf(browser)).items;
      expect(entry).toMatchObject({ savedSku: null, size: null, sizeNoLongerSold: true });
      expect(entry?.product?.slug).toBe(item.product.slug);
    });

    it('says nothing about a saved product the public may no longer see', async () => {
      const item = await sellable(5);
      const { browser } = await account();
      const saved = await save(browser, { slug: item.product.slug, sku: item.sku });
      await unpublish(item);

      const response = await browser.get('/me/wishlist');
      const text = await response.text();
      const list = wishlistSchema.parse(JSON.parse(text));
      expect(list.items).toEqual([
        {
          id: saved.id,
          savedAt: saved.savedAt,
          product: null,
          savedSku: null,
          size: null,
          sizeNoLongerSold: false,
        },
      ]);
      // Not its name, not its address, not its code.
      expect(text).not.toContain(item.product.slug);
      expect(text).not.toContain(item.product.title);
      expect(text).not.toContain(item.sku);

      const state = await ok<{ saved: unknown[] }>(
        await browser.get(`/me/wishlist/saved?slug=${item.product.slug}`),
      );
      expect(state.saved).toEqual([]);
      // It can still be removed.
      await ok(await browser.delete(`/me/wishlist/${saved.id}`));
    });

    it('refuses a product that is not in the store and a size that is not this product’s', async () => {
      const item = await sellable(5);
      const other = await sellable(5);
      const hidden = await sellable(5);
      await unpublish(hidden);
      const { browser } = await account();

      const missing = await expectProblem(
        await browser.post('/me/wishlist', { slug: 'no-such-product-anywhere' }),
        404,
        'NOT_FOUND',
      );
      expect(missing.detail).toBe('There is no such product in the store.');
      await expectProblem(
        await browser.post('/me/wishlist', { slug: hidden.product.slug }),
        404,
        'NOT_FOUND',
      );
      const wrongSize = await expectProblem(
        await browser.post('/me/wishlist', { slug: item.product.slug, sku: other.sku }),
        422,
        'VALIDATION_FAILED',
      );
      expect(wrongSize.errors).toEqual([
        {
          path: 'sku',
          code: 'NOT_ON_SALE',
          message: 'This is not a size of this product that is on sale.',
        },
      ]);
      await expectProblem(
        await browser.post('/me/wishlist', { slug: 'Not A Slug' }),
        422,
        'VALIDATION_FAILED',
      );
      expect((await wishlistOf(browser)).items).toEqual([]);
    });

    it('is private: another account does not see, find or remove an entry', async () => {
      const item = await sellable(5);
      const owner = await account();
      const stranger = await account();
      const saved = await save(owner.browser, { slug: item.product.slug });

      expect((await wishlistOf(stranger.browser)).items).toEqual([]);
      const state = await ok<{ saved: unknown[] }>(
        await stranger.browser.get(`/me/wishlist/saved?slug=${item.product.slug}`),
      );
      expect(state.saved).toEqual([]);
      await expectProblem(
        await stranger.browser.delete(`/me/wishlist/${saved.id}`),
        404,
        'NOT_FOUND',
      );
      expect((await wishlistOf(owner.browser)).items).toHaveLength(1);

      const visitor = new TestBrowser(testApp.url);
      await expectProblem(await visitor.get('/me/wishlist'), 401, 'UNAUTHENTICATED');
      await expectProblem(
        await visitor.post('/me/wishlist', { slug: item.product.slug }),
        401,
        'UNAUTHENTICATED',
      );
    });

    it('holds a limited number of products, also when two saves arrive together', async () => {
      const first = await sellable(1);
      const second = await sellable(1);
      const { browser, userId } = await account();
      // Fill the list to one below the limit with rows written straight into the database.
      const filler = await fillers(WISHLIST_MAX_ITEMS - 1);
      await testApp.prisma.wishlistItem.createMany({
        data: filler.productIds.map((productId) => ({ userId, productId })),
      });

      const answers = await Promise.all([
        browser.post('/me/wishlist', { slug: first.product.slug }),
        browser.post('/me/wishlist', { slug: second.product.slug }),
      ]);
      expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409]);
      const refused = answers.find((answer) => answer.status === 409);
      const problem = await expectProblem(refused as Response, 409, 'CONFLICT');
      expect(problem.detail).toBe(
        'A wish list holds at most 100 products. Remove one to save another.',
      );
      expect(await testApp.prisma.wishlistItem.count({ where: { userId } })).toBe(
        WISHLIST_MAX_ITEMS,
      );
      await filler.remove();
    });

    it('cannot hold a size of another product: the database refuses it', async () => {
      const item = await sellable(1);
      const other = await sellable(1);
      const { userId } = await account();
      await expect(
        testApp.prisma.wishlistItem.create({
          data: { userId, productId: item.product.id, variantId: other.variantId },
        }),
      ).rejects.toThrow(/saved size must be a size of the saved product|SAV01/);
    });
  });

  describe('purchase lists', () => {
    it('makes, renames and deletes lists, each with a name of its own', async () => {
      const { browser } = await account();
      const list = await makeList(browser, 'Site A');
      expect(list).toMatchObject({
        name: 'Site A',
        lineCount: 0,
        lines: [],
        businessName: null,
        canAddToCart: false,
        maxLines: PURCHASE_LIST_MAX_LINES,
      });

      const taken = await expectProblem(
        await browser.post('/me/purchase-lists', { name: 'site a' }),
        422,
        'VALIDATION_FAILED',
      );
      expect(taken.errors).toEqual([
        { path: 'name', code: 'ALREADY_USED', message: 'You already have a list with this name.' },
      ]);
      await expectProblem(
        await browser.post('/me/purchase-lists', { name: '   ' }),
        422,
        'VALIDATION_FAILED',
      );
      // A character the database refuses in any text is the caller's mistake, not the server's.
      const nul = await expectProblem(
        await browser.post('/me/purchase-lists', { name: 'a\u0000b' }),
        422,
        'VALIDATION_FAILED',
      );
      expect(nul.errors?.map((error) => error.path)).toEqual(['name']);

      const second = await makeList(browser, 'Site B');
      await expectProblem(
        await browser.patch(`/me/purchase-lists/${second.id}`, { name: 'SITE A' }),
        422,
        'VALIDATION_FAILED',
      );
      // A list may keep its own name in other capitals.
      const renamed = purchaseListSchema.parse(
        await ok(await browser.patch(`/me/purchase-lists/${second.id}`, { name: 'SITE B' })),
      );
      expect(renamed.name).toBe('SITE B');

      const lists = purchaseListsSchema.parse(await ok(await browser.get('/me/purchase-lists')));
      expect(lists.items.map((entry) => entry.name)).toEqual(['SITE B', 'Site A']);
      expect(lists).toMatchObject({
        maxLists: PURCHASE_LIST_MAX_LISTS,
        maxLines: PURCHASE_LIST_MAX_LINES,
      });

      expect(await ok(await browser.delete(`/me/purchase-lists/${list.id}`))).toEqual({
        removed: true,
      });
      await expectProblem(await browser.get(`/me/purchase-lists/${list.id}`), 404, 'NOT_FOUND');
      // The name is free again.
      await makeList(browser, 'Site A');
    });

    it('records the business its owner belonged to when it was made', async () => {
      const { browser, userId } = await account();
      const before = await makeList(browser);
      expect(before.businessName).toBeNull();

      const name = `Kaveri Fabrication ${tag()}`;
      await testApp.prisma.business.create({
        data: {
          legalName: name,
          businessType: 'partnership',
          contactPhone: '+919876543210',
          status: 'approved',
          reviewedAt: new Date(),
          reviewNote: 'Verified by an integration test',
          memberships: { create: { userId, role: 'owner' } },
        },
      });
      const after = await makeList(browser);
      expect(after.businessName).toBe(name);
      // The earlier list is not rewritten.
      expect((await listOf(browser, before.id)).businessName).toBeNull();
    });

    it('holds sizes and quantities, and shows what the catalogue says of each now', async () => {
      const item = await sellable(50, { minQuantity: 2, quantityStep: 2 });
      const { browser } = await account();
      const list = await makeList(browser);

      let current = await addLine(browser, list.id, item.sku, 4);
      expect(current.lines).toHaveLength(1);
      expect(current.lines[0]).toMatchObject({
        sku: item.sku,
        quantity: 4,
        product: { slug: item.product.slug, title: item.product.title, demo: false },
        size: {
          name: 'Pack of 2',
          pack: { quantity: 2, unit: 'piece' },
          price: { amountMinor: item.priceMinor, currency: 'INR' },
          saleMode: 'buy',
          minQuantity: 2,
          quantityStep: 2,
        },
        state: 'can_buy',
        message: PURCHASE_LIST_LINE_STATE_TEXT.can_buy,
      });
      expect(current).toMatchObject({ lineCount: 1, canAddToCart: true });

      // The same size again adds to its line.
      current = await addLine(browser, list.id, item.sku, 2);
      expect(current.lines.map((line) => line.quantity)).toEqual([6]);

      const lineId = current.lines[0]?.id ?? '';
      current = purchaseListSchema.parse(
        await ok(
          await browser.patch(`/me/purchase-lists/${list.id}/items/${lineId}`, { quantity: 8 }),
        ),
      );
      expect(current.lines[0]?.quantity).toBe(8);

      // The price is the catalogue's, now: nothing was stored.
      await changeSize(admin, item.product, { priceMinor: 19_900 });
      expect((await listOf(browser, list.id)).lines[0]?.size?.price.amountMinor).toBe(19_900);
      const stored = await testApp.prisma.purchaseListItem.findUniqueOrThrow({
        where: { id: lineId },
      });
      expect(Object.keys(stored).sort()).toEqual(
        ['createdAt', 'id', 'listId', 'quantity', 'updatedAt', 'variantId'].sort(),
      );

      current = purchaseListSchema.parse(
        await ok(await browser.delete(`/me/purchase-lists/${list.id}/items/${lineId}`)),
      );
      expect(current.lines).toEqual([]);
      await expectProblem(
        await browser.delete(`/me/purchase-lists/${list.id}/items/${lineId}`),
        404,
        'NOT_FOUND',
      );
    });

    it('takes only a size a cart would take, in a quantity it is sold in', async () => {
      const item = await sellable(50, { minQuantity: 10, quantityStep: 5 });
      const onQuotation = await sellable(5, { saleMode: 'quote_only' });
      const withdrawn = await sellable(5);
      await unpublish(withdrawn);
      const { browser } = await account();
      const list = await makeList(browser);
      const add = (sku: string, quantity: number): Promise<Response> =>
        browser.post(`/me/purchase-lists/${list.id}/items`, { sku, quantity });

      for (const sku of ['NO-SUCH-CODE-1', withdrawn.sku]) {
        const problem = await expectProblem(await add(sku, 1), 422, 'VALIDATION_FAILED');
        expect(problem.errors).toEqual([
          { path: 'sku', code: 'NOT_FOUND', message: 'There is no such size in the store.' },
        ]);
      }
      const quote = await expectProblem(await add(onQuotation.sku, 1), 422, 'VALIDATION_FAILED');
      expect(quote.errors?.[0]).toMatchObject({ path: 'sku', code: 'QUOTE_ONLY' });

      const below = await expectProblem(await add(item.sku, 5), 422, 'VALIDATION_FAILED');
      expect(below.errors).toEqual([
        {
          path: 'quantity',
          code: 'BELOW_MINIMUM',
          message: 'This size is sold from 10 packs, in steps of 5.',
        },
      ]);
      const offStep = await expectProblem(await add(item.sku, 12), 422, 'VALIDATION_FAILED');
      expect(offStep.errors?.[0]).toMatchObject({ path: 'quantity', code: 'OFF_STEP' });
      // A request that names a price is still only a code and a quantity.
      const added = purchaseListSchema.parse(
        await ok(
          await browser.post(`/me/purchase-lists/${list.id}/items`, {
            sku: item.sku,
            quantity: 10,
            unitPriceMinor: 1,
            price: { amountMinor: 1, currency: 'INR' },
          }),
        ),
      );
      expect(added.lines[0]?.size?.price.amountMinor).toBe(item.priceMinor);

      const lineId = added.lines[0]?.id ?? '';
      const wrong = await expectProblem(
        await browser.patch(`/me/purchase-lists/${list.id}/items/${lineId}`, { quantity: 11 }),
        422,
        'VALIDATION_FAILED',
      );
      expect(wrong.errors?.[0]).toMatchObject({ path: 'quantity', code: 'OFF_STEP' });
      // Stock is not looked at when a line is put on a list: more than the store has is kept.
      const large = await addLine(browser, list.id, item.sku, 90);
      expect(large.lines[0]).toMatchObject({ quantity: 100, state: 'not_enough_stock' });
    });

    it('says of each line whether it could be ordered now, and never a number of packs', async () => {
      const fine = await sellable(20);
      const short = await sellable(20);
      const empty = await sellable(20);
      const ruled = await sellable(20);
      const quoted = await sellable(20);
      const gone = await sellable(20);
      const { browser } = await account();
      const list = await makeList(browser);
      for (const item of [fine, short, empty, ruled, quoted, gone]) {
        await addLine(browser, list.id, item.sku, 4);
      }

      await countStock(admin, short.record.id, 3);
      await countStock(admin, empty.record.id, 0);
      await changeSize(admin, ruled.product, { minQuantity: 5, quantityStep: 5 });
      await changeSize(admin, quoted.product, { saleMode: 'quote_only' });
      await unpublish(gone);

      const response = await browser.get(`/me/purchase-lists/${list.id}`);
      const text = await response.text();
      const read = purchaseListSchema.parse(JSON.parse(text));
      expect(read.lines.map((line) => [line.sku, line.state])).toEqual([
        [fine.sku, 'can_buy'],
        [short.sku, 'not_enough_stock'],
        [empty.sku, 'out_of_stock'],
        [ruled.sku, 'quantity_not_sold'],
        [quoted.sku, 'quote_only'],
        [gone.sku, 'no_longer_sold'],
      ]);
      expect(read.lines.map((line) => line.message)).toEqual([
        'Can be ordered now.',
        'The store does not have this many packs at present.',
        'This size is out of stock.',
        'This size is sold from 5 packs, in steps of 5.',
        'This size is sold on quotation only and cannot be put in a cart.',
        'This size is no longer sold in the store.',
      ]);
      expect(read.canAddToCart).toBe(true);
      // A size that is no longer sold shows its code and nothing else.
      expect(read.lines[5]).toMatchObject({ product: null, size: null });
      expect(text).not.toContain(gone.product.slug);
      expect(text).not.toContain(gone.product.title);
      // No stock figure and no total anywhere in the answer.
      expect(text).not.toMatch(/onHand|reserved|available|"total"|lineTotal|subtotal/);
      // The quantity of a line that is no longer sold can still be changed or the line removed.
      const lineId = read.lines[5]?.id ?? '';
      await ok(
        await browser.patch(`/me/purchase-lists/${list.id}/items/${lineId}`, { quantity: 7 }),
      );
      await ok(await browser.delete(`/me/purchase-lists/${list.id}/items/${lineId}`));
    });

    it('limits the lists of an account and the lines of a list', async () => {
      const item = await sellable(5);
      const extra = await sellable(5);
      const { browser, userId } = await account();
      await testApp.prisma.purchaseList.createMany({
        data: Array.from({ length: PURCHASE_LIST_MAX_LISTS - 1 }, (_, index) => ({
          userId,
          name: `Filler ${String(index)}`,
        })),
      });
      // Two requests for the last place: one list is made.
      const answers = await Promise.all([
        browser.post('/me/purchase-lists', { name: 'Last place A' }),
        browser.post('/me/purchase-lists', { name: 'Last place B' }),
      ]);
      expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409]);
      const refused = answers.find((answer) => answer.status === 409);
      const problem = await expectProblem(refused as Response, 409, 'CONFLICT');
      expect(problem.detail).toBe(
        'An account keeps at most 20 purchase lists. Delete one to make another.',
      );
      expect(await testApp.prisma.purchaseList.count({ where: { userId } })).toBe(
        PURCHASE_LIST_MAX_LISTS,
      );

      // A list filled to its limit with rows of its own: the sizes exist.
      const full = await testApp.prisma.purchaseList.findFirstOrThrow({
        where: { userId, name: 'Filler 0' },
      });
      const filler = await fillers(PURCHASE_LIST_MAX_LINES - 1);
      await testApp.prisma.purchaseListItem.createMany({
        data: filler.variantIds.map((variantId) => ({ listId: full.id, variantId, quantity: 1 })),
      });
      await addLine(browser, full.id, item.sku, 1);
      const over = await expectProblem(
        await browser.post(`/me/purchase-lists/${full.id}/items`, { sku: extra.sku, quantity: 1 }),
        409,
        'CONFLICT',
      );
      expect(over.detail).toBe(
        'A purchase list holds at most 50 different sizes. Remove one to add another.',
      );
      // A size the list already has is not a new line.
      await addLine(browser, full.id, item.sku, 1);
      await filler.remove();
    });

    it('is private: another account reaches no list and no line', async () => {
      const item = await sellable(5);
      const owner = await account();
      const stranger = await account();
      const list = await addLine(owner.browser, (await makeList(owner.browser)).id, item.sku, 1);
      const lineId = list.lines[0]?.id ?? '';
      const own = await makeList(stranger.browser);
      const path = `/me/purchase-lists/${list.id}`;

      const attempts: Promise<Response>[] = [
        stranger.browser.get(path),
        stranger.browser.patch(path, { name: 'Taken over' }),
        stranger.browser.delete(path),
        stranger.browser.post(`${path}/items`, { sku: item.sku, quantity: 1 }),
        stranger.browser.patch(`${path}/items/${lineId}`, { quantity: 2 }),
        stranger.browser.delete(`${path}/items/${lineId}`),
        stranger.browser.post(`${path}/add-to-cart`),
        // The owner's line through the stranger's own list.
        stranger.browser.patch(`/me/purchase-lists/${own.id}/items/${lineId}`, { quantity: 2 }),
        stranger.browser.delete(`/me/purchase-lists/${own.id}/items/${lineId}`),
        stranger.browser.get(`/me/purchase-lists/${NO_ID}`),
      ];
      for (const attempt of attempts) {
        await expectProblem(await attempt, 404, 'NOT_FOUND');
      }
      const lists = await ok<{ items: unknown[] }>(
        await stranger.browser.get('/me/purchase-lists'),
      );
      expect(lists.items).toHaveLength(1);
      expect(await listOf(owner.browser, list.id)).toMatchObject({
        name: list.name,
        lines: [{ id: lineId, quantity: 1 }],
      });
      expect((await cartOf(stranger.browser)).lines).toEqual([]);

      const visitor = new TestBrowser(testApp.url);
      await expectProblem(await visitor.get('/me/purchase-lists'), 401, 'UNAUTHENTICATED');
      await expectProblem(await visitor.post(`${path}/add-to-cart`), 401, 'UNAUTHENTICATED');
    });
  });

  describe('putting lines back into the cart', () => {
    const additions = async (response: Response): Promise<CartAdditions> =>
      cartAdditionsSchema.parse(await ok(response));

    it('puts a list into the cart line by line, says what happened to each, and orders nothing', async () => {
      const fine = await sellable(20);
      const short = await sellable(20);
      const empty = await sellable(20);
      const ruled = await sellable(20);
      const quoted = await sellable(20);
      const gone = await sellable(20);
      const { browser, userId } = await account();
      const list = await makeList(browser);
      for (const item of [fine, short, empty, ruled, quoted, gone]) {
        await addLine(browser, list.id, item.sku, 4);
      }
      await countStock(admin, short.record.id, 3);
      await countStock(admin, empty.record.id, 0);
      await changeSize(admin, ruled.product, { minQuantity: 5, quantityStep: 5 });
      await changeSize(admin, quoted.product, { saleMode: 'quote_only' });
      await unpublish(gone);

      const before = await footprint(userId);
      const report = await additions(
        await browser.post(`/me/purchase-lists/${list.id}/add-to-cart`),
      );
      expect(await footprint(userId)).toEqual(before);

      expect(report.lines.map((line) => [line.sku, line.added, line.reason])).toEqual([
        [fine.sku, true, null],
        [short.sku, false, 'NOT_ENOUGH_STOCK'],
        [empty.sku, false, 'NOT_ENOUGH_STOCK'],
        [ruled.sku, false, 'QUANTITY_NOT_SOLD'],
        [quoted.sku, false, 'CANNOT_BE_ORDERED'],
        [gone.sku, false, 'NO_LONGER_SOLD'],
      ]);
      expect(report.lines.map((line) => line.message)).toEqual([
        CART_ADDITION_ADDED_TEXT,
        'The store does not have this many packs at present. Try a smaller quantity.',
        'This size is out of stock.',
        'This size is sold from 5 packs, in steps of 5.',
        'This size is sold on quotation only and cannot be put in a cart.',
        'This size is no longer sold in the store.',
      ]);
      expect(report).toMatchObject({ added: 1, notAdded: 5, cartLines: 1 });
      expect(report.lines[0]).toMatchObject({
        title: fine.product.title,
        variantName: 'Pack of 2',
        quantity: 4,
        cartQuantity: 4,
        demo: false,
      });
      // A size that is no longer sold is named by its code alone.
      expect(report.lines[5]).toMatchObject({ title: null, variantName: null, cartQuantity: null });

      // The cart holds the one line, at the cart's own price, and nothing was held for it.
      const cart = await cartOf(browser);
      expect(cart.lines.map((line) => [line.sku, line.quantity])).toEqual([[fine.sku, 4]]);
      expect(cart.lines[0]?.unitPrice?.amountMinor).toBe(fine.priceMinor);
      expect(cart.openOrder).toBeNull();
      const stock = await testApp.prisma.inventory.findUniqueOrThrow({
        where: { id: fine.record.id },
        select: { onHand: true, reserved: true },
      });
      expect(stock).toEqual({ onHand: 20, reserved: 0 });

      // Pressed again, it adds again, as "add to cart" does.
      const again = await additions(
        await browser.post(`/me/purchase-lists/${list.id}/add-to-cart`),
      );
      expect(again.lines[0]).toMatchObject({ added: true, cartQuantity: 8 });
      expect(await footprint(userId)).toEqual(before);

      // An empty list adds nothing and says so with an empty answer.
      const emptyList = await makeList(browser);
      expect(
        await additions(await browser.post(`/me/purchase-lists/${emptyList.id}/add-to-cart`)),
      ).toEqual({ lines: [], added: 0, notAdded: 0, cartLines: 1 });
    });

    it('orders again from the order’s own lines, at today’s price, and charges nothing', async () => {
      const kept = await sellable(30);
      const dearer = await sellable(30);
      const withdrawn = await sellable(30);
      const { browser, userId } = await account();
      await addAddress(browser, area.pincode);
      await addToCart(browser, kept.sku, 2);
      await addToCart(browser, dearer.sku, 3);
      await addToCart(browser, withdrawn.sku, 1);
      const order = await placeOrder(browser);
      // The order is closed, so that its hold is given back and the cart is the buyer's again.
      await ok(await browser.post(`/me/orders/${order.id}/cancel`));
      for (const line of (await cartOf(browser)).lines) {
        await ok(await browser.delete(`/cart/items/${line.id}`));
      }

      // Since the order: one price went up, one product was renamed, one was withdrawn.
      await changeSize(admin, dearer.product, { priceMinor: 25_000 });
      await unpublish(withdrawn);

      const before = await footprint(userId);
      const ordersBefore = await testApp.prisma.order.findMany({
        where: { buyerId: userId },
        select: { id: true, status: true, totalMinor: true },
      });
      const report = await additions(await browser.post(`/me/orders/${order.id}/reorder`));
      expect(await footprint(userId)).toEqual(before);
      expect(
        await testApp.prisma.order.findMany({
          where: { buyerId: userId },
          select: { id: true, status: true, totalMinor: true },
        }),
      ).toEqual(ordersBefore);

      expect(
        report.lines.map((line) => [line.sku, line.quantity, line.added, line.reason]),
      ).toEqual([
        [kept.sku, 2, true, null],
        [dearer.sku, 3, true, null],
        [withdrawn.sku, 1, false, 'NO_LONGER_SOLD'],
      ]);
      // The line that could not be added is named as the order named it.
      expect(report.lines[2]).toMatchObject({
        title: withdrawn.product.title,
        message: 'This size is no longer sold in the store.',
        cartQuantity: null,
      });
      expect(report).toMatchObject({ added: 2, notAdded: 1, cartLines: 2 });

      // The cart charges today's price, not the order's.
      const cart = await cartOf(browser);
      const priceOf = (sku: string) =>
        cart.lines.find((line) => line.sku === sku)?.unitPrice?.amountMinor;
      expect(priceOf(kept.sku)).toBe(kept.priceMinor);
      expect(priceOf(dearer.sku)).toBe(25_000);
      expect(cart.openOrder).toBeNull();
      for (const item of [kept, dearer]) {
        const stock = await testApp.prisma.inventory.findUniqueOrThrow({
          where: { id: item.record.id },
          select: { reserved: true },
        });
        expect(stock.reserved).toBe(0);
      }
    });

    it('reports a quantity the size is no longer sold in and a size the store has too few of', async () => {
      const ruled = await sellable(30);
      const short = await sellable(30);
      const { browser, userId } = await account();
      await addAddress(browser, area.pincode);
      await addToCart(browser, ruled.sku, 3);
      await addToCart(browser, short.sku, 6);
      const order = await placeOrder(browser);
      await ok(await browser.post(`/me/orders/${order.id}/cancel`));
      for (const line of (await cartOf(browser)).lines) {
        await ok(await browser.delete(`/cart/items/${line.id}`));
      }
      await changeSize(admin, ruled.product, { minQuantity: 10, quantityStep: 10 });
      await countStock(admin, short.record.id, 2);

      const before = await footprint(userId);
      const report = await additions(await browser.post(`/me/orders/${order.id}/reorder`));
      expect(await footprint(userId)).toEqual(before);
      expect(report.lines.map((line) => [line.sku, line.added, line.reason, line.message])).toEqual(
        [
          [
            ruled.sku,
            false,
            'QUANTITY_NOT_SOLD',
            'This size is sold from 10 packs, in steps of 10.',
          ],
          [
            short.sku,
            false,
            'NOT_ENOUGH_STOCK',
            'The store does not have this many packs at present. Try a smaller quantity.',
          ],
        ],
      );
      expect(report).toMatchObject({ added: 0, notAdded: 2, cartLines: 0 });
      // No message says how many packs there are.
      expect(JSON.stringify(report)).not.toMatch(/\b2 packs\b|only \d/);
      expect((await cartOf(browser)).lines).toEqual([]);
    });

    it('does not order again from another account’s order, or without signing in', async () => {
      const item = await sellable(10);
      const owner = await account();
      await addAddress(owner.browser, area.pincode);
      await addToCart(owner.browser, item.sku, 1);
      const order = await placeOrder(owner.browser);
      const stranger = await account();

      await expectProblem(
        await stranger.browser.post(`/me/orders/${order.id}/reorder`),
        404,
        'NOT_FOUND',
      );
      await expectProblem(
        await stranger.browser.post(`/me/orders/${NO_ID}/reorder`),
        404,
        'NOT_FOUND',
      );
      expect((await cartOf(stranger.browser)).lines).toEqual([]);
      const visitor = new TestBrowser(testApp.url);
      await expectProblem(
        await visitor.post(`/me/orders/${order.id}/reorder`),
        401,
        'UNAUTHENTICATED',
      );

      // The order is still waiting for payment: ordering again leaves it exactly as it is.
      const report = await additions(await owner.browser.post(`/me/orders/${order.id}/reorder`));
      expect(report.lines).toHaveLength(1);
      const row = await testApp.prisma.order.findUniqueOrThrow({
        where: { id: order.id },
        select: { status: true },
      });
      expect(row.status).toBe('pending_payment');
      expect(await testApp.prisma.order.count({ where: { buyerId: owner.userId } })).toBe(1);
      // An order cannot be deleted, so the test closes the one it placed.
      await ok(await owner.browser.post(`/me/orders/${order.id}/cancel`));
    });
  });
});
