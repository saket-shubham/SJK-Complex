import { TRACKING_EVENT_LABELS } from '@app/contracts';
import { expect, test, type Page } from '@playwright/test';
import { waitForMail } from './accounts.js';
import { asStaff, paidOrder, staffCancel, staffPage, unexpected } from './backoffice.js';
import { DEMO } from './settings.js';
import { closeShop, openShop, read, send, type Shop } from './shop.js';
import {
  expectNoAccessibilityViolations,
  horizontalOverflow,
  openPage,
  screenshot,
  unfoundedClaimsIn,
  watchForProblems,
} from './support.js';

// Dispatch as a real site does it (Phase 10): the store has no connection to a carrier, so staff
// type who carries the parcel, its reference and what the carrier told them. This file runs only
// against the server with CARRIER_PROVIDER=manual (playwright.config.ts); dispatch.spec.ts covers
// the same way with the carrier simulator.
//
// An order that was sent stays, as every such order does. An order that was not is cancelled.

test.describe.configure({ mode: 'default' });

const CARRIER = 'Zzq Roadways';
const REFERENCE = 'ZR-2041/7';

const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const done = (page: Page, text: string) =>
  page.getByRole('main').getByRole('status').filter({ hasText: text });
const orderStatus = (page: Page) => page.getByTestId('order-status');
const staffEvents = (page: Page) => page.getByTestId('staff-tracking-events').getByRole('listitem');
const buyerEvents = (page: Page) => page.getByTestId('tracking-events').getByRole('listitem');
const reported = (page: Page) => region(page, 'Tracking').getByLabel('What was reported');
const reason = (page: Page) => region(page, 'Tracking').getByLabel('What the problem is');
const recordIt = (page: Page) =>
  region(page, 'Tracking').getByRole('button', { name: 'Record it' }).click();

const onHand = (shop: Shop) =>
  asStaff('inventory', (context) =>
    read<{ onHand: number; reserved: number }>(context, `/admin/inventory/${shop.stockRecordId}`),
  );

/** Sound, and without a stock figure, a time to come, or anything of the carrier simulator. */
async function expectSound(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await expectNoAccessibilityViolations(page);
  const text = await page.getByRole('main').innerText();
  expect(unfoundedClaimsIn(text)).toEqual([]);
  expect(text).not.toMatch(/\b(estimated|expected|arriv(es|ing)|on time|delayed|running late)\b/i);
  expect(text).not.toMatch(/carrier simulator|simulated consignment|no carrier moved anything/i);
  await expect(page.getByRole('button', { name: /simulat/i })).toHaveCount(0);
}

/** What the buyer reads about the shipment: these events in these words, and no sample mark. */
async function expectBuyerReads(page: Page, orderId: string, labels: string[]): Promise<void> {
  await openPage(page, `/account/orders/${orderId}`);
  await expect(buyerEvents(page)).toHaveCount(labels.length);
  for (const [index, label] of labels.entries()) {
    await expect(buyerEvents(page).nth(index)).toContainText(label);
  }
  await expect(page.getByTestId('tracking-events')).not.toContainText('Demo');
  await expect(page.getByTestId('shipment-facts')).not.toContainText('Demo');
  await expect(page.getByRole('main')).toContainText('The store states no delivery time');
  await expect(page.getByRole('main')).not.toContainText(DEMO.orders.name);
  await expectSound(page);
}

/** Packs the order on its page and hands it to a carrier that is typed in. */
async function packAndHandOver(staff: Page): Promise<void> {
  const next = region(staff, 'Move the order on');
  await next.getByRole('button', { name: 'Start packing' }).click();
  await expect(done(staff, 'Packing has started.')).toBeVisible();
  await next.getByLabel('Carrier', { exact: true }).fill(CARRIER);
  await next.getByLabel("The carrier's reference").fill(REFERENCE);
  await next.getByRole('button', { name: 'Hand to the carrier', exact: true }).click();
  await expect(done(staff, 'handed to the carrier')).toBeVisible();
  await expect(orderStatus(staff)).toHaveText('Sent');
}

