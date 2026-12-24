import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { PageHeader } from '~/components/ui/page-header';
import { pageMeta, siteOf } from '~/lib/seo';
import type { Route } from './+types/business';

const TITLE = 'Business purchasing';
const DESCRIPTION =
  'How a company buys from this store: verification by our staff, prices kept for verified businesses, quotations for larger orders, and payment in full.';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), {
    title: TITLE,
    description: DESCRIPTION,
    path: '/business',
    indexable: true,
  });
}

function TextLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className={TEXT_LINK}>
      {children}
    </Link>
  );
}

function Topic({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t border-border py-6 first:border-t-0 first:pt-0">
      <h2 className="text-2xl">{title}</h2>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

/**
 * What buying as a company means in this store. The page describes what the store does now
 * and nothing it might do: no discount figure, no credit and no delivery time.
 */
export default function Business() {
  return (
    <>
      <PageHeader trail={[{ label: TITLE }]} title={TITLE}>
        <p>
          For companies, contractors and institutions that buy hardware for their own work, in
          larger quantities or against a purchase order.
        </p>
      </PageHeader>

      <div className="page-width mt-8">
        <div className="flex flex-wrap gap-3">
          <ButtonLink to="/bulk-quote">Request a bulk quote</ButtonLink>
          <ButtonLink to="/business/apply" variant="secondary">
            Apply for a business account
          </ButtonLink>
        </div>

        <div className="mt-8 max-w-3xl">
          <Topic title="How a business is verified">
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                <TextLink to="/login">Sign in</TextLink> or{' '}
                <TextLink to="/register">create an account</TextLink>. A business account belongs to
                a person who can be contacted about it.
              </li>
              <li>
                <TextLink to="/business/apply">Send the registered details</TextLink> of the
                business.
              </li>
              <li>
                A member of our staff checks them. Nothing is approved automatically, and a GSTIN
                that merely looks right is not proof.
              </li>
              <li>
                You are told the decision by email and in your account. Until then the account works
                as a personal account.
              </li>
            </ol>
          </Topic>

          <Topic title="What a verified business gets">
            <ul className="list-disc space-y-2 pl-5">
              <li>
                The prices the store keeps for businesses, on the sizes where it has set any. They
                are shown on the product’s page when you are signed in, and the cart uses one where
                it is lower than the price for every buyer. Many sizes have none.
              </li>
              <li>
                Orders and quotations in the name of the business, as well as of the person who
                places them.
              </li>
            </ul>
          </Topic>

          <Topic title="How a quotation works">
            <p>
              Anyone with an account can ask for a quotation; the business does not have to be
              verified first.
            </p>
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                <TextLink to="/bulk-quote">Send one list</TextLink>: product codes, or descriptions
                of items you cannot find, with the number of packs and the PIN code for delivery.
              </li>
              <li>
                A member of staff prepares the quotation: a price for each line, delivery or a note
                that it is to be arranged, and the last day on which you can accept it. You are sent
                an email.
              </li>
              <li>
                You read it in <TextLink to="/account/quotes">your account</TextLink>. Accept it,
                ask for changes, or decline it. A changed quotation is a new revision, and the
                earlier ones stay there to read.
              </li>
              <li>
                When you accept you can add your own purchase-order reference. It is kept with the
                order.
              </li>
              <li>
                Accepting places an order at the quoted prices, which you then pay for. Where part
                of the quotation cannot be ordered automatically, for example an item that is not in
                the catalogue, no order is placed and a member of staff gets in touch. The page says
                which of the two will happen before you accept.
              </li>
            </ol>
          </Topic>

          <Topic title="What the store does not offer">
            <ul className="list-disc space-y-2 pl-5">
              <li>
                No credit and no payment on account. Every order is paid for in full through the
                checkout before it is packed. A purchase-order reference is a note for your records,
                not a way to pay later.
              </li>
              <li>No tax invoice yet: the store has not set up its tax treatment.</li>
              <li>No promised delivery time: none has been agreed with a carrier.</li>
            </ul>
            <p>
              This is a demonstration build. Payments go through a simulator that moves no money,
              and no goods are sent.
            </p>
          </Topic>
        </div>
      </div>
    </>
  );
}
