import { ORDER_STATUS_LABELS } from '@app/contracts';
import { data } from 'react-router';
import { SimulatorNote } from '~/components/checkout/order-progress';
import { orderBusinessFacts } from '~/components/quotes/business-parts';
import { ButtonLink } from '~/components/ui/button';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { DetailList, Section } from '~/components/ui/section';
import { goTo } from '~/lib/answers';
import { getOrder } from '~/lib/cart.server';
import { formatDateTimeIST, formatMoney } from '~/lib/format';
import { notFound } from '~/lib/not-found';
import { isPaidFor } from '~/lib/orders';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import type { Route } from './+types/order-confirmation';

const TITLE = 'Order confirmed';
const TRAIL = [{ label: TITLE }];

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

/**
 * Only an order the server says was paid for has this page. Any other of the buyer's orders
 * is shown on its own page, which says where it stands; somebody else's order, like one that
 * does not exist, is "not found".
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const order = await getOrder(server, params.id);
  if (order.status === 'not_found') notFound();
  if (order.status === 'ok' && !isPaidFor(order.data.status)) {
    goTo(`/checkout/order/${order.data.id}`);
  }
  return data({ order }, { status: order.status === 'ok' ? 200 : 503 });
}

/**
 * What a buyer sees once the store has received the payment: that the order is confirmed,
 * its reference, what was received, and what happens next.
 *
 * The page is reached only for an order the server calls paid for, and every figure on it is
 * the server's. It promises no delivery time, because the store has none to promise.
 */
export default function OrderConfirmationPage({ loaderData }: Route.ComponentProps) {
  const { order } = loaderData;

  if (order.status !== 'ok') {
    return (
      <>
        <PageHeader trail={TRAIL} title={TITLE} />
        <div className="page-width mt-8">
          <ErrorState
            title="This order could not be loaded"
            reference={order.status === 'unavailable' ? order.reference : undefined}
            actions={
              <ButtonLink to="/account/orders" variant="secondary">
                Go to your orders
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
  const sandbox = payment.provider?.sandbox === true;

  return (
    <>
      <PageHeader trail={TRAIL} title={`Order ${placed.orderNumber} is confirmed`}>
        <p>Quote this reference if you write to the store about the order.</p>
      </PageHeader>
      <div className="page-width mt-8">
        <div className="max-w-3xl space-y-6">
          <div data-testid="order-confirmed">
            <Alert tone="success" title="The payment was received and your order is confirmed">
              <p>The store heard from the payment provider that the payment went through.</p>
            </Alert>
          </div>

          <Section
            title="Your order"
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
                [
                  'Amount received',
                  payment.paid === null ? null : (
                    <span data-testid="amount-paid">{formatMoney(payment.paid)}</span>
                  ),
                ],
                ['Received', payment.paidAt === null ? null : formatDateTimeIST(payment.paidAt)],
                ['Paid through', payment.provider?.label ?? null],
              ]}
            />
            {sandbox ? (
              <div className="mt-3">
                <SimulatorNote past />
              </div>
            ) : null}
          </Section>

          <Section title="What happens next">
            <ul className="list-disc space-y-2 pl-5">
              <li>The store packs the order and hands it to the carrier.</li>
              <li>You are sent an email at each step.</li>
              <li>
                The store states no delivery time: none has been agreed with a carrier. The order’s
                page in your account shows each step as it happens.
              </li>
              {sandbox ? (
                <li>
                  This is a demonstration build. The steps are recorded to show how an order moves;
                  no goods are sent.
                </li>
              ) : null}
            </ul>
          </Section>

          <div className="flex flex-wrap gap-3">
            <ButtonLink to={`/account/orders/${placed.id}`}>See the order</ButtonLink>
            {placed.summaryNumber !== null ? (
              <ButtonLink to={`/account/orders/${placed.id}/summary`} variant="secondary">
                Order summary
              </ButtonLink>
            ) : null}
            <ButtonLink to="/categories" variant="secondary">
              Back to the store
            </ButtonLink>
          </div>
        </div>
      </div>
    </>
  );
}
