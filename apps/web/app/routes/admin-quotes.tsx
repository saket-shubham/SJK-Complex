import { QUOTE_READ_ROLES } from '@app/contracts';
import { data, Form } from 'react-router';
import { EmptyList } from '~/components/admin/orders';
import { QuoteQueue } from '~/components/admin/quotes';
import { FilterLinks } from '~/components/admin/stock';
import { Button } from '~/components/ui/button';
import { ErrorState } from '~/components/ui/feedback';
import { TextInput } from '~/components/ui/field';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { pageCountOf } from '~/lib/order-lists';
import {
  adminQuoteListHref,
  QUOTE_VIEWS,
  readAdminQuoteListState,
  viewOf,
  type AdminQuoteListState,
  type QuoteView,
} from '~/lib/quote-admin';
import { getAdminQuotes } from '~/lib/quotes-admin.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-quotes';

const TITLE = 'Quotes';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, ...QUOTE_READ_ROLES);

  // A view, a search or a page number that makes no sense is ignored, not an error.
  const state = readAdminQuoteListState(new URL(request.url).searchParams);
  const quotes = await getAdminQuotes(server, state);
  return data({ quotes, state }, { status: quotes.status === 'ok' ? 200 : 503 });
}

/** "3 quotations: Waiting for a quotation, matching "QR-7"". */
function captionOf(total: number, state: AdminQuoteListState, view: QuoteView | undefined): string {
  const parts = [
    ...(view !== undefined ? [view.label] : []),
    ...(state.q !== '' ? [`matching "${state.q}"`] : []),
  ];
  const count = `${total} ${total === 1 ? 'quotation' : 'quotations'}`;
  return parts.length === 0 ? count : `${count}: ${parts.join(', ')}`;
}

/** The queue of quotations: what waits for staff, and everything that was asked for before. */
export default function AdminQuotes({ loaderData }: Route.ComponentProps) {
  const { quotes, state } = loaderData;
  const counts = quotes.status === 'ok' ? quotes.data.counts : null;
  const view = viewOf(state);
  const labelOf = (item: QuoteView): string => {
    const count =
      item.accepted === 'to_follow_up'
        ? counts?.toFollowUp
        : item.status === 'submitted'
          ? counts?.submitted
          : item.status === 'changes_requested'
            ? counts?.changesRequested
            : undefined;
    return count === undefined ? item.label : `${item.label} (${count})`;
  };
  const { q } = state;

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[{ label: TITLE }]} title={TITLE}>
        <p>
          Requests for a quotation and the quotations sent in reply. What waits for staff is listed
          with the oldest first; everything else with the newest first.
        </p>
      </PageHeader>

      <div className="mt-6">
        <FilterLinks
          label="Quotations by where they stand"
          items={[
            { to: adminQuoteListHref({ q }), label: 'All', current: view === undefined },
            ...QUOTE_VIEWS.map((item) => ({
              to: adminQuoteListHref({ status: item.status, accepted: item.accepted, q }),
              label: labelOf(item),
              current: item.status === state.status && item.accepted === state.accepted,
            })),
          ]}
        />
      </div>

      {/* A plain GET form, which keeps the view that is open. Keyed by what is chosen, so that
          the box shows the search after a link changed it. */}
      <Form
        key={adminQuoteListHref(state)}
        method="get"
        role="search"
        className="mt-6 flex max-w-2xl flex-wrap items-end gap-3"
      >
        {state.accepted !== null ? (
          <input type="hidden" name="accepted" value={state.accepted} readOnly />
        ) : state.status !== null ? (
          <input type="hidden" name="status" value={state.status} readOnly />
        ) : null}
        <div className="min-w-0 flex-1 basis-56">
          <TextInput
            label="Find by part of a quotation number"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={40}
            optional
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <Button type="submit" variant="secondary">
          Find
        </Button>
      </Form>

      <div className="mt-6 space-y-6">
        {quotes.status !== 'ok' ? (
          <ErrorState
            title="The quotations could not be loaded"
            reference={quotes.status === 'unavailable' ? quotes.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : quotes.data.items.length === 0 ? (
          <EmptyList
            total={quotes.data.total}
            // An empty view says what comes there; a search says that nothing matches.
            filtered={q !== ''}
            firstPage={adminQuoteListHref({ ...state, page: 1 })}
            everything={adminQuoteListHref()}
            noMatch="No quotation matches"
            showAll="Show every quotation"
            nothing={view?.empty ?? 'There are no requests for a quotation yet'}
          >
            <p>{view?.emptyText ?? 'A request appears here as soon as a buyer sends one.'}</p>
          </EmptyList>
        ) : (
          <>
            <QuoteQueue
              caption={captionOf(quotes.data.total, state, view)}
              quotes={quotes.data.items}
            />
            <Pagination
              label="Quotations"
              page={quotes.data.page}
              pageCount={pageCountOf(quotes.data)}
              hrefFor={(page) => adminQuoteListHref({ ...state, page })}
            />
          </>
        )}
      </div>
    </>
  );
}
