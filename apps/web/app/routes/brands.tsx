import { data } from 'react-router';
import { BrandGrid } from '~/components/catalogue/browse-cards';
import { PageStructuredData } from '~/components/catalogue/structured-data';
import { ButtonLink } from '~/components/ui/button';
import { EmptyState, ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { getBrands } from '~/lib/brands.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { serverContext } from '~/server-context';
import type { Route } from './+types/brands';

const TITLE = 'Brands';
const DESCRIPTION = 'The brands whose hardware is in the store, each with its products.';
const TRAIL = [{ label: TITLE }];

/** For search engines once there is a real brand to list: a page of samples is not. */
function isReal({ brands }: Route.ComponentProps['loaderData']): boolean {
  return brands.status === 'ok' && brands.data.some((brand) => !brand.demo);
}

export function meta({ loaderData, matches }: Route.MetaArgs): Route.MetaDescriptors {
  const real = loaderData !== undefined && isReal(loaderData);
  return pageMeta(siteOf(matches), {
    title: TITLE,
    description: DESCRIPTION,
    ...(real ? { path: '/brands' } : {}),
    indexable: real,
  });
}

export async function loader({ context }: Route.LoaderArgs) {
  const brands = await getBrands(context.get(serverContext));
  return data({ brands }, { status: brands.status === 'ok' ? 200 : 503 });
}

const BROWSE = (
  <ButtonLink to="/categories" variant="secondary">
    Browse categories
  </ButtonLink>
);

/** The brands that have a product in the store, by name. */
export default function Brands({ loaderData }: Route.ComponentProps) {
  const { brands } = loaderData;
  const anyDemo = brands.status === 'ok' && brands.data.some((brand) => brand.demo);

  return (
    <>
      <PageStructuredData indexable={isReal(loaderData)} path="/brands" trail={TRAIL} />
      <PageHeader trail={TRAIL} title={TITLE}>
        <p>
          Every brand with a product in the store, by name.
          {anyDemo
            ? ' Brands marked "Demo" are samples: their names and products are made up.'
            : ''}
        </p>
      </PageHeader>
      <div className="page-width mt-8">
        {brands.status !== 'ok' ? (
          <ErrorState
            title="The brands could not be loaded"
            reference={brands.status === 'unavailable' ? brands.reference : undefined}
            actions={BROWSE}
          >
            <p>The catalogue service did not answer. Try loading the page again in a moment.</p>
          </ErrorState>
        ) : brands.data.length === 0 ? (
          <EmptyState title="No brands yet" icon="document" actions={BROWSE}>
            <p>A brand is listed here once the store shows a product of it.</p>
          </EmptyState>
        ) : (
          <BrandGrid brands={brands.data} heading="h2" />
        )}
      </div>
    </>
  );
}
