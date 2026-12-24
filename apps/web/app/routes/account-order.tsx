import { ORDER_STATUS_LABELS, RETURN_STATE_LABELS, orderSchema } from '@app/contracts';
import { data, Link } from 'react-router';
import { AddressBlock } from '~/components/account/address-form';
import { CartAdditionsAnswer, OrderAgain } from '~/components/account/lists';
import { OrderLines, Totals } from '~/components/checkout/order-parts';
import {
  OrderTimeline,
  PaymentFacts,
  RefundList,
  ShipmentFacts,
} from '~/components/checkout/order-progress';
import { TrackingEvents } from '~/components/checkout/tracking-events';
import { orderBusinessFacts } from '~/components/quotes/business-parts';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { ActionButton } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { DetailList, Section } from '~/components/ui/section';
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import { getOrder } from '~/lib/cart.server';
import { formatDateTimeIST } from '~/lib/format';
import { failure, readForm, refused, rejected } from '~/lib/forms.server';
import { notFound } from '~/lib/not-found';
import { hasReturnableLine } from '~/lib/orders';
import { additionsOf, ORDER_AGAIN_INTENT } from '~/lib/saved-forms';
import { putLinesInCart } from '~/lib/saved.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ACCOUNT_ROOT } from '~/site/navigation';
import { rereadWhenRefused } from '~/site/navigation-state';
import type { Route } from './+types/account-order';

const TITLE = 'Order';
const ORDERS = { label: 'Orders', to: '/account/orders' };

const NOTICES: Record<string, string> = {
  cancelled: 'The order has been cancelled.',
};

/**
 * A refused "Cancel order" says that the order has moved on (packing began, or it was
 * cancelled already), so the page is read again and shows it as it is.
 */
export const shouldRevalidate = rereadWhenRefused;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

/** Somebody else's order is "not found", exactly like one that does not exist. */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireUser(server, request);
  const order = await getOrder(server, params.id);
  if (order.status === 'not_found') notFound();
  return data(
    {
      csrfToken,
      order,
      notice: NOTICES[new URL(request.url).searchParams.get('notice') ?? ''] ?? null,
    },
    { status: order.status === 'ok' ? 200 : 503 },
  );
}

/**
 * The one change this page makes to the order: the buyer cancels it. Whether it can still be
 * cancelled, and whether anything is refunded, is the server's to decide. "Order again"
 * changes the cart and nothing else.
 */
