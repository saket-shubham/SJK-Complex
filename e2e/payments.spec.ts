import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import {
  addAddress,
  asAccount,
  createSignedInAccount,
  mailCount,
  signInAsDemo,
  siteOrigin,
  waitForMail,
} from './accounts.js';
import { DEMO, DEMO_PASSWORD } from './settings.js';
import {
  addressAt,
  addToCart,
  cancelOrder,
  closeShop,
  deliverOrder,
  openShop,
  payFor,
  placeOrder,
  read,
  send,
  sent,
  simulatePayment,
  SIMULATOR_LATE_SECONDS,
  waitForOrder,
  type OrderAnswer,
  type PlacedOrder,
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

// Phase 8 gate, as a buyer and the staff meet it: an order is paid for through the payment
// simulator (which moves no money), confirmed only when the provider's signed message says
// so, packed, sent and delivered by staff, partly returned and refunded. Beside the good
// path: a payment that fails, one left unfinished, one reported twice, one for another
// amount, one that arrives after the order was closed, a paid order that is cancelled, and
// what another buyer and staff without the role may not see or do.
//
// What several requests at once can and cannot do, bad signatures, the bounds of a refund
// and what the database refuses are shown against the database itself
// (apps/api/test/payments.int-spec.ts and returns.int-spec.ts).
//
// Each test opens a shop of its own (e2e/shop.ts) and closes it. An order that was sent
// cannot be cancelled and stays, as every such order does; every other order is cancelled.

// Long tests over several pages and two browsers. They run one after another.
test.describe.configure({ mode: 'default' });

/** A refused form is answered with 409 or 422, which the browser notes on its console. */
const expected = (problems: string[]): string[] =>
  problems.filter(
    (problem) => !problem.includes('status of 422') && !problem.includes('status of 409'),
  );

async function expectPageIsSound(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await expectNoAccessibilityViolations(page);
  // No stock figure, no delivery time, no "free delivery", nothing about payment security.
  expect(unfoundedClaimsIn(await page.getByRole('main').innerText())).toEqual([]);
}

/** Words that would say an order has been paid for. */
const SAYS_PAID =
  /payment (was |is |has been )?(successful|received|confirmed|complete)|thank you for your payment|\bpaid\b(?! for)/i;

/** Anything a payment page of a real provider would ask for. The store's pages ask for none. */
const CARD_FIELDS =
  'input[autocomplete^="cc-"], input[name*="card" i], input[name*="cvv" i], input[name*="upi" i], input[type="password"]';

const status = (page: Page): Locator => page.getByTestId('order-status');

/** The notice above a staff page, about what was just done. */
const done = (page: Page, text: string): Locator =>
  page.getByRole('main').getByRole('status').filter({ hasText: text });

/**
 * A buyer with an address at the shop's PIN code and an order for `packs` packs. `letters`
 * is how many emails the account had before the order: the ones about registering.
 */
async function buyerWithOrder(
  page: Page,
  shop: Shop,
  packs: number,
): Promise<{ email: string; order: PlacedOrder; letters: number }> {
  const account = await createSignedInAccount(page);
  const letters = await mailCount(account.email);
  await addAddress(page.request, addressAt(shop.pincode));
  await addToCart(page.request, shop.product.sku, packs);
  const order = await placeOrder(page.request);
  return { email: account.email, order, letters };
}

/** A browser of somebody else's: a member of staff, or another buyer. */
async function anotherBrowser(
  browser: Browser,
  signInAs?: { email: string },
): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ baseURL: siteOrigin() });
  const page = await context.newPage();
  if (signInAs !== undefined) await signInAsDemo(page, signInAs);
  else await createSignedInAccount(page, 'Bela Other');
  return { page, close: () => context.close() };
}

/** Presses "Pay now" on the order's page and waits for the simulator's page. */
async function goToPay(page: Page, orderId: string): Promise<string> {
  await openPage(page, `/checkout/order/${orderId}`);
  await page.getByRole('button', { name: 'Pay now' }).click();
  await expect(page).toHaveURL(/\/sandbox\/payment\/[A-Za-z0-9_-]{16,64}$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Payment simulator');
  return new URL(page.url()).pathname;
}

/** Chooses what the simulated provider reports. */
async function report(page: Page, outcome: string | RegExp): Promise<void> {
  await page
    .getByTestId('simulator-outcomes')
    .getByRole('button', { name: outcome, exact: true })
    .click();
}

/** Reloads the page until `locator` reads as `text`: the store hears from the provider by message. */
async function expectAfterReload(page: Page, locator: Locator, text: string | RegExp) {
  await expect
    .poll(
      async () => {
        await page.reload();
        // The text as it is written, not as a badge's capitals show it.
        return (await locator.count()) === 0 ? '' : ((await locator.first().textContent()) ?? '');
      },
      { message: `the page comes to say ${String(text)}`, timeout: 30_000, intervals: [1_000] },
    )
    .toMatch(
      typeof text === 'string' ? new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) : text,
    );
  await page.locator('html[data-hydrated="true"]').waitFor();
}

