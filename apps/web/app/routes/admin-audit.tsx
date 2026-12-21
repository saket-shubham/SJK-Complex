import {
  AUDIT_ACTION_LABELS,
  AUDIT_ACTIONS,
  AUDIT_DEMO_PRODUCT_KEY,
  auditListQuerySchema,
  auditPageSchema,
  isKnownAuditAction,
  type AuditEvent,
} from '@app/contracts';
import { data, Form } from 'react-router';
import { Button } from '~/components/ui/button';
import { Badge, ErrorState } from '~/components/ui/feedback';
import { Select } from '~/components/ui/field';
import { PageHeader } from '~/components/ui/page-header';
import { Pagination } from '~/components/ui/pagination';
import { DataTable, type Column } from '~/components/ui/table';
import { apiGet } from '~/lib/api.server';
import { formatDateTimeIST } from '~/lib/format';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-audit';

const TITLE = 'Audit log';
const PAGE_SIZE = 25;

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request, 'admin');

  // A filter or page number that makes no sense is ignored: the log is shown from its start.
  const asked = Object.fromEntries(new URL(request.url).searchParams);
  if (asked.action === '') delete asked.action;
  const parsed = auditListQuerySchema.safeParse(asked);
  const action = parsed.success ? parsed.data.action : undefined;
  const page = parsed.success ? parsed.data.page : 1;

  const query = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
  if (action !== undefined) query.set('action', action);
  const events = await apiGet(server, `/admin/audit?${query}`, auditPageSchema);
  return data({ events, action: action ?? null }, { status: events.status === 'ok' ? 200 : 503 });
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

function hrefFor(action: string | null, page: number): string {
  const query = new URLSearchParams();
  if (action !== null) query.set('action', action);
  if (page > 1) query.set('page', String(page));
  const text = query.toString();
  return text === '' ? '/admin/audit' : `/admin/audit?${text}`;
}

export default function AdminAudit({ loaderData }: Route.ComponentProps) {
  const { events, action } = loaderData;

  return (
    <>
      <PageHeader variant="plain" root={ADMIN_ROOT} trail={[{ label: TITLE }]} title={TITLE}>
        <p>
          Every privileged change, newest first: who made it, when, and the reason given. Entries
          cannot be edited or deleted, by anyone.
        </p>
      </PageHeader>

      {/* A plain GET form: the filter is part of the address, so a filtered view can be
          bookmarked and works without scripts. */}
      <Form method="get" className="mt-6 flex flex-wrap items-end gap-3">
        <div className="min-w-64 flex-1 sm:max-w-md">
          <Select
            label="Kind of change"
            name="action"
            defaultValue={action ?? ''}
            required={false}
            key={action ?? 'all'}
          >
            <option value="">All kinds</option>
            {AUDIT_ACTIONS.map((value) => (
              <option key={value} value={value}>
                {AUDIT_ACTION_LABELS[value]}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" variant="secondary">
          Show
        </Button>
      </Form>

      <div className="mt-6 space-y-6">
        {events.status !== 'ok' ? (
          <ErrorState
            title="The audit log could not be loaded"
            reference={events.status === 'unavailable' ? events.reference : undefined}
          >
            <p>Try loading the page again in a moment.</p>
          </ErrorState>
        ) : (
          <>
            <DataTable
              caption={`${events.data.total} ${events.data.total === 1 ? 'entry' : 'entries'}${
                action === null ? '' : `: ${AUDIT_ACTION_LABELS[action]}`
              }`}
              columns={COLUMNS}
              rows={events.data.items}
              rowKey={(event) => event.id}
              empty="Nothing has been recorded for this filter."
            />
            <Pagination
              label="Audit log"
              page={events.data.page}
              pageCount={Math.max(1, Math.ceil(events.data.total / events.data.pageSize))}
              hrefFor={(page) => hrefFor(action, page)}
            />
          </>
        )}
      </div>
    </>
  );
}