test('an order is handed to a carrier that staff name, followed by hand and marked as delivered', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const problems = watchForProblems(page);
  const shop = await openShop({ stock: 5 });
  const staff = await staffPage(browser, 'orders');
  const staffProblems = watchForProblems(staff);
  const support = await staffPage(browser, 'support');
  const { email, order } = await paidOrder(page, shop, 2);
  const path = `/admin/orders/${order.id}`;
  const main = staff.getByRole('main');
  const next = region(staff, 'Move the order on');
  const tracking = region(staff, 'Tracking');

  try {
    await openPage(staff, path);
    await next.getByRole('button', { name: 'Start packing' }).click();
    await expect(done(staff, 'Packing has started.')).toBeVisible();
    await expect(orderStatus(staff)).toHaveText('Being packed');
    await expect(main.getByRole('button')).toHaveText([
      'Hand to the carrier',
      'Cancel the order',
      'Add the note',
    ]);
    await expectSound(staff);

    // Nobody to carry it: refused beside the field, and by the server when asked directly.
    const carrier = next.getByLabel('Carrier', { exact: true });
    await next.getByRole('button', { name: 'Hand to the carrier', exact: true }).click();
    await expect(carrier).toHaveAttribute('aria-invalid', 'true');
    await expectNoAccessibilityViolations(staff);
    const direct = await asStaff('orders', async (context) =>
      (await send(context, 'POST', `${path}/ship`, {})).status(),
    );
    expect(direct).toBe(422);
    await staff.reload();
    await expect(orderStatus(staff)).toHaveText('Being packed');
    expect(await onHand(shop)).toMatchObject({ onHand: 5, reserved: 2 });

    // With a carrier and its reference the order is sent, and both are shown and written.
    await carrier.fill(CARRIER);
    await next.getByLabel("The carrier's reference").fill(REFERENCE);
    await next.getByRole('button', { name: 'Hand to the carrier', exact: true }).click();
    await expect(done(staff, 'handed to the carrier')).toBeVisible();
    await expect(orderStatus(staff)).toHaveText('Sent');
    await expect(staff.getByTestId('shipment')).toContainText(CARRIER);
    await expect(staff.getByTestId('shipment')).toContainText(REFERENCE);
    await expect(staff.getByTestId('shipment')).not.toContainText('Demo');
    expect(await onHand(shop)).toMatchObject({ onHand: 3, reserved: 0 });
    await expect(main.getByRole('button')).toHaveText([
      'Mark as delivered',
      'Record it',
      'Add the note',
    ]);
    const letter = await waitForMail(email, /has been handed to the carrier, Zzq Roadways/);
    expect(letter.subject).toBe(`Order ${order.orderNumber} has been sent`);
    const labels: string[] = [TRACKING_EVENT_LABELS.booked];
    await expectBuyerReads(page, order.id, labels);
    await expect(page.getByTestId('shipment-facts')).toContainText(CARRIER);
    await expect(page.getByTestId('shipment-facts')).toContainText(REFERENCE);

    // Nothing chosen, nothing recorded; and only a problem has a reason.
    await recordIt(staff);
    await expect(reported(staff)).toHaveAttribute('aria-invalid', 'true');
    await reported(staff).selectOption({ label: TRACKING_EVENT_LABELS.in_transit });
    await reason(staff).selectOption({ label: 'Damaged on the way' });
    await recordIt(staff);
    await expect(reason(staff)).toHaveAttribute('aria-invalid', 'true');
    await expect(staffEvents(staff)).toHaveCount(1);

    // On its way, with a note that stays with staff.
    await reason(staff).selectOption({ label: 'There is no problem' });
    await tracking.getByLabel('Note for other staff').fill('Told by telephone at Juniper Gate');
    await recordIt(staff);
    await expect(done(staff, 'The event has been recorded.')).toBeVisible();
    await expect(staffEvents(staff)).toHaveCount(2);
    await expect(staffEvents(staff).last()).toContainText(TRACKING_EVENT_LABELS.in_transit);
    await expect(staffEvents(staff).last()).toContainText('Told by telephone at Juniper Gate');
    await expect(staffEvents(staff).last()).toContainText(`Recorded by ${DEMO.orders.name}`);
    await expect(tracking.getByLabel('Note for other staff')).toHaveValue('');
    labels.push(TRACKING_EVENT_LABELS.in_transit);
    await expectBuyerReads(page, order.id, labels);
    await expect(page.getByRole('main')).not.toContainText('Juniper Gate');

    // Out for delivery, without a note. A consignment only moves forwards.
    await reported(staff).selectOption({ label: TRACKING_EVENT_LABELS.out_for_delivery });
    await recordIt(staff);
    await expect(staffEvents(staff)).toHaveCount(3);
    await expect(reported(staff).getByRole('option')).toHaveText([
      'Choose',
      TRACKING_EVENT_LABELS.delivered,
      TRACKING_EVENT_LABELS.exception,
    ]);
    labels.push(TRACKING_EVENT_LABELS.out_for_delivery);
    await expectSound(staff);
    await screenshot(staff, 'staff-order-tracked-by-hand');

    // Support reads all of it and is offered no step, only the note every reader may write.
    await openPage(support, path);
    await expect(staffEvents(support)).toHaveCount(3);
    await expect(support.getByRole('main').getByRole('button')).toHaveText(['Add the note']);
    await expect(support.getByLabel('What was reported')).toHaveCount(0);

    await next.getByRole('button', { name: 'Mark as delivered' }).click();
    await expect(done(staff, 'marked as delivered')).toBeVisible();
    await expect(orderStatus(staff)).toHaveText('Delivered');
    await expect(main.getByRole('button')).toHaveText(['Add the note']);
    labels.push(TRACKING_EVENT_LABELS.delivered);
    await expectBuyerReads(page, order.id, labels);
    await expect(orderStatus(page)).toHaveText('Delivered');
    await expect(page.getByRole('link', { name: 'Return goods' })).toBeVisible();
    await screenshot(page, 'account-order-tracked-by-hand');
  } finally {
    // Refused by the server, and rightly, once the order was sent.
    await staffCancel(order.id);
    await staff.context().close();
    await support.context().close();
    await closeShop(shop);
  }
  expect(unexpected(problems)).toEqual([]);
  expect(unexpected(staffProblems)).toEqual([]);
});

