import {
  REFUND_STATUS_LABELS,
  RETURN_REASON_LABELS,
  RETURN_STATE_LABELS,
  type Return,
} from '@app/contracts';
import { data, Link } from 'react-router';
import { OrderLines } from '~/components/checkout/order-parts';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge, EmptyState, ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { DetailList } from '~/components/ui/section';
import { formatDateTimeIST, formatMoney } from '~/lib/format';
import { pageCountOf } from '~/lib/order-lists';
import { pageNumberOf } from '~/lib/orders';
import { getReturns } from '~/lib/orders.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ACCOUNT_ROOT } from '~/site/navigation';
import type { Route } from './+types/account-returns';

const TITLE = 'Returns';
const TRAIL = [ACCOUNT_ROOT, { label: TITLE }];
const PATH = '/account/returns';

const NOTICES: Record<string, string> = {
  requested: 'Your return has been asked for. The store will decide, and its answer appears here.',
};

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireUser(server, request);
  const returns = await getReturns(server, pageNumberOf(request));
  return data(
    {
      returns,
      notice: NOTICES[new URL(request.url).searchParams.get('notice') ?? ''] ?? null,
    },
    { status: returns.status === 'ok' ? 200 : 503 },
  );
}

/**
 * One return: the order it belongs to, where it stands, what goes back, what the store
 * wrote, and the refund. Every amount is the server's; a refund is shown only when the
 * server lists one.
 */
function ReturnCard({ entry }: { entry: Return }) {
  return (
    <li
      className="rounded-lg border border-border bg-surface p-4 sm:p-6"
      data-testid="return"
      data-state={entry.state}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-xl">
          Return for order{' '}
          <Link to={`/account/orders/${entry.orderId}`} className={`${TEXT_LINK} font-mono`}>
            {entry.orderNumber}
          </Link>
        </h2>
        <span data-testid="return-state">
          <Badge>{RETURN_STATE_LABELS[entry.state]}</Badge>
        </span>
      </div>

      <div className="mt-4">
        <DetailList
          items={[
            ['Asked for', formatDateTimeIST(entry.createdAt)],
            ['Reason', RETURN_REASON_LABELS[entry.reason]],
            ...(entry.note !== null ? ([['Your note', entry.note]] as const) : []),
            ...(entry.decidedAt !== null
              ? ([['Decided', formatDateTimeIST(entry.decidedAt)]] as const)
              : []),
            ...(entry.decisionNote !== null
              ? ([['What the store wrote', entry.decisionNote]] as const)
              : []),
            ...(entry.receivedAt !== null
              ? ([['Goods received', formatDateTimeIST(entry.receivedAt)]] as const)
              : []),
            ['Value of the goods', formatMoney(entry.goodsValue)],
            [
              'Refund',
              entry.refund === null ? (
                <span className="font-normal text-ink-muted">None yet</span>
              ) : (
                <span data-testid="return-refund">
                  {formatMoney(entry.refund.amount)}: {REFUND_STATUS_LABELS[entry.refund.status]}
                </span>
              ),
            ],
          ]}
        />
      </div>

      <h3 className="mt-4 text-base font-semibold text-ink-muted">What goes back</h3>
      <OrderLines lines={entry.lines.map((line) => ({ ...line, lineTotal: line.amount }))} />
      <p className="mt-2 text-sm text-ink-muted">
        The value of the goods is at the prices of the order. The delivery charge is not part of it.
      </p>
    </li>
  );
}

/**
 * The buyer's returns, newest first. A return is asked for from a delivered order's page;
 * this page shows what was asked, what the store decided and where the refund stands.
 */
export default function AccountReturns({ loaderData }: Route.ComponentProps) {
  const { returns, notice } = loaderData;

  return (
    <>
      <PageHeader variant="plain" trail={TRAIL} title={TITLE}>
        <p>The returns you have asked for, and what the store decided about each.</p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {notice !== null ? <Alert tone="success" role="status" title={notice} /> : null}

        {returns.status !== 'ok' ? (
          <ErrorState
            title="Your returns could not be loaded"
            reference={returns.status === 'unavailable' ? returns.reference : undefined}
          >
            <p>Nothing about them has changed. Try loading the page again in a moment.</p>
          </ErrorState>
        ) : returns.data.total === 0 ? (
          <EmptyState
            icon="return"
            title="No returns"
            actions={<ButtonLink to="/account/orders">Go to your orders</ButtonLink>}
          >
            <p>
              A return is asked for from the page of an order that was delivered, until the date
              shown there. Open the order and choose “Return goods”.
            </p>
          </EmptyState>
        ) : returns.data.items.length === 0 ? (
          <EmptyState
            title="There is no such page of your returns"
            actions={<ButtonLink to={PATH}>Go to the first page</ButtonLink>}
          >
            <p>The list is shorter than the page number in the address.</p>
          </EmptyState>
        ) : (
          <>
            <ul className="space-y-4" data-testid="returns">
              {returns.data.items.map((entry) => (
                <ReturnCard key={entry.id} entry={entry} />
              ))}
            </ul>
            <Pagination
              label="Your returns"
              page={returns.data.page}
              pageCount={pageCountOf(returns.data)}
              hrefFor={(page) => (page === 1 ? PATH : `${PATH}?page=${page}`)}
            />
          </>
        )}
      </div>
    </>
  );
}
