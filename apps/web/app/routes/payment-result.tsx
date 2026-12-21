import { ORDER_PAYMENT_STATE_LABELS, type Order } from '@app/contracts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { data, Link, useRevalidator } from 'react-router';
import { SimulatorNote } from '~/components/checkout/order-progress';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, ErrorState } from '~/components/ui/feedback';
import { ActionButton } from '~/components/ui/form';
import { PageHeader } from '~/components/ui/page-header';
import { DetailList, Section } from '~/components/ui/section';
import { goTo } from '~/lib/answers';
import { getOrder } from '~/lib/cart.server';
import { formatMoney } from '~/lib/format';
import { failure, readForm, rejected } from '~/lib/forms.server';
import { notFound } from '~/lib/not-found';
import { isClosedUnsent, isPaidFor, moneyWasReceived, paymentResultPath } from '~/lib/orders';
import { startPayment } from '~/lib/orders.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { useHydrated } from '~/lib/use-hydrated';
import { serverContext } from '~/server-context';
import { rereadWhenRefused } from '~/site/navigation-state';
import type { Route } from './+types/payment-result';

const TITLE = 'Payment result';
const TRAIL = [{ label: 'Cart', to: '/cart' }, { label: TITLE }];

/** How often the page asks again while the store has not heard from the provider. */
const CHECK_EVERY_MS = 3_000;
/** After this many times it stops asking by itself: three minutes. The link still works. */
const MAX_CHECKS = 60;

/** A refused "Try again" means the order has moved on: the page is read again and shows it. */
export const shouldRevalidate = rereadWhenRefused;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

/** The order the address names, if it names one of the signed-in buyer's own. */
function orderIn(request: Request): string | undefined {
  return new URL(request.url).searchParams.get('order') ?? undefined;
}

/**
 * Where a buyer arrives from the payment provider's page. The address names an order and
 * nothing else: no result, no amount, no status. What the page says is read from the server,
 * which knows it from the provider's own signed message.
 *
 * An order the server says was paid for has a page for that, and the buyer is sent there.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { csrfToken } = await requireUser(server, request);
  // Text that is not an order's reference, and somebody else's order, are both "not found".
  const order = await getOrder(server, orderIn(request));
  if (order.status === 'not_found') notFound();
  if (order.status === 'ok' && isPaidFor(order.data.status)) {
    goTo(`/order-confirmation/${order.data.id}`);
  }
  return data({ csrfToken, order }, { status: order.status === 'ok' ? 200 : 503 });
}

/** The one change this page makes: "Try again" starts another payment for the same order. */
export async function action({ request, context }: Route.ActionArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const order = await getOrder(server, orderIn(request));
  if (order.status === 'not_found') notFound();
  const form = await readForm(request);

  if (order.status !== 'ok') {
    return data(
      failure(form, {
        message: 'The order could not be read just now. Nothing was charged. Try again.',
        reference: order.reference,
      }),
      { status: 503 },
    );
  }
  if (form.intent !== 'pay') {
    return rejected(
      failure(form, { message: 'This form was not recognised. Nothing was changed.' }),
    );
  }
  return startPayment(server, form, order.data.id);
}

/**
 * Reads the page again every few seconds while the store waits to hear from the payment
 * provider, and says that it does. It needs scripts; without them it shows nothing, and the
 * "Check again" link beside it does the same by hand.
 *
 * Reading again changes neither the address nor where the keyboard focus is. When the
 * answer changes, the page that comes back says something else, or the buyer is taken to
 * the confirmation. After a few minutes it stops asking and says so.
 */
function PaymentWatcher() {
  const hydrated = useHydrated();
  const { revalidate, state } = useRevalidator();
  const [stopped, setStopped] = useState(false);
  const checks = useRef(0);
  // Read where the timer fires, so that a slow answer is never asked for twice at once.
  const busy = useRef(false);
  useEffect(() => {
    busy.current = state !== 'idle';
  }, [state]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (busy.current) return;
      if (checks.current >= MAX_CHECKS) {
        window.clearInterval(timer);
        setStopped(true);
        return;
      }
      checks.current += 1;
      void revalidate();
    }, CHECK_EVERY_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [revalidate]);

  if (!hydrated) return null;
  return (
    <p className="text-ink-muted" data-testid="payment-watcher">
      {stopped
        ? 'This page has stopped checking by itself. Use “Check again”.'
        : 'This page checks again by itself every few seconds.'}
    </p>
  );
}

