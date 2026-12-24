import { randomUUID } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  addAddress,
  apiSend,
  applyForBusiness,
  asAccount,
  createAccount,
  createSignedInAccount,
  PASSWORD,
  uniqueBusinessName,
  type TestAccount,
} from './accounts.js';
import {
  cartOf,
  makeList,
  postForm,
  sampleSizes,
  saveProduct,
  wishlistOf,
  type PurchaseListAnswer,
} from './saved.js';
import { DEMO, DEMO_PASSWORD } from './settings.js';
import {
  addressAt,
  addToCart,
  cancelOrder,
  closeShop,
  countStock,
  openShop,
  payFor,
  placeOrder,
  read,
  sent,
  setPrice,
  type Shop,
} from './shop.js';
import {
  expectNoAccessibilityViolations,
  horizontalOverflow,
  isPhone,
  openPage,
  PRODUCT,
  screenshot,
  unfoundedClaimsIn,
  watchForProblems,
} from './support.js';

// Phase 11 gate, "saved state correct" and "reorder never auto-charges": the wish list,
// purchase lists and ordering again, as a buyer meets them. Each test works on an account of
// its own. What several requests at once can and cannot do, and the limit of a hundred saved
// products, is shown against the database (apps/api/test/saved.int-spec.ts).

// Long tests over several pages: one after another, as the cart's are.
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

const main = (page: Page): Locator => page.getByRole('main');
const notice = (page: Page): Locator => main(page).getByRole('status').first();
const keep = (page: Page): Locator => page.getByTestId('keep-for-later');
const itemOf = (page: Page, slug: string): Locator =>
  page.locator(`[data-testid="wishlist-item"][data-slug="${slug}"]`);
const listLineOf = (page: Page, sku: string): Locator =>
  page.locator(`[data-testid="list-line"][data-sku="${sku}"]`);
const cartLineOf = (page: Page, sku: string): Locator =>
  page.locator(`[data-testid="cart-line"][data-sku="${sku}"]`);
const additionOf = (page: Page, sku: string): Locator =>
  page.getByTestId('cart-additions').locator(`[data-sku="${sku}"]`);

