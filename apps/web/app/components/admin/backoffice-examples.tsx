import { ACCOUNT_STATUSES, type Dashboard, type SupportNote } from '@app/contracts';
import { AccountStatusPill } from './customers';
import { DashboardFigures } from './dashboard';
import { SupportNoteList } from './support-notes';

// Working examples of the dashboard, customer and support-note components for
// /design-system. The figures, the names and the notes are made up.

const EXAMPLE_DASHBOARD: Dashboard = {
  generatedAt: '2026-12-22T04:30:00.000Z',
  figures: [
    {
      key: 'orders_to_pack',
      label: 'Orders to pack',
      counts: 'Orders that were paid for and that nobody has begun to pack.',
      href: '/design-system#orders',
      count: 4,
      includesDemo: true,
    },
    {
      key: 'returns_to_decide',
      label: 'Returns waiting for a decision',
      counts: 'Returns that a buyer asked for and that nobody has accepted or refused.',
      href: '/design-system#orders',
      count: 0,
      includesDemo: false,
    },
  ],
};

const EXAMPLE_AUTHOR = {
  id: '0193e7a0-0000-7000-8000-0000000000d1',
  fullName: 'Example Member of Staff',
};

const EXAMPLE_NOTES: readonly SupportNote[] = [
  {
    id: '0193e7a0-0000-7000-8000-0000000000d3',
    body: 'Called back. The address on the order is right.\nNothing more to do.',
    createdAt: '2026-12-20T06:15:00.000Z',
    author: EXAMPLE_AUTHOR,
  },
  {
    id: '0193e7a0-0000-7000-8000-0000000000d2',
    body: 'Asked whether the order can go to another address.',
    createdAt: '2026-12-19T11:40:00.000Z',
    author: EXAMPLE_AUTHOR,
  },
];

/** The dashboard as somebody with two figures sees it. */
export function ExampleDashboard() {
  return <DashboardFigures dashboard={EXAMPLE_DASHBOARD} heading="h4" />;
}

/** How an account stands, and the notes staff wrote about it. */
export function ExampleSupportNotes() {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {ACCOUNT_STATUSES.map((status) => (
          <AccountStatusPill key={status} status={status} />
        ))}
      </div>
      <SupportNoteList notes={EXAMPLE_NOTES} />
    </div>
  );
}
