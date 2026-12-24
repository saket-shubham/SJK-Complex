import type { Dashboard, DashboardFigure } from '@app/contracts';
import { Link } from 'react-router';
import { LINK_CARD, STRETCHED_LINK } from '~/components/ui/card';
import { Badge, EmptyState } from '~/components/ui/feedback';
import { formatDateTimeIST } from '~/lib/format';

/** One figure: how many records wait, what they are, and the list that shows exactly those. */
function FigureTile({
  figure,
  heading: Heading,
}: {
  figure: DashboardFigure;
  heading: 'h2' | 'h4';
}) {
  return (
    <li className={`${LINK_CARD} gap-2 p-4 sm:p-5`} data-testid={`figure-${figure.key}`}>
      <Heading className="text-lg">
        <Link to={figure.href} className={STRETCHED_LINK}>
          <span className="block text-4xl tabular-nums">{figure.count}</span>{' '}
          <span className="mt-1 block">{figure.label}</span>
        </Link>
      </Heading>
      <p className="text-ink-muted">{figure.counts}</p>
      {figure.includesDemo ? (
        <p className="mt-auto pt-1">
          <Badge tone="demo">Includes demo data</Badge>
        </p>
      ) : null}
    </li>
  );
}

/**
 * The figures the server sent for the person reading, in its order. Nothing is worked out
 * here, and a figure that did not come is not mentioned: each role has its own dashboard.
 */
export function DashboardFigures({
  dashboard,
  heading = 'h2',
}: {
  dashboard: Dashboard;
  /** The heading level of a tile that fits where the figures stand. */
  heading?: 'h2' | 'h4';
}) {
  if (dashboard.figures.length === 0) {
    return (
      <EmptyState heading={heading} title="There are no figures for your roles" icon="info">
        <p>
          The figures here count the lists your roles open, and none of those has one. Use the menu
          to go to your work.
        </p>
      </EmptyState>
    );
  }
  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {dashboard.figures.map((figure) => (
          <FigureTile key={figure.key} figure={figure} heading={heading} />
        ))}
      </ul>
      <p className="mt-4 text-sm text-ink-muted">
        Counted on {formatDateTimeIST(dashboard.generatedAt)}. Load the page again for the figures
        as they are now.
      </p>
    </>
  );
}