/** What the page says about the order, and what the buyer can do next. */
function Result({ order, csrfToken }: { order: Order; csrfToken: string }) {
  const { payment } = order;
  const here = paymentResultPath(order.id);
  const orderPage = `/checkout/order/${order.id}`;
  const seeOrder = (
    <ButtonLink to={orderPage} variant="secondary">
      See the order
    </ButtonLink>
  );
  const actions = (children: ReactNode) => (
    <div className="mt-4 flex flex-wrap items-center gap-3">{children}</div>
  );

  // A payment that arrived and could not be used is said first, whatever became of the order.
  if (payment.state === 'under_review') {
    return (
      <div data-testid="payment-result" data-result="under_review">
        <Alert
          tone="warning"
          role="status"
          title="A payment was received that could not be used for this order"
        >
          <p>
            It did not fit the order as it stands: for example it arrived after the order had
            lapsed, or was for a different amount. The store will refund it. You need do nothing.
          </p>
          {actions(seeOrder)}
        </Alert>
      </div>
    );
  }

  if (isClosedUnsent(order.status)) {
    return (
      <div data-testid="payment-result" data-result="closed">
        <Alert
          tone="warning"
          role="status"
          title={
            order.status === 'cancelled'
              ? 'This order was cancelled'
              : 'This order lapsed: it was not paid for in time'
          }
        >
          <p>
            {moneyWasReceived(order)
              ? 'A payment was received for it. The store refunds what was received; the order’s page shows the refund.'
              : 'No payment was taken for it. If a payment for it still arrives, the store refunds it.'}
          </p>
          {actions(seeOrder)}
        </Alert>
      </div>
    );
  }

  if (payment.state === 'failed' || payment.state === 'expired') {
    return (
      <div data-testid="payment-result" data-result={payment.state}>
        <Alert tone="danger" role="status" title="The payment did not go through">
          <p>
            {payment.state === 'failed'
              ? 'The payment provider reported that the payment failed.'
              : 'The payment was not finished.'}{' '}
            Nothing was taken. The order still waits for payment.
          </p>
          {actions(
            <>
              {payment.canPay ? (
                <ActionButton csrfToken={csrfToken} intent="pay" action={here} variant="primary">
                  Try again
                </ActionButton>
              ) : null}
              {seeOrder}
            </>,
          )}
        </Alert>
      </div>
    );
  }

  if (payment.state === 'unpaid') {
    return (
      <div data-testid="payment-result" data-result="unpaid">
        <Alert tone="info" role="status" title="No payment has been made for this order">
          <p>
            Nothing was taken. The order’s page says until when it waits
            {payment.canPay ? ', and you can pay from there.' : '.'}
          </p>
          {actions(seeOrder)}
        </Alert>
      </div>
    );
  }

  // In progress. (An order that is paid for never gets here: its buyer is sent on.)
  return (
    <div data-testid="payment-result" data-result="waiting">
      <Alert tone="info" role="status" title="Waiting to hear from the payment provider">
        <p>
          The store marks an order as paid for only when the payment provider confirms the payment
          to it. That has not arrived yet. It usually takes a few seconds.
        </p>
      </Alert>
      <div className="mt-4 space-y-3">
        <PaymentWatcher />
        <p>
          <Link to={here} className={`${TEXT_LINK} inline-flex min-h-11 items-center`}>
            Check again
          </Link>
        </p>
        {actions(seeOrder)}
      </div>
    </div>
  );
}

/**
 * The page a buyer comes back to after the payment provider's page.
 *
 * It never guesses. The result is the one the server holds: confirmed by the provider's
 * signed message, or not yet. While it is not, the page says that it is waiting and looks
 * again; it does not call the order paid for because the buyer came back, and nothing in
 * the address can make it.
 */
export default function PaymentResultPage({ loaderData, actionData }: Route.ComponentProps) {
  const { csrfToken, order } = loaderData;
  const header = (
    <PageHeader trail={TRAIL} title={TITLE}>
      <p>What the payment provider has told the store about your payment.</p>
    </PageHeader>
  );

  if (order.status !== 'ok') {
    return (
      <>
        {header}
        <div className="page-width mt-8">
          <ErrorState
            title="The result could not be loaded"
            reference={order.status === 'unavailable' ? order.reference : undefined}
            actions={
              <ButtonLink to="/account/orders" variant="secondary">
                Go to your orders
              </ButtonLink>
            }
          >
            <p>
              Nothing about your order or your payment has changed. Try loading the page again in a
              moment.
            </p>
          </ErrorState>
        </div>
      </>
    );
  }

  const placed = order.data;
  return (
    <>
      {header}
      <div className="page-width mt-8">
        <div className="max-w-3xl space-y-6">
          {actionData !== undefined && !actionData.ok ? (
            <Alert tone="danger" role="alert" title={actionData.message ?? 'That did not work'}>
              {actionData.reference !== undefined ? (
                <p className="text-sm">
                  Reference: <span className="font-mono wrap-anywhere">{actionData.reference}</span>
                </p>
              ) : null}
            </Alert>
          ) : null}

          <Result order={placed} csrfToken={csrfToken} />

          <Section title="The order">
            <DetailList
              items={[
                ['Order reference', <span className="font-mono">{placed.orderNumber}</span>],
                ['Order total', formatMoney(placed.totals.total)],
                [
                  'Payment',
                  <span data-testid="payment-state">
                    {ORDER_PAYMENT_STATE_LABELS[placed.payment.state]}
                  </span>,
                ],
              ]}
            />
            {placed.payment.provider?.sandbox === true ? (
              <div className="mt-3">
                <SimulatorNote />
              </div>
            ) : null}
          </Section>
        </div>
      </div>
    </>
  );
}
