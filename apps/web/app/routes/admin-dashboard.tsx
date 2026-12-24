import { data } from 'react-router';
import { DashboardFigures } from '~/components/admin/dashboard';
import { ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { getDashboard } from '~/lib/backoffice.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireStaff } from '~/lib/session.server';
import { serverContext } from '~/server-context';
import { ADMIN_ROOT } from '~/site/navigation';
import type { Route } from './+types/admin-dashboard';

const TITLE = 'Dashboard';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: `${TITLE} | Back office`, indexable: false });
}

/** Every member of staff has a dashboard; the API decides which figures are on it. */
export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  await requireStaff(server, request);
  const dashboard = await getDashboard(server);
  return data({ dashboard }, { status: dashboard.status === 'ok' ? 200 : 503 });
}

export default function AdminDashboard({ loaderData }: Route.ComponentProps) {
  const { dashboard } = loaderData;
  return (
    <>
      <PageHeader variant="plain" root={{ label: ADMIN_ROOT.label }} trail={[]} title={TITLE}>
        <p>
          What waits for staff, counted from the store's records. Each figure opens the list of
          exactly what it counts.
        </p>
      </PageHeader>

      <div className="mt-6">
        {dashboard.status === 'ok' ? (
          <DashboardFigures dashboard={dashboard.data} />
        ) : (
          <ErrorState
            title="The figures could not be loaded"
            reference={dashboard.status === 'unavailable' ? dashboard.reference : undefined}
          >
            <p>Try loading the page again in a moment. The lists themselves are in the menu.</p>
          </ErrorState>
        )}
      </div>
    </>
  );
}
