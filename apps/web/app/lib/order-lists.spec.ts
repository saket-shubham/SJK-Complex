// @vitest-environment node
import { ORDER_STATUSES, RETURN_STATES, SHIPMENT_STATES } from '@app/contracts';
import { describe, expect, it } from 'vitest';
import {
  STAFF_LIST_PAGE_SIZE,
  isFilteredOrderList,
  orderListApiQuery,
  orderListHref,
  pageCountOf,
  readOrderListState,
  readReturnListState,
  readShipmentListState,
  returnListHref,
  shipmentListHref,
  stateListApiQuery,
  type OrderListState,
} from './order-lists';

// What a member of staff chose on a list of orders, shipments or returns, read from the
// address. A value that makes no sense is dropped without a word, and takes nothing with it.

const orders = (query: string): OrderListState => readOrderListState(new URLSearchParams(query));
const PLAIN: OrderListState = { status: null, attention: false, q: '', page: 1 };

describe('readOrderListState', () => {
  it('reads nothing from an address without choices', () => {
    expect(orders('')).toEqual(PLAIN);
    expect(isFilteredOrderList(orders(''))).toBe(false);
  });

  it('reads every choice', () => {
    expect(orders('status=processing&attention=1&q=ORD-7&page=3')).toEqual({
      status: 'processing',
      attention: true,
      q: 'ORD-7',
      page: 3,
    });
  });

  it('reads every status the store has', () => {
    for (const status of ORDER_STATUSES) expect(orders(`status=${status}`).status).toBe(status);
  });

  it('treats a box left empty as a box not used', () => {
    expect(orders('status=&q=&attention=&page=')).toEqual(PLAIN);
    expect(orders('q=%20%20')).toEqual(PLAIN);
  });

  it('trims what was searched for', () => {
    expect(orders('q=%20ORD-7%20').q).toBe('ORD-7');
  });

  it.each([
    ['a status nobody offers', 'status=paid'],
    ['a status in capitals', 'status=SHIPPED'],
    ['attention that is not "1"', 'attention=yes'],
    ['a search longer than a reference can be', `q=${'A'.repeat(41)}`],
    ['a page that is not a number', 'page=two'],
    ['page zero', 'page=0'],
    ['a page below zero', 'page=-1'],
    ['a page that is not whole', 'page=1.5'],
    ['a page in another notation', 'page=1e3'],
    ['a page beyond anything real', 'page=99999999'],
  ])('drops %s', (_name, query) => {
    expect(orders(query)).toEqual(PLAIN);
  });

  it('drops only the value that makes no sense, and keeps the ones beside it', () => {
    expect(orders('status=shipped&page=two')).toEqual({ ...PLAIN, status: 'shipped' });
    expect(orders('status=paid&q=ORD-7&page=2')).toEqual({ ...PLAIN, q: 'ORD-7', page: 2 });
    expect(orders('attention=yes&status=confirmed')).toEqual({ ...PLAIN, status: 'confirmed' });
  });

  it('knows a narrowed list from a whole one', () => {
    expect(isFilteredOrderList(orders('page=4'))).toBe(false);
    expect(isFilteredOrderList(orders('status=shipped'))).toBe(true);
    expect(isFilteredOrderList(orders('attention=1'))).toBe(true);
    expect(isFilteredOrderList(orders('q=ORD'))).toBe(true);
  });
});

describe('orderListApiQuery', () => {
  it('always names the page and the page size, and a filter only when one is chosen', () => {
    expect(orderListApiQuery(PLAIN)).toBe(`page=1&pageSize=${STAFF_LIST_PAGE_SIZE}`);
    expect(
      orderListApiQuery({ status: 'confirmed', attention: true, q: 'ORD 7&x=1', page: 2 }),
    ).toBe(`page=2&pageSize=${STAFF_LIST_PAGE_SIZE}&status=confirmed&attention=1&q=ORD+7%26x%3D1`);
  });
});

describe('orderListHref', () => {
  it('is the plain address for the whole list', () => {
    expect(orderListHref()).toBe('/admin/orders');
    expect(orderListHref(PLAIN)).toBe('/admin/orders');
  });

  it('carries each choice, and the page only after the first', () => {
    expect(orderListHref({ status: 'confirmed' })).toBe('/admin/orders?status=confirmed');
    expect(orderListHref({ attention: true })).toBe('/admin/orders?attention=1');
    expect(orderListHref({ status: 'shipped', attention: true, q: 'ORD-7', page: 3 })).toBe(
      '/admin/orders?status=shipped&attention=1&q=ORD-7&page=3',
    );
  });

  it('gives an address that reads back as the same choices', () => {
    const state: OrderListState = { status: 'delivered', attention: true, q: 'a b&c', page: 7 };
    const href = orderListHref(state);
    expect(readOrderListState(new URL(href, 'http://site.invalid').searchParams)).toEqual(state);
  });
});

describe('the lists of shipments and returns', () => {
  const shipments = (query: string) => readShipmentListState(new URLSearchParams(query));
  const returns = (query: string) => readReturnListState(new URLSearchParams(query));

  it('read a state and a page', () => {
    expect(shipments('')).toEqual({ state: null, page: 1 });
    expect(returns('')).toEqual({ state: null, page: 1 });
    for (const state of SHIPMENT_STATES) {
      expect(shipments(`state=${state}&page=2`)).toEqual({ state, page: 2 });
    }
    for (const state of RETURN_STATES) {
      expect(returns(`state=${state}&page=2`)).toEqual({ state, page: 2 });
    }
  });

  it('drop a state of the other list, and a page that makes no sense, each on its own', () => {
    expect(shipments('state=requested&page=2')).toEqual({ state: null, page: 2 });
    expect(returns('state=preparing&page=2')).toEqual({ state: null, page: 2 });
    expect(shipments('state=shipped&page=0')).toEqual({ state: 'shipped', page: 1 });
    expect(returns('state=accepted&page=x')).toEqual({ state: 'accepted', page: 1 });
  });

  it('ask the API with the page, the page size and the state when one is chosen', () => {
    expect(stateListApiQuery({ state: null, page: 1 })).toBe(
      `page=1&pageSize=${STAFF_LIST_PAGE_SIZE}`,
    );
    expect(stateListApiQuery({ state: 'shipped', page: 4 })).toBe(
      `page=4&pageSize=${STAFF_LIST_PAGE_SIZE}&state=shipped`,
    );
  });

  it('have an address for each choice', () => {
    expect(shipmentListHref(null)).toBe('/admin/shipments');
    expect(shipmentListHref('preparing')).toBe('/admin/shipments?state=preparing');
    expect(shipmentListHref('shipped', 2)).toBe('/admin/shipments?state=shipped&page=2');
    expect(returnListHref(null)).toBe('/admin/returns');
    expect(returnListHref(null, 3)).toBe('/admin/returns?page=3');
    expect(returnListHref('requested')).toBe('/admin/returns?state=requested');
  });
});

describe('pageCountOf', () => {
  it('is never fewer than one page', () => {
    expect(pageCountOf({ total: 0, pageSize: 25 })).toBe(1);
    expect(pageCountOf({ total: 25, pageSize: 25 })).toBe(1);
    expect(pageCountOf({ total: 26, pageSize: 25 })).toBe(2);
  });
});
