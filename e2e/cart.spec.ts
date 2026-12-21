import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import {
  addAddress,
  createAccount,
  createSignedInAccount,
  PASSWORD,
  signIn,
  siteOrigin,
} from './accounts.js';
import {
  addressAt,
  addToCart,
  cancelOrder,
  closeShop,
  countStock,
  openShop,
  PAYMENT_WINDOW_SECONDS,
  placeOrder,
  read,
  send,
  setPrice,
  unlistedPincode,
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

// Phase 7 gate, as a buyer meets it: a cart that anybody can fill, a checkout that asks who
// is buying and where it goes, and an order that is placed waiting for payment. Every amount
// on these pages is the server's. What several buyers at once can and cannot do, and what
// the database refuses, is shown against the database itself (apps/api/test/cart.int-spec.ts
// and checkout.int-spec.ts).
//
// Each test opens a shop of its own (e2e/shop.ts): a product, its stock, a PIN code and a
// delivery method that no other test reads, taken out of use again when the test ends.

// Long tests over several pages, with pictures and the accessibility rules. They run one
// after another, as the catalogue's and the stock's do, in place of several at once.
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
  // No stock figure, no delivery time, no "free delivery", nothing about payment security.
  expect(unfoundedClaimsIn(await page.getByRole('main').innerText(), options)).toEqual([]);
}

/** The notice at the top of a page, about what was just done. */
const notice = (page: Page): Locator => page.getByRole('main').getByRole('status').first();

const lineOf = (page: Page, sku: string): Locator =>
  page.locator(`[data-testid="cart-line"][data-sku="${sku}"]`);

/** Sets a line's quantity with its own form. */
async function setQuantity(page: Page, sku: string, packs: string): Promise<void> {
  const line = lineOf(page, sku);
  await line.getByLabel('Packs').fill(packs);
  await line.getByRole('button', { name: /^Update/ }).click();
}

/**
 * Words that would say an order has been paid for. No page may say so of an order the store
 * was not paid for; payments.spec.ts looks at the ones that were.
 */
const SAYS_PAID =
  /payment (was |is |has been )?(successful|received|confirmed|complete)|thank you for your payment|\bpaid\b(?! for)/i;

/** A browser of somebody else's, signed in to an account of their own. */
async function anotherBuyer(browser: Browser): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ baseURL: siteOrigin() });
  const page = await context.newPage();
  await createSignedInAccount(page, 'Bela Other');
  return { page, close: () => context.close() };
}

