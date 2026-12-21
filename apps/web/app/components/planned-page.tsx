import { TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge } from '~/components/ui/feedback';
import { Icon } from '~/components/ui/icon';
import { PageHeader, type Crumb } from '~/components/ui/page-header';
import { Link } from 'react-router';
import { ACCOUNT_ROOT, ADMIN_ROOT } from '~/site/navigation';
import type { PlannedRoute } from '~/site/route-table';

/** Where the page sits: under the store's home page, the account, or the back office. */
function breadcrumbFor(entry: PlannedRoute): { root?: Crumb; trail: Crumb[] } {
  const self: Crumb = { label: entry.title };
  switch (entry.area) {
    case 'store':
      return { trail: [self] };
    case 'account':
      return { trail: [ACCOUNT_ROOT, self] };
    case 'admin':
      return entry.path === 'admin'
        ? { root: { label: ADMIN_ROOT.label }, trail: [] }
        : { root: ADMIN_ROOT, trail: [self] };
  }
}

/**
 * What a visitor gets at an address whose page is designed but not built: the page's name, a
 * clear statement that it is planned and for which phase, and what it will do. Every link in
 * the site's navigation therefore leads somewhere that explains itself.
 */
export function PlannedPage({ entry }: { entry: PlannedRoute }) {
  const framed = entry.area !== 'store';
  const { root, trail } = breadcrumbFor(entry);

  return (
    <>
      <PageHeader
        root={root}
        trail={trail}
        title={entry.title}
        variant={framed ? 'plain' : 'band'}
        labels={
          <>
            <Badge tone="planned">Planned</Badge>
            <Badge tone="neutral">Phase {entry.phase}</Badge>
          </>
        }
      >
        <p>{entry.summary}</p>
      </PageHeader>

      <div className={framed ? 'mt-6' : 'page-width mt-8'}>
        <div className="max-w-3xl">
          <Alert tone="info" title="This page is not built yet">
            <p>
              It is planned for Phase {entry.phase} of the build. Nothing can be entered or
              submitted here, and no data is shown.
            </p>
          </Alert>

          <h2 className="mt-8 text-2xl">What you will be able to do here</h2>
          <ul className="mt-3 space-y-2">
            {entry.points.map((point) => (
              <li key={point} className="flex gap-3">
                <Icon name="check" className="mt-0.5 size-5 text-ink-muted" />
                <span>{point}</span>
              </li>
            ))}
          </ul>

          <dl className="mt-8 grid gap-x-8 gap-y-3 border-t border-border pt-5 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="font-semibold">Build phase</dt>
            <dd>Phase {entry.phase}</dd>
            {entry.requirement !== undefined ? (
              <>
                <dt className="font-semibold">Requirement</dt>
                <dd className="font-mono">{entry.requirement}</dd>
              </>
            ) : null}
            {entry.roles !== undefined ? (
              <>
                <dt className="font-semibold">Who will have access</dt>
                <dd>{entry.roles}</dd>
              </>
            ) : null}
          </dl>

          {entry.area === 'store' ? (
            <p className="mt-8 flex flex-wrap gap-x-6 gap-y-2">
              <Link to="/categories" className={TEXT_LINK}>
                Browse the categories
              </Link>
              <Link to="/" className={TEXT_LINK}>
                Go to the home page
              </Link>
            </p>
          ) : null}
        </div>
      </div>
    </>
  );
}
