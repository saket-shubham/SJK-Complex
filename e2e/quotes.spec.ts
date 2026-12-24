import { randomUUID } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  addAddress,
  apiSend,
  createSignedInAccount,
  signIn,
  signInAsDemo,
  siteOrigin,
  uniqueBusinessName,
  waitForMail,
} from './accounts.js';
import {
  closeQuote,
  createBusinessBuyer,
  indiaDay,
  otherBrowser,
  problemOf,
  publishRevision,
  quoteOf,
  requestQuote,
  reviewBusiness,
  saveDraft,
  sellOnQuotationOnly,
  sendAcceptance,
  shopDraft,
  stopDelivering,
  withdrawProduct,
  type QuoteAnswer,
} from './quotes.js';
import { DEMO } from './settings.js';
import {
  addressAt,
  addToCart,
  cancelOrder,
  closeShop,
  countStock,
  openShop,
  read,
  setPrice,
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

// Phase 9 gate, as a buyer and the staff meet it: a business is verified, asks for a
// quotation, is quoted, asks for changes, is quoted again, accepts, and either has an order
// to pay for or is told that staff get in touch. Beside the good path: each way of accepting
// that is refused, and what another account and staff without the role may not see or do.
//
// A quotation that passes its date is not shown here. Its last day is a calendar day in
// India that is today at the earliest, so none expires while a test runs; the moment itself
// is moved in apps/api/test/quotes.int-spec.ts. Two acceptances at the same instant and
// figures altered in the database are shown there too.
//
// Each test opens a shop of its own (e2e/shop.ts), cancels an order that came of a quotation
// and closes a quotation it left open.

// Long tests over several pages and two browsers. They run one after another.
test.describe.configure({ mode: 'default' });

/** A refused form is answered with 409 or 422, which the browser notes on its console. */
const expected = (problems: string[], ...more: number[]): string[] =>
  problems.filter(
    (problem) => ![409, 422, ...more].some((status) => problem.includes(`status of ${status}`)),
  );

/** Buttons, boxes and folded headings that are less than 44 px high. */
const lowControls = (page: Page): Promise<string[]> =>
  page
    .getByRole('main')
    .locator(
      'button:visible, input:not([type="checkbox"], [type="radio"], [type="hidden"]):visible, select:visible, textarea:visible, summary:visible',
    )
    .evaluateAll((elements) =>
      elements
        .filter((element) => element.getBoundingClientRect().height < 43.5)
        .map((element) => `${element.tagName}: ${element.textContent.trim().slice(0, 40)}`),
    );

/** Fits, is readable, and claims nothing the store does not know. A size's stock is stated. */
async function expectPageIsSound(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await expectNoAccessibilityViolations(page);
  expect(await lowControls(page)).toEqual([]);
  expect(
    unfoundedClaimsIn(await page.getByRole('main').innerText(), { stockStated: true }),
  ).toEqual([]);
}

const status = (page: Page): Locator => page.getByTestId('quote-status');

/** The notice above a page, about what was just done. */
const done = (page: Page, text: string): Locator =>
  page.getByRole('main').getByRole('status').filter({ hasText: text });

const requestRow = (page: Page, row: number): Locator =>
  page.getByRole('group', { name: `Item ${row}`, exact: true });
const draftRow = (page: Page, row: number): Locator => page.getByTestId(`draft-row-${row}`);

const agree = (page: Page): Locator =>
  page.getByRole('checkbox', { name: /I have read this quotation and its terms/ });
const placeButton = (page: Page): Locator =>
  page.getByRole('button', { name: 'Accept and place the order' });

const ordersOf = async (page: Page): Promise<{ id: string }[]> =>
  (await read<{ items: { id: string }[] }>(page.request, '/me/orders')).items;

/** A buyer with an address in the shop's PIN code and a quotation for `packs` of its size. */
async function quotedBuyer(
  page: Page,
  shop: Shop,
  packs = 10,
): Promise<{ quote: QuoteAnswer; addressId: string }> {
  await createSignedInAccount(page);
  const addressId = await addAddress(page.request, addressAt(shop.pincode));
  const { id } = await requestQuote(page.request, shop.pincode, [
    { sku: shop.product.sku, quantity: packs },
  ]);
  await publishRevision(id, shopDraft(shop, packs, 18_000));
  return { quote: await quoteOf(page.request, id), addressId };
}

test.describe('from a business profile to an order', () => {
  test('complete business profile, review, quote request, revised offer, valid acceptance, order', async ({
    page,
    browser,
  }) => {
    test.setTimeout(300_000);
    const problems = watchForProblems(page);
    const shop = await openShop({ stock: 60 });
    const staff = await otherBrowser(browser, DEMO.sales);
    const staffProblems = watchForProblems(staff.page);
    const main = page.getByRole('main');
    let quoteId: string | undefined;
    let orderId: string | undefined;

    try {
      // --- The business profile, and the review of it.
      const account = await createSignedInAccount(page, 'Kavita Rao');
      const business = uniqueBusinessName();
      await openPage(page, '/business');
      await main.getByRole('link', { name: 'Apply for a business account' }).click();
      await page.getByLabel('Registered name of the business').fill(business);
      await page.getByLabel('Kind of organisation').selectOption({ label: 'Partnership' });
      await page.getByLabel('Contact mobile number').fill('9876543210');
      await page.getByRole('button', { name: 'Send application' }).click();
      await expect(page).toHaveURL(/\/account\/business\?notice=sent$/);
      // No way to a business quotation is offered before staff have decided.
      await expect(main.getByRole('region', { name: 'Quotations' })).toHaveCount(0);

      const mine = await read<{ business: { id: string } }>(page.request, '/me/business');
      await openPage(staff.page, `/admin/businesses/${mine.business.id}`);
      const decision = staff.page.getByRole('region', { name: 'Decision' });
      await decision.getByLabel('Note').fill('Registration certificate checked by phone.');
      await decision.getByRole('button', { name: 'Approve', exact: true }).click();
      await expect(done(staff.page, 'The business has been approved')).toBeVisible();

      await openPage(page, '/account/business');
      const links = main.getByRole('region', { name: 'Quotations' });
      await expect(links.getByRole('link')).toHaveText([
        'Request a bulk quote',
        'See your quotations',
      ]);

      // --- The request, started from the cart.
      await addToCart(page.request, shop.product.sku, 4);
      await openPage(page, '/cart');
      await main.getByRole('link', { name: 'Ask for a quotation for these items' }).click();
      await expect(page).toHaveURL(/\/bulk-quote\?from=cart$/);
      await expect(main).toContainText('Filled in from your cart');
      const first = requestRow(page, 1);
      await expect(first.getByLabel('Product code')).toHaveValue(shop.product.sku);
      await expect(first.getByLabel('Packs')).toHaveValue('4');
      await expect(first).toContainText('Demo product');
      await first.getByLabel('Packs').fill('40');
      await first.getByLabel('Note').fill('Stackable, if there is a choice');
      const second = requestRow(page, 2);
      await second.getByLabel('Or a description').fill('Corner brace, galvanised, 75 mm');
      await second.getByLabel('Packs').fill('5');
      await page.getByLabel('Delivery PIN code').fill(shop.pincode);
      await page.getByLabel('Note for the whole request').fill('For the fit-out in Cartpur.');
      await expect(main).toContainText('Draft terms, not yet approved by the business owner');
      await expectPageIsSound(page);
      await screenshot(page, 'quote-request');
      await page.getByRole('button', { name: 'Send the request' }).click();

      await expect(page).toHaveURL(/\/account\/quotes\/[0-9a-f-]{36}\?notice=sent$/);
      const quotePage = new URL(page.url()).pathname;
      quoteId = quotePage.split('/').at(-1) ?? '';
      await expect(done(page, 'Your request has been sent.')).toBeVisible();
      await expect(status(page)).toHaveText('Waiting for a quotation');
      await expect(main).toContainText(business);
      await expect(page.getByTestId('no-quotation-yet')).toBeVisible();
      const asked = page.getByTestId('quote-request-lines').getByRole('listitem');
      await expect(asked).toHaveCount(2);
      await expect(asked.nth(0)).toContainText('40 packs');
      await expect(asked.nth(0)).toContainText('Note: Stackable, if there is a choice');
      await expect(asked.nth(1)).toContainText('Corner brace, galvanised, 75 mm');
      await expectPageIsSound(page);
      const heading = await page.getByRole('heading', { level: 1 }).innerText();
      const quoteNumber = /QR-[0-9A-Z]{5}-[0-9A-Z]{5}/.exec(heading)?.[0] ?? '';
      expect(quoteNumber).not.toBe('');
      await waitForMail(account.email, new RegExp(`Its reference is ${quoteNumber}`));
      // Asking changed nothing about the cart.
      expect(
        (await read<{ lines: { quantity: number }[] }>(page.request, '/cart')).lines,
      ).toMatchObject([{ quantity: 4 }]);

      // --- Staff find it in the queue and write a draft.
      await openPage(staff.page, '/admin/quotes');
      await staff.page
        .getByRole('navigation', { name: 'Quotations by where they stand' })
        .getByRole('link', { name: /^Waiting for a quotation \(\d+\)$/ })
        .click();
      await expect(staff.page).toHaveURL(/status=submitted$/);
      await staff.page.getByLabel('Find by part of a quotation number').fill(quoteNumber);
      await staff.page.getByRole('button', { name: 'Find' }).click();
      const found = staff.page
        .getByTestId('quote-queue')
        .getByRole('row')
        .filter({ hasText: quoteNumber });
      await expect(found).toHaveCount(1);
      await expect(found).toContainText(business);
      await expect(found).toContainText('Not quoted yet');
      await expectPageIsSound(staff.page);
      await found.getByRole('link', { name: quoteNumber }).click();
      await expect(staff.page.getByRole('heading', { level: 1 })).toHaveText(
        `Quote ${quoteNumber}`,
      );
      const staffMain = staff.page.getByRole('main');
      await expect(staffMain).toContainText(account.email);
      await expect(staffMain).toContainText('For the fit-out in Cartpur.');
      await expect(staff.page.getByTestId('requested-lines')).toContainText('₹210, demo price');
      await expect(draftRow(staff.page, 1).getByLabel('Product code')).toHaveValue(
        shop.product.sku,
      );
      await expect(draftRow(staff.page, 1).getByLabel('Packs')).toHaveValue('40');

      // Invalid prices and a day that has passed are refused beside their boxes, and nothing
      // is saved.
      const price = (row: number) => draftRow(staff.page, row).getByLabel('Price of one pack');
      const save = staff.page.getByRole('button', { name: 'Save draft' });
      await staff.page.getByLabel('Delivery', { exact: true }).selectOption(shop.method.code);
      await staff.page.getByLabel('Delivery charge, in rupees').fill('250');
      await staff.page.getByLabel('Can be accepted until').fill(indiaDay(-1));
      for (const wrong of ['', '0', '-5', '12.345', 'free']) {
        await price(1).fill(wrong);
        await price(2).fill('95.50');
        await save.click();
        await expect(price(1), `a price of "${wrong}"`).toHaveAttribute('aria-invalid', 'true');
      }
      await expect(staff.page.getByLabel('Can be accepted until')).toHaveAttribute(
        'aria-invalid',
        'true',
      );
      await expect(staffMain.getByRole('region', { name: 'The draft as saved' })).toHaveCount(0);

      await price(1).fill('180');
      await staff.page.getByLabel('Can be accepted until').fill(indiaDay(5));
      await staff.page
        .getByLabel('Note to the buyer')
        .fill('The braces come from another supplier.');
      await save.click();
      await expect(done(staff.page, 'The draft has been saved.')).toBeVisible();
      // 40 at ₹180 and 5 at ₹95.50, and ₹250 for the delivery: the server's sum.
      const saved = staffMain.getByRole('region', { name: 'The draft as saved' });
      await expect(saved.getByTestId('quote-total')).toHaveText('₹7,927.50');
      await expectPageIsSound(staff.page);
      await screenshot(staff.page, 'staff-quote-draft');

      // A draft is the staff's own: the buyer still waits.
      await openPage(page, quotePage);
      await expect(status(page)).toHaveText('Waiting for a quotation');
      expect(await main.innerText()).not.toContain('₹180');
      expect((await page.request.get(`${quotePage}/revisions/1`)).status()).toBe(404);

      await saved.getByRole('button', { name: 'Publish revision 1' }).click();
      await expect(done(staff.page, 'Revision 1 has been published.')).toBeVisible();
      await expect(status(staff.page)).toHaveText('Quotation ready');
      await expect(staff.page.getByTestId('acceptance-preview')).toContainText(
        'Accepting revision 1 would come to staff for a follow-up',
      );
      await waitForMail(account.email, /Its total is ₹7,927\.50/);

      // --- The buyer reads it and asks for changes.
      await page.reload();
      await expect(status(page)).toHaveText('Quotation ready');
      await expect(page.getByTestId('quote-total')).toHaveText('₹7,927.50');
      await expect(page.getByTestId('quoted-lines')).toContainText(
        '40 packs at ₹180 per piece, demo price',
      );
      await expect(page.getByTestId('expected-outcome')).toHaveAttribute(
        'data-outcome',
        'assisted_review',
      );
      await page.locator('html[data-hydrated="true"]').waitFor();
      await page.getByRole('button', { name: 'Ask for changes' }).click();
      await expect(page.getByLabel('What should change')).toHaveAttribute('aria-invalid', 'true');
      await page.getByLabel('What should change').fill('Leave the braces out, and 30 crates.');
      await page.getByRole('button', { name: 'Ask for changes' }).click();
      await expect(page).toHaveURL(/notice=changes-requested$/);
      await expect(status(page)).toHaveText('Changes asked for');
      await expect(agree(page)).toHaveCount(0);

      // --- Staff publish a second revision, without the line and at another price.
      await openPage(staff.page, `/admin/quotes/${quoteId}`);
      await expect(status(staff.page)).toHaveText('Changes asked for');
      await expect(staff.page.getByTestId('quote-history')).toContainText(
        'Leave the braces out, and 30 crates.',
      );
      await expect(staffMain.getByRole('region', { name: 'Write revision 2' })).toBeVisible();
      // The form starts with what the buyer has.
      await expect(price(1)).toHaveValue('180.00');
      await draftRow(staff.page, 1).getByLabel('Packs').fill('30');
      await price(1).fill('175');
      await draftRow(staff.page, 2).getByLabel('Leave this line out').check();
      await staff.page.getByLabel('Delivery charge, in rupees').fill('200');
      await staff.page.getByLabel('Note to the buyer').fill('Crates only, as you asked.');
      await save.click();
      await expect(done(staff.page, 'The draft has been saved.')).toBeVisible();
      await expect(saved.getByTestId('quote-total')).toHaveText('₹5,450');
      await staff.page.getByRole('button', { name: 'Publish revision 2' }).click();
      await expect(done(staff.page, 'Revision 2 has been published.')).toBeVisible();
      await expect(staff.page.getByTestId('acceptance-preview')).toContainText(
        'Accepting revision 2 would place an order',
      );
      await expect(staff.page.getByTestId('revision-1')).toContainText('Replaced');
      await expect(staff.page.getByTestId('revision-2')).toContainText('Latest');
      await expectPageIsSound(staff.page);
      await screenshot(staff.page, 'staff-quote-published');
      await waitForMail(account.email, /A new revision \(2\) of your quotation/);

      // --- The buyer sees the history and both revisions.
      await openPage(page, '/account/quotes');
      const row = main.getByRole('row').filter({ hasText: quoteNumber });
      await expect(row).toContainText('Quotation ready');
      await expect(row).toContainText('₹5,450');
      await expect(row).toContainText('Demo');
      await expectPageIsSound(page);
      await screenshot(page, 'account-quotes');
      await row.getByRole('link', { name: quoteNumber }).click();
      await expect(page.getByTestId('quote-total')).toHaveText('₹5,450');
      await expect(page.getByTestId('quote-history').getByRole('listitem')).toHaveCount(4);
      const revisions = page.getByTestId('quote-revisions').getByRole('listitem');
      await expect(revisions).toHaveText([/Revision 2.*Latest/s, /Revision 1.*Replaced/s]);

      await revisions.nth(1).getByRole('link', { name: 'Revision 1' }).click();
      await expect(page).toHaveURL(new RegExp(`${quotePage}/revisions/1$`));
      await expect(page.getByTestId('revision-replaced')).toBeVisible();
      const document = page.getByTestId('quotation-document');
      await expect(document.getByTestId('quote-total')).toHaveText('₹7,927.50');
      await expect(document.getByTestId('not-a-tax-invoice')).toHaveText(
        'This is a quotation. It is not a tax invoice.',
      );
      await expect(document).toContainText(business);
      await expect(main.getByRole('button', { name: /Accept/ })).toHaveCount(0);
      await expectPageIsSound(page);
      await screenshot(page, 'quotation-replaced');
      await main.getByRole('link', { name: 'Back to the request' }).click();

      // --- Accepting needs an address in the quotation's PIN code.
      const noAddress = page.getByTestId('no-address-for-quote');
      await expect(noAddress).toContainText(shop.pincode);
      await noAddress.getByRole('link', { name: `Add an address in ${shop.pincode}` }).click();
      await page.getByLabel('Mobile number').fill('9876543210');
      await page.getByLabel('Building and street').fill('14 Mill Road');
      await page.getByLabel('City or town').fill('Cartpur');
      await page.getByRole('textbox', { name: 'PIN code' }).fill(shop.pincode);
      await page.getByLabel('State or union territory').selectOption('KA');
      await page.getByRole('button', { name: 'Save address' }).click();
      await expect(page).toHaveURL(new RegExp(`${quotePage}$`));

      // --- The current revision is accepted, with the company's own reference.
      const outcome = page.getByTestId('expected-outcome');
      await expect(outcome).toHaveAttribute('data-outcome', 'order');
      await expect(outcome).toContainText('Accepting places an order that you then pay for');
      await expectPageIsSound(page);
      await screenshot(page, 'quote-to-accept');
      await page.getByLabel('Your purchase-order reference').fill('PO/2026/117');
      await expect(agree(page)).not.toBeChecked();
      await placeButton(page).click();
      await expect(agree(page)).toHaveAttribute('aria-invalid', 'true');
      await agree(page).check();
      await placeButton(page).click();

      await expect(page).toHaveURL(/\/checkout\/order\/[0-9a-f-]{36}\?notice=placed$/);
      orderId = new URL(page.url()).pathname.split('/').at(-1) ?? '';
      await expect(page.getByTestId('order-status')).toHaveText('Waiting for payment');
      await expect(page.getByTestId('amount-to-pay')).toHaveText('₹5,450');
      const facts = main.getByRole('region', { name: 'Where it stands' });
      await expect(facts).toContainText(quoteNumber);
      await expect(facts).toContainText('(revision 2)');
      await expect(facts).toContainText('PO/2026/117');
      await expect(facts).toContainText(business);

      // --- It is paid for like any order.
      await page.getByRole('button', { name: 'Pay now' }).click();
      await expect(page).toHaveURL(/\/sandbox\/payment\//);
      await page
        .getByTestId('simulator-outcomes')
        .getByRole('button', { name: 'Payment succeeds', exact: true })
        .click();
      await expect(page).toHaveURL(new RegExp(`/order-confirmation/${orderId}$`), {
        timeout: 30_000,
      });
      await expect(page.getByTestId('amount-paid')).toHaveText('₹5,450');

      await openPage(page, `/account/orders/${orderId}`);
      await expect(page.getByTestId('order-status')).toHaveText('Paid, to be packed');
      await expect(main).toContainText('PO/2026/117');
      await expect(main).toContainText(business);
      await expectPageIsSound(page);
      await main.getByRole('link', { name: quoteNumber }).click();
      await expect(page).toHaveURL(new RegExp(`${quotePage}$`));
      await expect(status(page)).toHaveText('Accepted');
      await expect(page.getByTestId('quote-outcome')).toHaveText('Order placed');
      await expect(agree(page)).toHaveCount(0);
      await expectPageIsSound(page);
      await screenshot(page, 'quote-accepted');
      await openPage(page, `/account/orders/${orderId}/summary`);
      await expect(page.getByTestId('order-summary')).toContainText('PO/2026/117');

      // --- Order staff see where the order came from, and read the quotation from there.
      await signInAsDemo(staff.page, DEMO.orders);
      await openPage(staff.page, `/admin/orders/${orderId}`);
      await expect(staffMain).toContainText('PO/2026/117');
      await expect(staffMain).toContainText(business);
      await expectPageIsSound(staff.page);
      await staffMain.getByRole('link', { name: new RegExp(quoteNumber) }).click();
      await expect(staff.page).toHaveURL(new RegExp(`/admin/quotes/${quoteId}$`));
      await expect(staffMain.getByRole('region', { name: 'The acceptance' })).toContainText(
        'PO/2026/117',
      );
      await expect(staff.page.getByRole('button', { name: 'Save draft' })).toHaveCount(0);
    } finally {
      if (orderId !== undefined) await cancelOrder(page.request, orderId);
      if (quoteId !== undefined) await closeQuote(quoteId);
      await closeShop(shop);
      await staff.close();
    }
    expect(expected(problems)).toEqual([]);
    expect(expected(staffProblems)).toEqual([]);
  });

  test('assisted review: an item in words makes no order, and staff record the follow-up', async ({
    page,
    browser,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    const shop = await openShop();
    const staff = await otherBrowser(browser, DEMO.sales);
    const staffProblems = watchForProblems(staff.page);
    const main = page.getByRole('main');
    const staffMain = staff.page.getByRole('main');
    let quoteId: string | undefined;

    try {
      const account = await createSignedInAccount(page);
      await addAddress(page.request, addressAt(shop.pincode));
      await openPage(page, '/bulk-quote');
      const first = requestRow(page, 1);
      await first.getByLabel('Or a description').fill('Brass name plate, engraved, 200 mm');
      await first.getByLabel('Packs').fill('3');
      await page.getByLabel('Delivery PIN code').fill(shop.pincode);
      await page.getByRole('button', { name: 'Send the request' }).click();
      await expect(page).toHaveURL(/notice=sent$/);
      const quotePage = new URL(page.url()).pathname;
      quoteId = quotePage.split('/').at(-1) ?? '';

      await openPage(staff.page, `/admin/quotes/${quoteId}`);
      await expect(staffMain).toContainText('Personal account');
      await draftRow(staff.page, 1).getByLabel('Price of one pack').fill('640');
      await staff.page
        .getByLabel('Delivery', { exact: true })
        .selectOption({ label: 'To be arranged' });
      await staff.page.getByLabel('Can be accepted until').fill(indiaDay(3));
      await staff.page.getByRole('button', { name: 'Save draft' }).click();
      await expect(staff.page.getByTestId('publish-consequence')).toContainText(
        'would make no order',
      );
      await staff.page.getByRole('button', { name: 'Publish revision 1' }).click();
      await expect(done(staff.page, 'Revision 1 has been published.')).toBeVisible();

      // The buyer is told what accepting leads to, and why, before accepting.
      await openPage(page, quotePage);
      const outcome = page.getByTestId('expected-outcome');
      await expect(outcome).toHaveAttribute('data-outcome', 'assisted_review');
      await expect(outcome).toContainText('no order is placed and nothing is charged now');
      await expect(outcome.getByRole('listitem')).toHaveText([
        'An item on this quotation is not in the store’s catalogue.',
        'Delivery is to be arranged.',
      ]);
      await expect(page.getByTestId('quote-delivery')).toHaveText('To be arranged');
      await expect(page.getByTestId('quote-totals')).toContainText('Total without delivery');
      await expectPageIsSound(page);
      await page.getByLabel('Your purchase-order reference').fill('PO-88');
      await agree(page).check();
      await page.getByRole('button', { name: 'Accept the quotation' }).click();

      await expect(page).toHaveURL(/notice=accepted$/);
      await expect(done(page, 'No order was placed and nothing was charged')).toBeVisible();
      await expect(status(page)).toHaveText('Accepted');
      await expect(page.getByTestId('quote-outcome')).toHaveText('To be arranged by our team');
      await expect(page.getByTestId('assisted-next')).toContainText('A member of staff gets in');
      await expect(main).toContainText('PO-88');
      expect(await ordersOf(page)).toEqual([]);
      await expectPageIsSound(page);
      await screenshot(page, 'quote-assisted');
      await waitForMail(account.email, /No order has been placed and nothing has been charged/);

      // Staff find it among what waits for them, and record what was arranged.
      const { quoteNumber } = await quoteOf(page.request, quoteId);
      await openPage(staff.page, `/admin/quotes?accepted=to_follow_up&q=${quoteNumber}`);
      const row = staff.page
        .getByTestId('quote-queue')
        .getByRole('row')
        .filter({ hasText: quoteNumber });
      await expect(row).toContainText('To follow up');
      await row.getByRole('link', { name: quoteNumber }).click();
      const acceptance = staffMain.getByRole('region', { name: 'The acceptance' });
      await expect(acceptance).toContainText('PO-88');
      await expect(acceptance).toContainText('14 Mill Road');
      await expectPageIsSound(staff.page);
      await screenshot(staff.page, 'staff-quote-follow-up');
      await acceptance.getByRole('button', { name: 'Mark as followed up' }).click();
      await expect(acceptance.getByLabel('What was arranged')).toHaveAttribute(
        'aria-invalid',
        'true',
      );
      await acceptance.getByLabel('What was arranged').fill('Plates go by the driver on site.');
      await acceptance.getByRole('button', { name: 'Mark as followed up' }).click();
      await expect(done(staff.page, 'The follow-up has been recorded.')).toBeVisible();
      await expect(acceptance).toContainText('Plates go by the driver on site.');
      await expect(acceptance.getByRole('button')).toHaveCount(0);
      await openPage(staff.page, `/admin/quotes?accepted=to_follow_up&q=${quoteNumber}`);
      await expect(staffMain).toContainText('No quotation matches');

      // The buyer sees that it was followed up, and not what staff wrote about it.
      await openPage(page, quotePage);
      await expect(page.getByTestId('assisted-next')).toContainText('followed this up with you');
      expect(await page.content()).not.toContain('Plates go by the driver');
    } finally {
      if (quoteId !== undefined) await closeQuote(quoteId);
      await closeShop(shop);
      await staff.close();
    }
    expect(expected(problems)).toEqual([]);
    expect(expected(staffProblems)).toEqual([]);
  });
});

test.describe('asking for a quotation', () => {
  test('a visitor reads how it works, signs in and comes back with the size filled in', async ({
    page,
  }) => {
    const problems = watchForProblems(page);
    const shop = await openShop();
    let quoteId: string | undefined;
    try {
      // A size sold on quotation only shows no price, and leads to the request.
      await sellOnQuotationOnly(shop);
      await openPage(page, `/p/${shop.product.slug}`);
      await expect(page.getByTestId('chosen-price')).toHaveText('Price on quotation');
      const main = page.getByRole('main');
      await expect(main.getByRole('button', { name: /^Add to cart/ })).toHaveCount(0);
      await main.getByRole('link', { name: 'Request a quotation for this size' }).click();
      await expect(page).toHaveURL(new RegExp(`/bulk-quote\\?sku=${shop.product.sku}$`));
      await expect(main).toContainText('Sign in to ask for a quotation');
      await expect(main.getByRole('button')).toHaveCount(0);
      await expectPageIsSound(page);
      await expect(main.getByRole('link', { name: 'Sign in' })).toHaveAttribute(
        'href',
        `/login?next=${encodeURIComponent(`/bulk-quote?sku=${shop.product.sku}`)}`,
      );

      await createSignedInAccount(page);
      await page.reload();
      await expect(requestRow(page, 1).getByLabel('Product code')).toHaveValue(shop.product.sku);
      await page.locator('html[data-hydrated="true"]').waitFor();
      await requestRow(page, 1).getByLabel('Packs').fill('6');
      await page.getByLabel('Delivery PIN code').fill(shop.pincode);
      await page.getByRole('button', { name: 'Send the request' }).click();
      await expect(page).toHaveURL(/notice=sent$/);
      quoteId = new URL(page.url()).pathname.split('/').at(-1);
      await expect(page.getByTestId('line-now')).toContainText('sold on quotation only');
    } finally {
      if (quoteId !== undefined) await closeQuote(quoteId);
      await closeShop(shop);
    }
    expect(expected(problems)).toEqual([]);
  });

  test('what is wrong with a request is said beside its row, and nothing is sent', async ({
    page,
  }) => {
    const problems = watchForProblems(page);
    const shop = await openShop();
    try {
      await createSignedInAccount(page);
      await openPage(page, '/bulk-quote');
      const send = page.getByRole('button', { name: 'Send the request' });
      const code = (row: number) => requestRow(page, row).getByLabel('Product code');
      const packs = (row: number) => requestRow(page, row).getByLabel('Packs');

      // Nothing at all.
      await send.click();
      await expect(code(1)).toHaveAttribute('aria-invalid', 'true');
      await expect(page.getByLabel('Delivery PIN code')).toHaveAttribute('aria-invalid', 'true');

      // The same code twice, a code and a description on one line, and no whole number.
      await code(1).fill(shop.product.sku);
      await packs(1).fill('0');
      await code(2).fill(shop.product.sku.toLowerCase());
      await packs(2).fill('2');
      await code(3).fill('DEMO-FF-5001');
      await requestRow(page, 3).getByLabel('Or a description').fill('A bolt');
      await packs(3).fill('1');
      await page.getByLabel('Delivery PIN code').fill('12');
      await send.click();
      await expect(packs(1)).toHaveAttribute('aria-invalid', 'true');
      await expect(code(2)).toHaveAccessibleDescription(/on item 1 already/);
      await expect(requestRow(page, 3).locator('[aria-invalid="true"]').first()).toBeVisible();

      // A code the store does not have: only the server knows, and its answer is beside row 2.
      await packs(1).fill('2');
      await code(2).fill('ZZQ-NOT-A-CODE');
      await requestRow(page, 3).getByLabel('Or a description').fill('');
      await page.getByLabel('Delivery PIN code').fill(shop.pincode);
      await send.click();
      await expect(page.getByRole('alert')).toContainText('Item 2, product code');
      await expect(code(2)).toHaveAccessibleDescription(/There is no such size in the store/);
      await expect(code(1)).toHaveValue(shop.product.sku);
      await expectPageIsSound(page);

      // More rows keep what was typed.
      await page.getByRole('link', { name: 'More rows' }).click();
      await expect(requestRow(page, 10)).toBeVisible();
      await expect(code(1)).toHaveValue(shop.product.sku);

      const { total } = await read<{ total: number }>(page.request, '/me/quotes');
      expect(total).toBe(0);
      await openPage(page, '/account/quotes');
      await expect(page.getByRole('heading', { name: 'No requests yet' })).toBeVisible();
    } finally {
      await closeShop(shop);
    }
    expect(expected(problems)).toEqual([]);
  });
});

test.describe('ending a request without an order', () => {
  test('the buyer declines one and withdraws another, and staff close a third', async ({
    page,
    browser,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    const shop = await openShop();
    const staff = await otherBrowser(browser, DEMO.sales);
    const opened: string[] = [];
    try {
      const account = await createSignedInAccount(page);
      const ask = async () => {
        const quote = await requestQuote(page.request, shop.pincode, [
          { sku: shop.product.sku, quantity: 5 },
        ]);
        opened.push(quote.id);
        return quote.id;
      };
      const main = page.getByRole('main');

      const declined = await ask();
      await publishRevision(declined, shopDraft(shop, 5, 20_000));
      await openPage(page, `/account/quotes/${declined}`);
      await page.getByLabel('Reason').fill('Bought elsewhere.');
      await page.getByRole('button', { name: 'Decline the quotation' }).click();
      await expect(page).toHaveURL(/notice=declined$/);
      await expect(status(page)).toHaveText('Declined');
      await expect(page.getByTestId('quote-history')).toContainText('Bought elsewhere.');
      // Nothing is left to do with it: the one button is the account menu's own.
      await expect(main.getByRole('button')).toHaveText(['Sign out']);
      await expectPageIsSound(page);

      const withdrawn = await ask();
      await openPage(page, `/account/quotes/${withdrawn}`);
      await page.getByRole('button', { name: 'Withdraw request' }).click();
      await expect(page).toHaveURL(/notice=withdrawn$/);
      await expect(status(page)).toHaveText('Withdrawn');
      await expect(main.getByRole('button')).toHaveText(['Sign out']);
      await expect(main.getByRole('link', { name: 'Send a new request' })).toBeVisible();

      const closed = await ask();
      await openPage(staff.page, `/admin/quotes/${closed}`);
      const close = staff.page.getByRole('region', { name: 'Close the request' });
      await close.getByRole('button', { name: 'Close the request' }).click();
      await expect(close.getByLabel('Reason for closing')).toHaveAttribute('aria-invalid', 'true');
      await close.getByLabel('Reason for closing').fill('We cannot supply this quantity.');
      await close.getByRole('button', { name: 'Close the request' }).click();
      await expect(done(staff.page, 'The request has been closed.')).toBeVisible();
      await expect(status(staff.page)).toHaveText('Closed by the store');
      await expect(staff.page.getByRole('button', { name: 'Save draft' })).toHaveCount(0);
      await openPage(page, `/account/quotes/${closed}`);
      await expect(status(page)).toHaveText('Closed by the store');
      await expect(main).toContainText('We cannot supply this quantity.');
      await waitForMail(account.email, /The reason: We cannot supply this quantity\./);

      // The list is narrowed by where a request stands.
      await openPage(page, '/account/quotes');
      await page
        .getByRole('navigation', { name: 'Filter by status' })
        .getByRole('link', { name: 'Withdrawn' })
        .click();
      await expect(page).toHaveURL(/status=withdrawn$/);
      await expect(main.locator('tbody tr')).toHaveCount(1);
      await openPage(page, '/account/quotes?status=accepted');
      await expect(main).toContainText('No request has this status');
      await openPage(page, '/account/quotes?page=9');
      await expect(main).toContainText('There is no such page of your requests');
      expect(await ordersOf(page)).toEqual([]);
    } finally {
      for (const id of opened) await closeQuote(id);
      await closeShop(shop);
      await staff.close();
    }
    expect(expected(problems)).toEqual([]);
  });
});

test.describe('blocked acceptance', () => {
  test('stale: an older revision is refused once a newer one exists', async ({ page }) => {
    test.slow();
    const problems = watchForProblems(page);
    const shop = await openShop();
    let quoteId: string | undefined;
    try {
      const { quote, addressId } = await quotedBuyer(page, shop);
      quoteId = quote.id;
      await openPage(page, `/account/quotes/${quote.id}`);
      await expect(page.getByTestId('quote-total')).toHaveText('₹1,860');
      await agree(page).check();
      // While the page is open, staff send another one.
      await publishRevision(quote.id, shopDraft(shop, 10, 19_000));
      await placeButton(page).click();

      await expect(page.getByRole('alert')).toContainText(
        'The store sent a newer quotation after this page was opened. Nothing was done.',
      );
      // The page now shows the one in force, and agreeing to it is still to be done.
      await expect(page.getByTestId('quote-total')).toHaveText('₹1,960');
      await expect(agree(page)).not.toBeChecked();
      await expectPageIsSound(page);
      await screenshot(page, 'quote-stale');

      // The same past the page: the first revision by its number and hash.
      const refused = await sendAcceptance(page.request, quote, addressId);
      expect(await problemOf(refused)).toEqual({ status: 409, code: 'QUOTE_REVISION_STALE' });
      expect(await ordersOf(page)).toEqual([]);
      expect((await quoteOf(page.request, quote.id)).status).toBe('quoted');
    } finally {
      if (quoteId !== undefined) await closeQuote(quoteId);
      await closeShop(shop);
    }
    expect(expected(problems)).toEqual([]);
  });

  test('duplicate: accepting twice makes one order, at the quoted price whatever the store asks now', async ({
    page,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    const shop = await openShop();
    let quoteId: string | undefined;
    try {
      const { quote, addressId } = await quotedBuyer(page, shop);
      quoteId = quote.id;
      // The store's price goes up after the quotation was sent. The quotation stands.
      await setPrice(shop, 30_000);

      // Open in two windows; the second still offers what the first has accepted.
      const second = await page.context().newPage();
      await openPage(second, `/account/quotes/${quote.id}`);
      await openPage(page, `/account/quotes/${quote.id}`);
      await agree(page).check();
      await placeButton(page).click();
      await expect(page).toHaveURL(/\/checkout\/order\//);
      await expect(page.getByTestId('amount-to-pay')).toHaveText('₹1,860');
      await agree(second).check();
      await placeButton(second).click();
      await expect(second.getByTestId('quote-refused')).toContainText(
        'the quotation was already accepted',
      );
      await expect(status(second)).toHaveText('Accepted');
      await second.close();
      const [order, ...more] = await ordersOf(page);
      expect(more).toEqual([]);

      // Another key past the page is refused as well.
      const again = await sendAcceptance(page.request, quote, addressId);
      expect(await problemOf(again)).toEqual({ status: 409, code: 'QUOTE_NOT_OPEN' });

      // Cancelled unpaid, the order leads back to the quotation, which can be accepted again.
      await page.getByRole('button', { name: 'Cancel order' }).click();
      await expect(page.getByTestId('order-status')).toHaveText('Cancelled');
      await page.getByRole('main').getByRole('link', { name: 'Go to the quotation' }).click();
      await expect(status(page)).toHaveText('Quotation ready');
      await expect(placeButton(page)).toBeVisible();

      // One key sent twice is one acceptance: the same order comes back.
      const reopened = await quoteOf(page.request, quote.id);
      const key = randomUUID();
      const once = await sendAcceptance(page.request, reopened, addressId, key);
      expect(once.status()).toBe(200);
      const twice = await sendAcceptance(page.request, reopened, addressId, key);
      expect(twice.status()).toBe(200);
      expect(twice.headers()['idempotent-replayed']).toBe('true');
      const placed = ((await once.json()) as QuoteAnswer).accepted?.order?.id ?? '';
      expect(((await twice.json()) as QuoteAnswer).accepted?.order?.id).toBe(placed);
      expect(placed).not.toBe(order?.id);
      expect(await ordersOf(page)).toHaveLength(2);
    } finally {
      for (const order of await ordersOf(page)) await cancelOrder(page.request, order.id);
      if (quoteId !== undefined) await closeQuote(quoteId);
      await closeShop(shop);
    }
    expect(expected(problems)).toEqual([]);
  });

  test('unavailable stock: refused when the goods are gone, and possible again when they are back', async ({
    page,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    const shop = await openShop({ stock: 10 });
    let quoteId: string | undefined;
    try {
      const { quote, addressId } = await quotedBuyer(page, shop);
      quoteId = quote.id;
      await openPage(page, `/account/quotes/${quote.id}`);
      await agree(page).check();
      await countStock(shop, 3);
      await placeButton(page).click();
      await expect(page.getByTestId('quote-refused')).toContainText(
        'The store cannot supply everything on this quotation now.',
      );
      const blocked = page.getByTestId('accept-blocked');
      await expect(blocked).toHaveAttribute('data-code', 'INSUFFICIENT_STOCK');
      // It never says how many there are.
      expect(await page.getByRole('main').innerText()).not.toMatch(/\b3 packs?\b/);
      await expect(agree(page)).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Ask for changes' })).toBeVisible();
      await expectPageIsSound(page);
      await screenshot(page, 'quote-no-stock');
      const refused = await sendAcceptance(page.request, quote, addressId);
      expect(await problemOf(refused)).toEqual({ status: 409, code: 'INSUFFICIENT_STOCK' });

      await countStock(shop, 10);
      await openPage(page, `/account/quotes/${quote.id}`);
      await expect(blocked).toHaveCount(0);
      await expect(placeButton(page)).toBeVisible();
      expect(await ordersOf(page)).toEqual([]);
    } finally {
      if (quoteId !== undefined) await closeQuote(quoteId);
      await closeShop(shop);
    }
    expect(expected(problems)).toEqual([]);
  });

  test('an offer that was withdrawn, and an outcome that changed while the page was open', async ({
    page,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    const shop = await openShop();
    let quoteId: string | undefined;
    try {
      const { quote } = await quotedBuyer(page, shop);
      quoteId = quote.id;

      // The delivery method is switched off: accepting would no longer place an order, so
      // the buyer is asked again.
      await openPage(page, `/account/quotes/${quote.id}`);
      await agree(page).check();
      await stopDelivering(shop);
      await placeButton(page).click();
      await expect(page.getByRole('alert')).toContainText(
        'What accepting leads to has changed since the page was shown to you.',
      );
      const outcome = page.getByTestId('expected-outcome');
      await expect(outcome).toHaveAttribute('data-outcome', 'assisted_review');
      await expect(outcome).toContainText('The delivery method quoted is not offered at present.');
      await expect(agree(page)).not.toBeChecked();
      expect((await quoteOf(page.request, quote.id)).status).toBe('quoted');
      await closeQuote(quote.id);
    } finally {
      if (quoteId !== undefined) await closeQuote(quoteId);
      await closeShop(shop);
    }

    const other = await openShop();
    try {
      const { id } = await requestQuote(page.request, other.pincode, [
        { sku: other.product.sku, quantity: 2 },
      ]);
      quoteId = id;
      await addAddress(page.request, addressAt(other.pincode));
      await publishRevision(id, shopDraft(other, 2, 18_000));
      await openPage(page, `/account/quotes/${id}`);
      await agree(page).check();
      await withdrawProduct(other);
      await placeButton(page).click();
      await expect(page.getByTestId('quote-refused')).toContainText(
        'A size on this quotation can no longer be ordered.',
      );
      await expect(page.getByTestId('accept-blocked')).toHaveAttribute(
        'data-code',
        'QUOTE_LINE_UNAVAILABLE',
      );
      await expect(page.getByTestId('line-now')).toHaveText('Now: not on sale at present.');
      await expectPageIsSound(page);
      expect(await ordersOf(page)).toEqual([]);
    } finally {
      await closeQuote(quoteId);
      await closeShop(other);
    }
    expect(expected(problems)).toEqual([]);
  });

  test('unauthorised company access: a suspended business cannot accept, and another business sees nothing', async ({
    page,
    browser,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    const shop = await openShop();
    const other = await otherBrowser(browser);
    let quoteId: string | undefined;
    try {
      const { business } = await createBusinessBuyer(page);
      const addressId = await addAddress(page.request, addressAt(shop.pincode));
      const { id } = await requestQuote(page.request, shop.pincode, [
        { sku: shop.product.sku, quantity: 10 },
      ]);
      quoteId = id;
      await publishRevision(id, shopDraft(shop, 10, 18_000));
      const quote = await quoteOf(page.request, id);

      // A member of another verified business, by the address of the page and past it.
      await createBusinessBuyer(other.page);
      for (const path of [`/account/quotes/${id}`, `/account/quotes/${id}/revisions/1`]) {
        const response = await openPage(other.page, path);
        expect(response?.status(), path).toBe(404);
        expect(await other.page.content(), path).not.toContain(quote.quoteNumber);
      }
      const theirAddress = await addAddress(other.page.request, addressAt(shop.pincode));
      const stolen = await sendAcceptance(other.page.request, quote, theirAddress);
      expect(await problemOf(stolen)).toEqual({ status: 404, code: 'NOT_FOUND' });
      for (const [step, body] of [
        ['decline', { revisionNo: 1 }],
        ['request-changes', { revisionNo: 1, note: 'Send it to me' }],
        ['withdraw', undefined],
      ] as const) {
        const response = await apiSend(
          other.page.request,
          'POST',
          `/me/quotes/${id}/${step}`,
          body,
        );
        expect(response.status(), step).toBe(404);
      }
      expect((await read<{ total: number }>(other.page.request, '/me/quotes')).total).toBe(0);

      // The buyer's own business is suspended while the page is open.
      await openPage(page, `/account/quotes/${id}`);
      await expect(page.getByRole('main')).toContainText(business.name);
      await agree(page).check();
      await reviewBusiness(business.id, 'suspend');
      await placeButton(page).click();
      await expect(page.getByTestId('quote-refused')).toContainText(
        'a business you can no longer act for, or that is no longer verified',
      );
      await expect(page.getByTestId('accept-blocked')).toHaveAttribute(
        'data-code',
        'QUOTE_COMPANY_ACCESS',
      );
      await expectPageIsSound(page);
      const refused = await sendAcceptance(page.request, quote, addressId);
      expect(await problemOf(refused)).toEqual({ status: 403, code: 'QUOTE_COMPANY_ACCESS' });
      expect(await ordersOf(page)).toEqual([]);
    } finally {
      if (quoteId !== undefined) await closeQuote(quoteId);
      await closeShop(shop);
      await other.close();
    }
    expect(expected(problems, 403)).toEqual([]);
  });
});

test.describe('the quotation desk', () => {
  test('is closed to customers and other roles, and read-only for order and support staff', async ({
    page,
  }) => {
    test.slow();
    const shop = await openShop();
    let quoteId: string | undefined;
    try {
      await createSignedInAccount(page);
      const { id, quoteNumber } = await requestQuote(page.request, shop.pincode, [
        { sku: shop.product.sku, quantity: 5 },
      ]);
      quoteId = id;
      const refused = async () => {
        for (const path of ['/admin/quotes', `/admin/quotes/${id}`]) {
          const response = await openPage(page, path);
          expect(response?.status(), path).toBe(403);
          await expect(page.getByRole('heading', { level: 1 })).toHaveText(
            'This page is not available to your account',
          );
          expect(await page.content(), path).not.toContain(quoteNumber);
        }
        const answer = await page.request.get(`/api/v1/admin/quotes/${id}`);
        expect(await problemOf(answer)).toEqual({ status: 403, code: 'FORBIDDEN' });
      };
      // Even the buyer who asked.
      await refused();
      for (const role of [DEMO.catalogue, DEMO.inventory]) {
        await signInAsDemo(page, role);
        await refused();
      }

      await publishRevision(id, shopDraft(shop, 5, 18_000));
      for (const role of [DEMO.orders, DEMO.support]) {
        await signInAsDemo(page, role);
        expect((await openPage(page, `/admin/quotes/${id}`))?.status()).toBe(200);
        const main = page.getByRole('main');
        await expect(main).toContainText('Only sales staff and administrators can write');
        await expect(page.getByTestId('revision-1')).toContainText('₹960');
        await expect(main.getByRole('button')).toHaveCount(0);
        await expect(main.locator('form, textarea')).toHaveCount(0);
        await expectPageIsSound(page);

        const closing = await apiSend(page.request, 'POST', `/admin/quotes/${id}/close`, {
          reason: 'Closed without the role',
        });
        expect(await problemOf(closing)).toEqual({ status: 403, code: 'FORBIDDEN' });
        // The page's own action, posted past the page.
        const origin = siteOrigin();
        await openPage(page, '/admin/quotes');
        const token = await page.locator('input[name="_csrf"]').first().inputValue();
        const posted = await page.request.post(`/admin/quotes/${id}`, {
          headers: { Origin: origin },
          form: { _csrf: token, _intent: 'close', reason: 'Closed without the role' },
        });
        expect(posted.status()).toBe(403);
      }

      await signInAsDemo(page, DEMO.admin);
      await openPage(page, `/admin/quotes/${id}`);
      await expect(page.getByRole('button', { name: 'Save draft' })).toBeVisible();
      await expect(status(page)).toHaveText('Quotation ready');
      expect((await openPage(page, `/admin/quotes/${randomUUID()}`))?.status()).toBe(404);
    } finally {
      if (quoteId !== undefined) await closeQuote(quoteId);
      await closeShop(shop);
    }
  });

  test('a draft a colleague changed is neither overwritten nor published unseen', async ({
    page,
    browser,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    const shop = await openShop();
    const buyer = await otherBrowser(browser);
    let quoteId: string | undefined;
    try {
      const { id } = await requestQuote(buyer.page.request, shop.pincode, [
        { sku: shop.product.sku, quantity: 5 },
      ]);
      quoteId = id;
      await signInAsDemo(page, DEMO.sales);
      await openPage(page, `/admin/quotes/${id}`);
      await draftRow(page, 1).getByLabel('Price of one pack').fill('150');
      await page.getByLabel('Delivery', { exact: true }).selectOption({ label: 'To be arranged' });
      await page.getByLabel('Can be accepted until').fill(indiaDay(2));
      await saveDraft(id, shopDraft(shop, 5, 18_000));
      await page.getByRole('button', { name: 'Save draft' }).click();
      await expect(page.getByRole('alert')).toContainText('Nothing of yours was saved.');
      const saved = page.getByRole('region', { name: 'The draft as saved' });
      await expect(saved.getByTestId('quote-total')).toHaveText('₹960');
      await expect(draftRow(page, 1).getByLabel('Price of one pack')).toHaveValue('150');

      // The draft shown is changed again before "Publish" is pressed.
      await saveDraft(id, shopDraft(shop, 5, 19_000));
      await saved.getByRole('button', { name: 'Publish revision 1' }).click();
      await expect(page.getByRole('alert')).toContainText('so it was not published');
      await expect(saved.getByTestId('quote-total')).toHaveText('₹1,010');
      expect((await quoteOf(buyer.page.request, id)).status).toBe('submitted');

      // The buyer withdraws. What the open page still offers is refused, in words.
      await apiSend(buyer.page.request, 'POST', `/me/quotes/${id}/withdraw`);
      await saved.getByRole('button', { name: 'Publish revision 1' }).click();
      await expect(page.getByRole('alert')).toContainText('This can no longer be done');
      await expect(status(page)).toHaveText('Withdrawn');
      await expectPageIsSound(page);
    } finally {
      if (quoteId !== undefined) await closeQuote(quoteId);
      await closeShop(shop);
      await buyer.close();
    }
    expect(expected(problems)).toEqual([]);
  });
});

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });

  test('a request is sent, listed, found by staff and accepted with ordinary forms', async ({
    page,
  }) => {
    test.slow();
    const shop = await openShop();
    let quoteId: string | undefined;
    try {
      const account = await createSignedInAccount(page);
      await addAddress(page.request, addressAt(shop.pincode));
      await page.goto('/bulk-quote');
      await requestRow(page, 1).getByLabel('Product code').fill(shop.product.sku);
      await requestRow(page, 1).getByLabel('Packs').fill('10');
      await page.getByLabel('Delivery PIN code').fill(shop.pincode);
      await page.getByRole('button', { name: 'Send the request' }).click();
      await expect(page).toHaveURL(/notice=sent$/);
      const quotePage = new URL(page.url()).pathname;
      quoteId = quotePage.split('/').at(-1) ?? '';
      const { quoteNumber } = await quoteOf(page.request, quoteId);
      await publishRevision(quoteId, shopDraft(shop, 10, 18_000));

      await signInAsDemo(page, DEMO.sales);
      await page.goto('/admin/quotes');
      await page.getByRole('link', { name: 'Quotation ready', exact: true }).click();
      await page.getByLabel('Find by part of a quotation number').fill(quoteNumber);
      await page.getByRole('button', { name: 'Find' }).click();
      await expect(page).toHaveURL(/status=quoted/);
      await expect(page.getByTestId('quote-queue').locator('tbody tr')).toHaveCount(1);

      await signIn(page, account.email);
      await page.goto(`/account/quotes?status=quoted`);
      await page.getByRole('link', { name: quoteNumber }).click();
      await agree(page).check();
      await placeButton(page).click();
      await expect(page).toHaveURL(/\/checkout\/order\/.*notice=placed$/);
      await expect(page.getByTestId('amount-to-pay')).toHaveText('₹1,860');
      for (const order of await ordersOf(page)) await cancelOrder(page.request, order.id);
    } finally {
      if (quoteId !== undefined) await closeQuote(quoteId);
      await closeShop(shop);
    }
  });
});
