import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { SystemStatus } from '~/lib/system-status';
import { describeStatus, SystemStatusPanel } from './system-status';

const CHECKED_AT = '2026-12-18T15:45:04.000Z';
const READY: SystemStatus = {
  api: 'reachable',
  database: 'up',
  migrations: 'applied',
  checkedAt: CHECKED_AT,
};
const UNREACHABLE: SystemStatus = { api: 'unreachable', checkedAt: CHECKED_AT };

function readinessResponse(database: string, migrations: string, status = 200): Response {
  return new Response(
    JSON.stringify({
      status: status === 200 ? 'ready' : 'not_ready',
      checks: { database, migrations },
      timestamp: new Date().toISOString(),
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

function renderWithQueryClient(ui: ReactElement) {
  const queryClient = new QueryClient();
  const wrap = (element: ReactElement) => (
    <QueryClientProvider client={queryClient}>{element}</QueryClientProvider>
  );
  const view = render(wrap(ui));
  return { ...view, rerender: (element: ReactElement) => view.rerender(wrap(element)) };
}

/** The state shown next to each service name, read the way a visitor reads the list. */
function shownStates(): Record<string, string> {
  const states: Record<string, string> = {};
  for (const term of screen.getAllByRole('term')) {
    const name = term.firstElementChild?.textContent ?? '';
    states[name] = term.nextElementSibling?.textContent ?? '';
  }
  return states;
}

describe('describeStatus', () => {
  const states = (status: SystemStatus) =>
    describeStatus(status).rows.map((row) => `${row.state} (${row.tone})`);

  it.each<[string, SystemStatus, string, string[]]>([
    [
      'everything running',
      READY,
      'All services are running.',
      ['Running (success)', 'Running (success)', 'Connected (success)', 'Up to date (success)'],
    ],
    [
      'API unreachable',
      UNREACHABLE,
      'The web server could not reach the API.',
      [
        'Running (success)',
        'Not reachable (danger)',
        'Not checked (neutral)',
        'Not checked (neutral)',
      ],
    ],
    [
      'database down',
      { ...READY, database: 'down', migrations: 'unknown' },
      'The API is running but cannot reach the database.',
      ['Running (success)', 'Running (success)', 'Not connected (danger)', 'Not checked (neutral)'],
    ],
    [
      'migrations pending',
      { ...READY, migrations: 'pending' },
      'The database is connected, but updates to its structure have not been applied.',
      [
        'Running (success)',
        'Running (success)',
        'Connected (success)',
        'Updates pending (warning)',
      ],
    ],
    [
      'migration failed',
      { ...READY, migrations: 'failed' },
      'An update to the database structure did not finish and needs attention.',
      ['Running (success)', 'Running (success)', 'Connected (success)', 'Update failed (danger)'],
    ],
  ])('%s', (_case, status, summary, expectedStates) => {
    expect(describeStatus(status).summary).toBe(summary);
    expect(states(status)).toEqual(expectedStates);
  });

  it('always lists the same four services, in the same order', () => {
    for (const status of [READY, UNREACHABLE]) {
      expect(describeStatus(status).rows.map((row) => row.name)).toEqual([
        'Web server',
        'API',
        'Database',
        'Database structure',
      ]);
    }
  });
});

describe('SystemStatusPanel', () => {
  it('shows the result that came with the page, without asking again', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    renderWithQueryClient(<SystemStatusPanel initialStatus={READY} />);

    expect(screen.getByRole('heading', { level: 2, name: 'Service checks' })).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent(
      'All services are running. Last checked at 21:15:04 IST.',
    );
    expect(shownStates()).toEqual({
      'Web server': 'Running',
      API: 'Running',
      Database: 'Connected',
      'Database structure': 'Up to date',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('gives the time in a machine-readable form too', () => {
    renderWithQueryClient(<SystemStatusPanel initialStatus={READY} />);

    expect(screen.getByText('21:15:04 IST')).toHaveAttribute('datetime', CHECKED_AT);
  });

  it('checks again through the page origin and shows what changed', async () => {
    const user = userEvent.setup();
    let answer: (response: Response) => void = () => undefined;
    const fetchMock = vi.fn<typeof fetch>(
      () => new Promise<Response>((resolve) => (answer = resolve)),
    );
    vi.stubGlobal('fetch', fetchMock);
    renderWithQueryClient(<SystemStatusPanel initialStatus={READY} />);

    await user.click(screen.getByRole('button', { name: 'Check again' }));

    // While the answer is on its way the previous result stays visible.
    const button = screen.getByRole('button', { name: 'Checking…' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
    expect(shownStates().Database).toBe('Connected');
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/v1/health/ready');

    answer(readinessResponse('down', 'unknown', 503));

    expect(await screen.findByRole('button', { name: 'Check again' })).toHaveAttribute(
      'aria-disabled',
      'false',
    );
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'false');
    expect(screen.getByRole('status')).toHaveTextContent(
      'The API is running but cannot reach the database.',
    );
    expect(shownStates()).toMatchObject({
      Database: 'Not connected',
      'Database structure': 'Not checked',
    });
  });

  it('says so when the API cannot be reached, and recovers on the next check', async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(readinessResponse('up', 'applied'));
    vi.stubGlobal('fetch', fetchMock);
    renderWithQueryClient(<SystemStatusPanel initialStatus={READY} />);

    await user.click(screen.getByRole('button', { name: 'Check again' }));

    expect(await screen.findByText('The web server could not reach the API.')).toBeVisible();
    expect(shownStates()).toMatchObject({ 'Web server': 'Running', API: 'Not reachable' });

    await user.click(screen.getByRole('button', { name: 'Check again' }));

    expect(await screen.findByText('All services are running.')).toBeVisible();
    expect(shownStates().API).toBe('Running');
  });

  it('starts only one check however often the button is pressed meanwhile', async () => {
    const user = userEvent.setup();
    let answer: (response: Response) => void = () => undefined;
    const fetchMock = vi.fn<typeof fetch>(
      () => new Promise<Response>((resolve) => (answer = resolve)),
    );
    vi.stubGlobal('fetch', fetchMock);
    renderWithQueryClient(<SystemStatusPanel initialStatus={READY} />);

    await user.click(screen.getByRole('button', { name: 'Check again' }));
    await user.click(screen.getByRole('button', { name: 'Checking…' }));
    await user.keyboard('{Enter}');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    answer(readinessResponse('up', 'applied'));
    await screen.findByRole('button', { name: 'Check again' });
  });

  it('can be operated from the keyboard', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn<typeof fetch>(() =>
      Promise.resolve(readinessResponse('up', 'pending', 503)),
    );
    vi.stubGlobal('fetch', fetchMock);
    renderWithQueryClient(<SystemStatusPanel initialStatus={READY} />);

    await user.tab();
    expect(screen.getByRole('button', { name: 'Check again' })).toHaveFocus();
    await user.keyboard('{Enter}');

    expect(await screen.findByText('Updates pending')).toBeVisible();
    // Focus is still on the button, so the visitor can check again straight away.
    expect(screen.getByRole('button', { name: 'Check again' })).toHaveFocus();
  });

  it('adopts a newer result when the page is rendered again on the server', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const view = renderWithQueryClient(<SystemStatusPanel initialStatus={READY} />);

    view.rerender(<SystemStatusPanel initialStatus={UNREACHABLE} />);

    expect(await screen.findByText('The web server could not reach the API.')).toBeVisible();
    expect(shownStates().API).toBe('Not reachable');
    // The newer result came from the server; the browser did not have to ask for it.
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('labels its section so it can be found by assistive technology', () => {
    renderWithQueryClient(<SystemStatusPanel initialStatus={READY} />);

    const region = screen.getByRole('region', { name: 'Service checks' });
    expect(within(region).getAllByRole('term')).toHaveLength(4);
  });
});