test.describe('paying for an order', () => {
  test('through the simulator confirms it, and staff pack, send and deliver it; goods come back and are refunded', async ({
    page,
    browser,
  }) => {
    test.setTimeout(300_000);
    const problems = watchForProblems(page);
    const shop = await openShop({ stock: 5 });
    const staff = await anotherBrowser(browser, DEMO.orders);
    const staffProblems = watchForProblems(staff.page);

    try {
      // Three packs at ₹210 and ₹60 for the delivery: ₹690.
      const { email, order, letters } = await buyerWithOrder(page, shop, 3);
      const main = page.getByRole('main');

      // The order's page offers to pay, says what it comes to and that no money moves.
      await openPage(page, `/checkout/order/${order.id}`);
      await expect(status(page)).toHaveText('Waiting for payment');
      const pay = page.getByTestId('pay-section');
      await expect(page.getByTestId('amount-to-pay')).toHaveText('₹690');
      await expect(pay).toContainText('No payment has been taken yet.');
      await expect(pay.getByTestId('simulator-note')).toContainText('No money moves.');
      expect(await main.innerText()).not.toMatch(SAYS_PAID);
      await expectPageIsSound(page);
      await screenshot(page, 'order-to-pay');

      // "Pay now" leads to the simulator's page, which asks for nothing about a card or a bank.
      await page.getByRole('button', { name: 'Pay now' }).click();
      await expect(page).toHaveURL(/\/sandbox\/payment\/[A-Za-z0-9_-]{16,64}$/);
      const simulatorPath = new URL(page.url()).pathname;
      await page.locator('html[data-hydrated="true"]').waitFor();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Payment simulator');
      await expect(page.getByTestId('simulator-notice')).toContainText('no money moves');
      await expect(page.getByTestId('simulator-amount')).toHaveText('₹690');
      await expect(main).toContainText(order.orderNumber);
      await expect(main.locator(CARD_FIELDS)).toHaveCount(0);
      await expect(main.locator('input:not([type="hidden"]), select, textarea')).toHaveCount(0);
      await expect(page.getByTestId('simulator-outcomes').getByRole('button')).toHaveCount(6);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
        'content',
        'noindex, nofollow',
      );
      await expectPageIsSound(page);
      await screenshot(page, 'payment-simulator');

      // The provider reports success. The store confirms the order when that message arrives,
      // and only then does a page say so.
      await report(page, 'Payment succeeds');
      await expect(page).toHaveURL(new RegExp(`/order-confirmation/${order.id}$`), {
        timeout: 30_000,
      });
      await page.locator('html[data-hydrated="true"]').waitFor();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        `Order ${order.orderNumber} is confirmed`,
      );
      await expect(page.getByTestId('order-confirmed')).toContainText(
        'The payment was received and your order is confirmed',
      );
      await expect(page.getByTestId('amount-paid')).toHaveText('₹690');
      await expect(status(page)).toHaveText('Paid, to be packed');
      await expect(main.getByTestId('simulator-note')).toContainText('No money moved.');
      await expectPageIsSound(page);
      await screenshot(page, 'order-confirmed');

      const confirmed = await waitForMail(email, /We have received your payment of ₹690\.00/);
      expect(confirmed.subject).toBe(`Order ${order.orderNumber} is confirmed`);
      expect(confirmed.text).toContain('This was a simulated payment: no money moved.');

      // The simulator's page was used: it offers nothing a second time.
      await openPage(page, simulatorPath);
      await expect(page.getByTestId('simulator-closed')).toContainText(
        'This payment page has been used',
      );
      await expect(page.getByTestId('simulator-outcomes')).toHaveCount(0);

      // A paid order lives in the account. The pages of an unpaid one lead there.
      await openPage(page, `/checkout/order/${order.id}`);
      await expect(page).toHaveURL(new RegExp(`/account/orders/${order.id}$`));
      await expect(page.getByRole('heading', { level: 1 })).toContainText(order.orderNumber);
      await expect(page.getByTestId('payment-state')).toHaveText('Paid');
      await expect(page.getByTestId('payment-facts')).toContainText('₹690');
      await expect(page.getByTestId('order-timeline').getByRole('listitem')).toHaveText([
        /Order placed.*by you/s,
        /Payment received, order confirmed/,
      ]);
      await expect(page.getByRole('button', { name: 'Cancel order' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Return goods' })).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Pay now' })).toHaveCount(0);
      await expectPageIsSound(page);
      await screenshot(page, 'account-order-paid');

      // The order summary is a copy of what was paid for, and not a tax invoice.
      await page.getByTestId('order-actions').getByRole('link', { name: 'Order summary' }).click();
      await expect(page).toHaveURL(new RegExp(`/account/orders/${order.id}/summary$`));
      const summary = page.getByTestId('order-summary');
      await expect(page.getByTestId('not-a-tax-invoice')).toHaveText(
        'Order summary. This is not a tax invoice.',
      );
      await expect(summary.getByRole('heading', { level: 2 })).toHaveText(
        /^Order summary OS-[0-9A-Z]{5}-[0-9A-Z]{5}$/,
      );
      await expect(summary).toContainText(order.orderNumber);
      await expect(summary).toContainText(shop.product.sku);
      await expect(summary).toContainText('3 packs at ₹210 per piece, demo price');
      await expect(summary.getByTestId('order-total')).toHaveText('₹690');
      await expect(summary).toContainText(`Cartpur, Karnataka ${shop.pincode}`);
      await expect(summary).toContainText('It is not a legal name.');
      await expect(summary.getByTestId('simulator-note')).toContainText('No money moved.');
      // No tax is worked out, and no tax number is given.
      expect(await summary.innerText()).not.toMatch(/GSTIN|CGST|SGST|IGST|HSN|tax invoice no/i);
      await expect(page.getByRole('button', { name: 'Print' })).toBeVisible();
      await expectPageIsSound(page);
      await screenshot(page, 'order-summary');

      // The list of the buyer's orders has it.
      await openPage(page, '/account/orders');
      const row = main.getByRole('row').filter({ hasText: order.orderNumber });
      await expect(row).toContainText('Paid, to be packed');
      await expect(row).toContainText('₹690');
      await expect(row).toContainText('Demo');
      await expectPageIsSound(page);
      await screenshot(page, 'account-orders');

      // Order staff find the order and start to pack it.
      await openPage(staff.page, '/admin/orders');
      await staff.page.getByLabel('Find by part of an order reference').fill(order.orderNumber);
      await staff.page.getByRole('button', { name: 'Find' }).click();
      await expect(staff.page).toHaveURL(/\/admin\/orders\?q=SO-/);
      const found = staff.page.getByRole('row').filter({ hasText: order.orderNumber });
      await expect(found).toHaveCount(1);
      await expect(found).toContainText('Paid, to be packed');
      await found.getByRole('link', { name: order.orderNumber }).click();
      await expect(staff.page).toHaveURL(new RegExp(`/admin/orders/${order.id}$`));
      await expect(staff.page.getByRole('heading', { level: 1 })).toHaveText(
        `Order ${order.orderNumber}`,
      );
      const staffMain = staff.page.getByRole('main');
      await expect(staffMain).toContainText('It holds sample data');
      await expect(staff.page.getByTestId('payments')).toContainText('Received');
      await expect(staff.page.getByRole('button', { name: 'Hand to the carrier' })).toHaveCount(0);
      await expectPageIsSound(staff.page);
      await screenshot(staff.page, 'staff-order-paid');

      await staff.page.getByRole('button', { name: 'Start packing' }).click();
      await expect(done(staff.page, 'Packing has started.')).toBeVisible();
      await expect(status(staff.page)).toHaveText('Being packed');

      // From now on the buyer cannot cancel.
      await openPage(page, `/account/orders/${order.id}`);
      await expect(status(page)).toHaveText('Being packed');
      await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);
      await expect(page.getByTestId('shipment-facts')).toContainText('Being packed');

      // Since Phase 10 the parcels of these tests are booked with the carrier simulator, which
      // contacts nobody and makes up a reference (playwright.config.ts). Typing a carrier and
      // its reference by hand, as a real site does, is followed in manual-carrier.spec.ts.
      await staff.page.getByRole('button', { name: 'Hand to the carrier simulator' }).click();
      await expect(done(staff.page, 'no carrier was contacted')).toBeVisible();
      await expect(status(staff.page)).toHaveText('Sent');
      const booked = (await staff.page.getByTestId('shipment').innerText()).match(
        /DEMO-[0-9A-F]{12}-1/,
      )?.[0];
      expect(booked).toBeDefined();
      const reference = booked ?? '';
      await expect(staff.page.getByTestId('shipment')).toContainText('Carrier simulator (demo)');
      await expect(staff.page.getByRole('button', { name: 'Cancel the order' })).toHaveCount(0);

      const sentMail = await waitForMail(
        email,
        /has been handed to the carrier, Carrier simulator \(demo\)/,
      );
      expect(sentMail.subject).toBe(`Order ${order.orderNumber} has been sent`);

      await page.reload();
      await expect(status(page)).toHaveText('Sent');
      const shipment = page.getByTestId('shipment-facts');
      await expect(shipment).toContainText('Carrier simulator (demo)');
      await expect(shipment).toContainText(reference);
      await expect(shipment).toContainText('The store states no delivery time');
      await expect(page.getByRole('link', { name: 'Return goods' })).toHaveCount(0);
      await page.locator('html[data-hydrated="true"]').waitFor();
      await expectPageIsSound(page);
      await screenshot(page, 'account-order-sent');

      await staff.page.getByRole('button', { name: 'Mark as delivered' }).click();
      await expect(done(staff.page, 'marked as delivered')).toBeVisible();
      await expect(status(staff.page)).toHaveText('Delivered');
      // Placed, paid for, packing, sent, delivered.
      await expect(staff.page.getByTestId('order-history')).toContainText('5 steps');
      await expectPageIsSound(staff.page);
      await screenshot(staff.page, 'staff-order-delivered');
      await waitForMail(
        email,
        new RegExp(`Order ${order.orderNumber} has been recorded as delivered`),
      );

      // A delivered order can be returned, in part, by line and number of packs.
      await openPage(page, `/account/orders/${order.id}`);
      await expect(status(page)).toHaveText('Delivered');
      await expect(main).toContainText('A return can be asked for until');
      await page.getByTestId('order-actions').getByRole('link', { name: 'Return goods' }).click();
      await expect(page).toHaveURL(new RegExp(`/account/returns/new\\?order=${order.id}$`));
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Return goods');
      const packs = page.getByLabel('Packs to return');
      await expect(packs).toHaveValue('0');
      await expect(page.getByTestId('returnable-lines')).toContainText('From 0 to 3.');
      await expectPageIsSound(page);
      await screenshot(page, 'return-form');

      // More packs than were ordered, and no reason: refused beside the fields.
      await packs.fill('4');
      await page.getByRole('button', { name: 'Ask for the return' }).click();
      await expect(packs).toHaveAttribute('aria-invalid', 'true');
      await expect(page.getByLabel('Reason')).toHaveAttribute('aria-invalid', 'true');
      await expect(page).toHaveURL(/\/account\/returns\/new/);

      await packs.fill('2');
      await page.getByLabel('Reason').selectOption({ label: 'Arrived damaged' });
      await page.getByLabel('Note').fill('Two crates arrived cracked at one corner.');
      await page.getByRole('button', { name: 'Ask for the return' }).click();
      await expect(page).toHaveURL(/\/account\/returns\?notice=requested$/);
      const mine = page.getByTestId('return').filter({ hasText: order.orderNumber });
      await expect(mine.getByTestId('return-state')).toHaveText('Waiting for the store');
      // Two packs at the order's price. The delivery charge is not part of it.
      await expect(mine).toContainText('₹420');
      await expect(mine).toContainText('None yet');
      await expectPageIsSound(page);
      await screenshot(page, 'returns-requested');

      // Staff accept it, and nothing is refunded before the goods are back.
      await openPage(staff.page, '/admin/returns?state=requested');
      await expect(staff.page.getByRole('heading', { level: 1 })).toHaveText('Returns');
      await openPage(staff.page, `/admin/orders/${order.id}`);
      await staffMain.getByRole('link', { name: /^Return asked for on/ }).click();
      await expect(staff.page).toHaveURL(/\/admin\/returns\/[0-9a-f-]{36}$/);
      await expect(staff.page.getByRole('heading', { level: 1 })).toHaveText(
        `Return for order ${order.orderNumber}`,
      );
      await expect(staff.page.getByTestId('return-state')).toContainText('Waiting for the store');
      await expect(staff.page.getByTestId('goods-value')).toHaveText('₹420');
      await expect(staffMain).toContainText('Two crates arrived cracked at one corner.');
      await expect(staff.page.getByRole('button', { name: 'Goods received: refund' })).toHaveCount(
        0,
      );
      await expectPageIsSound(staff.page);
      await screenshot(staff.page, 'staff-return-requested');

      await staff.page
        .getByLabel('Note to the buyer')
        .fill('Please hand the crates to our driver.');
      await staff.page.getByRole('button', { name: 'Accept the return' }).click();
      await expect(done(staff.page, 'The return has been accepted.')).toBeVisible();
      await expect(staff.page.getByTestId('return-state')).toContainText('Accepted');
      await expect(staff.page.getByTestId('refund')).toHaveCount(0);
      await waitForMail(email, /Your return for order .* has been accepted/);

      await openPage(page, '/account/returns');
      await expect(mine.getByTestId('return-state')).toHaveText('Accepted: send the goods back');
      await expect(mine).toContainText('Please hand the crates to our driver.');

      // The goods come back: their value is refunded, once, by the provider's own message.
      await staff.page.getByRole('button', { name: 'Goods received: refund' }).click();
      await expect(done(staff.page, 'recorded as received')).toBeVisible();
      await expect(staff.page.getByTestId('refund')).toContainText('₹420');
      await expect(staff.page.getByRole('button', { name: 'Goods received: refund' })).toHaveCount(
        0,
      );

      await expectAfterReload(page, mine.getByTestId('return-state'), /^Refunded$/);
      await expect(mine.getByTestId('return-refund')).toHaveText('₹420: Refunded');
      await expectPageIsSound(page);
      await screenshot(page, 'returns-refunded');
      const refundMail = await waitForMail(email, /confirmed a refund of ₹420\.00/);
      expect(refundMail.subject).toBe(`Refund for order ${order.orderNumber}`);

      // The order shows what went back; one pack can still be returned, and no more.
      await openPage(page, `/account/orders/${order.id}`);
      await expect(page.getByTestId('payment-facts')).toContainText('Refunded');
      await expect(page.getByTestId('refund-amount')).toHaveText('₹420');
      await expect(page.getByTestId('order-returns')).toContainText('Refunded');
      await page.getByTestId('order-actions').getByRole('link', { name: 'Return goods' }).click();
      await expect(page.getByTestId('returnable-lines')).toContainText('From 0 to 1.');

      // Each letter went out once: confirmed, sent, delivered, return accepted, refund.
      expect(await mailCount(email)).toBe(letters + 5);
    } finally {
      await staff.close();
      await closeShop(shop);
    }
    expect(expected(problems)).toEqual([]);
    expect(expected(staffProblems)).toEqual([]);
  });

  test('that fails or is left unfinished takes nothing; one reported twice confirms once; a paid order is cancelled and refunded', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const problems = watchForProblems(page);
    const shop = await openShop({ stock: 2 });
    let orderId: string | undefined;

    try {
      // Both packs: ₹420 and ₹60 for the delivery.
      const { email, order, letters } = await buyerWithOrder(page, shop, 2);
      orderId = order.id;
      const main = page.getByRole('main');
      const result = page.getByTestId('payment-result');
      const availability = page.getByTestId('chosen-availability');

      // The provider reports a failure. The store says so, and the order still waits.
      const first = await goToPay(page, order.id);
      await report(page, 'Payment fails');
      await expect(page).toHaveURL(new RegExp(`/checkout/payment-result\\?order=${order.id}$`));
      await expect(result).toHaveAttribute('data-result', 'failed', { timeout: 30_000 });
      await expect(result).toContainText('The payment did not go through');
      await expect(result).toContainText('Nothing was taken. The order still waits for payment.');
      await expect(page.getByTestId('payment-state')).toHaveText('Payment failed');
      expect(await main.innerText()).not.toMatch(SAYS_PAID);
      await page.locator('html[data-hydrated="true"]').waitFor();
      await expectPageIsSound(page);
      await screenshot(page, 'payment-failed');

      // Nothing in an address makes the order look paid.
      await openPage(page, `/order-confirmation/${order.id}`);
      await expect(page).toHaveURL(new RegExp(`/checkout/order/${order.id}$`));
      await expect(status(page)).toHaveText('Waiting for payment');
      await openPage(
        page,
        `/checkout/payment-result?order=${order.id}&status=paid&payment=success&result=captured`,
      );
      await expect(result).toHaveAttribute('data-result', 'failed');
      await expect(page.getByTestId('order-confirmed')).toHaveCount(0);
      expect(await main.innerText()).not.toMatch(SAYS_PAID);

      // "Try again" starts a new attempt, on a new page of the simulator.
      await result.getByRole('button', { name: 'Try again' }).click();
      await expect(page).toHaveURL(/\/sandbox\/payment\/[A-Za-z0-9_-]{16,64}$/);
      const second = new URL(page.url()).pathname;
      expect(second).not.toBe(first);
      await page.locator('html[data-hydrated="true"]').waitFor();
      await report(page, 'The attempt expires unfinished');
      await expect(result).toHaveAttribute('data-result', 'expired', { timeout: 30_000 });
      await expect(result).toContainText('The payment was not finished. Nothing was taken.');
      expect(await main.innerText()).not.toMatch(SAYS_PAID);

      // The goods are still set aside for the order: nobody else can buy them meanwhile.
      await openPage(page, `/p/${shop.product.slug}`);
      await expect(availability).toContainText('Out of stock.');
      expect(await mailCount(email)).toBe(letters);

      // The provider reports the same success twice. The order is confirmed once.
      await goToPay(page, order.id);
      await report(page, 'Payment succeeds and the provider reports it twice');
      await expect(page).toHaveURL(new RegExp(`/order-confirmation/${order.id}$`), {
        timeout: 30_000,
      });
      await expect(page.getByTestId('amount-paid')).toHaveText('₹480');
      await waitForMail(email, /We have received your payment of ₹480\.00/);
      const seenByStaff = await asAccount(DEMO.admin.email, DEMO_PASSWORD, (context) =>
        read<{
          status: string;
          payments: { status: string; review: string | null }[];
          history: unknown[];
        }>(context, `/admin/orders/${order.id}`),
      );
      expect(seenByStaff.status).toBe('confirmed');
      expect(seenByStaff.payments.map((payment) => payment.status).sort()).toEqual([
        'captured',
        'expired',
        'failed',
      ]);
      expect(seenByStaff.payments.every((payment) => payment.review === null)).toBe(true);
      // Placed, and paid for: two steps, not three.
      expect(seenByStaff.history).toHaveLength(2);
      expect(await mailCount(email)).toBe(letters + 1);

      // The cart no longer holds what was paid for, and the goods stay set aside.
      await openPage(page, '/cart');
      await expect(page.getByRole('heading', { name: 'Your cart is empty' })).toBeVisible();
      await openPage(page, `/p/${shop.product.slug}`);
      await expect(availability).toContainText('Out of stock.');

      // The buyer cancels before packing begins: everything paid goes back, and so do the goods.
      await openPage(page, `/account/orders/${order.id}`);
      await expect(main).toContainText('What was paid is refunded.');
      await page.getByRole('button', { name: 'Cancel order' }).click();
      await expect(page).toHaveURL(new RegExp(`/account/orders/${order.id}\\?notice=cancelled$`));
      await expect(main.getByRole('status').first()).toContainText('The order has been cancelled.');
      await expect(status(page)).toHaveText('Cancelled');
      await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);
      await expect(page.getByTestId('refund-amount')).toHaveText('₹480');
      await expect(page.getByTestId('order-timeline').getByRole('listitem').last()).toContainText(
        /Cancelled.*by you/s,
      );
      await expectAfterReload(page, page.getByTestId('refunds'), 'Refunded');
      await expect(page.getByTestId('payment-facts')).toContainText('Refunded');
      await expectPageIsSound(page);
      await screenshot(page, 'account-order-cancelled-refunded');

      await waitForMail(email, new RegExp(`Order ${order.orderNumber} has been cancelled`));
      await waitForMail(email, /confirmed a refund of ₹480\.00/);
      expect(await mailCount(email)).toBe(letters + 3);

      await openPage(page, `/p/${shop.product.slug}`);
      await expect(availability).toContainText('In stock.');

      // A cancelled order cannot be paid for. Cancelling it again answers with the order as
      // it is and refunds nothing a second time.
      const again = await send(page.request, 'POST', `/me/orders/${order.id}/payment`);
      expect(again.status()).toBe(409);
      const twice = await send(page.request, 'POST', `/me/orders/${order.id}/cancel`);
      expect(twice.status()).toBe(200);
      const after = await read<OrderAnswer>(page.request, `/me/orders/${order.id}`);
      expect(after.status).toBe('cancelled');
      expect(after.refunds.map((refund) => refund.amount.amountMinor)).toEqual([48_000]);
      expect(await mailCount(email)).toBe(letters + 3);
    } finally {
      if (orderId !== undefined) await cancelOrder(page.request, orderId);
      await closeShop(shop);
    }
    expect(expected(problems)).toEqual([]);
  });

  test('with another amount confirms nothing: the payment waits for staff, and only staff with the role refund it', async ({
    page,
    browser,
  }) => {
    test.setTimeout(180_000);
    const problems = watchForProblems(page);
    const shop = await openShop({ stock: 4 });
    const staff = await anotherBrowser(browser, DEMO.orders);
    const support = await anotherBrowser(browser, DEMO.support);
    let orderId: string | undefined;

    try {
      const { order } = await buyerWithOrder(page, shop, 1);
      orderId = order.id;
      const result = page.getByTestId('payment-result');

      await goToPay(page, order.id);
      await report(page, 'The provider reports a different amount');
      await expect(result).toHaveAttribute('data-result', 'under_review', { timeout: 30_000 });
      await expect(result).toContainText(
        'A payment was received that could not be used for this order',
      );
      await expect(result).toContainText('The store will refund it. You need do nothing.');
      await expect(page.getByTestId('order-confirmed')).toHaveCount(0);
      await page.locator('html[data-hydrated="true"]').waitFor();
      await expectPageIsSound(page);
      await screenshot(page, 'payment-under-review');

      // The order is not confirmed, and the confirmation page does not open for it.
      await openPage(page, `/order-confirmation/${order.id}`);
      await expect(page).toHaveURL(new RegExp(`/checkout/order/${order.id}$`));
      await expect(status(page)).toHaveText('Waiting for payment');
      await expect(page.getByTestId('pay-section')).toContainText(
        'A payment was received that could not be used for this order as it stands.',
      );

      // Staff find it among the orders that need attention.
      await openPage(staff.page, '/admin/orders?attention=1');
      await staff.page
        .getByRole('row')
        .filter({ hasText: order.orderNumber })
        .getByRole('link', { name: order.orderNumber })
        .click();
      const staffMain = staff.page.getByRole('main');
      await expect(staffMain).toContainText('A payment for this order waits for staff');
      const review = staff.page.getByTestId('payment-review');
      await expect(review).toContainText('The amount received is not the amount of the order');
      await expect(review).toContainText('was received');
      await expect(status(staff.page)).toHaveText('Waiting for payment');
      await expectPageIsSound(staff.page);
      await screenshot(staff.page, 'staff-order-payment-review');

      // Support staff read the page and can change nothing on it, by button or by request.
      const supportPage = support.page;
      expect((await openPage(supportPage, `/admin/orders/${order.id}`))?.status()).toBe(200);
      await expect(supportPage.getByRole('main')).toContainText(
        'Only order staff and administrators can move an order on',
      );
      await expect(supportPage.getByTestId('payment-review')).toContainText(
        'Order staff or an administrator can refund what remains of this payment.',
      );
      await expect(
        supportPage.getByRole('main').getByRole('button', { name: /Refund|Cancel|Start/ }),
      ).toHaveCount(0);
      const { payments } = await read<{ payments: { id: string; review: string | null }[] }>(
        supportPage.request,
        `/admin/orders/${order.id}`,
      );
      const held = payments.find((payment) => payment.review !== null);
      expect(held).toBeDefined();
      const refused = await send(
        supportPage.request,
        'POST',
        `/admin/payments/${held?.id}/refund`,
        {
          reason: 'Support staff trying to refund',
        },
      );
      expect(refused.status()).toBe(403);

      // Order staff refund it, with a reason. What remains is the server's figure.
      await review.getByRole('button', { name: /Refund this payment/ }).click();
      await expect(review.getByLabel('Reason for the refund')).toHaveAttribute(
        'aria-invalid',
        'true',
      );
      await review.getByLabel('Reason for the refund').fill('The amount was not the order’s');
      await review.getByRole('button', { name: /Refund this payment/ }).click();
      await expect(
        done(staff.page, 'The refund has been asked of the payment provider.'),
      ).toBeVisible();
      await expect(staff.page.getByRole('button', { name: /Refund this payment/ })).toHaveCount(0);
      await expectAfterReload(staff.page, staff.page.getByTestId('refunds'), 'Refunded');
      await expect(staff.page.getByTestId('payment-review')).toContainText(
        'Nothing of it is left to refund.',
      );

      // The order was never confirmed by it.
      await openPage(page, `/checkout/order/${order.id}`);
      await expect(status(page)).toHaveText('Waiting for payment');
    } finally {
      if (orderId !== undefined) await cancelOrder(page.request, orderId);
      await support.close();
      await staff.close();
      await closeShop(shop);
    }
    expect(expected(problems)).toEqual([]);
  });

  test('that is reported after the order was cancelled does not bring it back, and is refunded', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const problems = watchForProblems(page);
    const shop = await openShop({ stock: 1 });
    let orderId: string | undefined;

    try {
      const { order } = await buyerWithOrder(page, shop, 1);
      orderId = order.id;
      const result = page.getByTestId('payment-result');
      const availability = page.getByTestId('chosen-availability');

      // The provider will report the payment some seconds from now.
      await goToPay(page, order.id);
      await report(
        page,
        `Payment succeeds and the provider reports it late (${SIMULATOR_LATE_SECONDS} seconds late)`,
      );
      await expect(result).toHaveAttribute('data-result', 'waiting');
      await expect(result).toContainText('Waiting to hear from the payment provider');
      await expect(page.getByTestId('payment-watcher')).toContainText('checks again by itself');
      await page.locator('html[data-hydrated="true"]').waitFor();
      await expectPageIsSound(page);
      await screenshot(page, 'payment-waiting');

      // Meanwhile the buyer cancels the order, and its goods go back on sale.
      expect((await send(page.request, 'POST', `/me/orders/${order.id}/cancel`)).status()).toBe(
        200,
      );

      // The page that was waiting says that the order was cancelled, and that a payment
      // which still arrives is refunded.
      await expect(result).toHaveAttribute('data-result', 'closed', { timeout: 15_000 });
      await expect(result).toContainText('This order was cancelled');
      await expect(result).toContainText(
        'If a payment for it still arrives, the store refunds it.',
      );

      // The late report arrives. The order stays cancelled, and the payment waits to be
      // refunded: the page says so the next time it is read.
      await expect
        .poll(
          async () => {
            await page.reload();
            return result.getAttribute('data-result');
          },
          {
            message: 'the late payment is reported',
            timeout: (SIMULATOR_LATE_SECONDS + 40) * 1000,
            intervals: [2_000],
          },
        )
        .toBe('under_review');
      await page.locator('html[data-hydrated="true"]').waitFor();
      await result.getByRole('link', { name: 'See the order' }).click();
      await expect(page).toHaveURL(new RegExp(`/checkout/order/${order.id}$`));
      await expect(status(page)).toHaveText('Cancelled');
      const closed = page.getByTestId('closed-paid');
      await expect(closed).toContainText('₹270 was received for this order.');
      await expect(closed).toContainText('The store refunds what was received.');
      await expect(page.getByRole('main')).not.toContainText('Nothing was charged');
      await expect(page.getByRole('button', { name: 'Pay now' })).toHaveCount(0);
      await expectPageIsSound(page);
      await screenshot(page, 'order-cancelled-late-payment');

      // The goods were not taken by the late payment.
      await openPage(page, `/p/${shop.product.slug}`);
      await expect(availability).toContainText('In stock.');

      // Staff refund it; the buyer's page shows the refund.
      await asAccount(DEMO.orders.email, DEMO_PASSWORD, async (context) => {
        const seen = await read<{
          status: string;
          payments: { id: string; review: string | null }[];
        }>(context, `/admin/orders/${order.id}`);
        expect(seen.status).toBe('cancelled');
        const held = seen.payments.find((payment) => payment.review === 'late_capture');
        expect(held).toBeDefined();
        // An amount typed into the request is not read: what remains is refunded.
        await sent(context, 'POST', `/admin/payments/${held?.id}/refund`, {
          reason: 'Received after the order was cancelled',
          amountMinor: 1,
        });
        // A second refund of the same payment has nothing left to give back.
        const twice = await send(context, 'POST', `/admin/payments/${held?.id}/refund`, {
          reason: 'Received after the order was cancelled',
        });
        expect(twice.status()).toBe(409);
      });
      await openPage(page, `/checkout/order/${order.id}`);
      await expect(page.getByTestId('refund-amount')).toHaveText('₹270');
      await expectAfterReload(page, page.getByTestId('refunds'), 'Refunded');
      await expect(page.getByTestId('refunds')).toContainText(
        'The payment could not be used for the order',
      );
    } finally {
      if (orderId !== undefined) await cancelOrder(page.request, orderId);
      await closeShop(shop);
    }
    expect(expected(problems)).toEqual([]);
  });
});