test.describe('a cart', () => {
  test('is filled by a visitor, comes with them through sign-in, and becomes an order', async ({
    page,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    // Sold in twos, and cheaper from six packs.
    const shop = await openShop({
      stock: 12,
      minQuantity: 2,
      quantityStep: 2,
      tier: { minQuantity: 6, priceMinor: 19_000 },
    });
    const account = await createAccount();

    try {
      // Nothing in the cart yet, and the header shows no number.
      await openPage(page, '/cart');
      await expect(page.getByRole('heading', { name: 'Your cart is empty' })).toBeVisible();
      await expect(page.getByTestId('cart-count')).toHaveCount(0);

      // The product page offers the size from its smallest order.
      await openPage(page, `/p/${shop.product.slug}`);
      const add = page.getByTestId('add-to-cart');
      await expect(add.getByLabel('Packs')).toHaveValue('2');
      await expect(add).toContainText('This size is sold from 2 packs, in steps of 2.');

      // A quantity the size is not sold in is refused by the server, beside the box.
      await add.getByLabel('Packs').fill('3');
      await add.getByRole('button', { name: /^Add to cart/ }).click();
      await expect(add.getByLabel('Packs')).toHaveAttribute('aria-invalid', 'true');
      await expect(add.getByRole('alert')).toContainText(
        'This size is sold from 2 packs, in steps of 2.',
      );
      await expect(page).toHaveURL(new RegExp(`/p/${shop.product.slug}$`));

      await add.getByLabel('Packs').fill('2');
      await add.getByRole('button', { name: /^Add to cart/ }).click();
      await expect(page).toHaveURL(/\/cart\?notice=added$/);
      await expect(notice(page)).toContainText('Added to your cart.');
      const line = lineOf(page, shop.product.sku);
      await expect(line).toContainText(shop.product.title);
      await expect(line).toContainText('Demo product');
      await expect(line.getByTestId('line-price')).toHaveText('₹210 per piece, demo price');
      await expect(line.getByTestId('line-total')).toHaveText('₹420');
      await expect(page.getByTestId('cart-subtotal')).toHaveText('₹420');
      await expect(page.getByTestId('cart-count')).toHaveText('1');

      // Six packs earn the lower price, and the server works the amounts out again.
      await setQuantity(page, shop.product.sku, '6');
      await expect(notice(page)).toContainText('The quantity has been changed.');
      await expect(line.getByTestId('line-price')).toHaveText('₹190 per piece, demo price');
      await expect(line).toContainText('The price for this quantity.');
      await expect(line.getByTestId('line-total')).toHaveText('₹1,140');
      await expect(page.getByTestId('cart-subtotal')).toHaveText('₹1,140');

      // More than the store has is refused in words, and the line stays as it was.
      await setQuantity(page, shop.product.sku, '14');
      await expect(line.getByRole('alert')).toContainText(
        'The store does not have this many packs at present.',
      );
      await expect(page.getByTestId('cart-subtotal')).toHaveText('₹1,140');
      expect(await page.getByRole('main').innerText()).not.toMatch(/\b12 packs?\b/);

      // What delivering the cart would cost: nothing for a place that is not on the list.
      const nowhere = unlistedPincode();
      await openPage(page, `/cart?pin=${nowhere}`);
      await expect(page.getByTestId('cart-delivery-answer')).toContainText(
        `We do not deliver to ${nowhere} yet`,
      );
      await page.getByRole('textbox', { name: 'PIN code' }).fill(shop.pincode);
      await page.getByRole('button', { name: 'Check' }).click();
      await expect(page).toHaveURL(new RegExp(`pin=${shop.pincode}`));
      const answer = page.getByTestId('cart-delivery-answer');
      await expect(answer).toContainText(`We deliver to ${shop.pincode}`);
      await expect(answer).toContainText(shop.method.name);
      await expect(answer).toContainText('₹60 for an order of this value.');
      await expect(answer).toContainText('The store states no delivery time');
      await expectPageIsSound(page);
      await screenshot(page, 'cart-with-a-line');

      // The checkout asks who is buying. The cart comes along.
      await page.getByRole('link', { name: 'Go to checkout' }).click();
      await expect(page).toHaveURL(/\/login\?next=%2Fcheckout$/);
      await page.getByLabel('Email address').fill(account.email);
      await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page).toHaveURL(/\/checkout$/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Checkout');
      await expect(page.getByTestId('order-lines')).toContainText(shop.product.sku);
      await expect(page.getByTestId('order-lines')).toContainText(
        '6 packs at ₹190 per piece, demo price',
      );

      // No address yet: the page says so, and sends the buyer to add one and back.
      const main = page.getByRole('main');
      await expect(main).toContainText('You have no saved address yet.');
      await expect(page.getByRole('button', { name: 'Place order' })).toHaveCount(0);
      await main.getByRole('link', { name: 'Add an address' }).click();
      await expect(page).toHaveURL(/\/account\/addresses\/new\?next=%2Fcheckout$/);
      await page.getByLabel('Mobile number').fill('9876543210');
      await page.getByLabel('Building and street').fill('14 Mill Road');
      await page.getByLabel('City or town').fill('Cartpur');
      await page.getByRole('textbox', { name: 'PIN code' }).fill(shop.pincode);
      await page.getByLabel('State or union territory').selectOption('KA');
      await page.getByRole('button', { name: 'Save address' }).click();
      await expect(page).toHaveURL(/\/checkout$/);

      // One address and one method: there is nothing to choose, and every amount is stated.
      await expect(page.getByRole('radio', { name: new RegExp(shop.method.name) })).toBeChecked();
      await expect(page.getByTestId('subtotal')).toHaveText('₹1,140');
      await expect(page.getByTestId('delivery-charge')).toHaveText('₹60');
      await expect(page.getByTestId('order-total')).toHaveText('₹1,200');
      await expect(main).toContainText('Tax is not worked out or shown');
      await expect(main).toContainText('No payment is taken');
      await expect(page.getByTestId('checkout-issues')).toHaveCount(0);
      await expectPageIsSound(page);
      await screenshot(page, 'checkout-ready');

      // The terms are accepted by ticking, not by default.
      const terms = page.getByRole('checkbox', { name: /I have read the terms of sale/ });
      await expect(terms).not.toBeChecked();
      await page.getByRole('button', { name: 'Place order' }).click();
      await expect(main).toContainText('Tick the box to accept the terms');
      await expect(page).toHaveURL(/\/checkout$/);

      await terms.check();
      await page.getByRole('button', { name: 'Place order' }).click();
      await expect(page).toHaveURL(/\/checkout\/order\/[0-9a-f-]{36}\?notice=placed$/);
      const orderPath = new URL(page.url()).pathname;
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        /^Order SO-[0-9A-Z]{5}-[0-9A-Z]{5}$/,
      );
      await expect(notice(page)).toContainText('Your order has been placed.');
      await expect(page.getByTestId('order-status')).toHaveText('Waiting for payment');
      await expect(main).toContainText('No payment has been taken');
      await expect(page.getByTestId('order-lines')).toContainText(
        '6 packs at ₹190 per piece, demo price',
      );
      await expect(page.getByTestId('order-total')).toHaveText('₹1,200');
      await expect(main).toContainText(`Cartpur, Karnataka ${shop.pincode}`);
      await expect(main).toContainText(shop.method.name);
      expect(await main.innerText()).not.toMatch(SAYS_PAID);
      await expectPageIsSound(page);
      await screenshot(page, 'order-waiting');

      // Nothing the browser sends can make the order look paid: the page shows what the
      // server says about it.
      await openPage(page, `${orderPath}?notice=paid&status=paid&payment=success`);
      await expect(page.getByTestId('order-status')).toHaveText('Waiting for payment');
      expect(await page.getByRole('main').innerText()).not.toMatch(SAYS_PAID);

      // The buyer cancels. The cart is kept, and can be checked out again.
      await page.getByRole('button', { name: 'Cancel order' }).click();
      await expect(page).toHaveURL(/notice=cancelled$/);
      await expect(notice(page)).toContainText('The order has been cancelled.');
      await expect(page.getByTestId('order-status')).toHaveText('Cancelled');
      await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);
      await expectPageIsSound(page);
      await screenshot(page, 'order-cancelled');

      await page.getByRole('main').getByRole('link', { name: 'Go to the cart' }).click();
      await expect(page).toHaveURL(/\/cart$/);
      await expect(lineOf(page, shop.product.sku).getByLabel('Packs')).toHaveValue('6');
      await expect(page.getByRole('link', { name: 'Go to checkout' })).toBeVisible();
    } finally {
      await closeShop(shop);
    }
    expect(expected(problems)).toEqual([]);
  });

  test('carried before signing in is offered to an account that was signed in another way', async ({
    page,
  }) => {
    const shop = await openShop();
    const account = await createAccount();

    try {
      // A visitor's cart, then a sign-in that did not go through the sign-in page.
      await addToCart(page.request, shop.product.sku, 3);
      await signIn(page, account.email);

      await openPage(page, '/cart');
      const main = page.getByRole('main');
      await expect(main).toContainText('You chose some items before you signed in');
      await expect(page.getByRole('heading', { name: 'Your cart is empty' })).toBeVisible();

      await main.getByRole('button', { name: 'Add them to my cart' }).click();
      await expect(page).toHaveURL(/\/cart\?notice=merged$/);
      await expect(lineOf(page, shop.product.sku).getByLabel('Packs')).toHaveValue('3');
      await expect(main).not.toContainText('You chose some items before you signed in');
      await expect(page.getByTestId('cart-count')).toHaveText('1');

      // A line is taken out with its own button, and the cart says that it is empty.
      await lineOf(page, shop.product.sku)
        .getByRole('button', { name: /^Remove/ })
        .click();
      await expect(page).toHaveURL(/\/cart\?notice=removed$/);
      await expect(page.getByRole('heading', { name: 'Your cart is empty' })).toBeVisible();
      await expect(page.getByTestId('cart-count')).toHaveCount(0);
    } finally {
      await closeShop(shop);
    }
  });

  test('belongs to one browser or one account: nobody else can read or change it', async ({
    page,
    browser,
  }) => {
    const shop = await openShop();
    const other = await anotherBuyer(browser);

    try {
      await createSignedInAccount(page);
      await addToCart(page.request, shop.product.sku, 2);
      const mine = await read<{ lines: { id: string; sku: string }[] }>(page.request, '/cart');
      const lineId = mine.lines[0]?.id ?? '';
      expect(lineId).not.toBe('');

      // Another account sees a cart of its own, and my line is "not found" to it.
      const theirs = await read<{ lines: unknown[] }>(other.page.request, '/cart');
      expect(theirs.lines).toEqual([]);
      const changed = await send(other.page.request, 'PATCH', `/cart/items/${lineId}`, {
        quantity: 9,
      });
      expect(changed.status()).toBe(404);
      const removed = await send(other.page.request, 'DELETE', `/cart/items/${lineId}`);
      expect(removed.status()).toBe(404);

      // So is a visitor who is not signed in at all.
      const visitor = await browser.newContext({ baseURL: siteOrigin() });
      try {
        const guest = await send(visitor.request, 'PATCH', `/cart/items/${lineId}`, {
          quantity: 9,
        });
        expect(guest.status()).toBe(404);
      } finally {
        await visitor.close();
      }

      const still = await read<{ lines: { quantity: number }[] }>(page.request, '/cart');
      expect(still.lines.map((line) => line.quantity)).toEqual([2]);
    } finally {
      await other.close();
      await closeShop(shop);
    }
  });
});

