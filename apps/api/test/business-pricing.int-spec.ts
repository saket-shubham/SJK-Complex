import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  businessPricesSchema,
  cartSchema,
  productDetailSchema,
  type AdminCategory,
  type AdminWarehouse,
} from '@app/contracts';
import { hideTestCategories, makeCategory, ok } from './setup/catalogue.js';
import {
  addAddress,
  addToCart,
  cartOf,
  checkoutOf,
  makeArea,
  makeSellable,
  placeOrder,
  retireCheckoutFixtures,
  sendOrder,
  type DeliveryArea,
  type Sellable,
} from './setup/checkout.js';
import { TestBrowser, expectProblem, signedIn } from './setup/client.js';
import { staffOrderOf } from './setup/payments.js';
import { approvedBusiness, makeBusinessPrice, reviewBusiness } from './setup/quotes.js';
import { makeWarehouse, retireTestWarehouses } from './setup/stock.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

// Prices kept for verified businesses, in the cart, at checkout and on the product page.
//
// What these tests are about: only an active member of an approved business is ever sent
// such a price or charged it; everybody else's cart, checkout and order are what they were
// before these prices existed; who the buyer is, is worked out by the server on every read,
// so that a business that is suspended loses its prices at once and the buyer is told; and
// an order placed at a business price says for which business.

const inr = (amountMinor: number) => ({ amountMinor, currency: 'INR' });
const BUSINESS_PRICE = 15_000;