export async function action({ request, params, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const order = await getOrder(server, params.id);
  if (order.status === 'not_found') notFound();
  const form = await readForm(request);

  if (order.status !== 'ok') {
    return data(
      failure(form, {
        message: 'The order could not be read just now. Nothing was changed. Try again.',
        reference: order.reference,
      }),
      { status: 503 },
    );
  }
  if (form.intent === ORDER_AGAIN_INTENT) {
    return putLinesInCart(server, form, `/me/orders/${order.data.id}/reorder`);
  }
  if (form.intent !== 'cancel') {
    return rejected(
      failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
    );
  }
  const result = await apiSend(server, {
    method: 'POST',
    // The order's own id, as the API sent it.
    path: `/me/orders/${order.data.id}/cancel`,
    csrfToken: form.csrfToken,
    schema: orderSchema,
  });
  if (result.status !== 'ok') return refused(server, form, result);
  return goTo(`/account/orders/${result.data.id}?notice=cancelled`);
}

/**
 * One of the buyer's orders in full: where it stands, the steps it has taken, its payment,
 * its shipment, a copy of everything it was placed with, and what the buyer can still do.
 *
 * Every figure and every state is the order's own as the server keeps it. The page offers
 * only what the server says is possible now: paying, cancelling, the order summary, a
 * return. It states no delivery time.
 */
export default function AccountOrder({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, order, notice } = loaderData;

  if (order.status !== 'ok') {
    return (
      <>
        <PageHeader
          variant="plain"
          trail={[ACCOUNT_ROOT, ORDERS, { label: TITLE }]}
          title={TITLE}
        />
        <div className="mt-6">
          <ErrorState
            title="This order could not be loaded"
            reference={order.status === 'unavailable' ? order.reference : undefined}
            actions={
              <ButtonLink to="/account/orders" variant="secondary">
                Back to your orders
              </ButtonLink>
            }
          >
            <p>Nothing about it has changed. Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const placed = order.data;
  const { payment } = placed;
  const sameAddress = JSON.stringify(placed.shipTo) === JSON.stringify(placed.billTo);
  const returnable = hasReturnableLine(placed);
  const paidFor = payment.paid !== null;
  const additions = additionsOf(actionData);

  return (
    <>
      <PageHeader
        variant="plain"
        trail={[ACCOUNT_ROOT, ORDERS, { label: `Order ${placed.orderNumber}` }]}
        title={`Order ${placed.orderNumber}`}
      >
        <p>Quote this reference if you write to the store about the order.</p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {actionData !== undefined && !actionData.ok ? (
          <Alert tone="danger" role="alert" title={actionData.message ?? 'That did not work'}>
            {actionData.reference !== undefined ? (
              <p className="text-sm">
                Reference: <span className="font-mono wrap-anywhere">{actionData.reference}</span>
              </p>
            ) : null}
          </Alert>
        ) : notice !== null && actionData === undefined ? (
          <Alert tone="success" role="status" title={notice} />
        ) : null}

        {additions !== undefined ? <CartAdditionsAnswer additions={additions} /> : null}

        <Section
          title="Where it stands"
          aside={
            <span data-testid="order-status">
              <Badge>{ORDER_STATUS_LABELS[placed.status]}</Badge>
            </span>
          }
        >
          <DetailList
            items={[
              ['Order reference', <span className="font-mono">{placed.orderNumber}</span>],
              ['Placed', formatDateTimeIST(placed.placedAt)],
              ...orderBusinessFacts(placed),
              ...(placed.status === 'pending_payment'
                ? ([['Waits for payment until', formatDateTimeIST(placed.expiresAt)]] as const)
                : []),
            ]}
          />
          <div className="mt-4 flex flex-wrap items-center gap-3" data-testid="order-actions">
            {placed.status === 'pending_payment' && payment.canPay ? (
              <ButtonLink to={`/checkout/order/${placed.id}`}>Pay now</ButtonLink>
            ) : null}
            {placed.summaryNumber !== null ? (
              <ButtonLink to={`/account/orders/${placed.id}/summary`} variant="secondary">
                Order summary
              </ButtonLink>
            ) : null}
            {returnable ? (
              <ButtonLink to={`/account/returns/new?order=${placed.id}`} variant="secondary">
                Return goods
              </ButtonLink>
            ) : null}
          </div>
          {returnable && placed.returnWindowEndsAt !== null ? (
            <p className="mt-2 text-sm text-ink-muted">
              A return can be asked for until {formatDateTimeIST(placed.returnWindowEndsAt)}.
            </p>
          ) : null}
        </Section>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-6">
            <Section
              title="What has happened"
              description="Each step the order has taken, oldest first."
            >
              <OrderTimeline entries={placed.timeline} />
            </Section>

            <Section title="Payment">
              <PaymentFacts payment={payment} />
              {placed.refunds.length > 0 ? (
                <div className="mt-4 border-t border-border pt-3">
                  <h3 className="text-base font-semibold text-ink-muted">Refunds</h3>
                  <RefundList refunds={placed.refunds} />
                </div>
              ) : null}
            </Section>

            {placed.shipment !== null ? (
              <Section title="Shipment">
                <ShipmentFacts shipment={placed.shipment} />
                <TrackingEvents events={placed.shipment.events} />
              </Section>
            ) : null}

            <Section
              title="What was ordered"
              description="As it was when the order was placed: later changes to a product or a price do not reach it."
            >
              <OrderLines lines={placed.lines} />
            </Section>

            <Section title="Delivery">
              <div className="grid gap-6 sm:grid-cols-2">
                <div>
                  <h3 className="text-base font-semibold text-ink-muted">Deliver to</h3>
                  <div className="mt-1">
                    <AddressBlock address={placed.shipTo} />
                  </div>
                </div>
                <div>
                  <h3 className="text-base font-semibold text-ink-muted">Bill to</h3>
                  <div className="mt-1">
                    {sameAddress ? (
                      <p>The delivery address.</p>
                    ) : (
                      <AddressBlock address={placed.billTo} />
                    )}
                  </div>
                </div>
              </div>
              <p className="mt-4">
                <span className="text-ink-muted">Method: </span>
                <span className="font-semibold">{placed.delivery.name}</span>
                {placed.delivery.demo ? (
                  <span className="ml-2">
                    <Badge tone="demo">Demo</Badge>
                  </span>
                ) : null}
              </p>
              {placed.shipment === null ? (
                <p className="mt-1 text-sm text-ink-muted">
                  The store states no delivery time: none has been agreed with a carrier.
                </p>
              ) : null}
            </Section>

            {placed.returns.length > 0 ? (
              <Section title="Returns asked for">
                <ul className="divide-y divide-border" data-testid="order-returns">
                  {placed.returns.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-2"
                    >
                      <span className="font-semibold">{RETURN_STATE_LABELS[entry.state]}</span>
                      <span className="text-sm text-ink-muted">
                        Asked for {formatDateTimeIST(entry.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2">
                  <Link
                    to="/account/returns"
                    className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
                  >
                    See your returns
                  </Link>
                </p>
              </Section>
            ) : null}
          </div>

          <div className="space-y-6 self-start">
            <Section title="Order total">
              <Totals
                subtotal={placed.totals.subtotal}
                delivery={placed.totals.delivery}
                total={placed.totals.total}
                method={placed.delivery.name}
              />
            </Section>

            <OrderAgain csrfToken={csrfToken} />

            {placed.canCancel ? (
              <Section
                title="Cancel this order"
                description={
                  paidFor
                    ? 'The order can be cancelled until packing begins. What was paid is refunded.'
                    : 'Its goods are released straight away.'
                }
              >
                <ActionButton csrfToken={csrfToken} intent="cancel">
                  Cancel order
                </ActionButton>
              </Section>
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}
