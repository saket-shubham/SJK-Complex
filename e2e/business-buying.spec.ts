import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  addAddress,
  applyForBusiness,
  createSignedInAccount,
  uniqueBusinessName,
} from './accounts.js';
import { createBusinessBuyer, otherBrowser, reviewBusiness, setBusinessPrice } from './quotes.js';
import { DEMO } from './settings.js';
import {
  addressAt,
  addToCart,
  cancelOrder,
  closeShop,
  openShop,
  payFor,
  read,
  type Shop,
} from './shop.js';
import {
  expectNoAccessibilityViolations,
  horizontalOverflow,
  openPage,
  screenshot,
  unfoundedClaimsIn,
  watchForProblems,
} from './support.js';

// Phase 9 gate, the second half: buying for a business and buying for oneself work side by
// side. A member of a verified business sees the prices the store keeps for businesses and is
// charged them; everybody else sees and pays the price for every buyer, and is never sent the
// other one. What is charged is worked out by the server (apps/api/test/business-pricing.int-spec.ts).

// Long tests over several pages and browsers. They run one after another.
test.describe.configure({ mode: 'default' });

/** A refused form is answered with 409 or 422, which the browser notes on its console. */
const expected = (problems: string[]): string[] =>
  problems.filter(
    (problem) => !problem.includes('status of 422') && !problem.includes('status of 409'),
  );

async function expectPageIsSound(
  page: Page,
  options: { stockStated?: boolean } = {},
): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await expectNoAccessibilityViolations(page);
  expect(unfoundedClaimsIn(await page.getByRole('main').innerText(), options)).toEqual([]);
}

const lineOf = (page: Page, shop: Shop): Locator =>
  page.locator(`[data-testid="cart-line"][data-sku="${shop.product.sku}"]`);

/** Puts packs of the shop's size into the cart with the product page's own form. */
async function addFromProductPage(page: Page, shop: Shop, packs: number): Promise<void> {
  await openPage(page, `/p/${shop.product.slug}`);
  const add = page.getByTestId('add-to-cart');
  await add.getByLabel('Packs').fill(String(packs));
  await add.getByRole('button', { name: /^Add to cart/ }).click();
  await expect(page).toHaveURL(/\/cart\?notice=added$/);
}

/** Accepts the terms at checkout and places the order. Answers with the order's id. */
async function placeFromCheckout(page: Page): Promise<string> {
  await openPage(page, '/checkout');
  await page.getByRole('checkbox', { name: /I have read the terms of sale/ }).check();
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page).toHaveURL(/\/checkout\/order\/[0-9a-f-]{36}\?notice=placed$/);
  return new URL(page.url()).pathname.split('/').at(-1) ?? '';
}

/** What the API tells the reader of this page about business prices of the shop's product. */
const businessPricesOf = (page: Page, shop: Shop) =>
  read<{ audience: string; business: unknown; sizes: unknown[] }>(
    page.request,
    `/catalogue/products/${shop.product.slug}/business-prices`,
  );