test.describe('wish list', () => {
  test('saving asks a visitor to sign in and comes back; no link and no GET saves anything', async ({
    page,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    const shop = await openShop();
    const account = await createAccount();
    const path = `/p/${shop.product.slug}`;
    try {
      await openPage(page, path);
      await expect(keep(page).getByRole('button')).toHaveCount(0);
      await keep(page).getByRole('link', { name: 'Sign in to save this product' }).click();
      await expect(page).toHaveURL(`/login?next=${encodeURIComponent(path)}`);
      await page.getByLabel('Email address').fill(account.email);
      await page.getByLabel('Password', { exact: true }).fill(account.password);
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));

      // Coming back saved nothing, and neither does an address that says it did.
      const save = keep(page).getByRole('button', { name: 'Save to wish list' });
      await expect(save).toBeVisible();
      await openPage(page, `${path}?kept=saved`);
      await expect(save).toBeVisible();
      await expect(keep(page)).not.toContainText('Saved to your wish list');
      await page.request.get(`${path}?_intent=wishlist-save&sku=${shop.product.sku}`);
      expect((await wishlistOf(page.request)).items).toEqual([]);

      // The button does.
      await openPage(page, path);
      await save.click();
      await expect(page).toHaveURL(new RegExp(`${path}\\?kept=saved#keep$`));
      await expect(keep(page).getByRole('status')).toContainText('Saved to your wish list.');
      expect((await wishlistOf(page.request)).items).toHaveLength(1);

      // A later visit still says so, and offers to remove it and not to save it again.
      await openPage(page, path);
      await expect(keep(page)).toContainText('This product is on your wish list.');
      await expect(save).toHaveCount(0);

      await openPage(page, '/account/wishlist');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Wishlist');
      const item = itemOf(page, shop.product.slug);
      await expect(item).toContainText(shop.product.title);
      await expect(item).toContainText('₹210');
      await expect(item).toContainText('demo price');
      await expect(main(page)).toContainText('1 of at most 100 products');
      await expectPageIsSound(page);
      await screenshot(page, 'wishlist-one');

      // Removed from the product's page.
      await openPage(page, path);
      await keep(page).getByRole('button', { name: 'Remove from wish list' }).click();
      await expect(keep(page).getByRole('status')).toContainText('Removed from your wish list.');
      await expect(save).toBeVisible();
      expect((await wishlistOf(page.request)).items).toEqual([]);

      // And, saved once more, from the list, which is then empty.
      await save.click();
      await expect(keep(page).getByRole('status')).toContainText('Saved to your wish list.');
      await keep(page).getByRole('link', { name: 'See your wish list' }).click();
      await item.getByRole('button', { name: /^Remove/ }).click();
      await expect(notice(page)).toContainText('Removed from your wish list.');
      await expect(page.getByRole('heading', { name: 'Nothing saved yet' })).toBeVisible();
      expect(problems).toEqual([]);
    } finally {
      await closeShop(shop);
    }
  });

  test('keeps the size that was chosen, and moves it to the cart at the price it has now', async ({
    page,
  }) => {
    const problems = watchForProblems(page);
    await createSignedInAccount(page);

    // A sample product in two packs: the larger one is saved, then the smaller in its place.
    await openPage(page, `/p/${PRODUCT.slug}?variant=DEMO-FF-5001-P200`);
    await keep(page).getByRole('button', { name: 'Save to wish list' }).click();
    await expect(keep(page)).toContainText('with size DEMO-FF-5001-P200');
    await expect(page).toHaveURL(/variant=DEMO-FF-5001-P200&kept=saved/);
    await openPage(page, '/account/wishlist');
    const item = itemOf(page, PRODUCT.slug);
    // The size is named after its pack, and is said once.
    await expect(item).toContainText('Pack of 200, code DEMO-FF-5001-P200');
    await expect(item).not.toContainText('Pack of 200, Pack of 200');
    await expect(item).toContainText('₹880');

    await openPage(page, `/p/${PRODUCT.slug}`);
    await keep(page).getByRole('button', { name: 'Save this size instead' }).click();
    await expect(keep(page)).toContainText(`with size ${PRODUCT.sku}.`);
    expect((await wishlistOf(page.request)).items).toEqual([
      expect.objectContaining({ savedSku: PRODUCT.sku }),
    ]);

    // Saved without a size, a product in several sizes has to be opened to choose one.
    await saveProduct(page.request, 'casement-window-stay');
    await openPage(page, '/account/wishlist');
    const stay = itemOf(page, 'casement-window-stay');
    await expect(stay.getByRole('button', { name: /^Move to cart/ })).toHaveCount(0);
    await expect(stay.getByRole('link', { name: /^Choose a size/ })).toHaveAttribute(
      'href',
      '/p/casement-window-stay',
    );

    await item.getByRole('button', { name: /^Move to cart/ }).click();
    await expect(notice(page)).toContainText('Moved to your cart.');
    await expect(item).toHaveCount(0);
    await notice(page).getByRole('link', { name: 'Go to your cart' }).click();
    await expect(cartLineOf(page, PRODUCT.sku).getByTestId('line-total')).toHaveText('₹240');
    expect((await wishlistOf(page.request)).items).toHaveLength(1);
    expect(problems).toEqual([]);
  });

  test('keeps a product the cart refuses, and says why; one that left the store is a plain line', async ({
    page,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    await createSignedInAccount(page);
    const shop = await openShop();
    try {
      await saveProduct(page.request, shop.product.slug, shop.product.sku);
      await countStock(shop, 0);
      await openPage(page, '/account/wishlist');
      const item = itemOf(page, shop.product.slug);
      // The list says nothing about stock until the cart is asked.
      await expectPageIsSound(page);
      await item.getByRole('button', { name: /^Move to cart/ }).click();
      await expect(item.getByRole('alert')).toContainText('out of stock');
      await expectPageIsSound(page, { stockStated: true });
      expect((await cartOf(page.request)).lines).toEqual([]);

      await closeShop(shop);
      await openPage(page, '/account/wishlist');
      const gone = page.getByTestId('wishlist-gone');
      await expect(gone).toContainText('A product you saved is no longer sold in the store.');
      await expect(item).toHaveCount(0);
      // Nothing about a product the public may not see, in the page or in its data.
      expect(await page.content()).not.toContain(shop.product.title);
      expect(await page.content()).not.toContain(shop.product.sku);
      await expectPageIsSound(page);
      await gone.getByRole('button', { name: /^Remove/ }).click();
      await expect(page.getByRole('heading', { name: 'Nothing saved yet' })).toBeVisible();
      expect(expected(problems)).toEqual([]);
    } finally {
      await closeShop(shop);
    }
  });

  test('is its owner’s alone', async ({ page }) => {
    const owner = await createAccount('Owner Of The List');
    const entry = await asAccount(owner.email, PASSWORD, (context) =>
      saveProduct(context, PRODUCT.slug),
    );
    await createSignedInAccount(page, 'Somebody Else');

    await openPage(page, '/account/wishlist');
    await expect(page.getByRole('heading', { name: 'Nothing saved yet' })).toBeVisible();
    await openPage(page, `/p/${PRODUCT.slug}`);
    await expect(keep(page).getByRole('button', { name: 'Save to wish list' })).toBeVisible();

    // Naming the entry in a request or in the page's own form does nothing to it.
    const removed = await apiSend(page.request, 'DELETE', `/me/wishlist/${entry}`);
    expect(removed.status()).toBe(404);
    await postForm(page, '/account/wishlist', { _intent: 'remove', id: entry });
    const kept = await asAccount(owner.email, PASSWORD, wishlistOf);
    expect(kept.items.map((item) => item.id)).toEqual([entry]);
  });
});

