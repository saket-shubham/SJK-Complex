import { PlannedPage } from '~/components/planned-page';
import { pageMeta, siteOf } from '~/lib/seo';
import { PLANNED_ROUTES, tabTitle, type PlannedRoute } from '~/site/route-table';
import type { Route } from './+types/planned';

/**
 * This one file is the page of every planned route (see routes.ts). Each of those routes has
 * the id of its entry in the route table, so the innermost matched route says which entry
 * to show.
 */
function entryOf(matches: readonly ({ id: string } | undefined)[]): PlannedRoute | undefined {
  const id = matches.at(-1)?.id;
  return PLANNED_ROUTES.find((entry) => entry.id === id);
}

/** A placeholder is never for search engines. */
export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  const entry = entryOf(matches);
  return pageMeta(siteOf(matches), {
    title: entry === undefined ? 'Planned page' : tabTitle(entry),
    description: entry?.summary,
    indexable: false,
  });
}

export default function Planned({ matches }: Route.ComponentProps) {
  const entry = entryOf(matches);
  if (entry === undefined) {
    // routes.ts creates these routes from the same table, so this cannot happen unless the
    // two are changed apart. Failing loudly beats an empty page.
    throw new Error('A planned route has no entry in site/route-table.ts');
  }
  return <PlannedPage entry={entry} />;
}
