import { TRACKING_EVENT_LABELS } from '@app/contracts';
import { expect, test, type Page } from '@playwright/test';
import { mailCount, waitForMail } from './accounts.js';
import {
  asStaff,
  BUYER_NAME,
  codeOf,
  handOver,
  paidOrder,
  reportProblem,
  staffCancel,
  staffPage,
  unexpected,
} from './backoffice.js';
import { DEMO } from './settings.js';
import {
  closeShop,
  openShop,
  placeOrder,
  read,
  send,
  sent,
  simulatePayment,
  type OrderAnswer,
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

// Phase 10 gate, from the paid order to the buyer's door: an order is packed, handed to the
// carrier simulator (which contacts nobody) and followed to its delivery; a delivery problem
// is decided by staff; a step out of order is refused, whoever asks for it; and what staff
// did to stock and to money is in the audit log with references and amounts only.
//
// An order that was sent stays, as every such order does. Every other order is cancelled.

test.describe.configure({ mode: 'default' });

const region = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const done = (page: Page, text: string) =>
  page.getByRole('main').getByRole('status').filter({ hasText: text });
const orderStatus = (page: Page) => page.getByTestId('order-status');
const staffEvents = (page: Page) => page.getByTestId('staff-tracking-events').getByRole('listitem');
const buyerEvents = (page: Page) => page.getByTestId('tracking-events').getByRole('listitem');

async function expectSound(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  await expectNoAccessibilityViolations(page);
  const text = await page.getByRole('main').innerText();
  // No stock figure and no delivery time: an event says only what has happened.
  expect(unfoundedClaimsIn(text)).toEqual([]);
  expect(text).not.toMatch(/\b(estimated|expected|arriv(es|ing)|on time|delayed|running late)\b/i);
}

/** A step of an order asked for directly, past the page. */
async function step(orderId: string, path: string, body: unknown = {}) {
  return asStaff('orders', async (context) => {
    const response = await send(context, 'POST', `/admin/orders/${orderId}/${path}`, body);
    return { status: response.status(), code: response.ok() ? null : await codeOf(response) };
  });
}

const CONFLICT = { status: 409, code: 'CONFLICT' };

/** The audit entries about one order, as the page lists them to an administrator. */
async function auditOf(admin: Page, orderId: string) {
  await openPage(admin, `/admin/audit?targetType=order&targetId=${orderId}`);
  return admin.getByRole('table');
}

/** What an audit entry must never hold about the buyer. */
const PERSONAL = new RegExp(`${BUYER_NAME}|Asha Verma|9876543210|14 Mill Road|Cartpur`);

const onHand = (shop: Shop) =>
  asStaff('inventory', (context) =>
    read<{ onHand: number; reserved: number }>(context, `/admin/inventory/${shop.stockRecordId}`),
  );

test.describe('gate: order transitions are valid', () => {
  test('a paid order is packed, handed to the carrier simulator and followed to its delivery', async ({
    page,
    browser,
  }) => {
    test.setTimeout(240_000);
    const problems = watchForProblems(page);
    const shop = await openShop({ stock: 5 });
    const staff = await staffPage(browser, 'orders');
    const staffProblems = watchForProblems(staff);
    const admin = await staffPage(browser, 'admin');
    let sentAway = false;
    const { email, order } = await paidOrder(page, shop, 2);
    const path = `/admin/orders/${order.id}`;
    const buyerPath = `/account/orders/${order.id}`;
    const main = staff.getByRole('main');

    try {
      // Paid: the one step is to pack it. The steps after that are not offered, and refused.
      await openPage(staff, path);
      await expect(region(staff, 'Tracking')).toHaveCount(0);
      await expect(main.getByRole('button')).toHaveText([
        'Start packing',
        'Cancel the order',
        'Add the note',
      ]);
      for (const [early, body] of [
        ['ship', {}],
        ['deliver', {}],
        ['tracking', { kind: 'in_transit' }],
        ['tracking/resolve', { resolution: 'send_again', note: 'Too early' }],
      ] as const) {
        expect(await step(order.id, early, body), early).toEqual(CONFLICT);
      }
      await expect(orderStatus(staff)).toHaveText('Paid, to be packed');

      await main.getByRole('button', { name: 'Start packing' }).click();
      await expect(done(staff, 'Packing has started.')).toBeVisible();
      await expect(main).toContainText('This is a demonstration');
      await expect(main).toContainText('contacts no carrier');
      await expect(main.getByRole('button')).toHaveText([
        'Hand to the carrier simulator',
        'Cancel the order',
        'Add the note',
      ]);
      expect(await step(order.id, 'start-packing')).toEqual(CONFLICT);
      expect(await step(order.id, 'tracking', { kind: 'delivered' })).toEqual(CONFLICT);
      expect(await onHand(shop)).toMatchObject({ onHand: 5, reserved: 2 });

      // Handed over: the goods leave the stock, and the simulator makes up a reference.
      await main.getByRole('button', { name: 'Hand to the carrier simulator' }).click();
      sentAway = true;
      await expect(done(staff, 'no carrier was contacted')).toBeVisible();
      expect(await onHand(shop)).toMatchObject({ onHand: 3, reserved: 0 });
      await expect(staff.getByTestId('shipment')).toContainText('Carrier simulator (demo) Demo');
      const { shipment } = await read<{ shipment: { trackingRef: string } }>(staff.request, path);
      expect(shipment.trackingRef).toMatch(/^DEMO-[0-9A-F]{12}-1$/);
      await expect(staff.getByTestId('shipment')).toContainText(shipment.trackingRef);
      await expect(staffEvents(staff)).toHaveCount(1);
      await expect(staffEvents(staff)).toContainText(`Recorded by ${DEMO.orders.name}`);
      // A sent order is not cancelled.
      expect(await step(order.id, 'cancel', { reason: 'Too late for that' })).toEqual(CONFLICT);
      await expect(main.getByRole('button', { name: 'Cancel the order' })).toHaveCount(0);
      await expectSound(staff);
      await screenshot(staff, 'staff-order-on-its-way');

      // The list finds the shipment by the carrier's reference.
      await openPage(staff, `/admin/shipments?q=${shipment.trackingRef}&state=shipped`);
      const row = staff.getByRole('row').filter({ hasText: order.orderNumber });
      await expect(row).toContainText('Demo');
      await row.getByRole('link', { name: order.orderNumber }).click();
      await expect(staff).toHaveURL(new RegExp(`${path}$`));

      // Step by step, and the buyer reads each on the order's page.
      const labels: string[] = [TRACKING_EVENT_LABELS.booked];
      const readByBuyer = async () => {
        await openPage(page, buyerPath);
        await expect(buyerEvents(page)).toHaveCount(labels.length);
        for (const [index, label] of labels.entries()) {
          await expect(buyerEvents(page).nth(index)).toContainText(label);
          await expect(buyerEvents(page).nth(index)).toContainText('Demo');
        }
        await expect(page.getByRole('main')).toContainText('no carrier moved anything');
        await expect(page.getByRole('main')).toContainText('The store states no delivery time');
        await expect(page.getByRole('main')).not.toContainText(DEMO.orders.name);
        await expectSound(page);
      };
      await readByBuyer();
      for (const [kind, label] of [
        ['in_transit', 'On its way'],
        ['out_for_delivery', 'Out for delivery'],
        ['delivered', 'Delivered'],
      ] as const) {
        await expect(main).toContainText(`The next step it can report is “${label}”.`);
        await main.getByRole('button', { name: 'Advance the simulated consignment' }).click();
        await expect(staffEvents(staff)).toHaveCount(labels.length + 1);
        await expect(done(staff, 'has moved one step on')).toBeVisible();
        labels.push(label);
        await readByBuyer();
        // The same step again is a step backwards.
        expect(await step(order.id, 'tracking', { kind }), kind).toEqual(CONFLICT);
      }

      // Delivered: nothing more is offered, and nothing more is taken.
      await expect(orderStatus(staff)).toHaveText('Delivered');
      await expect(orderStatus(page)).toHaveText('Delivered');
      await expect(main.getByRole('button')).toHaveText(['Add the note']);
      for (const late of ['start-packing', 'ship', 'deliver'] as const) {
        expect(await step(order.id, late), late).toEqual(CONFLICT);
      }
      await expect(page.getByRole('link', { name: 'Return goods' })).toBeVisible();
      await screenshot(page, 'account-order-tracked');

      // Each step that moved goods or the order is in the audit log, by reference.
      const log = await auditOf(admin, order.id);
      for (const what of [
        'Packing of an order started',
        'Order handed to the carrier',
        'Order marked as delivered',
      ]) {
        const entry = log.getByRole('row').filter({ hasText: what });
        await expect(entry).toHaveCount(1);
        await expect(entry).toContainText(DEMO.orders.email);
        await expect(entry).toContainText(order.orderNumber);
      }
      expect(await log.innerText()).not.toMatch(PERSONAL);
      expect(await log.innerText()).not.toContain(email);
    } finally {
      if (!sentAway) await staffCancel(order.id);
      await staff.context().close();
      await admin.context().close();
      await closeShop(shop);
    }
    expect(unexpected(problems)).toEqual([]);
    expect(unexpected(staffProblems)).toEqual([]);
  });

  test('a delivery problem is decided by staff: sent again, then given up, refunded and the goods recorded by hand', async ({
    page,
    browser,
  }) => {
    test.setTimeout(240_000);
    const problems = watchForProblems(page);
    const shop = await openShop({ stock: 4 });
    const staff = await staffPage(browser, 'orders');
    const staffProblems = watchForProblems(staff);
    const admin = await staffPage(browser, 'admin');
    const { email, order } = await paidOrder(page, shop, 2);
    const path = `/admin/orders/${order.id}`;
    const main = staff.getByRole('main');
    const tracking = region(staff, 'Tracking');

    try {
      await handOver(order.id);
      await waitForMail(email, /We have received your payment/);
      await waitForMail(email, new RegExp(`Order ${order.orderNumber} has been (sent|handed)`));
      const letters = await mailCount(email);

      // No reason, no problem.
      await openPage(staff, path);
      await tracking.getByRole('button', { name: 'Simulate a delivery problem' }).click();
      const problem = tracking.getByLabel('What the problem is');
      await expect(problem).toHaveAttribute('aria-invalid', 'true');
      await problem.selectOption({ label: 'Could not be delivered' });
      await tracking.getByRole('button', { name: 'Simulate a delivery problem' }).click();
      await expect(done(staff, 'The shipment now waits for a decision.')).toBeVisible();
      await expect(main).toContainText('This shipment needs a decision');
      await expect(staff.getByTestId('shipment-problem')).toContainText('Could not be delivered');

      // While it waits, only a decision is offered and only a decision is taken.
      await expect(main.getByRole('button')).toHaveText([
        'Send it again',
        'Cancel the order and refund it',
        'Add the note',
      ]);
      for (const [other, body] of [
        ['deliver', {}],
        ['tracking', { kind: 'out_for_delivery' }],
        ['cancel', { reason: 'Not by this way' }],
      ] as const) {
        expect(await step(order.id, other, body), other).toEqual(CONFLICT);
      }
      await expectSound(staff);
      await screenshot(staff, 'staff-order-under-review');

      // It is on the dashboard and under "Needs review".
      await openPage(staff, '/admin');
      await staff.getByTestId('figure-shipments_to_review').getByRole('link').click();
      await expect(staff).toHaveURL(/\/admin\/shipments\?state=exception$/);
      await openPage(staff, `/admin/shipments?state=exception&q=${order.orderNumber}`);
      await expect(staff.getByRole('row').filter({ hasText: order.orderNumber })).toContainText(
        'Could not be delivered',
      );

      // The buyer is told that it is being looked into, and nothing of the reason.
      await openPage(page, `/account/orders/${order.id}`);
      await expect(page.getByTestId('shipment-facts')).toContainText(
        'Delivery problem, being looked into',
      );
      await expect(buyerEvents(page).last()).toContainText('The carrier reported a problem');
      await expect(page.getByRole('main')).not.toContainText('Could not be delivered');
      await expect(page.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);
      await expectSound(page);

      // Sent again, with a note: a new reference, a new first event.
      await openPage(staff, path);
      const again = tracking.getByLabel('Why it is sent again');
      await again.fill('no');
      await tracking.getByRole('button', { name: 'Send it again' }).click();
      await expect(again).toHaveAttribute('aria-invalid', 'true');
      await again.fill('Marigold Lane was closed');
      await tracking.getByRole('button', { name: 'Send it again' }).click();
      await expect(done(staff, 'The shipment has been sent again.')).toBeVisible();
      await expect(staff.getByTestId('shipment')).toContainText(/DEMO-[0-9A-F]{12}-2/);
      await expect(staffEvents(staff)).toHaveCount(3);
      await expect(staffEvents(staff).last()).toContainText('Marigold Lane was closed');
      expect(
        await step(order.id, 'tracking/resolve', { resolution: 'send_again', note: 'Twice' }),
      ).toEqual(CONFLICT);
      expect(await onHand(shop)).toMatchObject({ onHand: 2, reserved: 0 });
      await openPage(page, `/account/orders/${order.id}`);
      await expect(buyerEvents(page)).toHaveCount(3);
      await expect(page.getByRole('main')).not.toContainText('Marigold');

      // It fails again, and is given up: the order is cancelled and refunded in full.
      await problem.selectOption({ label: 'Came back to the store' });
      await tracking.getByRole('button', { name: 'Simulate a delivery problem' }).click();
      await expect(staff.getByTestId('shipment-problem')).toContainText('Came back to the store');
      await expect(tracking).toContainText('The goods are not put back into stock by this step');
      const why = tracking.getByLabel('Why the shipment is given up');
      await tracking.getByRole('button', { name: 'Cancel the order and refund it' }).click();
      await expect(why).toHaveAttribute('aria-invalid', 'true');
      await why.fill('Refused twice at the door');
      await tracking.getByRole('button', { name: 'Cancel the order and refund it' }).click();
      await expect(done(staff, 'Its goods are not back in stock.')).toBeVisible();
      await expect(orderStatus(staff)).toHaveText('Cancelled');
      await expect(staff.getByTestId('shipment')).toContainText('Not delivered');
      await expect(main.getByRole('button')).toHaveText(['Add the note']);
      expect(await onHand(shop)).toMatchObject({ onHand: 2, reserved: 0 });

      // Two packs at ₹210 and ₹60 for the delivery: ₹480, once.
      await expect
        .poll(
          async () => {
            const { refunds } = await read<OrderAnswer>(page.request, `/me/orders/${order.id}`);
            return refunds.map(({ status, amount }) => [status, amount.amountMinor]);
          },
          { timeout: 30_000 },
        )
        .toEqual([['processed', 48_000]]);
      await openPage(page, `/account/orders/${order.id}`);
      await expect(orderStatus(page)).toHaveText('Cancelled');
      await expect(page.getByTestId('refunds')).toContainText('₹480');
      await expect(page.getByTestId('shipment-facts')).toContainText('Not delivered');
      await expect(page.getByRole('main')).not.toContainText('Refused twice');
      await expectSound(page);
      await screenshot(page, 'account-order-undelivered');
      await waitForMail(email, new RegExp(`Order ${order.orderNumber} has been cancelled`));
      await waitForMail(email, /confirmed a refund of ₹480\.00/);
      expect(await mailCount(email)).toBe(letters + 2);

      // The goods came back: inventory staff record them, from the page of the stock record.
      const inventory = await staffPage(browser, 'inventory');
      await openPage(inventory, `/admin/inventory/${shop.stockRecordId}`);
      const adjust = region(inventory, 'Change the packs in the warehouse');
      await adjust.getByLabel('What to do').selectOption('add');
      await adjust.getByLabel('Packs', { exact: true }).fill('2');
      await adjust.getByLabel('Reason').selectOption('received');
      await adjust.getByLabel('What happened').fill('Both crates came back unopened');
      await adjust.getByRole('button', { name: 'Change the stock' }).click();
      await expect(adjust.getByRole('status')).toContainText('The record now holds 4 packs.');
      await inventory.context().close();

      // Gate: inventory and refund actions are audited, with references and amounts only.
      const log = await auditOf(admin, order.id);
      const { refunds } = await read<{ refunds: { id: string }[] }>(admin.request, path);
      const cancelled = log
        .getByRole('row')
        .filter({ hasText: 'Order that could not be delivered cancelled and refunded' });
      await expect(cancelled).toHaveCount(1);
      await expect(cancelled).toContainText(DEMO.orders.email);
      await expect(cancelled).toContainText('refundMinor: 48000');
      await expect(cancelled).toContainText(`refundId: ${refunds[0]?.id}`);
      await expect(
        log.getByRole('row').filter({ hasText: 'Delivery problem recorded for a shipment' }),
      ).toHaveCount(2);
      await expect(
        log.getByRole('row').filter({ hasText: 'Shipment sent again after a delivery problem' }),
      ).toHaveCount(1);
      expect(await log.innerText()).not.toMatch(PERSONAL);

      await openPage(admin, `/admin/audit?targetType=inventory&targetId=${shop.stockRecordId}`);
      const adjusted = admin.getByRole('row').filter({ hasText: 'Stock adjusted' });
      await expect(adjusted).toHaveCount(1);
      await expect(adjusted).toContainText(DEMO.inventory.email);
      for (const detail of ['delta: 2', 'onHandBefore: 2', 'onHandAfter: 4', 'reason: received']) {
        await expect(adjusted).toContainText(detail);
      }
    } finally {
      // Given up if the test stopped before that; otherwise both are refused and change nothing.
      await staffCancel(order.id);
      await step(order.id, 'tracking/resolve', {
        resolution: 'cancel_and_refund',
        note: 'End of the browser test',
      });
      await staff.context().close();
      await admin.context().close();
      await closeShop(shop);
    }
    expect(unexpected(problems)).toEqual([]);
    expect(unexpected(staffProblems)).toEqual([]);
  });

  test('two members of staff at once: the later one is told that the order moved on', async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    const shop = await openShop();
    const first = await staffPage(browser, 'orders');
    const second = await staffPage(browser, 'admin');
    const { order } = await paidOrder(page, shop);
    const path = `/admin/orders/${order.id}`;
    try {
      await handOver(order.id);
      await openPage(first, path);
      await openPage(second, path);
      const advance = { name: 'Advance the simulated consignment' };
      await first.getByRole('button', advance).click();
      await expect(staffEvents(first)).toHaveCount(2);

      await second.getByRole('button', advance).click();
      await expect(second.getByRole('main')).toContainText(
        'The shipment is already past that step',
      );
      // The page was read again and offers the step that is next now.
      await expect(staffEvents(second)).toHaveCount(2);
      await expect(second.getByRole('main')).toContainText('“Out for delivery”');

      // A form that is gone by the time it is refused says so all the same.
      await openPage(first, path);
      await reportProblem(order.id);
      await first.getByRole('button', advance).click();
      await expect(first.getByRole('main')).toContainText(
        'Decide first whether it is sent again or given up.',
      );
      await expect(first.getByRole('button', { name: 'Send it again' })).toBeVisible();
    } finally {
      await step(order.id, 'tracking/resolve', {
        resolution: 'cancel_and_refund',
        note: 'End of the browser test',
      });
      await first.context().close();
      await second.context().close();
      await closeShop(shop);
    }
  });

  test('support staff follow a shipment and decide nothing; another role and the buyer cannot either', async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);
    const shop = await openShop();
    const support = await staffPage(browser, 'support');
    const { order } = await paidOrder(page, shop);
    const path = `/admin/orders/${order.id}`;
    const requests = [
      ['tracking', { kind: 'in_transit' }],
      ['tracking', { kind: 'delivered' }],
      ['tracking/resolve', { resolution: 'cancel_and_refund', note: 'Not theirs to decide' }],
      ['deliver', {}],
    ] as const;
    try {
      await handOver(order.id);
      await reportProblem(order.id);
      await openPage(support, path);
      await expect(staffEvents(support)).toHaveCount(2);
      await expect(support.getByRole('main')).toContainText('This shipment needs a decision');
      await expect(region(support, 'Tracking')).toContainText(
        'Order staff or an administrator can record an event or decide about a delivery problem.',
      );
      await expect(support.getByRole('main').getByRole('button')).toHaveText(['Add the note']);

      for (const [what, body] of requests) {
        const bySupport = await send(support.request, 'POST', `${path}/${what}`, body);
        expect(bySupport.status(), what).toBe(403);
        const byBuyer = await send(page.request, 'POST', `${path}/${what}`, body);
        expect(byBuyer.status(), what).toBe(403);
        const bySales = await asStaff('sales', (context) =>
          send(context, 'POST', `${path}/${what}`, body),
        );
        expect(bySales.status(), what).toBe(403);
      }
      const { status, shipment } = await read<{ status: string; shipment: { state: string } }>(
        support.request,
        path,
      );
      expect([status, shipment.state]).toEqual(['shipped', 'exception']);
    } finally {
      await step(order.id, 'tracking/resolve', {
        resolution: 'cancel_and_refund',
        note: 'End of the browser test',
      });
      await support.context().close();
      await closeShop(shop);
    }
  });
});

