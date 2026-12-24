import { randomUUID } from 'node:crypto';
import { STAFF_ROUTES, type StaffRole } from '@app/contracts';
import {
  expect,
  type APIRequestContext,
  type APIResponse,
  type Browser,
  type Page,
} from '@playwright/test';
import {
  addAddress,
  asAccount,
  createSignedInAccount,
  siteOrigin,
  signInAsDemo,
} from './accounts.js';
import { DEMO, DEMO_PASSWORD } from './settings.js';
import {
  addressAt,
  addToCart,
  closeShop,
  openShop,
  payFor,
  placeOrder,
  read,
  send,
  sent,
  type PlacedOrder,
  type Shop,
} from './shop.js';
import { openPage } from './support.js';

// What the browser tests of the back office and of dispatch need (Phase 10): the demo staff in
// browsers of their own, a paid order to work on, the staff steps by request, and reading a
// report. The demo accounts act and are never changed.

/** Each demo member of staff and the one role that account holds. */
export const STAFF = [
  { who: 'sales', role: 'staff_sales' },
  { who: 'catalogue', role: 'staff_catalogue' },
  { who: 'inventory', role: 'staff_inventory' },
  { who: 'orders', role: 'staff_orders' },
  { who: 'support', role: 'staff_support' },
  { who: 'admin', role: 'admin' },
] as const satisfies readonly { who: keyof typeof DEMO; role: StaffRole }[];

export type StaffName = (typeof STAFF)[number]['who'];

/** Works as a demo member of staff, by request, in a browser of their own. */
export function asStaff<T>(
  who: StaffName,
  work: (context: APIRequestContext) => Promise<T>,
): Promise<T> {
  return asAccount(DEMO[who].email, DEMO_PASSWORD, work);
}

/** A page of a browser of its own, signed in as a demo member of staff. */
export async function staffPage(
  browser: Browser,
  who: StaffName,
  options: { javaScriptEnabled?: boolean } = {},
): Promise<Page> {
  const context = await browser.newContext({ baseURL: siteOrigin(), ...options });
  const page = await context.newPage();
  await signInAsDemo(page, DEMO[who]);
  return page;
}

/** A refused form is answered with 409 or 422, which the browser notes on its console. */
export const unexpected = (problems: readonly string[]): string[] =>
  problems.filter((problem) => !/status of (409|422)/.test(problem));

/** The `code` of a refusal. */
export async function codeOf(response: APIResponse): Promise<unknown> {
  return ((await response.json()) as { code?: unknown }).code;
}

// --- Orders ----------------------------------------------------------------------------------

export const BUYER_NAME = 'Farida Contractor';

/** A new buyer, signed in on this page, with an order at the shop that is paid for. */
export async function paidOrder(
  page: Page,
  shop: Shop,
  packs = 1,
): Promise<{ email: string; customerId: string; order: PlacedOrder }> {
  const { email } = await createSignedInAccount(page, BUYER_NAME);
  const { id: customerId } = await read<{ id: string }>(page.request, '/me');
  await addAddress(page.request, addressAt(shop.pincode));
  await addToCart(page.request, shop.product.sku, packs);
  const order = await placeOrder(page.request);
  await payFor(page.request, order.id);
  return { email, customerId, order };
}

/** Cancels a paid order that was not sent. For the end of a test, pass or fail. */
export async function staffCancel(orderId: string): Promise<void> {
  await asStaff('orders', (context) =>
    send(context, 'POST', `/admin/orders/${orderId}/cancel`, {
      reason: 'End of the browser test',
    }),
  );
}

/** Packs a paid order and hands it to the carrier simulator. */
export async function handOver(orderId: string): Promise<void> {
  await asStaff('orders', async (context) => {
    await sent(context, 'POST', `/admin/orders/${orderId}/start-packing`);
    await sent(context, 'POST', `/admin/orders/${orderId}/ship`, {});
  });
}

/** Has the simulated carrier report a problem with an order that is on its way. */
export async function reportProblem(orderId: string): Promise<void> {
  await asStaff('orders', (context) =>
    sent(context, 'POST', `/admin/orders/${orderId}/tracking`, {
      kind: 'exception',
      exceptionReason: 'delivery_failed',
    }),
  );
}

// --- Requests that go past the pages ---------------------------------------------------------

/** The form token of the person signed in on this page, for posting a form directly. */
export async function formToken(page: Page): Promise<string> {
  await openPage(page, '/admin');
  return page.locator('input[name="_csrf"]').first().inputValue();
}

/** Posts a form to a page of the site without opening it, as a script of somebody's could. */
export function postForm(
  page: Page,
  path: string,
  intent: string,
  token: string,
  fields: Record<string, string> = {},
): Promise<APIResponse> {
  return page.request.post(path, {
    maxRedirects: 0,
    headers: { Origin: siteOrigin() },
    form: { _csrf: token, _intent: intent, ...fields },
  });
}

/** Every staff route of the API with an address that names a record nobody has. */
export const STAFF_API = STAFF_ROUTES.map(({ key, method, path, roles }) => ({
  key,
  method,
  roles,
  address: path.replace(':pincode', '999999').replaceAll(/:[a-zA-Z]+/g, () => randomUUID()),
}));

/** Sends a request to a staff route, with the form token or without it. */
export function callRoute(
  context: APIRequestContext,
  route: { method: string; address: string },
  token: string | null,
): Promise<APIResponse> {
  return context.fetch(`${siteOrigin()}/api/v1${route.address}`, {
    method: route.method,
    headers: {
      Origin: siteOrigin(),
      ...(token === null ? {} : { 'X-CSRF-Token': token }),
    },
    ...(route.method === 'GET' ? {} : { data: {} }),
  });
}

