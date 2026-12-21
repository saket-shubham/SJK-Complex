import { data } from 'react-router';
import { CategoryGrid } from '~/components/catalogue/category-card';
import { ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { getCategories } from '~/lib/catalogue.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { serverContext } from '~/server-context';
import type { Route } from './+types/categories';

const TITLE = 'All categories';
const DESCRIPTION =
  'Every category of hardware in the store: door and window fittings, cabinet hardware, kitchen organisers, plumbing, fasteners, bathroom accessories, storage and office maintenance.';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), {
    title: TITLE,
    description: DESCRIPTION,
    path: '/categories',
    indexable: true,
  });
}

export async function loader({ context }: Route.LoaderArgs) {
  const categories = await getCategories(context.get(serverContext));
  return data({ categories }, { status: categories.status === 'ok' ? 200 : 503 });
}

export default function Categories({ loaderData }: Route.ComponentProps) {
  const { categories } = loaderData;

  return (
    <>
      <PageHeader trail={[{ label: 'Categories' }]} title={TITLE}>
        <p>
          The store is arranged by where a part is used. Choose a category to see what it covers and
          the demo products in it.
        </p>
      </PageHeader>
      <div className="page-width mt-8">
        {categories.status === 'ok' ? (
          <CategoryGrid categories={categories.data} heading="h2" />
        ) : (
          <ErrorState
            title="The categories could not be loaded"
            reference={categories.status === 'unavailable' ? categories.reference : undefined}
          >
            <p>The catalogue service did not answer. Try loading the page again in a moment.</p>
          </ErrorState>
        )}
      </div>
    </>
  );
}
