import { segmentCodeSchema } from '@app/contracts';
import { data } from 'react-router';
import { CategoryGrid } from '~/components/catalogue/category-card';
import { ButtonLink } from '~/components/ui/button';
import { LinkCard } from '~/components/ui/card';
import { ErrorState } from '~/components/ui/feedback';
import { PageHeader, SectionHeading } from '~/components/ui/page-header';
import { getCategories } from '~/lib/catalogue.server';
import { notFound } from '~/lib/not-found';
import { pageMeta, siteOf } from '~/lib/seo';
import { serverContext } from '~/server-context';
import { SEGMENTS } from '~/site/navigation';
import type { Route } from './+types/segment';

function findSegment(code: string | undefined) {
  return SEGMENTS.find((segment) => segment.code === code);
}

export function meta({ matches, params }: Route.MetaArgs): Route.MetaDescriptors {
  const segment = findSegment(params.segment);
  return pageMeta(siteOf(matches), {
    title: segment?.title ?? 'Shop by need',
    description: segment?.summary,
    path: `/solutions/${params.segment}`,
    indexable: segment !== undefined,
  });
}

export async function loader({ context, params }: Route.LoaderArgs) {
  const code = segmentCodeSchema.safeParse(params.segment);
  if (!code.success) notFound();

  const categories = await getCategories(context.get(serverContext));
  return data({ code: code.data, categories }, { status: categories.status === 'ok' ? 200 : 503 });
}

/**
 * The categories that matter to one kind of buyer: home, office or business. A short page by
 * design (conflict C13 in docs/PROJECT_PLAN.md): it is a way in to the catalogue, not a
 * separate shop.
 */
export default function SegmentPage({ loaderData }: Route.ComponentProps) {
  const { code, categories } = loaderData;
  const segment = findSegment(code);
  // The loader has already answered "not found" for anything that is not a segment.
  if (segment === undefined) return null;

  const others = SEGMENTS.filter((other) => other.code !== code);
  const relevant =
    categories.status === 'ok'
      ? categories.data.filter((category) => category.segments.includes(code))
      : [];

  return (
    <>
      <PageHeader trail={[{ label: segment.navLabel }]} title={segment.title}>
        <p>{segment.intro}</p>
      </PageHeader>

      <section aria-labelledby="segment-categories" className="page-width mt-8">
        <SectionHeading id="segment-categories" title="Categories to start with" />
        <div className="mt-6">
          {categories.status === 'ok' ? (
            <CategoryGrid categories={relevant} />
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
        <p className="mt-6">
          <ButtonLink to="/categories" variant="secondary">
            See all categories
          </ButtonLink>
        </p>
      </section>

      {code === 'business' ? (
        <section aria-labelledby="segment-bulk" className="page-width mt-12 md:mt-16">
          <SectionHeading id="segment-bulk" title="Buying in quantity">
            <p>Ask for one quotation for a whole list, or set up a business account.</p>
          </SectionHeading>
          <ul className="mt-6 grid gap-4 md:grid-cols-2">
            <li>
              <LinkCard to="/bulk-quote" title="Request a bulk quote" icon="document">
                Send one list of what you need and get one quotation to review.
              </LinkCard>
            </li>
            <li>
              <LinkCard to="/business" title="Business purchasing" icon="business">
                How a business account is verified and what it changes.
              </LinkCard>
            </li>
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="segment-others" className="page-width mt-12 md:mt-16">
        <SectionHeading id="segment-others" title="Buying for something else?" />
        <ul className="mt-6 grid gap-4 md:grid-cols-2">
          {others.map((other) => (
            <li key={other.code}>
              <LinkCard to={other.to} title={other.title} icon={other.icon}>
                {other.summary}
              </LinkCard>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