test('a problem is recorded and resolved by hand, and the delivery is recorded as an event', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  const problems = watchForProblems(page);
  const shop = await openShop({ stock: 5 });
  const staff = await staffPage(browser, 'orders');
  const staffProblems = watchForProblems(staff);
  const support = await staffPage(browser, 'support');
  const { order } = await paidOrder(page, shop, 1);
  const path = `/admin/orders/${order.id}`;
  const main = staff.getByRole('main');
  const tracking = region(staff, 'Tracking');

  try {
    await openPage(staff, path);
    await packAndHandOver(staff);

    // A problem needs its reason.
    await reported(staff).selectOption({ label: TRACKING_EVENT_LABELS.exception });
    await recordIt(staff);
    await expect(reason(staff)).toHaveAttribute('aria-invalid', 'true');
    await expect(staffEvents(staff)).toHaveCount(1);
    await reason(staff).selectOption({ label: 'Damaged on the way' });
    await recordIt(staff);
    await expect(done(staff, 'The shipment now waits for a decision.')).toBeVisible();
    await expect(staff.getByTestId('shipment-problem')).toContainText('Damaged on the way');
    await expect(main.getByRole('button')).toHaveText([
      'Send it again',
      'Cancel the order and refund it',
      'Add the note',
    ]);
    await expectSound(staff);
    await screenshot(staff, 'staff-order-problem-by-hand');

    await openPage(support, path);
    await expect(support.getByRole('main')).toContainText('This shipment needs a decision');
    await expect(support.getByRole('main').getByRole('button')).toHaveText(['Add the note']);

    const labels: string[] = [TRACKING_EVENT_LABELS.booked, TRACKING_EVENT_LABELS.exception];
    await expectBuyerReads(page, order.id, labels);
    await expect(page.getByRole('main')).not.toContainText('Damaged on the way');

    // Sent again with the boxes left empty: the carrier and its reference stay.
    const again = tracking.getByRole('button', { name: 'Send it again' });
    const why = tracking.getByLabel('Why it is sent again');
    await why.fill('Packed anew at Juniper Gate');
    await again.click();
    await expect(done(staff, 'The shipment has been sent again.')).toBeVisible();
    await expect(staffEvents(staff)).toHaveCount(3);
    await expect(staff.getByTestId('shipment')).toContainText(CARRIER);
    await expect(staff.getByTestId('shipment')).toContainText(REFERENCE);

    // Sent again with another carrier: the reference was the first carrier's, so it goes.
    await reported(staff).selectOption({ label: TRACKING_EVENT_LABELS.exception });
    await reason(staff).selectOption({ label: 'Could not be delivered' });
    await recordIt(staff);
    await expect(staff.getByTestId('shipment-problem')).toContainText('Could not be delivered');
    await why.fill('The first carrier gave up');
    await tracking.getByLabel('New carrier').fill('Zzq Coastal');
    await again.click();
    await expect(staffEvents(staff)).toHaveCount(5);
    await expect(staff.getByTestId('shipment')).toContainText('Zzq Coastal');
    await expect(staff.getByTestId('shipment')).not.toContainText(REFERENCE);
    // The goods left the stock once, when the order was first sent.
    expect(await onHand(shop)).toMatchObject({ onHand: 4, reserved: 0 });
    labels.push(
      TRACKING_EVENT_LABELS.booked,
      TRACKING_EVENT_LABELS.exception,
      TRACKING_EVENT_LABELS.booked,
    );
    await expectBuyerReads(page, order.id, labels);
    await expect(page.getByTestId('shipment-facts')).toContainText('Zzq Coastal');
    await expect(page.getByRole('main')).not.toContainText(REFERENCE);
    await expect(page.getByRole('main')).not.toContainText('Juniper Gate');

    // "Delivered" as a reported event closes the shipment and the order.
    await reported(staff).selectOption({ label: TRACKING_EVENT_LABELS.delivered });
    await recordIt(staff);
    await expect(orderStatus(staff)).toHaveText('Delivered');
    await expect(main.getByRole('button')).toHaveText(['Add the note']);
    labels.push(TRACKING_EVENT_LABELS.delivered);
    await expectBuyerReads(page, order.id, labels);
    await expect(orderStatus(page)).toHaveText('Delivered');
  } finally {
    await staffCancel(order.id);
    await staff.context().close();
    await support.context().close();
    await closeShop(shop);
  }
  expect(unexpected(problems)).toEqual([]);
  expect(unexpected(staffProblems)).toEqual([]);
});
