import type { BusinessPrices, BuyingAs, Order } from '@app/contracts';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ButtonLink, TEXT_LINK } from '~/components/ui/button';
import { Alert } from '~/components/ui/feedback';
import { DataTable, type Column } from '~/components/ui/table';
import type { ApiResult } from '~/lib/api-result';
import { formatMoney } from '~/lib/format';
import { quotePath, quoteRequestHref, QUOTES_PATH } from '~/lib/quotes';

// The small parts that business buying adds to pages of the store: the product, the cart,
// the checkout, an order and the company profile. Each draws nothing for a buyer it does not
// concern, so their pages look to everybody else as they did.

/** The way on from a size that has no price in the store. */
export function QuoteRequestLink({ sku }: { sku: string }) {
  return (
    <ButtonLink to={quoteRequestHref({ skus: [sku] })} variant="secondary">
      Request a quotation for this size
    </ButtonLink>
  );
}

interface TierRow {
  key: string;
  quantity: string;
  price: string;
}

const TIER_COLUMNS: readonly Column<TierRow>[] = [
  { key: 'quantity', header: 'Packs in one order', rowHeader: true, cell: (row) => row.quantity },
  { key: 'price', header: 'Price of one pack', nowrap: true, cell: (row) => row.price },
];

function packRange(from: number, to: number | null): string {
  if (to === null) return `${from} packs or more`;
  if (from === to) return `${from} ${from === 1 ? 'pack' : 'packs'}`;
  return `${from} to ${to} packs`;
}

/**
 * The prices the store keeps for verified businesses, for the chosen size. The API sends
 * them only to a member of a verified business; for anybody else there is nothing to draw.
 */
export function BusinessPriceSection({
  prices,
  sku,
  demo,
}: {
  prices: ApiResult<BusinessPrices> | null;
  sku: string;
  demo: boolean;
}) {
  if (prices === null || prices.status === 'not_found') return null;
  if (prices.status === 'unavailable') {
    return (
      <div className="mt-8" data-testid="business-prices-unavailable">
        <Alert tone="warning" title="Prices for businesses could not be checked just now">
          <p>
            If you buy for a verified business, load the page again in a moment. Reference:{' '}
            <span className="font-mono wrap-anywhere">{prices.reference}</span>
          </p>
        </Alert>
      </div>
    );
  }
  const { audience, business, sizes } = prices.data;
  const size = sizes.find((entry) => entry.sku === sku);
  if (audience !== 'business' || business === null || size === undefined) return null;

  return (
    <section aria-labelledby="business-prices" className="mt-8" data-testid="business-prices">
      <h2 id="business-prices" className="text-2xl">
        Business prices
      </h2>
      <p className="mt-2 max-w-prose">
        For {business.name}, a verified business. The cart uses a business price where it is lower
        than the price for every buyer.
        {demo ? ' These are demo prices, made up for this demonstration.' : ''}
      </p>
      <div className="mt-3 max-w-md">
        <DataTable
          narrow
          caption={`Business price of one pack of ${sku} by the number of packs ordered${
            demo ? ' (demo prices)' : ''
          }`}
          columns={TIER_COLUMNS}
          rows={size.priceTiers.map((tier) => ({
            key: String(tier.minQuantity),
            quantity: packRange(tier.minQuantity, tier.maxQuantity),
            price: formatMoney(tier.price),
          }))}
          rowKey={(row) => row.key}
        />
      </div>
    </section>
  );
}

/** Which business a cart is priced for, or an order would be placed for. */
export function BuyingForNote({
  buyingAs,
  place,
}: {
  buyingAs: BuyingAs;
  place: 'cart' | 'checkout';
}) {
  if (buyingAs.audience !== 'business' || buyingAs.business === null) return null;
  return (
    <div data-testid="buying-for">
      <Alert tone="info" title={`Buying for ${buyingAs.business.name}`}>
        <p>
          {place === 'cart'
            ? 'The cart is priced for this verified business. '
            : 'The order is priced for this verified business and is placed for it. '}
          A line marked “Business price” is charged at a price kept for verified businesses.
        </p>
      </Alert>
    </div>
  );
}

/** From a cart to a request for a quotation of the same goods. */
export function QuoteFromCart() {
  return (
    <p className="mt-4 border-t border-border pt-3 text-sm">
      Buying in larger quantities?{' '}
      <Link to={quoteRequestHref({ fromCart: true })} className={TEXT_LINK}>
        Ask for a quotation for these items
      </Link>
      . Your cart stays as it is.
    </p>
  );
}

type OrderFacts = Pick<Order, 'business' | 'poReference' | 'quote'>;

/** Rows for an order's list of details: whom it is for, its reference and its quotation. */
export function orderBusinessFacts(
  order: OrderFacts,
): (readonly [label: string, value: ReactNode])[] {
  const facts: (readonly [string, ReactNode])[] = [];
  if (order.business !== null) facts.push(['Placed for', order.business.name]);
  if (order.poReference !== null) {
    facts.push(['Your purchase-order reference', order.poReference]);
  }
  if (order.quote !== null) {
    facts.push([
      'Made from quotation',
      <Link
        to={quotePath(order.quote.id)}
        className={`${TEXT_LINK} inline-flex min-h-11 items-center gap-x-1`}
      >
        <span className="font-mono">{order.quote.quoteNumber}</span>
        <span>(revision {order.quote.revisionNo})</span>
      </Link>,
    ]);
  }
  return facts;
}

/** On the company profile of a verified business: the ways to a quotation. */
export function BusinessQuoteLinks() {
  return (
    <div className="flex flex-wrap gap-3">
      <ButtonLink to={quoteRequestHref()}>Request a bulk quote</ButtonLink>
      <ButtonLink to={QUOTES_PATH} variant="secondary">
        See your quotations
      </ButtonLink>
    </div>
  );
}
