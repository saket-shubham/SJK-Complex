import { COMPARE_MAX_PRODUCTS, type CompareResponse } from '@app/contracts';
import { data, Link } from 'react-router';
import { CompareTable } from '~/components/catalogue/compare';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert, EmptyState, ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { dataOr } from '~/lib/api-result';
import { getCategories } from '~/lib/catalogue.server';
import { carryComparison, compareHref, readCompared } from '~/lib/compare';
import { getComparison } from '~/lib/saved.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { serverContext } from '~/server-context';
import type { Route } from './+types/compare';

const TITLE = 'Compare products';

/** One arrangement among very many of the same products: never for search engines. */
export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

/** The products are named in the address. Text that cannot be a product is left out. */
export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const slugs = readCompared(new URL(request.url).searchParams);
  const [comparison, categories] = await Promise.all([
    getComparison(server, slugs),
    getCategories(server),
  ]);
  return data(
    { comparison, slugs, categories: dataOr(categories, []) },
    { status: comparison.status === 'ok' ? 200 : 503 },
  );
}

const listed = (slugs: readonly string[]): string => slugs.map((slug) => `“${slug}”`).join(', ');

/** Names the products that were asked for and are not in the table, and says why. */
function Dropped({ dropped }: Pick<CompareResponse, 'dropped'>) {
  if (dropped.length === 0) return null;
  const missing = dropped.filter((entry) => entry.reason === 'not_found').map(({ slug }) => slug);
  const over = dropped.filter((entry) => entry.reason === 'over_limit').map(({ slug }) => slug);
  return (
    <Alert tone="warning" title="Some of what you chose is not shown">
      {missing.length > 0 ? (
        <p className="wrap-anywhere">Not sold in the store: {listed(missing)}.</p>
      ) : null}
      {over.length > 0 ? (
        <p className="wrap-anywhere">
          Left out, because at most {COMPARE_MAX_PRODUCTS} products are compared at once:{' '}
          {listed(over)}.
        </p>
      ) : null}
    </Alert>
  );
}

/**
 * Up to four products side by side: name, picture, price as the card states it, and one row
 * for each specification their categories ask for. The products are in the address, so a
 * comparison can be linked to and the back button undoes one step; adding and removing are
 * links and work without scripts. Nothing is ranked, and nothing is said about stock.
 */
export default function ComparePage({ loaderData }: Route.ComponentProps) {
  const { comparison, slugs, categories } = loaderData;
  const header = (
    <PageHeader trail={[{ label: TITLE }]} title={TITLE}>
      <p>
        Up to {COMPARE_MAX_PRODUCTS} products side by side. “Not specified” means the store has no
        value on record.
      </p>
    </PageHeader>
  );

  if (comparison.status !== 'ok') {
    return (
      <>
        {header}
        <div className="page-width mt-8">
          <ErrorState
            title="The comparison could not be loaded"
            reference={comparison.status === 'unavailable' ? comparison.reference : undefined}
            actions={
              <ButtonLink to={compareHref(slugs)} variant="secondary" reloadDocument>
                Try again
              </ButtonLink>
            }
          >
            <p>The products you chose are in this page’s address, so none of them is lost.</p>
          </ErrorState>
        </div>
      </>
    );
  }

  const { products, rows, dropped } = comparison.data;
  const shown = products.map((product) => product.slug);
  const full = products.length >= COMPARE_MAX_PRODUCTS;

  return (
    <>
      {header}
      <div className="page-width mt-8 space-y-6">
        <Dropped dropped={dropped} />
        {products.length === 0 ? (
          <EmptyState
            title="Nothing to compare yet"
            actions={<ButtonLink to="/categories">Browse categories</ButtonLink>}
          >
            <p>Use the “Compare” link of a product, in a list or on its page, to add it here.</p>
          </EmptyState>
        ) : (
          <>
            <CompareTable products={products} rows={rows} />
            {products.some((product) => product.demo) ? (
              <p className="max-w-prose text-sm text-ink-muted">
                Products marked “Demo” are samples: their names, codes, prices and specifications
                are made up. The pictures are the category drawings, not photographs.
              </p>
            ) : (
              <p className="max-w-prose text-sm text-ink-muted">
                The pictures are the category drawings, not photographs.
              </p>
            )}
            <section aria-labelledby="add-another">
              <h2 id="add-another" className="text-2xl">
                {full ? 'Compare something else' : 'Add another product'}
              </h2>
              {full ? (
                <p className="mt-2 max-w-prose">
                  No more than {COMPARE_MAX_PRODUCTS} products fit side by side. Remove one to add
                  another.
                </p>
              ) : categories.length === 0 ? (
                <p className="mt-2">
                  <ButtonLink to="/categories" variant="secondary">
                    Browse categories
                  </ButtonLink>
                </p>
              ) : (
                <>
                  <p className="mt-2 max-w-prose">
                    Open a category and use the “Compare” link of a product. This comparison comes
                    along.
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
                    {categories.map((category) => (
                      <li key={category.slug}>
                        <Link
                          to={carryComparison(`/c/${category.slug}`, shown)}
                          className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
                        >
                          {category.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          </>
        )}
      </div>
    </>
  );
}