describe('prices for verified businesses', () => {
  let testApp: TestApp;
  let admin: TestBrowser;
  let sales: TestBrowser;
  let category: AdminCategory;
  let warehouse: AdminWarehouse;
  let area: DeliveryArea;
  let item: Sellable;

  const pricesOf = async (browser: TestBrowser, slug = item.product.slug) =>
    businessPricesSchema.parse(
      await ok(await browser.get(`/catalogue/products/${slug}/business-prices`)),
    );
  const cancelOrder = async (browser: TestBrowser, orderId: string): Promise<void> => {
    expect((await browser.post(`/me/orders/${orderId}/cancel`)).status, 'cancel').toBe(200);
  };

  beforeAll(async () => {
    testApp = await createTestApp();
    ({ browser: admin } = await signedIn(testApp, { roles: ['admin'] }));
    ({ browser: sales } = await signedIn(testApp, { roles: ['staff_sales'] }));
    category = await makeCategory(admin);
    warehouse = await makeWarehouse(admin);
    area = await makeArea(admin, 4_900);
    // One size at its ordinary price, with a price for businesses from two packs.
    item = await makeSellable(admin, category.id, warehouse.id, 200);
    expect(item.priceMinor).toBeGreaterThan(BUSINESS_PRICE);
    await makeBusinessPrice(admin, item.variantId, BUSINESS_PRICE, 2);
  });

  afterAll(async () => {
    await retireCheckoutFixtures(testApp);
    await retireTestWarehouses(testApp);
    await hideTestCategories(testApp);
    await testApp.close();
  });

  describe('for everybody else', () => {
    it('leaves a visitor’s and a customer’s cart at the ordinary price', async () => {
      const visitor = new TestBrowser(testApp.url);
      const { browser: customer } = await signedIn(testApp);

      for (const browser of [visitor, customer]) {
        const cart = await addToCart(browser, item.sku, 3);
        expect(cart.buyingAs).toEqual({ audience: 'all', business: null });
        expect(cart.lines).toHaveLength(1);
        expect(cart.lines[0]).toMatchObject({
          quantity: 3,
          unitPrice: inr(item.priceMinor),
          lineTotal: inr(item.priceMinor * 3),
          businessPrice: false,
          quantityPrice: false,
          priceWas: null,
        });
        expect(await pricesOf(browser)).toEqual({ audience: 'all', business: null, sizes: [] });
      }
      // Nothing public carries the price: not the product, not the cart of a visitor.
      const product = await (await visitor.get(`/products/${item.product.slug}`)).text();
      expect(productDetailSchema.parse(JSON.parse(product)).variants[0]?.priceTiers).toEqual([]);
      expect(product).not.toContain(String(BUSINESS_PRICE));
      expect(JSON.stringify(await cartOf(visitor))).not.toContain(String(BUSINESS_PRICE));
    });

    it('gives a business that is still waiting for review nothing', async () => {
      const { browser } = await signedIn(testApp);
      const applied = await browser.post('/business-applications', {
        legalName: 'Still Waiting Traders LLP',
        tradeName: null,
        businessType: 'llp',
        contactPhone: '9876543210',
      });
      expect(applied.status).toBe(201);

      const cart = await addToCart(browser, item.sku, 4);
      expect(cart.buyingAs.audience).toBe('all');
      expect(cart.lines[0]).toMatchObject({
        unitPrice: inr(item.priceMinor),
        businessPrice: false,
      });
      expect((await pricesOf(browser)).sizes).toEqual([]);
    });

    it('answers 404 for a product the public may not see', async () => {
      const { browser } = await approvedBusiness(testApp, sales, 'Curious Traders LLP');
      await expectProblem(
        await browser.get('/catalogue/products/no-such-product-here/business-prices'),
        404,
        'NOT_FOUND',
      );
      const response = await browser.get(
        `/catalogue/products/${item.product.slug}/business-prices`,
      );
      expect(response.headers.get('cache-control')).toBe('no-store');
    });
  });

  describe('for a member of a verified business', () => {
    it('prices the cart at the business price from the quantity it starts at', async () => {
      const { browser, business } = await approvedBusiness(testApp, sales, 'Tier Buyers LLP');
      const standing = {
        audience: 'business',
        business: { id: business.id, name: 'Tier Buyers LLP' },
      };

      expect(await pricesOf(browser)).toEqual({
        ...standing,
        sizes: [
          {
            sku: item.sku,
            priceTiers: [{ minQuantity: 2, maxQuantity: null, price: inr(BUSINESS_PRICE) }],
          },
        ],
      });

      // One pack is below the quantity the price starts at.
      const one = await addToCart(browser, item.sku, 1);
      expect(one.buyingAs).toEqual(standing);
      expect(one.lines[0]).toMatchObject({ unitPrice: inr(item.priceMinor), businessPrice: false });

      const [line] = one.lines;
      const five = cartSchema.parse(
        await ok(await browser.patch(`/cart/items/${line?.id ?? ''}`, { quantity: 5 })),
      );
      expect(five.lines[0]).toMatchObject({
        quantity: 5,
        unitPrice: inr(BUSINESS_PRICE),
        lineTotal: inr(BUSINESS_PRICE * 5),
        businessPrice: true,
      });
    });

    it('places an order at the business price, for the business', async () => {
      const { browser, business } = await approvedBusiness(testApp, sales, 'Order Buyers LLP');
      await addAddress(browser, area.pincode);
      await addToCart(browser, item.sku, 4);

      const checkout = await checkoutOf(browser);
      expect(checkout.buyingAs).toEqual({
        audience: 'business',
        business: { id: business.id, name: 'Order Buyers LLP' },
      });
      expect(checkout.lines[0]).toMatchObject({
        unitPrice: inr(BUSINESS_PRICE),
        businessPrice: true,
      });

      const order = await placeOrder(browser);
      expect(order.lines[0]).toMatchObject({
        quantity: 4,
        unitPrice: inr(BUSINESS_PRICE),
        lineTotal: inr(BUSINESS_PRICE * 4),
      });
      expect(order.totals.subtotal).toEqual(inr(BUSINESS_PRICE * 4));
      expect(order).toMatchObject({
        business: { id: business.id, name: 'Order Buyers LLP' },
        quote: null,
        poReference: null,
      });
      expect((await staffOrderOf(admin, order.id)).business).toEqual({
        id: business.id,
        name: 'Order Buyers LLP',
      });
      const stored = await testApp.prisma.order.findUniqueOrThrow({
        where: { id: order.id },
        select: { businessId: true, quoteId: true },
      });
      expect(stored).toEqual({ businessId: business.id, quoteId: null });
      await cancelOrder(browser, order.id);
    });

    it('records no business on the order of a customer', async () => {
      const { browser } = await signedIn(testApp);
      await addAddress(browser, area.pincode);
      await addToCart(browser, item.sku, 4);
      const checkout = await checkoutOf(browser);
      expect(checkout.buyingAs).toEqual({ audience: 'all', business: null });

      const order = await placeOrder(browser);
      expect(order.lines[0]?.unitPrice).toEqual(inr(item.priceMinor));
      expect(order).toMatchObject({ business: null, quote: null, poReference: null });
      await cancelOrder(browser, order.id);
    });
  });

  describe('when the business is suspended', () => {
    it('takes the prices away at once, tells the buyer, and refuses the order as it was shown', async () => {
      const { browser, business } = await approvedBusiness(testApp, sales, 'Suspended Buyers LLP');
      await addAddress(browser, area.pincode);
      await addToCart(browser, item.sku, 4);
      const before = await checkoutOf(browser);
      expect(before.issues).toEqual([]);
      expect(before.lines[0]?.unitPrice).toEqual(inr(BUSINESS_PRICE));

      await reviewBusiness(sales, business.id, 'suspend', 'Payment dispute');

      // The cart is priced for everybody, and says what the price was.
      const cart = await cartOf(browser);
      expect(cart.buyingAs).toEqual({ audience: 'all', business: null });
      expect(cart.lines[0]).toMatchObject({
        unitPrice: inr(item.priceMinor),
        businessPrice: false,
        priceWas: inr(BUSINESS_PRICE),
      });
      expect(await pricesOf(browser)).toEqual({ audience: 'all', business: null, sizes: [] });

      // The checkout the buyer was shown is no longer the order that would be placed.
      const after = await checkoutOf(browser);
      expect(after.buyingAs.audience).toBe('all');
      expect(after.pricingHash).not.toBe(before.pricingHash);
      await expectProblem(await sendOrder(browser, before.pricingHash), 409, 'CHECKOUT_CHANGED');
      expect(await testApp.prisma.order.count({ where: { businessId: business.id } })).toBe(0);

      // Having seen the prices, the buyer may order at the price for everybody.
      const seen = cartSchema.parse(await ok(await browser.post('/cart/prices-seen')));
      expect(seen.lines[0]?.priceWas).toBeNull();
      const order = await placeOrder(browser);
      expect(order.lines[0]?.unitPrice).toEqual(inr(item.priceMinor));
      expect(order.business).toBeNull();
      await cancelOrder(browser, order.id);

      // Verified again, the prices are back, and the hash says for whom the order is.
      await reviewBusiness(sales, business.id, 'reinstate', 'Dispute settled');
      await addToCart(browser, item.sku, 4);
      const again = await checkoutOf(browser);
      expect(again.buyingAs.audience).toBe('business');
      expect(again.lines[0]?.unitPrice).toEqual(inr(BUSINESS_PRICE));
      expect(again.pricingHash).not.toBe(after.pricingHash);
    });

    it('changes the checkout’s hash with the buyer’s standing even when no price does', async () => {
      // A size with no price for businesses: the amounts are the same for everybody.
      const plain = await makeSellable(admin, category.id, warehouse.id, 20);
      const { browser, business } = await approvedBusiness(testApp, sales, 'Same Price Buyers LLP');
      await addAddress(browser, area.pincode);
      await addToCart(browser, plain.sku, 2);
      const asBusiness = await checkoutOf(browser);
      expect(asBusiness.lines[0]).toMatchObject({
        unitPrice: inr(plain.priceMinor),
        businessPrice: false,
      });

      await reviewBusiness(sales, business.id, 'suspend', 'Payment dispute');
      const asCustomer = await checkoutOf(browser);

      expect(asCustomer.lines[0]?.unitPrice).toEqual(inr(plain.priceMinor));
      expect(asCustomer.lines[0]?.priceWas).toBeNull();
      expect(asCustomer.pricingHash).not.toBeNull();
      expect(asCustomer.pricingHash).not.toBe(asBusiness.pricingHash);
      // An order would have said "for the business": the earlier hash no longer places one.
      await expectProblem(
        await sendOrder(browser, asBusiness.pricingHash),
        409,
        'CHECKOUT_CHANGED',
      );
    });
  });
});
