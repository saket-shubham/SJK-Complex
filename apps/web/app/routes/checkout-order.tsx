import { ORDER_STATUS_LABELS, orderSchema, type Order } from '@app/contracts';
import { data, Link } from 'react-router';
import { AddressBlock } from '~/components/account/address-form';
import { OrderLines, Totals } from '~/components/checkout/order-parts';
import { paymentStateText, RefundList, SimulatorNote } from '~/components/checkout/order-progress';
import { orderBusinessFacts } from '~/components/quotes/business-parts';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { ActionButton } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { DetailList, Section } from '~/components/ui/section';
import { goTo } from '~/lib/answers';
import { apiSend } from '~/lib/api.server';
import { getOrder } from '~/lib/cart.server';
import { formatDateTimeIST, formatMoney } from '~/lib/format';
import { failure, readForm, refused, rejected } from '~/lib/forms.server';
import { notFound } from '~/lib/not-found';
import { isPaidFor, goodsAfterCancellation, moneyWasReceived } from '~/lib/orders';
import { startPayment } from '~/lib/orders.server';
import { quotePath } from '~/lib/quotes';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { rereadWhenRefused } from '~/site/navigation-state';
import type { Route } from './+types/checkout-order';

const TITLE = 'Your order';
const CART = { label: 'Cart', to: '/cart' };

const NOTICES: Record<string, string> = {
  placed: 'Your order has been placed.',
  cancelled: 'The order has been cancelled.',
};

/**
 * A refusal here says that the order is not where the page shows it any more: it was paid
 * for, cancelled or lapsed in the meantime. The page is read again and shows it as it is.
 */
export const shouldRevalidate = rereadWhenRefused;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

/**
 * Somebody else's order gives "not found", exactly like an order that does not exist: the
 * API looks for an order only among the signed-in buyer's own.
 *
 * This is the page of an order on its way to being paid for. Once the server says that it
 * was paid for, its place is the order's page in the account, and the buyer is sent there.
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireUser(server, request);
  const order = await getOrder(server, params.id);
  if (order.status === 'not_found') notFound();
  if (order.status === 'ok' && isPaidFor(order.data.status)) {
    goTo(`/account/orders/${order.data.id}`);
  }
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
 * The two changes this page makes. "Pay now" asks the server to start a payment and sends
 * the buyer to the payment page; it names no amount. "Cancel order" cancels an order that
 * is waiting for payment.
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
  // The id in every address below is the order's own, as the API sent it.
  const { id } = order.data;

  if (form.intent === 'pay') return startPayment(server, form, id);

  if (form.intent === 'cancel') {
    const result = await apiSend(server, {
      method: 'POST',
      path: `/me/orders/${id}/cancel`,
      csrfToken: form.csrfToken,
      schema: orderSchema,
    });
    if (result.status !== 'ok') return refused(server, form, result);
    return goTo(`/checkout/order/${result.data.id}?notice=cancelled`);
  }

  return rejected(failure(form, { message: 'This form was not recognised. Nothing was changed.' }));
}

/**
 * Paying for an order that waits for payment: what it comes to, until when it waits, where
 * the last attempt stands, and the button. Without a payment provider there is no button,
 * and the page says that the order cannot be paid for.
 */
function PaySection({ order, csrfToken }: { order: Order; csrfToken: string }) {
  const { payment } = order;
  const waitsUntil = formatDateTimeIST(order.expiresAt);

  if (payment.provider === null) {
    return (
      <Alert tone="info" title="The store cannot take payments at present">
        <p>
          This order cannot be paid for now, and no payment has been taken. Its goods are set aside
          until {waitsUntil}. After that the order lapses and the goods are released. Your cart is
          kept either way.
        </p>
      </Alert>
    );
  }

  const stateText = paymentStateText(payment.state);
  return (
    <Section
      title="Pay for this order"
      description={`The order waits for payment until ${waitsUntil}. After that it lapses and its goods are released.`}
    >
      <div className="space-y-4" data-testid="pay-section">
        {stateText !== null ? (
          <Alert tone={payment.state === 'in_progress' ? 'info' : 'warning'} title={stateText}>
            {payment.state === 'in_progress' && payment.canPay ? (
              <p>If you left the payment page, “Pay now” takes you back to it.</p>
            ) : (payment.state === 'failed' || payment.state === 'expired') && payment.canPay ? (
              <p>You can try again.</p>
            ) : null}
          </Alert>
        ) : payment.state === 'unpaid' ? (
          <p>No payment has been taken yet.</p>
        ) : null}
        <p>
          <span className="text-ink-muted">Amount to pay: </span>
          <span className="font-heading text-2xl font-semibold" data-testid="amount-to-pay">
            {formatMoney(order.totals.total)}
          </span>
        </p>
        {payment.provider.sandbox ? <SimulatorNote /> : null}
        {payment.canPay ? (
          <ActionButton csrfToken={csrfToken} intent="pay" variant="primary">
            Pay now
          </ActionButton>
        ) : (
          <p className="text-ink-muted">A payment cannot be started for this order now.</p>
        )}
      </div>
    </Section>
  );
}

