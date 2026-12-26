import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { TEXT_LINK } from '~/components/ui/button';
import { PageHeader } from '~/components/ui/page-header';
import { pageMeta, siteOf } from '~/lib/seo';
import type { Route } from './+types/help';

const TITLE = 'Help';
const DESCRIPTION =
  'How to find products, how prices and packs are shown, and what this demonstration build can and cannot do.';

export function meta({ matches }: Route.MetaArgs): Route.MetaDescriptors {
  return pageMeta(siteOf(matches), {
    title: TITLE,
    description: DESCRIPTION,
    path: '/help',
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

export default function Help() {
  return (
    <>
      <PageHeader trail={[{ label: TITLE }]} title={TITLE}>
        <p>Answers about this site as it stands today. It will grow as the store is built.</p>
      </PageHeader>

      <div className="page-width mt-8">
        <div className="max-w-3xl">
          <Topic title="What is this site?">
            <p>
              A demonstration build of a hardware store. It shows how the shop will be organised and
              how it will look. A product marked “Demo” is a sample, and its price is made up. An
              order can be placed and paid for through a payment simulator, which moves no money.
              Nothing is delivered.
            </p>
          </Topic>

          <Topic title="How do I find a product?">
            <p>
              Use the search box at the top of every page: it looks in product names, product codes
              and category names. Or <TextLink to="/categories">browse the categories</TextLink>, or
              start from what you are buying for: <TextLink to="/solutions/home">a home</TextLink>,{' '}
              <TextLink to="/solutions/office">an office</TextLink> or{' '}
              <TextLink to="/solutions/business">a business</TextLink>.
            </p>
          </Topic>

          <Topic title="How are prices shown?">
            <p>
              Every price is for one pack, and the size of the pack is printed with it: “per pack of
              10”, “per pair”, “per piece”. A price marked “demo price” is made up. Where a page
              says “Price on quotation”, ask for a quotation and the store answers with its price.
            </p>
          </Topic>

          <Topic title="Can I check delivery to my PIN code?">
            <p>
              Yes, on any product page. Enter a PIN code and the page says whether the store
              delivers there and what each delivery method costs for that area. On this build the
              list of PIN codes and the charges are sample data and are labelled as such. The store
              states no delivery time. More is on the{' '}
              <TextLink to="/policy/delivery">delivery information</TextLink> page.
            </p>
          </Topic>

          <Topic title="How do bulk orders work?">
            <p>
              Send one list of what you need on the <TextLink to="/bulk-quote">bulk quote</TextLink>{' '}
              page. A member of staff answers with a quotation, which you accept, ask to have
              changed or decline under <TextLink to="/account/quotes">Quotes</TextLink> in your
              account. Buying for a company is described under{' '}
              <TextLink to="/business">business purchasing</TextLink>.
            </p>
          </Topic>

          <Topic title="Where are my account and my cart?">
            <p>
              Both are in the header of every page. You can fill the{' '}
              <TextLink to="/cart">cart</TextLink> before you sign in, and it comes with you when
              you do. The checkout asks you to sign in to your{' '}
              <TextLink to="/account">account</TextLink>, because an order needs an address.
            </p>
          </Topic>

          <Topic title="Can I pay for an order?">
            <p>
              Yes, through a payment simulator. An order placed at the checkout gets a reference,
              has its goods set aside and waits a short while for payment. “Pay now” on the order’s
              page opens the simulator, which stands in for a payment provider’s page: it asks for
              no card or bank details, and no money moves. The order is confirmed only when the
              store hears from the simulated provider that the payment went through. An order that
              is not paid for in time lapses. Nothing is delivered, because this is a demonstration.
            </p>
          </Topic>

          <Topic title="How do I follow or return an order?">
            <p>
              Your <TextLink to="/account/orders">orders</TextLink> are in your account. An order’s
              page shows each step it has taken, its payment and its shipment, and the order summary
              once it is paid for. The store states no delivery time. A return is asked for from the
              page of a delivered order, until the date shown there; a member of staff decides about
              each request, and <TextLink to="/account/returns">your returns</TextLink> show the
              answer. On this build a refund goes back through the payment simulator, so no money
              moves.
            </p>
          </Topic>

          <Topic title="Something else?">
            <p>
              See the <TextLink to="/contact">contact</TextLink> page.
            </p>
          </Topic>
        </div>
      </div>
    </>
  );
}