export async function apiToken(context: APIRequestContext): Promise<string> {
  const { csrfToken } = await read<{ csrfToken: string }>(context, '/auth/csrf');
  return csrfToken;
}

// --- Lists -----------------------------------------------------------------------------------

/** How many records the list on this page says it has, on all its pages together. */
export async function totalOnPage(page: Page): Promise<number> {
  const caption = page.getByRole('main').locator('table caption').first();
  const empty = page
    .getByRole('main')
    .getByRole('heading', { name: /matches$|^There are no|^Nobody has|^No |^Every size/ });
  await expect(caption.or(empty).first()).toBeVisible();
  if ((await caption.count()) === 0) return 0;
  const total = /^(?:Staff: )?([\d,]+) /.exec((await caption.innerText()).trim())?.[1];
  if (total === undefined) throw new Error('The caption of the list has no total');
  return Number(total.replaceAll(',', ''));
}

/** The API's own address of the list behind a page of the back office. */
export const apiListOf = (address: string): string =>
  address.replace(/^\/admin\/catalogue(?=\?|$)/, '/admin/catalogue/products');

/** The ids of every record of a list, from all its pages. */
export async function idsOf(context: APIRequestContext, address: string): Promise<string[]> {
  const ids: string[] = [];
  for (let page = 1; ; page += 1) {
    const joint = address.includes('?') ? '&' : '?';
    const { items, total } = await read<{ items: { id: string }[]; total: number }>(
      context,
      `${address}${joint}page=${page}&pageSize=100`,
    );
    ids.push(...items.map((item) => item.id));
    if (items.length === 0 || ids.length >= total) return ids;
  }
}

// --- Reports ---------------------------------------------------------------------------------

/** The rows of a file of comma-separated values. Written here, so the store is not its own judge. */
export function rowsOf(text: string): string[][] {
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  for (let index = text.startsWith('\uFEFF') ? 1 : 0; index < text.length; index += 1) {
    const char = text.charAt(index);
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ',' || char === '\n') {
      rows.at(-1)?.push(cell);
      cell = '';
      if (char === '\n') rows.push([]);
    } else if (char !== '\r') cell += char;
  }
  expect(cell, 'the file ends with a line end').toBe('');
  return rows.slice(0, -1);
}

// --- Pages for e2e/layout.spec.ts ------------------------------------------------------------

export const BACK_OFFICE_PREPARATIONS = [
  'staff-customer',
  'sales-customer',
  'staff-suspended',
  'staff-hand-over',
  'staff-on-its-way',
  'staff-review',
  'support-review',
  'staff-shipments-review',
  'buyer-on-its-way',
  'buyer-undelivered',
] as const;
export type BackOfficePreparation = (typeof BACK_OFFICE_PREPARATIONS)[number];

export const isBackOfficePreparation = (kind: string): kind is BackOfficePreparation =>
  (BACK_OFFICE_PREPARATIONS as readonly string[]).includes(kind);

/**
 * Makes the customer or the order that a page of Phase 10 shows, and signs the browser in as
 * the person who reads it. Answers with the page's address: `:id` is the customer or order.
 */
export async function prepareBackOffice(
  page: Page,
  kind: BackOfficePreparation,
  path: string,
  undo: (() => Promise<void>)[],
): Promise<string> {
  const shop = await openShop();
  undo.push(() => closeShop(shop));
  const { customerId, order } = await paidOrder(page, shop, 2);
  const orderPage = path.replace(':id', order.id);

  if (kind === 'staff-customer' || kind === 'sales-customer' || kind === 'staff-suspended') {
    undo.unshift(() => staffCancel(order.id));
    const notes = `/admin/customers/${customerId}/notes`;
    await asStaff('support', async (context) => {
      await sent(context, 'POST', notes, { body: 'Asked for the crates in one parcel.' });
      await sent(context, 'POST', notes, { body: 'Called back.\nPrefers mornings.' });
    });
    if (kind === 'staff-suspended') {
      await asStaff('admin', (context) =>
        sent(context, 'POST', `/admin/customers/${customerId}/suspend`, {
          reason: 'For a picture of the page',
        }),
      );
    }
    await signInAsDemo(page, kind === 'sales-customer' ? DEMO.sales : DEMO.admin);
    return path.replace(':id', customerId);
  }

  if (kind === 'staff-hand-over') {
    await asStaff('orders', (context) =>
      sent(context, 'POST', `/admin/orders/${order.id}/start-packing`),
    );
    undo.unshift(() => staffCancel(order.id));
    await signInAsDemo(page, DEMO.orders);
    return orderPage;
  }

  // From here the order is sent, and a sent order stays unless its shipment is given up.
  await handOver(order.id);
  if (kind === 'buyer-on-its-way' || kind === 'staff-on-its-way') {
    if (kind === 'staff-on-its-way') await signInAsDemo(page, DEMO.orders);
    return orderPage;
  }
  await reportProblem(order.id);
  const giveUp = () =>
    asStaff('orders', async (context) => {
      await send(context, 'POST', `/admin/orders/${order.id}/tracking/resolve`, {
        resolution: 'cancel_and_refund',
        note: 'End of the browser test',
      });
    });
  if (kind === 'buyer-undelivered') {
    await giveUp();
    return orderPage;
  }
  undo.unshift(giveUp);
  await signInAsDemo(page, kind === 'support-review' ? DEMO.support : DEMO.orders);
  return orderPage;
}
