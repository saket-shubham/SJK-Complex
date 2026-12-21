import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, type FormEvent } from 'react';
import { formatTimeIST } from '~/lib/format';
import { checkSystemStatus, type SystemStatus } from '~/lib/system-status';
import { StatusPill, type Tone } from './status-pill';

const SYSTEM_STATUS_KEY = ['system-status'] as const;

interface ServiceRow {
  name: string;
  purpose: string;
  tone: Tone;
  state: string;
}

interface StatusDescription {
  summary: string;
  rows: ServiceRow[];
}

const NOT_CHECKED = { tone: 'neutral', state: 'Not checked' } as const;

/** Turns a check result into the words and tones shown on the page. */
export function describeStatus(status: SystemStatus): StatusDescription {
  const web: ServiceRow = {
    name: 'Web server',
    purpose: 'Builds the pages you see.',
    tone: 'success',
    state: 'Running',
  };
  const api = { name: 'API', purpose: 'Answers for prices, stock, orders and accounts.' };
  const database = { name: 'Database', purpose: 'Keeps the catalogue, orders and accounts.' };
  const schema = { name: 'Database structure', purpose: 'The tables the API expects to find.' };

  if (status.api === 'unreachable') {
    return {
      summary: 'The web server could not reach the API.',
      rows: [
        web,
        { ...api, tone: 'danger', state: 'Not reachable' },
        { ...database, ...NOT_CHECKED },
        { ...schema, ...NOT_CHECKED },
      ],
    };
  }

  const apiRow: ServiceRow = { ...api, tone: 'success', state: 'Running' };
  if (status.database === 'down') {
    return {
      summary: 'The API is running but cannot reach the database.',
      rows: [
        web,
        apiRow,
        { ...database, tone: 'danger', state: 'Not connected' },
        { ...schema, ...NOT_CHECKED },
      ],
    };
  }

  const databaseRow: ServiceRow = { ...database, tone: 'success', state: 'Connected' };
  switch (status.migrations) {
    case 'applied':
      return {
        summary: 'All services are running.',
        rows: [web, apiRow, databaseRow, { ...schema, tone: 'success', state: 'Up to date' }],
      };
    case 'pending':
      return {
        summary: 'The database is connected, but updates to its structure have not been applied.',
        rows: [web, apiRow, databaseRow, { ...schema, tone: 'warning', state: 'Updates pending' }],
      };
    case 'failed':
      return {
        summary: 'An update to the database structure did not finish and needs attention.',
        rows: [web, apiRow, databaseRow, { ...schema, tone: 'danger', state: 'Update failed' }],
      };
    case 'unknown':
      return {
        summary: 'The database is connected, but its structure could not be checked.',
        rows: [web, apiRow, databaseRow, { ...schema, ...NOT_CHECKED }],
      };
  }
}

interface SystemStatusPanelProps {
  /** The check made on the server while the page was being rendered. */
  initialStatus: SystemStatus;
}

/**
 * Shows whether the services behind the site are running, and lets the visitor check again.
 *
 * The first result arrives with the page, from the server. "Check again" asks from the
 * browser, through the web server's `/api` route, so both paths to the API are exercised.
 * Without JavaScript the button reloads the page, which runs the server check again.
 */
export function SystemStatusPanel({ initialStatus }: SystemStatusPanelProps) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: SYSTEM_STATUS_KEY,
    queryFn: () => checkSystemStatus(),
    initialData: initialStatus,
    // Checked when the page is rendered and when asked, never on a timer.
    staleTime: Infinity,
    retry: false,
  });

  // A later server render of this page brings a newer result; it replaces the cached one.
  useEffect(() => {
    queryClient.setQueryData(SYSTEM_STATUS_KEY, initialStatus);
  }, [queryClient, initialStatus]);

  const status = query.data;
  const checking = query.isFetching;
  const { summary, rows } = describeStatus(status);

  function checkAgain(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!checking) void query.refetch();
  }

  return (
    <section
      aria-labelledby="system-status-heading"
      className="rounded-lg border border-border bg-surface p-4 sm:p-6"
    >
      <h2 id="system-status-heading" className="text-2xl">
        Service checks
      </h2>

      {/* Announced by screen readers whenever a check finishes. */}
      <p role="status" aria-busy={checking} className="mt-2">
        <span className="font-semibold">{summary}</span>{' '}
        <span className="text-ink-muted">
          Last checked at <time dateTime={status.checkedAt}>{formatTimeIST(status.checkedAt)}</time>
          .
        </span>
      </p>

      <dl className="mt-4 divide-y divide-border border-y border-border">
        {rows.map((row) => (
          <div
            key={row.name}
            className="flex flex-col items-start gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
          >
            <dt>
              <span className="font-semibold">{row.name}</span>
              <span className="block text-sm text-ink-muted">{row.purpose}</span>
            </dt>
            <dd>
              <StatusPill tone={row.tone}>{row.state}</StatusPill>
            </dd>
          </div>
        ))}
      </dl>

      <form method="get" onSubmit={checkAgain} className="mt-4">
        {/* aria-disabled, not disabled: the button keeps keyboard focus while a check runs.
            Its label stays at full contrast, because "Checking…" is information, not decoration. */}
        <button
          type="submit"
          aria-disabled={checking}
          className="inline-flex min-h-11 items-center rounded-sm bg-accent px-5 font-semibold text-ink hover:bg-accent-hover aria-disabled:cursor-progress aria-disabled:hover:bg-accent"
        >
          {checking ? 'Checking…' : 'Check again'}
        </button>
      </form>
    </section>
  );
}
