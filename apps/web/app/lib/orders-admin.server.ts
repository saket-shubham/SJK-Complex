// Server only: orders, shipments and returns, as the staff pages ask the API for them. Who
// may read and change them is `ORDER_READ_ROLES`, `ORDER_WRITE_ROLES` and
// `RETURN_DECIDE_ROLES` of `@app/contracts`, which the pages pass to `requireStaff`.
import {
  adminOrderPageSchema,
  adminOrderSchema,
  adminReturnPageSchema,
  adminReturnSchema,
  adminShipmentPageSchema,
  idParamSchema,
  type AdminOrder,
  type AdminOrderPage,
  type AdminReturn,
  type AdminReturnPage,
  type AdminShipmentPage,
  type StaffRole,
} from '@app/contracts';
import type { ServerContext } from '~/server-context';
import type { ListBuyer } from '~/components/admin/lists';
import type { ApiResult } from './api-result';
import { apiGet } from './api.server';
import { getCustomer } from './backoffice.server';
import {
  orderListApiQuery,
  returnListApiQuery,
  shipmentListApiQuery,
  type OrderListState,
  type ReturnListState,
  type ShipmentListState,
} from './order-lists';

/**
 * Whether to offer somebody a control at all. It follows `requireStaff`: an administrator
 * holds every role. The action checks again before it asks the API, and the API decides.
 */
export function holdsOneOf(
  user: { roles: readonly StaffRole[] },
  roles: readonly StaffRole[],
): boolean {
  return user.roles.includes('admin') || roles.some((role) => user.roles.includes(role));
}

/** A page of the orders, newest first, with the counts of what waits for staff. */
export function getAdminOrders(
  server: ServerContext,
  state: OrderListState,
): Promise<ApiResult<AdminOrderPage>> {
  return apiGet(server, `/admin/orders?${orderListApiQuery(state)}`, adminOrderPageSchema);
}

/**
 * Whose orders or returns a list is narrowed to, by name. A name that cannot be read does not
 * take the list away: the page then says "one customer".
 */
export async function getListBuyer(
  server: ServerContext,
  id: string | null,
): Promise<ListBuyer | null> {
  if (id === null) return null;
  const customer = await getCustomer(server, id);
  return { id, fullName: customer.status === 'ok' ? customer.data.fullName : null };
}

/** One order as staff see it. Text that is not an id is "not found" without asking. */
export function getAdminOrder(
  server: ServerContext,
  id: string | undefined,
): Promise<ApiResult<AdminOrder>> {
  const parsed = idParamSchema.safeParse(id);
  if (!parsed.success) return Promise.resolve({ status: 'not_found' });
  return apiGet(server, `/admin/orders/${parsed.data}`, adminOrderSchema);
}

/** A page of the shipments, the ones that began to be packed first at the top. */
export function getAdminShipments(
  server: ServerContext,
  state: ShipmentListState,
): Promise<ApiResult<AdminShipmentPage>> {
  return apiGet(server, `/admin/shipments?${shipmentListApiQuery(state)}`, adminShipmentPageSchema);
}

/** A page of the returns, the oldest request first. */
export function getAdminReturns(
  server: ServerContext,
  state: ReturnListState,
): Promise<ApiResult<AdminReturnPage>> {
  return apiGet(server, `/admin/returns?${returnListApiQuery(state)}`, adminReturnPageSchema);
}

/** One return as staff see it. Text that is not an id is "not found" without asking. */
export function getAdminReturn(
  server: ServerContext,
  id: string | undefined,
): Promise<ApiResult<AdminReturn>> {
  const parsed = idParamSchema.safeParse(id);
  if (!parsed.success) return Promise.resolve({ status: 'not_found' });
  return apiGet(server, `/admin/returns/${parsed.data}`, adminReturnSchema);
}
