import { data } from 'react-router';
import { CollectionGrid } from '~/components/catalogue/browse-cards';
import { PageStructuredData } from '~/components/catalogue/structured-data';
import { ButtonLink } from '~/components/ui/button';
import { EmptyState, ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { getCollections } from '~/lib/collections.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { serverContext } from '~/server-context';
import type { Route } from './+types/collections';

const TITLE = 'Collections';
const DESCRIPTION =
  'Hardware put together by the store’s staff, each collection for the job it names.';
const TRAIL = [{ label: TITLE }];

/** For search engines once there is a real collection to list: a page of samples is not. */
function isReal({ collections }: Route.ComponentProps['loaderData']): boolean {
  return collections.status === 'ok' && collections.data.some((collection) => !collection.demo);
}

export function meta({ loaderData, matches }: Route.MetaArgs): Route.MetaDescriptors {
  const real = loaderData !== undefined && isReal(loaderData);
  return pageMeta(siteOf(matches), {
    title: TITLE,
    description: DESCRIPTION,
    ...(real ? { path: '/collections' } : {}),
    indexable: real,
  });
}

export async function loader({ context }: Route.LoaderArgs) {
  const collections = await getCollections(context.get(serverContext));
  return data({ collections }, { status: collections.status === 'ok' ? 200 : 503 });
}

const BROWSE = (
  <ButtonLink to="/categories" variant="secondary">
    Browse categories
  </ButtonLink>
);

/** The collections staff have shown, in the order staff gave them. */
export default function Collections({ loaderData }: Route.ComponentProps) {
  const { collections } = loaderData;
  const anyDemo = collections.status === 'ok' && collections.data.some(({ demo }) => demo);

  return (
    <>
      <PageStructuredData indexable={isReal(loaderData)} path="/collections" trail={TRAIL} />
      <PageHeader trail={TRAIL} title={TITLE}>
        <p>
          Each collection holds products that the store’s staff chose for the job it names.
          {anyDemo ? ' Those marked "Demo" are samples made of demo products.' : ''}
        </p>
      </PageHeader>
      <div className="page-width mt-8">
        {collections.status !== 'ok' ? (
          <ErrorState
            title="The collections could not be loaded"
            reference={collections.status === 'unavailable' ? collections.reference : undefined}
            actions={BROWSE}
          >
            <p>The catalogue service did not answer. Try loading the page again in a moment.</p>
          </ErrorState>
        ) : collections.data.length === 0 ? (
          <EmptyState title="No collections yet" icon="document" actions={BROWSE}>
            <p>The store’s staff have not put a collection in the store yet.</p>
          </EmptyState>
        ) : (
          <CollectionGrid collections={collections.data} heading="h2" />
        )}
      </div>
    </>
  );
}