test.describe('purchase lists', () => {
  test('a list is made, filled, changed, put into the cart and deleted through its pages', async ({
    page,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    await createSignedInAccount(page);
    // Sold in twos, and cheaper from six packs: the list must not work a price out itself.
    const shop = await openShop({
      minQuantity: 2,
      quantityStep: 2,
      tier: { minQuantity: 6, priceMinor: 19_000 },
    });
    const { sku, slug } = shop.product;
    try {
      // The product page leads to the first list.
      await openPage(page, `/p/${slug}`);
      await keep(page).getByRole('link', { name: 'Create a purchase list' }).click();
      await expect(page).toHaveURL(/\/account\/purchase-lists$/);
      await expect(page.getByRole('heading', { name: 'No purchase lists yet' })).toBeVisible();
      await expectPageIsSound(page);
      await page.getByRole('button', { name: 'Create the list' }).click();
      await expect(page.getByLabel('Name of the list')).toHaveAttribute('aria-invalid', 'true');
      await page.getByLabel('Name of the list').fill('Site A, weekly');
      await page.getByRole('button', { name: 'Create the list' }).click();
      await expect(page).toHaveURL(/\/account\/purchase-lists\/[0-9a-f-]{36}\?notice=created$/);
      const listPath = new URL(page.url()).pathname;
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Site A, weekly');
      await expect(page.getByRole('heading', { name: 'Nothing on this list yet' })).toBeVisible();

      // From the product page, with a quantity the size is not sold in, then one it is.
      await openPage(page, `/p/${slug}`);
      const packs = keep(page).getByLabel('Quantity for the list');
      await expect(packs).toHaveValue('2');
      await packs.fill('3');
      await keep(page)
        .getByRole('button', { name: /^Add to the list/ })
        .click();
      await expect(packs).toHaveAttribute('aria-invalid', 'true');
      await expect(keep(page)).toContainText('This size is sold from 2 packs, in steps of 2.');
      // The refusal is beside this form and not beside "Add to cart".
      await expect(page.getByTestId('add-to-cart').getByLabel('Packs')).not.toHaveAttribute(
        'aria-invalid',
        'true',
      );
      await packs.fill('4');
      await keep(page)
        .getByRole('button', { name: /^Add to the list/ })
        .click();
      await expect(keep(page).getByRole('status')).toContainText(
        'Added to your list “Site A, weekly”.',
      );
      await keep(page).getByRole('link', { name: 'See the list' }).click();
      await expect(page).toHaveURL(new RegExp(`${listPath}$`));

      // The line: one pack's ordinary price, no total, and a second line added by its code.
      const line = listLineOf(page, sku);
      await expect(line).toContainText(shop.product.title);
      await expect(line).toContainText('Demo product');
      await expect(line.getByTestId('line-price')).toHaveText('₹210 per piece, demo price');
      await expect(line.getByTestId('line-state')).toHaveText('Can be ordered now.');
      await page.getByLabel('Product code').fill('demo-ff-5001');
      await page.getByLabel('Quantity', { exact: true }).fill('1');
      await page.getByRole('button', { name: 'Add to the list' }).click();
      await expect(notice(page)).toContainText('Added to the list.');
      await expect(listLineOf(page, PRODUCT.sku)).toBeVisible();
      await expect(page.getByLabel('Product code')).toHaveValue('');

      // Changing a quantity: refused by the size's rule, then accepted.
      await line.getByLabel('Packs').fill('5');
      await line.getByRole('button', { name: /^Update/ }).click();
      await expect(line.getByRole('alert')).toContainText('in steps of 2');
      await line.getByLabel('Packs').fill('6');
      await line.getByRole('button', { name: /^Update/ }).click();
      await expect(notice(page)).toContainText('The quantity has been changed.');
      await expect(line.getByLabel('Packs')).toHaveValue('6');
      // Six packs are cheaper; the page leaves that to the cart and shows no total.
      await expect(main(page)).toContainText('Prices are worked out in your cart');
      await expect(main(page)).not.toContainText('₹1,140');
      await expect(main(page)).not.toContainText('₹1,260');
      await expectPageIsSound(page);
      await screenshot(page, 'purchase-list-two-lines');

      await page.getByLabel('Name of the list').fill('Site B, weekly');
      await page.getByRole('button', { name: 'Save the name' }).click();
      await expect(notice(page)).toContainText('The list has a new name.');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Site B, weekly');

      // The whole list into the cart, on top of what the cart holds already.
      await addToCart(page.request, sku, 2);
      await page.getByRole('button', { name: 'Add the whole list to the cart' }).click();
      await expect(notice(page)).toContainText('2 lines were added to your cart');
      await expect(notice(page)).toContainText('Nothing has been ordered');
      await expect(additionOf(page, sku)).toContainText('Your cart holds 8 packs of it now.');
      await expectPageIsSound(page);
      await page.getByRole('link', { name: 'Go to your cart' }).click();
      await expect(cartLineOf(page, sku).getByTestId('line-total')).toHaveText('₹1,520');
      await expect(page.getByTestId('cart-subtotal')).toHaveText('₹1,760');

      // Taking a line off, and the list itself after asking.
      await openPage(page, listPath);
      await listLineOf(page, PRODUCT.sku)
        .getByRole('button', { name: /^Remove/ })
        .click();
      await expect(notice(page)).toContainText('The line has been removed.');
      await expect(listLineOf(page, PRODUCT.sku)).toHaveCount(0);
      await page.getByRole('link', { name: 'Delete the list' }).click();
      await expect(main(page)).toContainText('It cannot be brought back');
      await page.getByRole('link', { name: 'Keep the list' }).click();
      await expect(page.getByRole('button', { name: 'Yes, delete the list' })).toHaveCount(0);
      await page.getByRole('link', { name: 'Delete the list' }).click();
      await page.getByRole('button', { name: 'Yes, delete the list' }).click();
      await expect(page).toHaveURL(/\/account\/purchase-lists\?notice=deleted$/);
      await expect(notice(page)).toContainText('The list has been deleted.');
      await expect(page.getByTestId('purchase-list')).toHaveCount(0);
      // The cart is not touched by it.
      expect((await cartOf(page.request)).lines).toHaveLength(2);
      expect(expected(problems)).toEqual([]);
    } finally {
      await closeShop(shop);
    }
  });

  test('a line that can no longer be ordered stays and says why, and is not put in the cart', async ({
    page,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    await createSignedInAccount(page);
    const good = await openShop({ stock: 20 });
    const short = await openShop({ stock: 20 });
    const empty = await openShop({ stock: 20 });
    const gone = await openShop({ stock: 20 });
    try {
      const id = await makeList(page.request, 'Everything at once', [
        [good.product.sku, 2],
        [short.product.sku, 8],
        [empty.product.sku, 1],
        [gone.product.sku, 1],
        // A sample size the store keeps no stock record of.
        ['DEMO-PF-4005', 1],
      ]);
      await countStock(short, 5);
      await countStock(empty, 0);
      await closeShop(gone);

      await openPage(page, `/account/purchase-lists/${id}`);
      const says: readonly [string, string][] = [
        [good.product.sku, 'Can be ordered now.'],
        [short.product.sku, 'The store does not have this many packs at present.'],
        [empty.product.sku, 'This size is out of stock.'],
        [gone.product.sku, 'This size is no longer sold in the store.'],
        ['DEMO-PF-4005', 'The store keeps no stock record of this size'],
      ];
      for (const [sku, text] of says) await expect(listLineOf(page, sku)).toContainText(text);
      // A size that is gone shows its code and nothing about the product; no line says how
      // many packs there are.
      expect(await page.content()).not.toContain(gone.product.title);
      expect(await main(page).innerText()).not.toMatch(/\b5 packs\b/);
      await expectPageIsSound(page, { stockStated: true });

      await page.getByRole('button', { name: 'Add the whole list to the cart' }).click();
      await expect(notice(page)).toContainText(
        '1 line was added to your cart and 4 lines were not',
      );
      await expect(additionOf(page, good.product.sku)).toContainText('Added to your cart.');
      await expect(additionOf(page, short.product.sku)).toContainText('Not added');
      await expect(additionOf(page, empty.product.sku)).toContainText('out of stock');
      await expect(additionOf(page, gone.product.sku)).toContainText('no longer sold');
      await expect(additionOf(page, 'DEMO-PF-4005')).toContainText('no stock record');
      await expectPageIsSound(page, { stockStated: true });
      await screenshot(page, 'purchase-list-answer');
      expect((await cartOf(page.request)).lines).toEqual([
        expect.objectContaining({ sku: good.product.sku, quantity: 2 }),
      ]);
      // The list still holds all five.
      await expect(page.getByTestId('list-line')).toHaveCount(5);

      // With nothing left that can be bought there is no button.
      await listLineOf(page, good.product.sku)
        .getByRole('button', { name: /^Remove/ })
        .click();
      await expect(main(page)).toContainText('No line of this list can be bought as it stands.');
      await expect(
        page.getByRole('button', { name: 'Add the whole list to the cart' }),
      ).toHaveCount(0);
      expect(expected(problems)).toEqual([]);
    } finally {
      for (const shop of [good, short, empty, gone]) await closeShop(shop);
    }
  });

  test('says its limits and refusals in words', async ({ page }) => {
    test.skip(isPhone(), 'The words do not depend on the width; runs in the desktop project.');
    test.slow();
    await createSignedInAccount(page);
    for (let number = 1; number <= 19; number += 1) {
      await makeList(page.request, `List ${number}`);
    }

    // A name that is taken, whatever its capitals.
    await openPage(page, '/account/purchase-lists');
    await expect(page.getByTestId('purchase-list')).toHaveCount(19);
    await page.getByLabel('Name of the list').fill('LIST 7');
    await page.getByRole('button', { name: 'Create the list' }).click();
    await expect(main(page)).toContainText('You already have a list with this name.');

    // The twentieth list is made elsewhere while this page is open.
    const id = await makeList(page.request, 'The twentieth');
    await page.getByLabel('Name of the list').fill('One too many');
    await page.getByRole('button', { name: 'Create the list' }).click();
    await expect(page.getByRole('alert')).toContainText(
      'An account keeps at most 20 purchase lists. Delete one to make another.',
    );
    await openPage(page, '/account/purchase-lists');
    await expect(main(page)).toContainText('An account keeps at most 20 purchase lists.');
    await expect(page.getByLabel('Name of the list')).toHaveCount(0);

    // A code that is not one, and one the store does not know.
    const path = `/account/purchase-lists/${id}`;
    await openPage(page, path);
    const add = async (code: string) => {
      await page.getByLabel('Product code').fill(code);
      await page.getByLabel('Quantity', { exact: true }).fill('1');
      await page.getByRole('button', { name: 'Add to the list' }).click();
    };
    await add('not a code!');
    await expect(main(page)).toContainText('Enter a product code as its product page shows it');
    await add('DEMO-ZZ-0000');
    await expect(main(page)).toContainText('There is no such size in the store.');

    // Fifty different sizes fill a list; the page then says so in place of the form.
    const sizes = await sampleSizes(page.request, 51);
    for (const [sku, quantity] of sizes.slice(0, 49)) {
      await sent(page.request, 'POST', `/me/purchase-lists/${id}/items`, { sku, quantity });
    }
    await openPage(page, path);
    const [fiftieth, extra] = sizes.slice(49);
    if (fiftieth === undefined || extra === undefined) throw new Error('Too few sizes');
    await sent(page.request, 'POST', `/me/purchase-lists/${id}/items`, {
      sku: fiftieth[0],
      quantity: fiftieth[1],
    });
    await add(extra[0]);
    await expect(page.getByRole('alert')).toContainText(
      'A purchase list holds at most 50 different sizes. Remove one to add another.',
    );
    await openPage(page, path);
    await expect(main(page)).toContainText('A purchase list holds at most 50 different sizes.');
    await expect(page.getByLabel('Product code')).toHaveCount(0);
  });

  test('another account’s list is not found, nor is one of another business', async ({ page }) => {
    test.slow();
    /** A new account whose business the store has approved, and the business's name. */
    const businessBuyer = async (): Promise<{ account: TestAccount; business: string }> => {
      const account = await createAccount('Business Buyer');
      const business = uniqueBusinessName();
      const id = await asAccount(account.email, PASSWORD, (context) =>
        applyForBusiness(context, business),
      );
      await asAccount(DEMO.sales.email, DEMO_PASSWORD, async (context) => {
        await sent(context, 'POST', `/admin/businesses/${id}/review`, {
          decision: 'approve',
          note: 'Approved for a browser test',
        });
      });
      return { account, business };
    };
    const owner = await businessBuyer();
    const other = await businessBuyer();
    const id = await asAccount(owner.account.email, PASSWORD, (context) =>
      makeList(context, 'Private weekly order', [[PRODUCT.sku, 2]]),
    );
    const list = await asAccount(owner.account.email, PASSWORD, (context) =>
      read<PurchaseListAnswer>(context, `/me/purchase-lists/${id}`),
    );
    expect(list.businessName).toBe(owner.business);
    const lineId = list.lines[0]?.id ?? '';

    const path = `/account/purchase-lists/${id}`;
    const signInOnPage = (account: TestAccount) =>
      sent(page.request, 'POST', '/auth/session', {
        email: account.email,
        password: account.password,
      });

    for (const account of [await createAccount('Somebody Else'), other.account]) {
      await page.context().clearCookies();
      await signInOnPage(account);
      const response = await openPage(page, path);
      expect(response?.status()).toBe(404);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
      expect(await page.content()).not.toContain('Private weekly order');
      await openPage(page, '/account/purchase-lists');
      await expect(page.getByTestId('purchase-list')).toHaveCount(0);

      for (const [method, address] of [
        ['DELETE', `/me/purchase-lists/${id}`],
        ['DELETE', `/me/purchase-lists/${id}/items/${lineId}`],
        ['POST', `/me/purchase-lists/${id}/add-to-cart`],
      ] as const) {
        const refused = await apiSend(page.request, method, address);
        expect(refused.status(), `${method} ${address}`).toBe(404);
      }
      await postForm(page, path, { _intent: 'delete' });
      await postForm(page, path, { _intent: 'to-cart' });
      expect((await cartOf(page.request)).lines).toEqual([]);
    }

    // Its owner still has it as it was, with the business it was made for.
    await page.context().clearCookies();
    await signInOnPage(owner.account);
    await openPage(page, path);
    await expect(main(page)).toContainText(`Made for ${owner.business}; only you can see it.`);
    await expect(listLineOf(page, PRODUCT.sku).getByLabel('Packs')).toHaveValue('2');

    // An id that is no id, and one nobody has.
    for (const missing of ['not-an-id', randomUUID()]) {
      const response = await openPage(page, `/account/purchase-lists/${missing}`);
      expect(response?.status(), missing).toBe(404);
    }
  });
});

test.describe('order again', () => {
  test('reorder never auto-charges: it only fills the cart, at today’s prices and stock', async ({
    page,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    await createSignedInAccount(page);
    const same = await openShop({ stock: 20 });
    const dearer = await openShop({ stock: 20 });
    const gone = await openShop({ stock: 20 });
    const shops: Shop[] = [same, dearer, gone];
    let orderId: string | undefined;

    /** Everything about money, orders and stock that a second order would change. */
    const books = async () => ({
      orders: await read(page.request, '/me/orders'),
      order: await read(page.request, `/me/orders/${orderId}`),
      staff: await asAccount(DEMO.orders.email, DEMO_PASSWORD, async (context) => {
        const { payments, refunds, history } = await read<Record<string, unknown>>(
          context,
          `/admin/orders/${orderId}`,
        );
        return { payments, refunds, history };
      }),
      stock: await asAccount(DEMO.inventory.email, DEMO_PASSWORD, async (context) => {
        const held: unknown[] = [];
        for (const shop of [same, dearer]) {
          const record = await read<{ onHand: number; reserved: number }>(
            context,
            `/admin/inventory/${shop.stockRecordId}`,
          );
          held.push([record.onHand, record.reserved]);
        }
        return held;
      }),
    });

    try {
      await addAddress(page.request, addressAt(same.pincode));
      await addToCart(page.request, same.product.sku, 3);
      await addToCart(page.request, dearer.product.sku, 1);
      await addToCart(page.request, gone.product.sku, 1);
      const order = await placeOrder(page.request);
      orderId = order.id;
      await payFor(page.request, order.id);

      // Since then one price went up and one product left the store.
      await setPrice(dearer, 25_000);
      await closeShop(gone);
      const before = await books();
      expect((await cartOf(page.request)).lines).toEqual([]);

      await openPage(page, `/account/orders/${order.id}`);
      const again = page.getByRole('region', { name: 'Order again' });
      await expect(again).toContainText('Nothing is ordered or charged until you go through');
      await again.getByRole('button', { name: 'Put these in my cart' }).click();

      const answer = page.getByRole('region', { name: 'What happened to each line' });
      await expect(answer.getByRole('status')).toContainText(
        '2 lines were added to your cart and 1 line was not',
      );
      await expect(answer.getByRole('status')).toContainText(
        'Nothing has been ordered and nothing has been charged. Your cart shows today’s prices',
      );
      await expect(additionOf(page, same.product.sku)).toContainText('3 packs asked for');
      await expect(additionOf(page, gone.product.sku)).toContainText('Not added');
      await expect(additionOf(page, gone.product.sku)).toContainText(
        'This size is no longer sold in the store.',
      );
      // The order itself still shows what it was placed with.
      await expect(page.getByTestId('order-total')).toHaveText('₹1,110');
      await expectPageIsSound(page);
      await screenshot(page, 'order-again-answer');

      // No order, no payment attempt, no refund, no stock held: the books are unchanged.
      expect(await books()).toEqual(before);

      // The buyer goes on to the cart, whose amounts are today's.
      await answer.getByRole('link', { name: 'Go to your cart' }).click();
      await expect(page).toHaveURL(/\/cart$/);
      await expect(cartLineOf(page, same.product.sku).getByTestId('line-total')).toHaveText('₹630');
      await expect(cartLineOf(page, dearer.product.sku).getByTestId('line-price')).toHaveText(
        '₹250 per piece, demo price',
      );
      await expect(cartLineOf(page, gone.product.sku)).toHaveCount(0);
      await expect(page.getByTestId('cart-subtotal')).toHaveText('₹880');
      await expect(main(page)).not.toContainText('is waiting for payment');

      // The orders list holds the one order there was.
      await openPage(page, '/account/orders');
      await expect(main(page).getByRole('link', { name: /SO-/ })).toHaveCount(1);
      expect(expected(problems)).toEqual([]);
    } finally {
      if (orderId !== undefined) await cancelOrder(page.request, orderId);
      for (const shop of shops) await closeShop(shop);
    }
  });

  test('another account’s order cannot be ordered again', async ({ page }) => {
    test.slow();
    const shop = await openShop();
    const owner = await createAccount('Owner Of The Order');
    try {
      const id = await asAccount(owner.email, PASSWORD, async (context) => {
        await addAddress(context, addressAt(shop.pincode));
        await addToCart(context, shop.product.sku, 1);
        const order = await placeOrder(context);
        await cancelOrder(context, order.id);
        return order.id;
      });
      await createSignedInAccount(page, 'Somebody Else');

      const asked = await apiSend(page.request, 'POST', `/me/orders/${id}/reorder`);
      expect(asked.status()).toBe(404);
      const posted = await postForm(page, `/account/orders/${id}`, { _intent: 'order-again' });
      expect(posted.status).toBe(404);
      expect((await cartOf(page.request)).lines).toEqual([]);
    } finally {
      await closeShop(shop);
    }
  });
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('saving, listing and ordering again are ordinary forms', async ({ page }) => {
    test.slow();
    const shop = await openShop();
    const { sku, slug } = shop.product;
    /** The packs on the list, and so in the cart and in the order made from it. */
    const onList = 2;
    try {
      await createSignedInAccount(page);
      await page.goto(`/p/${slug}`);
      await keep(page).getByRole('button', { name: 'Save to wish list' }).click();
      await expect(keep(page)).toContainText('This product is on your wish list');

      const listId = await makeList(page.request, 'Plain list');
      await page.goto(`/p/${slug}`);
      await keep(page).getByLabel('Quantity for the list').fill(String(onList));
      await keep(page)
        .getByRole('button', { name: /^Add to the list/ })
        .click();
      await expect(keep(page)).toContainText('Added to your list “Plain list”.');
      await page.goto(`/account/purchase-lists/${listId}`);
      await page.getByRole('button', { name: 'Add the whole list to the cart' }).click();
      await expect(additionOf(page, sku)).toContainText(
        `Your cart holds ${onList} packs of it now.`,
      );

      // The cart is kept while an order waits and after it is cancelled (ADR 0020), so ordering
      // again adds the order's packs to the ones that are still there.
      await addAddress(page.request, addressAt(shop.pincode));
      const order = await placeOrder(page.request);
      await cancelOrder(page.request, order.id);
      expect((await cartOf(page.request)).lines).toEqual([
        expect.objectContaining({ sku, quantity: onList }),
      ]);
      await page.goto(`/account/orders/${order.id}`);
      await page.getByRole('button', { name: 'Put these in my cart' }).click();
      const kept = onList + onList;
      await expect(additionOf(page, sku)).toContainText(`Your cart holds ${kept} packs of it now.`);

      await page.goto('/account/wishlist');
      await itemOf(page, slug)
        .getByRole('button', { name: /^Move to cart/ })
        .click();
      await expect(notice(page)).toContainText('Moved to your cart.');
      // One more pack: the wish list moves the smallest quantity that is sold.
      expect((await cartOf(page.request)).lines).toEqual([
        expect.objectContaining({ sku, quantity: kept + 1 }),
      ]);
    } finally {
      await closeShop(shop);
    }
  });
});