test.describe('a paid order', () => {
  test('its pages, summary and returns are its buyer’s alone', async ({
    page,
    browser,
    request,
  }) => {
    test.setTimeout(120_000);
    const shop = await openShop({ stock: 3 });
    const other = await anotherBrowser(browser);

    try {
      const { order } = await buyerWithOrder(page, shop, 1);
      await payFor(page.request, order.id);
      await deliverOrder(order.id);
      await waitForOrder(
        page.request,
        order.id,
        (seen) => seen.status === 'delivered',
        'delivered',
      );

      const pages = [
        `/account/orders/${order.id}`,
        `/account/orders/${order.id}/summary`,
        `/account/returns/new?order=${order.id}`,
        `/order-confirmation/${order.id}`,
        `/checkout/payment-result?order=${order.id}`,
      ];

      // Its buyer opens every one of them. (The result page leads on to the confirmation.)
      for (const path of pages) {
        expect((await openPage(page, path))?.status(), path).toBe(200);
        await expect(page.getByRole('main'), path).toContainText(order.orderNumber);
      }

      // To another account the order does not exist: the same answer as for an id nobody has.
      for (const path of pages) {
        const theirs = await other.page.goto(path);
        expect(theirs?.status(), path).toBe(404);
        await expect(other.page.getByRole('main'), path).not.toContainText(order.orderNumber);
      }
      for (const path of [`/me/orders/${order.id}`, `/me/orders/${order.id}/summary`]) {
        expect((await other.page.request.get(`/api/v1${path}`)).status(), path).toBe(404);
      }
      const attempts = [
        send(other.page.request, 'POST', `/me/orders/${order.id}/payment`),
        send(other.page.request, 'POST', `/me/orders/${order.id}/cancel`),
        send(other.page.request, 'POST', `/me/orders/${order.id}/returns`, {
          lines: [{ lineNo: 1, quantity: 1 }],
          reason: 'not_needed',
        }),
      ];
      for (const attempt of attempts) expect((await attempt).status()).toBe(404);

      // Their own lists are empty, and the back office is closed to both buyers.
      await openPage(other.page, '/account/orders');
      await expect(other.page.getByRole('heading', { name: 'No orders yet' })).toBeVisible();
      await openPage(other.page, '/account/returns');
      await expect(other.page.getByRole('heading', { name: 'No returns' })).toBeVisible();
      for (const path of [`/admin/orders/${order.id}`, '/admin/orders', '/admin/returns']) {
        expect((await other.page.goto(path))?.status(), path).toBe(403);
        expect((await other.page.request.get(`/api/v1${path}`)).status(), path).toBe(403);
      }

      // The buyer's own return is in their list, and nobody else can read it.
      const made = await sent<{ id: string }>(
        page.request,
        'POST',
        `/me/orders/${order.id}/returns`,
        { lines: [{ lineNo: 1, quantity: 1 }], reason: 'not_needed' },
        201,
      );
      expect((await page.request.get(`/api/v1/me/returns/${made.id}`)).status()).toBe(200);
      expect((await other.page.request.get(`/api/v1/me/returns/${made.id}`)).status()).toBe(404);
      // An amount the buyer names is not part of a request for a return.
      const priced = await send(page.request, 'POST', `/me/orders/${order.id}/returns`, {
        lines: [{ lineNo: 1, quantity: 1, amountMinor: 999_999 }],
        reason: 'not_needed',
      });
      // It is read as a request for one more pack, and the one pack was asked for already.
      expect(priced.status()).toBe(422);

      // A visitor who is not signed in is sent to sign in, and learns nothing.
      for (const path of pages) {
        const asked = await request.get(path, { maxRedirects: 0 });
        expect(asked.status(), path).toBe(302);
        expect(asked.headers().location, path).toBe(`/login?next=${encodeURIComponent(path)}`);
      }
      // The simulator's page of a payment nobody started does not exist.
      const unknown = await request.get('/sandbox/payment/AAAAAAAAAAAAAAAAAAAAAAAA');
      expect(unknown.status()).toBe(404);
      expect((await request.get('/sandbox/payment/not-a-ref')).status()).toBe(404);
    } finally {
      await other.close();
      await closeShop(shop);
    }
  });

  test('cannot be confirmed by a message the provider did not sign', async ({ page, request }) => {
    const shop = await openShop({ stock: 1 });
    let orderId: string | undefined;

    try {
      const { order } = await buyerWithOrder(page, shop, 1);
      orderId = order.id;
      const { redirectTo } = await sent<{ redirectTo: string }>(
        page.request,
        'POST',
        `/me/orders/${order.id}/payment`,
      );
      const ref = redirectTo.split('/').pop() ?? '';

      // Anybody can reach the address the provider's messages come to. Without the
      // provider's signature a message is refused and changes nothing.
      const body = JSON.stringify({
        id: `evt_forged_${ref}`,
        type: 'payment.captured',
        paymentRef: ref,
        amountMinor: 27_000,
        currency: 'INR',
      });
      const now = Math.floor(Date.now() / 1000);
      for (const signature of [undefined, 'nonsense', `t=${now},v1=${'0'.repeat(64)}`]) {
        const response = await request.post('/api/v1/webhooks/payments/simulator', {
          headers: {
            'Content-Type': 'application/json',
            ...(signature === undefined ? {} : { 'X-Payment-Signature': signature }),
          },
          data: body,
        });
        expect(response.status(), String(signature)).toBe(401);
        expect(((await response.json()) as { code: string }).code).toBe(
          'WEBHOOK_SIGNATURE_INVALID',
        );
      }
      // Nor is there a request of the buyer's own that says "paid".
      for (const [method, path] of [
        ['POST', `/me/orders/${order.id}/confirm`],
        ['POST', `/me/orders/${order.id}/pay`],
        ['PATCH', `/me/orders/${order.id}`],
      ] as const) {
        const response = await send(page.request, method, path, { status: 'confirmed' });
        expect(response.status(), path).toBe(404);
      }

      await openPage(page, `/checkout/order/${order.id}`);
      await expect(status(page)).toHaveText('Waiting for payment');
      await expect(page.getByTestId('pay-section')).toContainText(
        'A payment was started and the store has not heard from the payment provider yet.',
      );

      // The real message, signed by the provider, does confirm it.
      await simulatePayment(page.request, order.id, 'success');
      await waitForOrder(
        page.request,
        order.id,
        (seen) => seen.status === 'confirmed',
        'confirmed',
      );
    } finally {
      if (orderId !== undefined) await cancelOrder(page.request, orderId);
      await closeShop(shop);
    }
  });
});
