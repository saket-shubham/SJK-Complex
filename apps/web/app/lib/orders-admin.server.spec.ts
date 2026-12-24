// @vitest-environment node
import {
  ORDER_READ_ROLES,
  ORDER_WRITE_ROLES,
  RETURN_DECIDE_ROLES,
  type StaffRole,
} from '@app/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testServer } from '~/test/server-context';
import { STAFF_LIST_PAGE_SIZE } from './order-lists';
import {
  getAdminOrder,
  getAdminOrders,
  getAdminReturn,
  getAdminReturns,
  getAdminShipments,
  holdsOneOf,
} from './orders-admin.server';

// Whether a member of staff is offered a control on the order pages, and what those pages
// ask the API: text from the address is checked before it goes into a path.

const ID = '0193e7a0-0000-7000-8000-0000000000aa';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Replaces `fetch`: every request gets `answer`. Returns the paths that were asked for. */
function stubApi(answer: () => Response) {
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      asked.push(new URL(url).pathname.replace(/^\/api\/v1/, '') + new URL(url).search);
      return Promise.resolve(answer());
    }),
  );
  return asked;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('holdsOneOf', () => {
  const holder = (...roles: StaffRole[]) => ({ roles });

  it('is true for somebody who holds one of the roles', () => {
    expect(holdsOneOf(holder('staff_orders'), ORDER_WRITE_ROLES)).toBe(true);
    expect(holdsOneOf(holder('staff_catalogue', 'staff_support'), RETURN_DECIDE_ROLES)).toBe(true);
  });

  it('is false for support staff where an order is changed, and for other staff everywhere', () => {
    expect(holdsOneOf(holder('staff_support'), ORDER_WRITE_ROLES)).toBe(false);
    expect(holdsOneOf(holder('staff_inventory', 'staff_catalogue'), ORDER_READ_ROLES)).toBe(false);
    expect(holdsOneOf(holder(), ORDER_READ_ROLES)).toBe(false);
  });

  it('is true for an administrator whatever is asked, as `requireStaff` has it', () => {
    expect(holdsOneOf(holder('admin'), ORDER_WRITE_ROLES)).toBe(true);
    expect(holdsOneOf(holder('admin'), ['staff_inventory'])).toBe(true);
  });
});

describe('one order and one return', () => {
  it.each(['', 'abc', '42', '../audit', `${ID}/cancel`, `${ID}?x=1`, undefined])(
    'answer "not found" for %j without asking the API',
    async (id) => {
      const asked = stubApi(() => json({}));
      const { server } = testServer();
      expect(await getAdminOrder(server, id)).toEqual({ status: 'not_found' });
      expect(await getAdminReturn(server, id)).toEqual({ status: 'not_found' });
      expect(asked).toEqual([]);
    },
  );

  it('ask for the record by its id', async () => {
    const asked = stubApi(() => json({}, 404));
    const { server } = testServer();
    expect(await getAdminOrder(server, ID)).toEqual({ status: 'not_found' });
    expect(await getAdminReturn(server, ID)).toEqual({ status: 'not_found' });
    expect(asked).toEqual([`/admin/orders/${ID}`, `/admin/returns/${ID}`]);
  });

  it('answer "unavailable", with the reference to quote, when the answer is not an order', async () => {
    stubApi(() => json({ id: ID }));
    const { server, reported } = testServer();
    expect(await getAdminOrder(server, ID)).toEqual({
      status: 'unavailable',
      reference: 'req-123',
    });
    expect(reported).toHaveLength(1);
  });
});

describe('the lists', () => {
  const PAGE = { items: [], page: 1, pageSize: STAFF_LIST_PAGE_SIZE, total: 0 };
  const COUNTS = { toPack: 2, packing: 1, shipped: 0, attention: 1 };

  it('ask for orders with the page, the page size and the filters that are chosen', async () => {
    const asked = stubApi(() => json({ ...PAGE, counts: COUNTS }));
    const { server } = testServer();
    const result = await getAdminOrders(server, {
      status: 'confirmed',
      attention: true,
      refund: null,
      buyerId: null,
      q: 'ORD 7',
      page: 2,
    });
    expect(result).toEqual({ status: 'ok', data: { ...PAGE, counts: COUNTS } });
    expect(asked).toEqual([
      `/admin/orders?page=2&pageSize=${STAFF_LIST_PAGE_SIZE}&status=confirmed&attention=1&q=ORD+7`,
    ]);
  });

  it('ask for shipments and returns with the state that is chosen', async () => {
    const asked = stubApi(() => json(PAGE));
    const { server } = testServer();
    expect(await getAdminShipments(server, { state: 'shipped', q: 'AWB 1', page: 1 })).toEqual({
      status: 'ok',
      data: PAGE,
    });
    expect(await getAdminReturns(server, { state: null, buyerId: ID, q: '', page: 3 })).toEqual({
      status: 'ok',
      data: PAGE,
    });
    expect(asked).toEqual([
      `/admin/shipments?page=1&pageSize=${STAFF_LIST_PAGE_SIZE}&state=shipped&q=AWB+1`,
      `/admin/returns?page=3&pageSize=${STAFF_LIST_PAGE_SIZE}&buyerId=${ID}`,
    ]);
  });
});
