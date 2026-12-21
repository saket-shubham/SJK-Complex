// The staff lists of orders, shipments and returns: what a member of staff chose, read from
// the address, and the address of each other choice.
//
// Every choice is in the address and is read on the server. A value that makes no sense (a
// status nobody offers, page "two") is dropped without a word, each on its own: a mistyped
// page number does not lose the filter beside it.
import {
  adminOrderListQuerySchema,
  adminReturnListQuerySchema,
  adminShipmentListQuerySchema,
  type OrderStatus,
  type ReturnState,
  type ShipmentState,
} from '@app/contracts';
import type { z } from 'zod';

/** How many rows a page of one of these lists has. */
export const STAFF_LIST_PAGE_SIZE = 25;

/** The page number above which no list goes: beyond it an address is read as page 1. */
const MAX_PAGE = 100_000;

/** One value from the address, or nothing when it is missing, empty or fails its schema. */
function read<T>(schema: z.ZodType<T>, value: string | null): T | undefined {
  if (value === null || value.trim() === '') return undefined;
  const parsed = schema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

function readPage(schema: z.ZodType<number>, value: string | null): number {
  // Digits only: "1e3" and "0x10" are numbers to a computer and nonsense in an address.
  if (value === null || !/^\d{1,6}$/.test(value)) return 1;
  const page = read(schema, value) ?? 1;
  return page > MAX_PAGE ? 1 : page;
}

function address(path: string, query: URLSearchParams): string {
  const text = query.toString();
  return text === '' ? path : `${path}?${text}`;
}

/** How many pages a list of `total` rows has. Never fewer than one. */
export function pageCountOf(list: { total: number; pageSize: number }): number {
  return Math.max(1, Math.ceil(list.total / list.pageSize));
}

// --- Orders -------------------------------------------------------------------------------

export interface OrderListState {
  /** `null`: orders in every status. */
  status: OrderStatus | null;
  /** Only orders with a payment that waits for staff. */
  attention: boolean;
  /** Part of an order reference. Empty when nothing is searched for. */
  q: string;
  page: number;
}

export function readOrderListState(params: URLSearchParams): OrderListState {
  const { shape } = adminOrderListQuerySchema;
  return {
    status: read(shape.status, params.get('status')) ?? null,
    attention: read(shape.attention, params.get('attention')) !== undefined,
    q: read(shape.q, params.get('q')) ?? '',
    page: readPage(shape.page, params.get('page')),
  };
}

/** True when the list is narrowed in any way. */
export function isFilteredOrderList(state: OrderListState): boolean {
  return state.status !== null || state.attention || state.q !== '';
}

/** The query of `GET /admin/orders` for these choices. */
export function orderListApiQuery(state: OrderListState): string {
  const query = new URLSearchParams({
    page: String(state.page),
    pageSize: String(STAFF_LIST_PAGE_SIZE),
  });
  if (state.status !== null) query.set('status', state.status);
  if (state.attention) query.set('attention', '1');
  if (state.q !== '') query.set('q', state.q);
  return query.toString();
}

/** The address of the list of orders with these choices. Page 1 unless `state` says otherwise. */
export function orderListHref(state: Partial<OrderListState> = {}): string {
  const query = new URLSearchParams();
  if (state.status !== undefined && state.status !== null) query.set('status', state.status);
  if (state.attention === true) query.set('attention', '1');
  if (state.q !== undefined && state.q !== '') query.set('q', state.q);
  if (state.page !== undefined && state.page > 1) query.set('page', String(state.page));
  return address('/admin/orders', query);
}

// --- Shipments and returns ----------------------------------------------------------------

/** A list with one filter, the state of its records, and pages. */
export interface StateListState<State extends string> {
  /** `null`: records in every state. */
  state: State | null;
  page: number;
}

export function readShipmentListState(params: URLSearchParams): StateListState<ShipmentState> {
  const { shape } = adminShipmentListQuerySchema;
  return {
    state: read(shape.state, params.get('state')) ?? null,
    page: readPage(shape.page, params.get('page')),
  };
}

export function readReturnListState(params: URLSearchParams): StateListState<ReturnState> {
  const { shape } = adminReturnListQuerySchema;
  return {
    state: read(shape.state, params.get('state')) ?? null,
    page: readPage(shape.page, params.get('page')),
  };
}

/** The query of `GET /admin/shipments` or `GET /admin/returns` for these choices. */
export function stateListApiQuery(state: StateListState<string>): string {
  const query = new URLSearchParams({
    page: String(state.page),
    pageSize: String(STAFF_LIST_PAGE_SIZE),
  });
  if (state.state !== null) query.set('state', state.state);
  return query.toString();
}

function stateListHref(path: string, state: string | null, page: number): string {
  const query = new URLSearchParams();
  if (state !== null) query.set('state', state);
  if (page > 1) query.set('page', String(page));
  return address(path, query);
}

export function shipmentListHref(state: ShipmentState | null, page = 1): string {
  return stateListHref('/admin/shipments', state, page);
}

export function returnListHref(state: ReturnState | null, page = 1): string {
  return stateListHref('/admin/returns', state, page);
}