test.describe('the checkout', () => {
  async function buyerWithCart(page: Page, shop: Shop, packs: number): Promise<void> {
    await createSignedInAccount(page);
    await addAddress(page.request, addressAt(shop.pincode));
    await addToCart(page.request, shop.product.sku, packs);
  }

  const terms = (page: Page): Locator =>
    page.getByRole('checkbox', { name: /I have read the terms of sale/ });
  const placeButton = (page: Page): Locator => page.getByRole('button', { name: 'Place order' });

  test('explains a price that changed and asks the buyer to agree again', async ({ page }) => {
    test.slow();
    const problems = watchForProblems(page);
    const shop = await openShop({ stock: 5 });
    let orderId: string | undefined;

    try {
      await buyerWithCart(page, shop, 2);
      await openPage(page, '/checkout');
      await expect(page.getByTestId('order-total')).toHaveText('₹480');

      // The price goes up while the page is open. The buyer agrees to what they see...
      await setPrice(shop, 23_000);
      await terms(page).check();
      await placeButton(page).click();

      // ...and nothing is ordered. The page shows the order as it now is, says what
      // changed, and the box is empty again: agreeing to the new total is a new act.
      const refusal = page.getByRole('alert').filter({ hasText: 'Nothing was ordered' });
      await expect(refusal).toContainText('Something about this order changed');
      await expect(page).toHaveURL(/\/checkout$/);
      await expect(terms(page)).not.toBeChecked();
      const main = page.getByRole('main');
      await expect(main).toContainText('A price has changed since you were last shown it');
      await expect(main).toContainText('one pack was ₹210 and is ₹230 now');
      await expect(page.getByTestId('order-lines')).toContainText(
        '2 packs at ₹230 per piece, demo price',
      );
      await expect(page.getByTestId('order-total')).toHaveText('₹520');
      await expectPageIsSound(page);
      await screenshot(page, 'checkout-price-changed');

      await terms(page).check();
      await placeButton(page).click();
      await expect(page).toHaveURL(/\/checkout\/order\/[0-9a-f-]{36}\?notice=placed$/);
      orderId = new URL(page.url()).pathname.split('/').at(-1);
      await expect(page.getByTestId('order-total')).toHaveText('₹520');

      // The order keeps what it was placed with: a later price does not reach it.
      await setPrice(shop, 25_000);
      await page.reload();
      await expect(page.getByTestId('order-lines')).toContainText(
        '2 packs at ₹230 per piece, demo price',
      );
      await expect(page.getByTestId('order-total')).toHaveText('₹520');
    } finally {
      if (orderId !== undefined) await cancelOrder(page.request, orderId);
      await closeShop(shop);
    }
    expect(expected(problems)).toEqual([]);
  });

  test('explains stock that ran short, in the cart and at the moment of placing', async ({
    page,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    const shop = await openShop({ stock: 5 });

    try {
      await buyerWithCart(page, shop, 3);
      await openPage(page, '/checkout');
      await expect(placeButton(page)).toBeVisible();

      // The store counts its stock and finds less, while the page is open.
      await countStock(shop, 2);
      await terms(page).check();
      await placeButton(page).click();

      // Nothing is ordered, and the page says what stands in the way.
      const refused = page.getByTestId('place-refused');
      await expect(refused).toContainText('The order was not placed');
      await expect(refused).toContainText('Nothing was ordered');
      await expect(page.getByTestId('checkout-issues')).toContainText(
        'A line of your cart cannot be ordered as it stands.',
      );
      await expect(placeButton(page)).toHaveCount(0);
      // No sum is shown as the order's total while a line of it cannot be ordered.
      await expect(page.getByTestId('total-withheld')).toContainText('No total is shown yet');
      await expect(page.getByTestId('totals')).toHaveCount(0);
      await expectPageIsSound(page);
      await screenshot(page, 'checkout-stock-changed');

      // The cart names the line and the reason, without a number of packs in stock.
      await page
        .getByTestId('checkout-issues')
        .getByRole('link', { name: 'Go to the cart' })
        .click();
      await expect(page).toHaveURL(/\/cart$/);
      const line = lineOf(page, shop.product.sku);
      await expect(line).toContainText('This line cannot be ordered as it stands');
      await expect(line).toContainText('The store does not have this many packs at present.');
      await expect(page.getByRole('link', { name: 'Go to checkout' })).toHaveCount(0);
      await expect(page.getByRole('main')).toContainText(
        'Put right the lines marked above to go on to checkout.',
      );
      // The figure in the summary says that it leaves the line out.
      await expect(page.getByRole('main')).toContainText('Goods that can be ordered');
      await expect(page.getByRole('main')).toContainText(
        'A line that cannot be ordered as it stands is not counted.',
      );
      expect(await page.getByRole('main').innerText()).not.toMatch(/\b2 packs?\b/);
      await expectPageIsSound(page);
      await screenshot(page, 'cart-line-short-of-stock');

      // A quantity the store has puts it right.
      await setQuantity(page, shop.product.sku, '2');
      await expect(page.getByRole('link', { name: 'Go to checkout' })).toBeVisible();

      // With none left, the line says "out of stock", which a cart may say of its own line.
      await countStock(shop, 0);
      await page.reload();
      await expect(lineOf(page, shop.product.sku)).toContainText('This size is out of stock.');
      await expectPageIsSound(page, { stockStated: true });
    } finally {
      await closeShop(shop);
    }
    expect(expected(problems)).toEqual([]);
  });

  test('does not take an order to a place the store does not deliver to', async ({ page }) => {
    test.slow();
    const problems = watchForProblems(page);
    const shop = await openShop();
    const far = unlistedPincode();

    try {
      await createSignedInAccount(page);
      // The buyer's usual address is somewhere the store does not deliver.
      const farId = await addAddress(page.request, {
        ...addressAt(far, 'Far site'),
        isDefaultShipping: true,
      });
      await addAddress(page.request, addressAt(shop.pincode, 'Near site'));
      await addToCart(page.request, shop.product.sku, 1);

      await openPage(page, '/checkout');
      const main = page.getByRole('main');
      await expect(page.getByTestId('checkout-issues')).toContainText(
        `The store does not deliver to PIN code ${far}. Choose another address.`,
      );
      await expect(main).toContainText('so there is no method to choose');
      await expect(page.getByTestId('delivery-charge')).toHaveText('Not known yet');
      await expect(page.getByTestId('order-total')).toHaveText('Not known yet');
      await expect(placeButton(page)).toHaveCount(0);
      await expectPageIsSound(page);
      await screenshot(page, 'checkout-not-delivered-to');

      // Choosing the other address is kept with the cart, and the order can be placed.
      await page.getByRole('radio', { name: /Near site/ }).check();
      await page.getByRole('button', { name: 'Update' }).click();
      await expect(page).toHaveURL(/\/checkout\?notice=updated$/);
      await expect(page.getByRole('radio', { name: /Near site/ })).toBeChecked();
      await expect(page.getByTestId('checkout-issues')).toHaveCount(0);
      await expect(page.getByTestId('order-total')).toHaveText('₹270');
      await expect(placeButton(page)).toBeVisible();

      // The bill may go to another of the buyer's addresses.
      await page.getByLabel('Send the bill to').selectOption(farId);
      await page.getByRole('button', { name: 'Update' }).click();
      await expect(main).toContainText('Billed to');
      await expect(main.getByText(new RegExp(`Karnataka ${far}`)).last()).toBeVisible();
      await expect(placeButton(page)).toBeVisible();

      // The choices are still there on coming back.
      await openPage(page, '/checkout');
      await expect(page.getByRole('radio', { name: /Near site/ })).toBeChecked();
    } finally {
      await closeShop(shop);
    }
    expect(expected(problems)).toEqual([]);
  });

  test('places one order when the same form is sent twice', async ({ page }) => {
    const shop = await openShop();
    let orderId: string | undefined;

    try {
      await buyerWithCart(page, shop, 1);
      await openPage(page, '/checkout');
      const form = page.locator('form').filter({ has: placeButton(page) });
      const fields = {
        _csrf: await form.locator('input[name="_csrf"]').inputValue(),
        _intent: 'place',
        terms: 'on',
        pricingHash: await form.locator('input[name="pricingHash"]').inputValue(),
        attempt: await form.locator('input[name="attempt"]').inputValue(),
      };
      const post = (form: Record<string, string>) =>
        page.request.post('/checkout', {
          maxRedirects: 0,
          headers: { Origin: siteOrigin() },
          form,
        });

      // The form as the page made it, sent twice: one order, and both are sent to it.
      const [first, second] = await Promise.all([post(fields), post(fields)]);
      expect([first.status(), second.status()]).toEqual([302, 302]);
      expect(first.headers().location).toMatch(/^\/checkout\/order\/[0-9a-f-]{36}\?notice=placed$/);
      expect(second.headers().location).toBe(first.headers().location);
      orderId = first.headers().location?.split('/').at(-1)?.split('?')[0];

      // A new attempt while that order waits is refused, and says why.
      const again = await post({ ...fields, attempt: `${fields.attempt.slice(0, -4)}0000` });
      expect(again.status()).toBe(409);
      expect(await again.text()).toContain('is waiting for payment');

      // A form with an amount in it changes nothing: the order has the server's total.
      await openPage(page, `/checkout/order/${orderId ?? ''}`);
      await expect(page.getByTestId('order-total')).toHaveText('₹270');
    } finally {
      if (orderId !== undefined) await cancelOrder(page.request, orderId);
      await closeShop(shop);
    }
  });

  test('ignores an amount sent by the browser and refuses a hash it did not make', async ({
    page,
  }) => {
    const shop = await openShop();

    try {
      await buyerWithCart(page, shop, 1);
      await openPage(page, '/checkout');
      const form = page.locator('form').filter({ has: placeButton(page) });
      const csrf = await form.locator('input[name="_csrf"]').inputValue();
      const attempt = await form.locator('input[name="attempt"]').inputValue();

      // A hash of the buyer's own making, with a total to match: no order.
      const forged = await page.request.post('/checkout', {
        maxRedirects: 0,
        headers: { Origin: siteOrigin() },
        form: {
          _csrf: csrf,
          _intent: 'place',
          terms: 'on',
          pricingHash: 'f'.repeat(64),
          attempt,
          total: '1',
          totalMinor: '100',
          unitPrice: '1',
        },
      });
      expect(forged.status()).toBe(409);
      expect(await forged.text()).toContain('Nothing was ordered');

      const checkout = await read<{ openOrder: unknown }>(page.request, '/checkout');
      expect(checkout.openOrder).toBeNull();
    } finally {
      await closeShop(shop);
    }
  });
});

test.describe('an order waiting for payment', () => {
  test('holds its goods, stops a second order, and lapses when its time is up', async ({
    page,
  }) => {
    // The order waits a minute and a half in these tests (playwright.config.ts).
    test.setTimeout((PAYMENT_WINDOW_SECONDS + 150) * 1000);
    const problems = watchForProblems(page);
    // Two packs, and the order takes both.
    const shop = await openShop({ stock: 2 });
    const availability = page.getByTestId('chosen-availability');

    try {
      await createSignedInAccount(page);
      await addAddress(page.request, addressAt(shop.pincode));
      await addToCart(page.request, shop.product.sku, 2);
      await openPage(page, `/p/${shop.product.slug}`);
      await expect(availability).toContainText('In stock.');

      const order = await placeOrder(page.request);

      // The goods are set aside: nobody else can order them while the order waits.
      await openPage(page, `/p/${shop.product.slug}`);
      await expect(availability).toContainText('Out of stock.');
      await expect(page.getByTestId('add-to-cart')).toContainText(
        'This size is out of stock, so it cannot be added to a cart.',
      );
      await expect(page.getByTestId('add-to-cart').getByRole('button')).toHaveCount(0);

      // The cart and the checkout say that an order is waiting, and offer no second one.
      await openPage(page, '/cart');
      const main = page.getByRole('main');
      await expect(main).toContainText(`Order ${order.orderNumber} is waiting for payment`);
      await expect(main).toContainText('It has not been paid for yet.');
      // The line is the order's own: it is not marked as short of stock.
      await expect(lineOf(page, shop.product.sku)).not.toContainText('cannot be ordered');
      await expect(page.getByRole('link', { name: 'Go to checkout' })).toHaveCount(0);
      await expectPageIsSound(page);
      await screenshot(page, 'cart-order-waiting');

      await openPage(page, '/checkout');
      await expect(main).toContainText(`Order ${order.orderNumber} is waiting for payment`);
      await expect(main).toContainText('An order of yours is already waiting for payment.');
      await expect(page.getByRole('button', { name: 'Place order' })).toHaveCount(0);
      await expectPageIsSound(page);
      await screenshot(page, 'checkout-order-waiting');

      // Its time runs out. Nothing in the browser does that: the server says so.
      await openPage(page, `/checkout/order/${order.id}`);
      await expect(page.getByTestId('order-status')).toHaveText('Waiting for payment');
      await expect
        .poll(
          async () => {
            await page.reload();
            return page.getByTestId('order-status').innerText();
          },
          {
            message: 'the order lapses',
            timeout: (PAYMENT_WINDOW_SECONDS + 60) * 1000,
            intervals: [5_000],
          },
        )
        .toMatch(/lapsed/i);
      await expect(main).toContainText('This order lapsed: it was not paid for in time');
      await expect(main).toContainText('Nothing was charged');
      await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);
      expect(await main.innerText()).not.toMatch(SAYS_PAID);
      await page.locator('html[data-hydrated="true"]').waitFor();
      await expectPageIsSound(page);
      await screenshot(page, 'order-lapsed');

      // The goods are back, and the cart that was kept can be checked out again.
      await openPage(page, `/p/${shop.product.slug}`);
      await expect(availability).toContainText('In stock.');
      await openPage(page, '/checkout');
      await expect(page.getByRole('button', { name: 'Place order' })).toBeVisible();
      await expect(main).not.toContainText('is waiting for payment');
    } finally {
      await closeShop(shop);
    }
    expect(expected(problems)).toEqual([]);
  });

  test('is shown to its buyer only', async ({ page, browser, request }) => {
    const shop = await openShop();
    const other = await anotherBuyer(browser);
    let orderId: string | undefined;

    try {
      await createSignedInAccount(page);
      await addAddress(page.request, addressAt(shop.pincode));
      await addToCart(page.request, shop.product.sku, 1);
      const order = await placeOrder(page.request);
      orderId = order.id;
      const path = `/checkout/order/${order.id}`;

      // Its buyer sees it.
      expect((await openPage(page, path))?.status()).toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        `Order ${order.orderNumber}`,
      );

      // To another account it does not exist: the same answer as for an id nobody has.
      const theirs = await other.page.goto(path);
      expect(theirs?.status()).toBe(404);
      await expect(other.page.getByRole('main')).not.toContainText(order.orderNumber);
      expect((await other.page.request.get(`/api/v1/me/orders/${order.id}`)).status()).toBe(404);
      const cancelled = await send(other.page.request, 'POST', `/me/orders/${order.id}/cancel`);
      expect(cancelled.status()).toBe(404);
      const unknown = await other.page.goto('/checkout/order/0193e7a0-0000-7000-8000-0000000000aa');
      expect(unknown?.status()).toBe(404);
      expect((await other.page.goto('/checkout/order/not-an-id'))?.status()).toBe(404);

      // A visitor who is not signed in is sent to sign in, and learns nothing.
      const asked = await request.get(path, { maxRedirects: 0 });
      expect(asked.status()).toBe(302);
      expect(asked.headers().location).toBe(`/login?next=${encodeURIComponent(path)}`);

      // It is still waiting: nobody else cancelled it.
      await page.reload();
      await expect(page.getByTestId('order-status')).toHaveText('Waiting for payment');
    } finally {
      if (orderId !== undefined) await cancelOrder(page.request, orderId);
      await other.close();
      await closeShop(shop);
    }
  });
});
