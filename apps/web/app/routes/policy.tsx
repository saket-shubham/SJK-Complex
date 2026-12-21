import { Link } from 'react-router';
import { TEXT_LINK } from '~/components/ui/button';
import { Alert, Badge } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { notFound } from '~/lib/not-found';
import { pageMeta, siteOf } from '~/lib/seo';
import { findPolicy, POLICIES } from '~/site/policies';
import type { Route } from './+types/policy';

/** A draft is not for search engines; an approved policy is. */
export function meta({ matches, params }: Route.MetaArgs): Route.MetaDescriptors {
  const policy = findPolicy(params.slug);
  return pageMeta(siteOf(matches), {
    title: policy?.title ?? 'Policy',
    description: policy?.summary,
    path: `/policy/${params.slug}`,
    indexable: policy?.approved === true,
  });
}

export function loader({ params }: Route.LoaderArgs) {
  if (findPolicy(params.slug) === undefined) notFound();
  return { slug: params.slug };
}

export default function PolicyPage({ loaderData }: Route.ComponentProps) {
  const policy = findPolicy(loaderData.slug);
  // The loader has already answered "not found" for anything that is not a policy.
  if (policy === undefined) return null;

  const others = POLICIES.filter((other) => other.slug !== policy.slug);

  return (
    <>
      <PageHeader
        trail={[{ label: policy.title }]}
        title={policy.title}
        labels={policy.approved ? undefined : <Badge tone="planned">Draft</Badge>}
      >
        <p>{policy.summary}</p>
      </PageHeader>

      <div className="page-width mt-8">
        <div className="max-w-3xl">
          {policy.approved ? null : (
            <Alert tone="warning" title="Draft, not yet approved">
              <p>
                The store&apos;s owner has not approved this policy. This page says what the policy
                will cover. It is not a commitment, and it states no terms.
              </p>
            </Alert>
          )}

          {policy.sections.map((section) => (
            <section key={section.heading} className="mt-8">
              <h2 className="text-2xl">{section.heading}</h2>
              <div className="mt-3 space-y-3">
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </section>
          ))}

          <section aria-labelledby="other-policies" className="mt-10 border-t border-border pt-6">
            <h2 id="other-policies" className="text-xl">
              Other policies
            </h2>
            <ul className="mt-2 flex flex-wrap gap-x-6">
              {others.map((other) => (
                <li key={other.slug}>
                  <Link
                    to={`/policy/${other.slug}`}
                    className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
                  >
                    {other.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
