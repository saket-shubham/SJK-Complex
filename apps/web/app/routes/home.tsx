import { data, Link } from 'react-router';
import { CollectionsSection } from '~/components/catalogue/browse-cards';
import { CategoryGrid } from '~/components/catalogue/category-card';
import { HingeDrawing } from '~/components/catalogue/hinge-drawing';
import { ProductGrid } from '~/components/catalogue/product-card';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { LinkCard } from '~/components/ui/card';
import { ErrorState } from '~/components/ui/feedback';
import { SectionHeading } from '~/components/ui/page-header';
import { dataOr } from '~/lib/api-result';
import { getCategories, getProducts } from '~/lib/catalogue.server';
import { getCollections } from '~/lib/collections.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { serverContext } from '~/server-context';
import { SEGMENTS } from '~/site/navigation';
import { POLICIES } from '~/site/policies';
import type { Route } from './+types/home';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { path: '/', indexable: true });
}

export async function loader({ context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const [categories, featured, collections] = await Promise.all([
    getCategories(server),
    getProducts(server, { featured: true }),
    getCollections(server),
  ]);
  // The page still has its frame and its fixed parts without the catalogue, but it is not
  // the page it should be: say so in the status, so monitoring and crawlers know.
  const complete =
    categories.status === 'ok' && featured.status === 'ok' && collections.status === 'ok';
  return data(
    { categories, featured, collections: dataOr(collections, []) },
    { status: complete ? 200 : 503 },
  );
}

const SECTION = 'page-width mt-12 md:mt-16';

export default function Home({ loaderData }: Route.ComponentProps) {
  const { categories, featured, collections } = loaderData;
  const delivery = POLICIES.find((policy) => policy.slug === 'delivery');
  const returns = POLICIES.find((policy) => policy.slug === 'returns');

  return (
    <>
      <section className="border-b border-border bg-surface">
        <div className="page-width grid items-center gap-8 py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] md:py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:gap-16">
          <div>
            <p className="font-mono text-sm tracking-wide text-ink-muted uppercase">
              Hardware and fittings, sold by the pack
            </p>
            <h1 className="mt-3 text-3xl md:text-4xl">
              The right fitting, in the quantity the job needs
            </h1>
            <p className="mt-4 max-w-prose text-lg text-ink-muted">
              Door, cabinet, kitchen, plumbing and fixing hardware for homes, offices and
              contractors. Every price is for a stated pack, so you always know what a price buys.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <ButtonLink to="/categories">Browse categories</ButtonLink>
              <ButtonLink to="/bulk-quote" variant="secondary">
                Request a bulk quote
              </ButtonLink>
            </div>
          </div>
          <HingeDrawing className="hidden w-full md:block" />
        </div>
        <div aria-hidden="true" className="page-width">
          <div className="rule-ticks" />
        </div>
      </section>

      <section aria-labelledby="by-need" className={SECTION}>
        <SectionHeading id="by-need" title="Shop by need">
          <p>Start from what you are fitting out, and see the categories that matter for it.</p>
        </SectionHeading>
        <ul className="mt-6 grid gap-4 md:grid-cols-3">
          {SEGMENTS.map((segment) => (
            <li key={segment.code}>
              <LinkCard to={segment.to} title={segment.title} icon={segment.icon}>
                {segment.summary}
              </LinkCard>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="categories" className={SECTION}>
        <SectionHeading
          id="categories"
          title="Product categories"
          action={
            <Link to="/categories" className={TEXT_LINK}>
              All categories
            </Link>
          }
        />
        <div className="mt-6">
          {categories.status === 'ok' ? (
            <CategoryGrid categories={categories.data} />
          ) : (
            <ErrorState
              heading="h3"
              title="The categories could not be loaded"
              reference={categories.status === 'unavailable' ? categories.reference : undefined}
            >
              <p>The catalogue service did not answer. Try loading the page again in a moment.</p>
            </ErrorState>
          )}
        </div>
      </section>

      <CollectionsSection collections={collections} />

      <section aria-labelledby="demo-products" className={SECTION}>
        <SectionHeading id="demo-products" title="From the demo catalogue">
          <p>
            These are sample items that show how products will be listed. Their names, codes and
            prices are made up, the pictures are category drawings and not photographs, and none of
            them is delivered.
          </p>
        </SectionHeading>
        <div className="mt-6">
          {featured.status === 'ok' ? (
            <ProductGrid products={featured.data.items} />
          ) : (
            <ErrorState
              heading="h3"
              title="The demo products could not be loaded"
              reference={featured.status === 'unavailable' ? featured.reference : undefined}
            >
              <p>The catalogue service did not answer. Try loading the page again in a moment.</p>
            </ErrorState>
          )}
        </div>
      </section>

      <section aria-labelledby="bulk" className="on-inverse mt-12 bg-ink text-white md:mt-16">
        <div className="page-width flex flex-col gap-6 py-10 md:flex-row md:items-center md:justify-between md:py-12">
          <div className="max-w-2xl">
            <h2 id="bulk" className="text-2xl md:text-3xl">
              Buying for a project or a workplace?
            </h2>
            <p className="mt-3 text-lg text-white/85">
              Send one list of what you need and get one quotation to review, instead of buying item
              by item. You sign in to send the list, and nothing is charged until you accept a
              quotation and pay for the order.
            </p>
          </div>
          <ButtonLink
            to="/bulk-quote"
            variant="inverse"
            className="shrink-0 self-start md:self-auto"
          >
            Request a bulk quote
          </ButtonLink>
        </div>
      </section>

      <section aria-labelledby="help" className={SECTION}>
        <SectionHeading id="help" title="Help and policies" />
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[delivery, returns].map((policy) =>
            policy !== undefined ? (
              <li key={policy.slug}>
                <LinkCard to={`/policy/${policy.slug}`} title={policy.title} icon={policy.icon}>
                  {policy.summary}
                </LinkCard>
              </li>
            ) : null,
          )}
          <li>
            <LinkCard to="/help" title="Help" icon="help">
              How to find products, how prices are shown and what this demonstration can do.
            </LinkCard>
          </li>
          <li>
            <LinkCard to="/contact" title="Contact" icon="mail">
              How to reach the store once it opens.
            </LinkCard>
          </li>
        </ul>
      </section>
    </>
  );
}