test.describe('gate: refund actions are audited', () => {
  test('a cancelled order and a payment that staff refund each leave an entry with amounts only', async ({
    page,
    browser,
  }) => {
    test.setTimeout(150_000);
    const shop = await openShop({ stock: 4 });
    const staff = await staffPage(browser, 'orders');
    const admin = await staffPage(browser, 'admin');
    const { email, order } = await paidOrder(page, shop);
    let second: string | undefined;
    try {
      // Cancelled by staff, from the page, with a reason.
      await openPage(staff, `/admin/orders/${order.id}`);
      const cancel = region(staff, 'Cancel the order');
      await cancel.getByLabel('Reason for cancelling').fill('The buyer asked by telephone');
      await cancel.getByRole('button', { name: 'Cancel the order' }).click();
      await expect(done(staff, 'refunded in full')).toBeVisible();
      const cancelled = (await auditOf(admin, order.id))
        .getByRole('row')
        .filter({ hasText: 'Paid order cancelled by staff' });
      await expect(cancelled).toContainText('refundMinor: 27000');
      await expect(cancelled).toContainText('The buyer asked by telephone');
      expect(await cancelled.innerText()).not.toMatch(PERSONAL);

      // A payment for another amount, refunded by staff.
      await sent(page.request, 'POST', '/cart/items', { sku: shop.product.sku, quantity: 1 });
      const { id } = await placeOrder(page.request);
      second = id;
      await simulatePayment(page.request, id, 'amount_mismatch');
      const held = async () =>
        (
          await read<{ payments: { id: string; review: string | null }[] }>(
            staff.request,
            `/admin/orders/${id}`,
          )
        ).payments.find((payment) => payment.review !== null);
      await expect.poll(async () => (await held()) !== undefined, { timeout: 30_000 }).toBe(true);
      const payment = await held();
      await openPage(staff, `/admin/orders/${id}`);
      const review = staff.getByTestId('payment-review');
      await review.getByLabel('Reason for the refund').fill('Not the amount of the order');
      await review.getByRole('button', { name: /^Refund this payment/ }).click();
      await expect(done(staff, 'The refund has been asked of the payment provider.')).toBeVisible();

      await openPage(admin, `/admin/audit?targetType=payment&targetId=${payment?.id}`);
      const entry = admin
        .getByRole('row')
        .filter({ hasText: 'Refund asked of the payment provider' });
      await expect(entry).toHaveCount(1);
      await expect(entry).toContainText(DEMO.orders.email);
      await expect(entry).toContainText(`orderId: ${id}`);
      await expect(entry).toContainText(/amountMinor: \d+/);
      expect(await entry.innerText()).not.toMatch(PERSONAL);
      expect(await entry.innerText()).not.toContain(email);
    } finally {
      await staffCancel(order.id);
      if (second !== undefined) await send(page.request, 'POST', `/me/orders/${second}/cancel`);
      await staff.context().close();
      await admin.context().close();
      await closeShop(shop);
    }
  });
});