/**
 * What became of an order that was cancelled or lapsed. "Nothing was charged" is said only
 * of an order no money came in for. One that had been paid for says what was received and
 * shows its refunds as the server lists them.
 */
function ClosedNote({ order }: { order: Order }) {
  const title =
    order.status === 'cancelled'
      ? 'This order was cancelled'
      : 'This order lapsed: it was not paid for in time';

  if (!moneyWasReceived(order)) {
    return (
      <Alert tone="warning" title={title}>
        <p>
          Nothing was charged, and the goods that were set aside for it have been released.{' '}
          {order.quote === null
            ? 'What you ordered is still in your cart, where you can check out again at the prices now.'
            : 'It was made from a quotation, whose page says whether it can be accepted again.'}
        </p>
      </Alert>
    );
  }

  const { payment } = order;
  return (
    <Alert tone="warning" title={title}>
      <div className="space-y-3" data-testid="closed-paid">
        <p>
          {payment.paid !== null
            ? `${formatMoney(payment.paid)} was received for this order. `
            : 'A payment was received for this order. '}
          {goodsAfterCancellation(order)}
        </p>
        {order.refunds.length > 0 ? (
          <>
            <p>What was received goes back to you:</p>
            <RefundList refunds={order.refunds} />
          </>
        ) : (
          <p>The store refunds what was received. The refund is listed here once it is started.</p>
        )}
        {payment.provider?.sandbox === true ? <SimulatorNote past /> : null}
      </div>
    </Alert>
  );
}

/**
 * An order that was placed at checkout and is not yet paid for: its reference, where it
 * stands, how to pay for it, and a copy of everything it was placed with.
 *
 * Every figure on the page is the order's own, kept by the server when it was placed. It
 * does not change when the catalogue or the buyer's address book does. The page claims no
 * payment: where the order and its payment stand is what the server says, and nothing in the
 * address changes that. An order the server calls paid for is shown in the account instead.
 */
export default function CheckoutOrderPage({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, order, notice } = loaderData;

  if (order.status !== 'ok') {
    return (
      <>
        <PageHeader trail={[CART, { label: TITLE }]} title={TITLE} />
        <div className="page-width mt-8">
          <ErrorState
            title="This order could not be loaded"
            reference={order.status === 'unavailable' ? order.reference : undefined}
            actions={
              <ButtonLink to="/cart" variant="secondary">
                Back to the cart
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
  const waiting = placed.status === 'pending_payment';
  const sameAddress = JSON.stringify(placed.shipTo) === JSON.stringify(placed.billTo);
  const account = `/account/orders/${placed.id}`;

  return (
    <>
      <PageHeader
        trail={[CART, { label: `Order ${placed.orderNumber}` }]}
        title={`Order ${placed.orderNumber}`}
      >
        <p>Quote this reference if you write to the store about the order.</p>
      </PageHeader>
      <div className="page-width mt-8 space-y-6">
        {actionData !== undefined && !actionData.ok ? (
          <Alert tone="danger" role="alert" title={actionData.message ?? 'That did not work'}>
            {actionData.reference !== undefined ? (
              <p className="text-sm">
                Reference: <span className="font-mono wrap-anywhere">{actionData.reference}</span>
              </p>
            ) : null}
          </Alert>
        ) : notice !== null ? (
          <Alert tone="success" role="status" title={notice} />
        ) : null}

        {waiting ? (
          <PaySection order={placed} csrfToken={csrfToken} />
        ) : (
          <ClosedNote order={placed} />
        )}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="space-y-6">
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
                  waiting
                    ? ['Waits for payment until', formatDateTimeIST(placed.expiresAt)]
                    : [
                        placed.status === 'cancelled' ? 'Cancelled' : 'Lapsed',
                        placed.closedAt === null ? null : formatDateTimeIST(placed.closedAt),
                      ],
                ]}
              />
              <p className="mt-3">
                <Link to={account} className={`${TEXT_LINK} inline-flex min-h-11 items-center`}>
                  See this order in your account
                </Link>
              </p>
            </Section>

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
              <p className="mt-1 text-sm text-ink-muted">
                The store states no delivery time: none has been agreed with a carrier.
              </p>
            </Section>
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

            {waiting ? (
              placed.canCancel ? (
                <Section
                  title="Cancel this order"
                  description="Its goods are released straight away. Your cart is kept."
                >
                  <ActionButton csrfToken={csrfToken} intent="cancel">
                    Cancel order
                  </ActionButton>
                </Section>
              ) : null
            ) : moneyWasReceived(placed) ? null : (
              <Section title="Order again">
                {placed.quote === null ? (
                  <>
                    <p>What you ordered is still in your cart.</p>
                    <p className="mt-3">
                      <ButtonLink to="/cart">Go to the cart</ButtonLink>
                    </p>
                  </>
                ) : (
                  <>
                    <p>This order was made from a quotation, not from your cart.</p>
                    <p className="mt-3">
                      <ButtonLink to={quotePath(placed.quote.id)}>Go to the quotation</ButtonLink>
                    </p>
                  </>
                )}
              </Section>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
