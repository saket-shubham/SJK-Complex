import {
  AUDIT_ACTION_LABELS,
  AUDIT_ACTIONS,
  AUDIT_DEMO_PRODUCT_KEY,
  auditPageSchema,
  isKnownAuditAction,
  type AuditEvent,
} from '@app/contracts';
import { data, Form, Link } from 'react-router';
import { EmptyList } from '~/components/admin/orders';
import { Button, TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge, ErrorState } from '~/components/ui/feedback';
import { Select, TextInput } from '~/components/ui/field';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { DataTable, type Column } from '~/components/ui/table';
import { apiGet } from '~/lib/api.server';
import { formatDateTimeIST } from '~/lib/format';
import { pageCountOf } from '~/lib/order-lists';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import {
  isNarrowed,
  listAddress,
  listApiQuery,
  listCaption,
  readAuditListState,
  type AuditListState,
} from '~/lib/staff-lists';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-audit';

const TITLE = 'Audit log';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'admin');

  // A filter, a day or a page number that makes no sense is ignored, not an error.
  const chosen = readAuditListState(new URL(request.url).searchParams);
  const { page, ...choices } = chosen;
  const events = await apiGet(
    server,
    `/admin/audit?${listApiQuery(choices, page)}`,
    auditPageSchema,
  );
  return data({ events, chosen }, { status: events.status === 'ok' ? 200 : 503 });
}

/** One detail of an entry as text. Details are identifiers, statuses and reasons. */
function detailText(value: unknown): string {
  if (value === null || value === undefined) return 'none';
  if (Array.isArray(value)) return value.length === 0 ? 'none' : value.map(detailText).join(', ');
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

const COLUMNS: readonly Column<AuditEvent>[] = [
  {
    key: 'when',
    header: 'When',
    nowrap: true,
    cell: (event) => formatDateTimeIST(event.occurredAt),
  },
  {
    key: 'what',
    header: 'What',
    rowHeader: true,
    cell: (event) =>
      isKnownAuditAction(event.action) ? AUDIT_ACTION_LABELS[event.action] : event.action,
  },
  {
    key: 'who',
    header: 'Who',
    cell: (event) =>
      event.actor === null ? (
        <span className="text-ink-muted">The system, or a command on the server</span>
      ) : (
        <span className="wrap-anywhere">{event.actor.label}</span>
      ),
  },
  {
    key: 'target',
    header: 'Changed',
    cell: (event) => (
      <>
        {event.targetType}
        {event.targetId !== null ? (
          <span className="block font-mono text-xs wrap-anywhere text-ink-muted">
            {event.targetId}
          </span>
        ) : null}
      </>
    ),
  },
  {
    key: 'details',
    header: 'Details',
    cell: (event) => {
      // The mark of a sample product is said in words beside the code it belongs to, as on
      // every page that shows such a code; it is not listed as a detail of its own.
      const entries = Object.entries(event.data).filter(
        ([name]) => name !== AUDIT_DEMO_PRODUCT_KEY,
      );
      const demoProduct = event.data[AUDIT_DEMO_PRODUCT_KEY] === true;
      if (entries.length === 0) return <span className="text-ink-muted">None</span>;
      return (
        <ul className="min-w-48 space-y-0.5">
          {entries.map(([name, value]) => (
            <li key={name} className="wrap-anywhere">
              <span className="text-ink-muted">{name}:</span> {detailText(value)}
              {demoProduct && name === 'sku' ? (
                <span className="ml-2">
                  <Badge tone="demo">Demo product</Badge>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      );
    },
  },
  {
    key: 'reference',
    header: 'Request',
    cell: (event) =>
      event.requestId === null ? (
        <span className="text-ink-muted">None</span>
      ) : (
        <span className="font-mono text-xs wrap-anywhere">{event.requestId}</span>
      ),
  },
];

function hrefFor({ page, ...choices }: Partial<AuditListState> = {}): string {
  return listAddress('/admin/audit', choices, page);
}

export default function AdminAudit({ loaderData }: Route.ComponentProps) {
  const { events, chosen } = loaderData;
  const { page: _page, ...choices } = chosen;
  const { action, targetType, targetId, from, to } = chosen;

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[{ label: TITLE }]} title={TITLE}>
        <p>
          Every privileged change, newest first: who made it, when, and the reason given. Entries
          cannot be edited or deleted, by anyone.
        </p>
      </PageHeader>

      {/* A plain GET form: the filter is part of the address, so a filtered view can be
          bookmarked and works without scripts. Keyed by what is chosen, so that the boxes
          follow the address. */}
      <Form
        key={hrefFor(chosen)}
        method="get"
        className="mt-6 flex max-w-4xl flex-wrap items-end gap-3"
      >
        {targetType !== null ? (
          <input type="hidden" name="targetType" value={targetType} readOnly />
        ) : null}
        {targetId !== null ? (
          <input type="hidden" name="targetId" value={targetId} readOnly />
        ) : null}
        <div className="min-w-64 flex-1 sm:max-w-md">
          <Select label="Kind of change" name="action" defaultValue={action ?? ''} required={false}>
            <option value="">All kinds</option>
            {AUDIT_ACTIONS.map((value) => (
              <option key={value} value={value}>
                {AUDIT_ACTION_LABELS[value]}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-0 basis-44">
          <TextInput label="First day" name="from" type="date" defaultValue={from ?? ''} optional />
        </div>
        <div className="min-w-0 basis-44">
          <TextInput label="Last day" name="to" type="date" defaultValue={to ?? ''} optional />
        </div>
        <Button type="submit" variant="secondary">
          Show
        </Button>
      </Form>
      <p className="mt-3 max-w-prose text-sm text-ink-muted">
        Both days are counted, and they are days of the UTC calendar: one begins at 05:30 IST.
      </p>

      <div className="mt-6 space-y-6">
        {targetType !== null ? (
          <Alert tone="info" title="Only the entries about one thing are listed">
            <p>
              {targetId === null ? 'Every ' : 'The '}
              <span className="font-semibold">{targetType}</span>
              {targetId !== null ? (
                <>
                  {' '}
                  with the reference <span className="font-mono wrap-anywhere">{targetId}</span>
                </>
              ) : null}
              .{' '}
              <Link
                to={hrefFor({ action, from, to })}
                className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
              >
                Show the entries about everything
              </Link>
            </p>
          </Alert>
        ) : null}
        {events.status !== 'ok' ? (
          <ErrorState
            title="The audit log could not be loaded"
            reference={events.status === 'unavailable' ? events.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : events.data.items.length === 0 ? (
          <EmptyList
            total={events.data.total}
            filtered={isNarrowed(choices)}
            firstPage={hrefFor(choices)}
            everything={hrefFor()}
            noMatch="No entry matches"
            showAll="Show every entry"
            nothing="Nothing has been recorded yet"
          />
        ) : (
          <>
            <DataTable
              caption={listCaption(
                events.data.total,
                ['entry', 'entries'],
                [
                  action === null ? null : AUDIT_ACTION_LABELS[action],
                  from === null ? null : `from ${from}`,
                  to === null ? null : `to ${to}`,
                ],
              )}
              columns={COLUMNS}
              rows={events.data.items}
              rowKey={(event) => event.id}
            />
            <Pagination
              label="Audit log"
              page={events.data.page}
              pageCount={pageCountOf(events.data)}
              hrefFor={(page) => hrefFor({ ...chosen, page })}
            />
          </>
        )}
      </div>
    </>
  );
}
