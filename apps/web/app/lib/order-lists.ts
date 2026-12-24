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
import { listAddress, listApiQuery, readChoice, readPage } from './staff-lists';

export { STAFF_LIST_PAGE_SIZE } from './staff-lists';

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
  /** `failed`: only orders with a refund the provider refused that nothing made good. */
  refund: 'failed' | null;
  /** Only the orders of one account. The customer's page links here. */
  buyerId: string | null;
  /** Part of an order reference. Empty when nothing is searched for. */
  q: string;
  page: number;
}

export function readOrderListState(params: URLSearchParams): OrderListState {
  const { shape } = adminOrderListQuerySchema;
  return {
    status: readChoice(shape.status, params.get('status')) ?? null,
    attention: readChoice(shape.attention, params.get('attention')) !== undefined,
    refund: readChoice(shape.refund, params.get('refund')) ?? null,
    buyerId: readChoice(shape.buyerId, params.get('buyerId')) ?? null,
    q: readChoice(shape.q, params.get('q')) ?? '',
    page: readPage(params.get('page')),
  };
}

/** True when the list is narrowed in any way. */
export function isFilteredOrderList(state: OrderListState): boolean {
  return orderListHref({ ...state, page: 1 }) !== orderListHref();
}

/** The choices as the address and the API name them, in one order. */
function orderChoices(state: Partial<OrderListState>) {
  return {
    status: state.status,
    attention: state.attention === true ? '1' : null,
    refund: state.refund,
    buyerId: state.buyerId,
    q: state.q,
  };
}

/** The query of `GET /admin/orders` for these choices. */
export function orderListApiQuery(state: OrderListState): string {
  return listApiQuery(orderChoices(state), state.page);
}

/** The address of the list of orders with these choices. Page 1 unless `state` says otherwise. */
export function orderListHref(state: Partial<OrderListState> = {}): string {
  return listAddress('/admin/orders', orderChoices(state), state.page);
}

// --- Shipments ----------------------------------------------------------------------------

export interface ShipmentListState {
  /** `null`: shipments in every state. */
  state: ShipmentState | null;
  /** Part of an order reference or of the carrier's reference. */
  q: string;
  page: number;
}

export function readShipmentListState(params: URLSearchParams): ShipmentListState {
  const { shape } = adminShipmentListQuerySchema;
  return {
    state: readChoice(shape.state, params.get('state')) ?? null,
    q: readChoice(shape.q, params.get('q')) ?? '',
    page: readPage(params.get('page')),
  };
}

/** The query of `GET /admin/shipments` for these choices. */
export function shipmentListApiQuery({ state, q, page }: ShipmentListState): string {
  return listApiQuery({ state, q }, page);
}

export function shipmentListHref({ state, q, page }: Partial<ShipmentListState> = {}): string {
  return listAddress('/admin/shipments', { state, q }, page);
}

// --- Returns ------------------------------------------------------------------------------

export interface ReturnListState {
  /** `null`: returns in every state. */
  state: ReturnState | null;
  /** Only the returns of one account. The customer's page links here. */
  buyerId: string | null;
  /** Part of the reference of the order a return belongs to. */
  q: string;
  page: number;
}

export function readReturnListState(params: URLSearchParams): ReturnListState {
  const { shape } = adminReturnListQuerySchema;
  return {
    state: readChoice(shape.state, params.get('state')) ?? null,
    buyerId: readChoice(shape.buyerId, params.get('buyerId')) ?? null,
    q: readChoice(shape.q, params.get('q')) ?? '',
    page: readPage(params.get('page')),
  };
}

/** The query of `GET /admin/returns` for these choices. */
export function returnListApiQuery({ state, buyerId, q, page }: ReturnListState): string {
  return listApiQuery({ state, buyerId, q }, page);
}

export function returnListHref({ state, buyerId, q, page }: Partial<ReturnListState> = {}): string {
  return listAddress('/admin/returns', { state, buyerId, q }, page);
}
