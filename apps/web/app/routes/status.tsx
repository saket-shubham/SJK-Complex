import { SystemStatusPanel } from '~/components/system-status';
import { PageHeader } from '~/components/ui/page-header';
import { pageMeta, siteOf } from '~/lib/seo';
import { checkSystemStatus } from '~/lib/system-status';
import { serverContext } from '~/server-context';
import type { Route } from './+types/status';

const TITLE = 'System status';

/** A page for the people running the site, not for search engines. */
export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

/** Runs on the server: asks the API for its status so the page arrives already filled in. */
export async function loader({ context }: Route.LoaderArgs) {
  const { apiOrigin, requestId } = context.get(serverContext);
  return { status: await checkSystemStatus({ baseUrl: apiOrigin, requestId }) };
}

/**
 * Shows, in a browser, whether the web server, the API and the database are connected.
 * It was the start page in Phase 1; the store's home page took its place in Phase 2.
 */
export default function Status({ loaderData }: Route.ComponentProps) {
  return (
    <>
      <PageHeader trail={[{ label: TITLE }]} title={TITLE}>
        <p>A check of the services the store runs on, made when this page was loaded.</p>
      </PageHeader>
      <div className="page-width mt-8">
        <div className="max-w-3xl">
          <SystemStatusPanel initialStatus={loaderData.status} />
        </div>
      </div>
    </>
  );
}
