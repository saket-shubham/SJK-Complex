import { myBusinessResponseSchema } from '@app/contracts';
import { data, Link } from 'react-router';
import { BusinessStatusPill } from '~/components/account/business-status';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { LinkCard } from '~/components/ui/card';
import { Alert, ErrorState } from '~/components/ui/feedback';
import { PageHeader } from '~/components/ui/page-header';
import { Section } from '~/components/ui/section';
import { apiGet } from '~/lib/api.server';
import { pageMeta, siteOf } from '~/lib/seo';
import { requireUser } from '~/lib/session.server';
import { TWO_STEP_SETUP } from '~/site/navigation';
import { serverContext } from '~/server-context';
import type { Route } from './+types/account';

const TITLE = 'Your account';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), { title: TITLE, indexable: false });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const { user } = await requireUser(server, request);
  const business = await apiGet(server, '/me/business', myBusinessResponseSchema);
  return data(
    {
      firstName: user.fullName.split(' ', 1)[0] ?? user.fullName,
      isStaff: user.isStaff,
      mfaEnabled: user.mfaEnabled,
      mfaEnrolmentRequired: user.mfaEnrolmentRequired,
      business,
    },
    { status: business.status === 'ok' ? 200 : 503 },
  );
}

export default function Account({ loaderData }: Route.ComponentProps) {
  const { firstName, isStaff, mfaEnabled, mfaEnrolmentRequired, business } = loaderData;

  return (
    <>
      <PageHeader variant="plain" trail={[{ label: TITLE }]} title={TITLE}>
        <p>Hello, {firstName}. Your orders, details, addresses and company are kept here.</p>
      </PageHeader>

      <div className="mt-6 space-y-6">
        {mfaEnrolmentRequired ? (
          <Alert tone="warning" title="Switch on two-step sign-in to use the back office">
            <p>
              Staff accounts must use two-step sign-in. The back office opens to you once it is
              switched on.
            </p>
            <p className="mt-3">
              <ButtonLink to={TWO_STEP_SETUP}>Set it up now</ButtonLink>
            </p>
          </Alert>
        ) : null}

        {isStaff && !mfaEnrolmentRequired ? (
          <Section title="Staff" description="Your account has access to the back office.">
            <ButtonLink to="/admin" variant="secondary">
              Open the back office
            </ButtonLink>
          </Section>
        ) : null}

        <Section
          title="Company"
          aside={
            business.status === 'ok' && business.data.business !== null ? (
              <BusinessStatusPill status={business.data.business.status} />
            ) : undefined
          }
        >
          {business.status !== 'ok' ? (
            <ErrorState
              heading="h3"
              title="Your company details could not be loaded"
              reference={business.status === 'unavailable' ? business.reference : undefined}
            >
              <p>Try loading the page again in a moment.</p>
            </ErrorState>
          ) : business.data.business === null ? (
            <>
              <p className="max-w-prose">
                Buying for a company? Apply for a business account. A member of our staff checks
                each application before it is approved.
              </p>
              <p className="mt-4">
                <ButtonLink to="/business/apply" variant="secondary">
                  Apply for a business account
                </ButtonLink>
              </p>
            </>
          ) : (
            <p>
              <span className="font-semibold">{business.data.business.legalName}</span>.{' '}
              <Link to="/account/business" className={TEXT_LINK}>
                See the company profile
              </Link>
            </p>
          )}
        </Section>

        <ul className="grid gap-4 sm:grid-cols-2">
          <li>
            <LinkCard to="/account/orders" title="Orders" icon="cart" heading="h2">
              Every order you have placed: pay for one, follow it, or open its order summary.
            </LinkCard>
          </li>
          <li>
            <LinkCard to="/account/returns" title="Returns" icon="return" heading="h2">
              The returns you have asked for, and what the store decided about each.
            </LinkCard>
          </li>
          <li>
            <LinkCard to="/account/quotes" title="Quotes" icon="document" heading="h2">
              Your requests for a quotation, and the quotations the store sent.
            </LinkCard>
          </li>
          <li>
            <LinkCard to="/account/wishlist" title="Wishlist" icon="document" heading="h2">
              Products you saved to look at again, with the prices they have now.
            </LinkCard>
          </li>
          <li>
            <LinkCard
              to="/account/purchase-lists"
              title="Purchase lists"
              icon="document"
              heading="h2"
            >
              Named lists of what you buy regularly, to put into your cart in one step.
            </LinkCard>
          </li>
          <li>
            <LinkCard to="/account/addresses" title="Addresses" icon="home" heading="h2">
              Delivery and billing addresses saved to your account.
            </LinkCard>
          </li>
          <li>
            <LinkCard to="/account/profile" title="Profile" icon="user" heading="h2">
              Your name, phone number and password.{' '}
              {mfaEnabled ? 'Two-step sign-in is on.' : 'Two-step sign-in is off.'}
            </LinkCard>
          </li>
        </ul>
      </div>
    </>
  );
}
