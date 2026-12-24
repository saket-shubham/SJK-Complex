import { data } from 'react-router';
import { AddressBlock } from '~/components/account/address-form';
import { OrderLines, Totals } from '~/components/checkout/order-parts';
import { SimulatorNote } from '~/components/checkout/order-progress';
import { orderBusinessFacts } from '~/components/quotes/business-parts';
import { ButtonLink } from '~/components/ui/button';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { PrintButton } from '~/components/ui/print-button';
import { DetailList } from '~/components/ui/section';
import { getOrder } from '~/lib/cart.server';
import { formatDateIST, formatDateTimeIST } from '~/lib/format';
import { notFound } from '~/lib/not-found';
import { getOrderSummary } from '~/lib/orders.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ACCOUNT_ROOT } from '~/site/navigation';
import type { Route } from './+types/account-order-summary';

const TITLE = 'Order summary';
const ORDERS = { label: 'Orders', to: '/account/orders' };

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

/**
 * An order has a summary only once it was paid for. An order that was never paid for,
 * somebody else's order and an order that does not exist are all "not found".
 */
export async function loader({ request, params, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  // The order is read as well for whom it was placed for, the buyer's own reference and the
  // quotation it was made from. They are fixed with the order; the document has no field for
  // them.
  const [summary, order] = await Promise.all([
    getOrderSummary(server, params.id),
    getOrder(server, params.id),
  ]);
  if (summary.status === 'not_found') notFound();
  // The id passed its check in `getOrderSummary`, or the answer would be "not found".
  return data(
    { summary, order, orderPath: `/account/orders/${params.id ?? ''}` },
    { status: summary.status === 'ok' && order.status === 'ok' ? 200 : 503 },
  );
}

/**
 * The order summary: a document the server wrote once, when the order was paid for, and
 * that never changes afterwards. The page prints what the document holds, with the order's own
 * references (the buyer's purchase order, the quotation) beside it.
 *
 * It is not a tax invoice, and says so at the top. The store has no approved tax treatment:
 * the document states no tax, no tax number and no legal name. The seller's name is the name
 * the store trades under on this site, as the document gives it.
 */
export default function AccountOrderSummary({ loaderData }: Route.ComponentProps) {
  const { summary, order, orderPath } = loaderData;

  if (summary.status !== 'ok') {
    return (
      <>
        <PageHeader
          variant="plain"
          trail={[ACCOUNT_ROOT, ORDERS, { label: TITLE }]}
          title={TITLE}
        />
        <div className="mt-6">
          <ErrorState
            title="The order summary could not be loaded"
            reference={summary.status === 'unavailable' ? summary.reference : undefined}
            actions={
              <ButtonLink to={orderPath} variant="secondary">
                Back to the order
              </ButtonLink>
            }
          >
            <p>Nothing about the order has changed. Try loading the page again in a moment.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const doc = summary.data;
  const sameAddress = JSON.stringify(doc.shipTo) === JSON.stringify(doc.billTo);

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          variant="plain"
          trail={[
            ACCOUNT_ROOT,
            ORDERS,
            { label: `Order ${doc.orderNumber}`, to: orderPath },
            { label: TITLE },
          ]}
          title={TITLE}
        >
          <p>A copy of the order as it was paid for. It does not change afterwards.</p>
        </PageHeader>
      </div>

      <div className="mt-6 flex flex-wrap gap-3 print:hidden">
        <PrintButton />
        <ButtonLink to={orderPath} variant="secondary">
          Back to the order
        </ButtonLink>
      </div>

      {order.status !== 'ok' ? (
        <div className="mt-6 print:hidden">
          <Alert tone="warning" title="Part of the order could not be read just now">
            <p>
              If it has a purchase-order reference or was made from a quotation, that is missing
              below. Load the page again before you print it.
            </p>
          </Alert>
        </div>
      ) : null}

      <article
        aria-labelledby="summary-number"
        data-testid="order-summary"
        className="mt-6 space-y-6 rounded-lg border border-border bg-surface p-4 sm:p-6 print:mt-0 print:border-0 print:p-0"
      >
        <header className="border-b border-border pb-4">
          <p className="text-sm text-ink-muted">{doc.sellerName}</p>
          <h2 id="summary-number" className="mt-1 text-2xl">
            Order summary <span className="font-mono">{doc.number}</span>
          </h2>
          <p className="mt-2 font-semibold" data-testid="not-a-tax-invoice">
            Order summary. This is not a tax invoice.
          </p>
          {doc.demo ? (
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <Badge tone="demo">Demo</Badge>
              <span>
                This order holds sample products, sample prices or a sample delivery charge.
              </span>
            </p>
          ) : null}
        </header>

        <DetailList
          items={[
            ['Summary number', <span className="font-mono">{doc.number}</span>],
            ['Issued', formatDateIST(doc.issuedAt)],
            ['Sold by', doc.sellerName],
            ['Order reference', <span className="font-mono">{doc.orderNumber}</span>],
            ['Order placed', formatDateTimeIST(doc.placedAt)],
            ...(order.status === 'ok' ? orderBusinessFacts(order.data) : []),
            ['Paid', formatDateTimeIST(doc.paidAt)],
            ['Paid with', doc.paidWith],
          ]}
        />
        <p className="text-sm text-ink-muted">
          “{doc.sellerName}” is the name the store trades under on this site. It is not a legal
          name.
        </p>
        {doc.sandbox ? <SimulatorNote past /> : null}

        <section aria-labelledby="summary-lines">
          <h3 id="summary-lines" className="text-xl">
            What was ordered
          </h3>
          <div className="mt-2">
            <OrderLines lines={doc.lines} />
          </div>
        </section>

        <section aria-labelledby="summary-delivery">
          <h3 id="summary-delivery" className="text-xl">
            Delivery
          </h3>
          <div className="mt-2 grid gap-6 sm:grid-cols-2">
            <div>
              <h4 className="text-base font-semibold text-ink-muted">Deliver to</h4>
              <div className="mt-1">
                <AddressBlock address={doc.shipTo} />
              </div>
            </div>
            <div>
              <h4 className="text-base font-semibold text-ink-muted">Bill to</h4>
              <div className="mt-1">
                {sameAddress ? <p>The delivery address.</p> : <AddressBlock address={doc.billTo} />}
              </div>
            </div>
          </div>
          <p className="mt-4">
            <span className="text-ink-muted">Method: </span>
            <span className="font-semibold">{doc.delivery.name}</span>
            {doc.delivery.demo ? (
              <span className="ml-2">
                <Badge tone="demo">Demo</Badge>
              </span>
            ) : null}
          </p>
        </section>

        <section aria-labelledby="summary-totals" className="max-w-md">
          <h3 id="summary-totals" className="text-xl">
            Amounts
          </h3>
          <div className="mt-2">
            <Totals
              subtotal={doc.totals.subtotal}
              delivery={doc.totals.delivery}
              total={doc.totals.total}
              method={doc.delivery.name}
            />
          </div>
        </section>
      </article>
    </>
  );
}