test.describe('buying for a business and buying for oneself', () => {
  test('the same goods at the same time: each buyer sees, orders and pays at their own price', async ({
    page,
    browser,
  }) => {
    test.setTimeout(240_000);
    const problems = watchForProblems(page);
    const shop = await openShop({ stock: 40 });
    const person = await otherBrowser(browser);
    const personProblems = watchForProblems(person.page);
    const placed: { page: Page; id: string }[] = [];

    try {
      // ₹210 for everybody; ₹175 for a verified business, from two packs.
      await setBusinessPrice(shop, 17_500);
      const { business } = await createBusinessBuyer(page);

      // --- The product page.
      await openPage(page, `/p/${shop.product.slug}`);
      const prices = page.getByTestId('business-prices');
      await expect(prices).toContainText(`For ${business.name}, a verified business.`);
      await expect(prices).toContainText('These are demo prices');
      await expect(prices.getByRole('row').filter({ hasText: '2 packs or more' })).toContainText(
        '₹175',
      );
      await expect(page.getByTestId('chosen-price')).toContainText('₹210');
      await expectPageIsSound(page, { stockStated: true });
      await screenshot(page, 'product-business-price');

      await openPage(person.page, `/p/${shop.product.slug}`);
      await expect(person.page.getByTestId('chosen-price')).toContainText('₹210');
      await expect(person.page.getByTestId('business-prices')).toHaveCount(0);
      // Not in the page's data either.
      const html = await person.page.content();
      expect(html).not.toContain('₹175');
      expect(html).not.toContain('17500');
      expect(await businessPricesOf(person.page, shop)).toEqual({
        audience: 'all',
        business: null,
        sizes: [],
      });

      // --- The cart. One pack is charged at the price for every buyer, four are not.
      await addFromProductPage(page, shop, 1);
      const main = page.getByRole('main');
      await expect(page.getByTestId('buying-for')).toContainText(`Buying for ${business.name}`);
      await expect(lineOf(page, shop).getByTestId('line-price')).toContainText('₹210');
      await expect(lineOf(page, shop)).not.toContainText('Business price');
      await lineOf(page, shop).getByLabel('Packs').fill('4');
      await lineOf(page, shop)
        .getByRole('button', { name: /^Update/ })
        .click();
      await expect(lineOf(page, shop).getByTestId('line-price')).toHaveText(
        '₹175 per piece, demo price',
      );
      await expect(lineOf(page, shop)).toContainText('Business price');
      await expect(page.getByTestId('cart-subtotal')).toHaveText('₹700');
      await expectPageIsSound(page);
      await screenshot(page, 'cart-business-price');

      await addFromProductPage(person.page, shop, 4);
      const theirMain = person.page.getByRole('main');
      await expect(lineOf(person.page, shop).getByTestId('line-price')).toContainText('₹210');
      await expect(person.page.getByTestId('cart-subtotal')).toHaveText('₹840');
      await expect(person.page.getByTestId('buying-for')).toHaveCount(0);
      await expect(theirMain).not.toContainText('Business price');

      // --- The checkout and the order.
      await addAddress(page.request, addressAt(shop.pincode));
      await addAddress(person.page.request, addressAt(shop.pincode));
      await openPage(page, '/checkout');
      await expect(page.getByTestId('buying-for')).toContainText(business.name);
      await expect(page.getByTestId('order-lines')).toContainText('Business price');
      await expect(page.getByTestId('order-total')).toHaveText('₹760');
      await expectPageIsSound(page);
      await screenshot(page, 'checkout-business-price');
      const businessOrder = await placeFromCheckout(page);
      placed.push({ page, id: businessOrder });
      await expect(page.getByTestId('amount-to-pay')).toHaveText('₹760');
      await expect(main).toContainText(business.name);

      await openPage(person.page, '/checkout');
      await expect(person.page.getByTestId('buying-for')).toHaveCount(0);
      await expect(person.page.getByTestId('order-total')).toHaveText('₹900');
      const personalOrder = await placeFromCheckout(person.page);
      placed.push({ page: person.page, id: personalOrder });

      // --- Each pays for their own through the simulator.
      await payFor(page.request, businessOrder);
      await payFor(person.page.request, personalOrder);
      await openPage(page, `/account/orders/${businessOrder}`);
      await expect(page.getByTestId('payment-facts')).toContainText('₹760');
      await expect(main).toContainText('Placed for');
      await expect(main).toContainText(business.name);
      await openPage(person.page, `/account/orders/${personalOrder}`);
      await expect(person.page.getByTestId('payment-facts')).toContainText('₹900');
      await expect(theirMain).not.toContainText('Placed for');
      await expect(theirMain).not.toContainText('Made from quotation');

      // Staff see for whom each was placed.
      const staff = await otherBrowser(browser, DEMO.orders);
      try {
        const staffMain = staff.page.getByRole('main');
        await openPage(staff.page, `/admin/orders/${businessOrder}`);
        await expect(staffMain).toContainText('Placed for the business');
        await expect(staffMain).toContainText(business.name);
        await openPage(staff.page, `/admin/orders/${personalOrder}`);
        await expect(staffMain).not.toContainText('Placed for the business');
      } finally {
        await staff.close();
      }
    } finally {
      for (const order of placed) await cancelOrder(order.page.request, order.id);
      await closeShop(shop);
      await person.close();
    }
    expect(expected(problems)).toEqual([]);
    expect(expected(personProblems)).toEqual([]);
  });

  test('a business that waits or is suspended pays the price for every buyer, also when that changes at checkout', async ({
    page,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    const shop = await openShop();
    let orderId: string | undefined;
    try {
      await setBusinessPrice(shop, 17_500);
      await createSignedInAccount(page, 'Kavita Rao');
      const name = uniqueBusinessName();
      const id = await applyForBusiness(page.request, name);

      // Waiting for review: no business price anywhere.
      await openPage(page, `/p/${shop.product.slug}`);
      await expect(page.getByTestId('business-prices')).toHaveCount(0);
      expect((await businessPricesOf(page, shop)).sizes).toEqual([]);
      await addToCart(page.request, shop.product.sku, 4);
      await openPage(page, '/cart');
      await expect(page.getByTestId('cart-subtotal')).toHaveText('₹840');
      await expect(page.getByTestId('buying-for')).toHaveCount(0);

      // Verified: the same cart is priced again.
      await reviewBusiness(id, 'approve');
      await page.reload();
      await expect(page.getByTestId('cart-subtotal')).toHaveText('₹700');
      await expect(page.getByTestId('buying-for')).toContainText(name);
      await expect(lineOf(page, shop)).toContainText('The price of this line has changed');
      await page.locator('html[data-hydrated="true"]').waitFor();
      await page.getByRole('button', { name: 'I have seen the new prices' }).click();
      await expect(page).toHaveURL(/notice=prices-seen$/);

      // Suspended while the checkout is open: nothing is ordered at the old price.
      await addAddress(page.request, addressAt(shop.pincode));
      await openPage(page, '/checkout');
      await expect(page.getByTestId('order-total')).toHaveText('₹760');
      const terms = page.getByRole('checkbox', { name: /I have read the terms of sale/ });
      await terms.check();
      await reviewBusiness(id, 'suspend');
      await page.getByRole('button', { name: 'Place order' }).click();
      await expect(page.getByRole('alert')).toBeVisible();
      await expect(page.getByTestId('order-total')).toHaveText('₹900');
      await expect(page.getByTestId('buying-for')).toHaveCount(0);
      await expect(terms).not.toBeChecked();
      await expect(page.getByRole('main')).toContainText('one pack was ₹175 and is ₹210 now');
      expect((await read<{ total: number }>(page.request, '/me/orders')).total).toBe(0);
      await expectPageIsSound(page);
      await screenshot(page, 'checkout-business-suspended');

      // Agreed to again, it is an ordinary order.
      orderId = await placeFromCheckout(page);
      await expect(page.getByTestId('amount-to-pay')).toHaveText('₹900');
      await expect(page.getByRole('main')).not.toContainText(name);
    } finally {
      if (orderId !== undefined) await cancelOrder(page.request, orderId);
      await closeShop(shop);
    }
    expect(expected(problems)).toEqual([]);
  });
});

test.describe('the business page', () => {
  test('says what the store does and does not offer, and leads a visitor on', async ({ page }) => {
    const problems = watchForProblems(page);
    // From the store's own footer, as a visitor finds it.
    await openPage(page, '/');
    await page
      .getByRole('contentinfo')
      .getByRole('link', { name: 'Business purchasing', exact: true })
      .click();
    await expect(page).toHaveURL(/\/business$/);
    const main = page.getByRole('main');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Business purchasing');
    await expect(main.getByRole('heading', { level: 2 })).toHaveText([
      'How a business is verified',
      'What a verified business gets',
      'How a quotation works',
      'What the store does not offer',
    ]);
    await expect(main).toContainText('No credit and no payment on account.');
    await expectPageIsSound(page);
    await screenshot(page, 'business-landing');

    // Every link answers: a page of its own, or the sign-in that leads there.
    const hrefs = await main
      .getByRole('link')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));
    expect([...new Set(hrefs)]).toEqual(
      expect.arrayContaining([
        '/bulk-quote',
        '/business/apply',
        '/login',
        '/register',
        '/account/quotes',
      ]),
    );
    for (const href of new Set(hrefs)) {
      expect((await page.request.get(href)).status(), href).toBe(200);
    }

    await main.getByRole('link', { name: 'Request a bulk quote' }).click();
    await expect(page).toHaveURL(/\/bulk-quote$/);
    await expect(main).toContainText('Sign in to ask for a quotation');
    await expect(main.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
      'href',
      '/login?next=%2Fbulk-quote',
    );
    expect(problems).toEqual([]);
  });

  test('leads a signed-in buyer to the request form and to their quotations', async ({ page }) => {
    const problems = watchForProblems(page);
    await createSignedInAccount(page);
    await openPage(page, '/business');
    const main = page.getByRole('main');
    await main.getByRole('link', { name: 'your account' }).click();
    await expect(page).toHaveURL(/\/account\/quotes$/);
    await expect(main.getByRole('heading', { name: 'No requests yet' })).toBeVisible();
    await expectPageIsSound(page);
    await main.getByRole('link', { name: 'Request a bulk quote' }).click();
    await expect(page).toHaveURL(/\/bulk-quote$/);
    await expect(page.getByRole('button', { name: 'Send the request' })).toBeVisible();
    await expectPageIsSound(page);
    expect(problems).toEqual([]);
  });
});
