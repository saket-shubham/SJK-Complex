import { LinkCard } from '~/components/ui/card';
import { Alert } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { pageMeta, siteOf } from '~/lib/seo';
import { POLICIES } from '~/site/policies';
import type { Route } from './+types/contact';

const TITLE = 'Contact';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), {
    title: TITLE,
    description: 'How to reach the store. Contact details will be published before it opens.',
    path: '/contact',
    indexable: true,
  });
}

/**
 * No phone number, email address or opening hours are shown, because none has been approved.
 * Inventing them would send people to contacts that do not exist.
 */
export default function Contact() {
  const policies = POLICIES.filter((policy) => ['delivery', 'returns'].includes(policy.slug));

  return (
    <>
      <PageHeader trail={[{ label: TITLE }]} title={TITLE}>
        <p>How to reach the store, once there is a store to reach.</p>
      </PageHeader>

      <div className="page-width mt-8">
        <div className="max-w-3xl">
          <Alert tone="info" title="Contact details are not published yet">
            <p>
              This is a demonstration build. It has no customer service desk, phone line or email
              address. They will be listed here before the store opens, with the hours they are
              staffed.
            </p>
          </Alert>
        </div>

        <h2 className="mt-10 text-2xl">In the meantime</h2>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <li>
            <LinkCard to="/help" title="Help" icon="help">
              How to find products, how prices are shown and what this build can do.
            </LinkCard>
          </li>
          {policies.map((policy) => (
            <li key={policy.slug}>
              <LinkCard to={`/policy/${policy.slug}`} title={policy.title} icon={policy.icon}>
                {policy.summary}
              </LinkCard>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
