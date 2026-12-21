// Server only: orders after they are placed, as the pages ask the API for them. Paying,
// the order summary, returns and the payment simulator's own page.
import {
  idParamSchema,
  isSimulatorPaymentPath,
  orderPageSchema,
  orderSummaryDocumentSchema,
  paymentStartSchema,
  returnPageSchema,
  simulatorSessionRefSchema,
  simulatorSessionSchema,
  type OrderPage,
  type OrderSummaryDocument,
  type ReturnPage,
  type SimulatorSession,
} from '@app/contracts';
import { data } from 'react-router';
import type { ServerContext } from '~/server-context';
import { goTo } from './answers';
import type { ApiResult } from './api-result';
import { apiGet, apiSend } from './api.server';
import { failure, refused, type SubmittedForm } from './forms.server';

/** How many orders or returns one page of a buyer's list shows. */
export const ORDER_LIST_PAGE_SIZE = 10;

/** The signed-in buyer's orders, newest first. `page` is a number the caller has checked. */
export function getOrders(server: ServerContext, page: number): Promise<ApiResult<OrderPage>> {
  return apiGet(
    server,
    `/me/orders?page=${page}&pageSize=${ORDER_LIST_PAGE_SIZE}`,
    orderPageSchema,
  );
}

/**
 * The order summary of one of the buyer's orders. An id that is not one is "not found"
 * without asking, and so is an order that was never paid for: it has no summary.
 */
export function getOrderSummary(
  server: ServerContext,
  id: string | undefined,
): Promise<ApiResult<OrderSummaryDocument>> {
  const parsed = idParamSchema.safeParse(id);
  if (!parsed.success) return Promise.resolve({ status: 'not_found' });
  return apiGet(server, `/me/orders/${parsed.data}/summary`, orderSummaryDocumentSchema);
}

/** The signed-in buyer's returns, newest first. `page` is a number the caller has checked. */
export function getReturns(server: ServerContext, page: number): Promise<ApiResult<ReturnPage>> {
  return apiGet(
    server,
    `/me/returns?page=${page}&pageSize=${ORDER_LIST_PAGE_SIZE}`,
    returnPageSchema,
  );
}

/**
 * One page of the payment simulator, by the reference in its address. Text that is not a
 * reference is "not found" without asking the API.
 */
export function getSimulatorSession(
  server: ServerContext,
  ref: string | undefined,
): Promise<ApiResult<SimulatorSession>> {
  const parsed = simulatorSessionRefSchema.safeParse(ref);
  if (!parsed.success) return Promise.resolve({ status: 'not_found' });
  return apiGet(server, `/payments/simulator/sessions/${parsed.data}`, simulatorSessionSchema);
}

/**
 * "Pay now": asks the API to start a payment for one of the buyer's orders and sends the
 * buyer to the payment page it names.
 *
 * The form sends no amount: the API knows what the order comes to. The place the API names
 * is checked before the buyer is sent there. Only the payment simulator's own page on this
 * site passes; anything else is answered with a failure, and nobody is sent anywhere.
 *
 * `orderId` is an id the caller has checked.
 */
export async function startPayment(server: ServerContext, form: SubmittedForm, orderId: string) {
  const result = await apiSend(server, {
    method: 'POST',
    path: `/me/orders/${orderId}/payment`,
    csrfToken: form.csrfToken,
    schema: paymentStartSchema,
  });
  if (result.status === 'unavailable') {
    return data(
      failure(form, {
        message:
          'A payment could not be started just now. Nothing was charged. Please try again in a moment.',
        reference: result.reference,
      }),
      { status: 503 },
    );
  }
  if (result.status !== 'ok') return refused(server, form, result);
  if (!isSimulatorPaymentPath(result.data.redirectTo)) {
    return data(
      failure(form, { message: 'The payment page could not be opened. Nothing was charged.' }),
      { status: 502 },
    );
  }
  return goTo(result.data.redirectTo);
}
