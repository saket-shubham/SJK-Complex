import type { Address, BusinessPrices, Quote } from '@app/contracts';
import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { ApiResult } from '~/lib/api-result';
import type { FormFailure } from '~/lib/form-state';
import { readableText } from '~/test/readable-text';
import { BusinessPriceSection, BuyingForNote, orderBusinessFacts } from './business-parts';
import { AcceptForm } from './quote-actions';
import {
  lineNowText,
  QuoteAmounts,
  QuotedLines,
  QuoteRequestLines,
  QuoteTermsText,
} from './quote-parts';
import {
  EXAMPLE_BUSINESS_PRICES,
  EXAMPLE_HASH,
  EXAMPLE_QUOTE,
  EXAMPLE_QUOTE_ID,
  EXAMPLE_REVISION,
} from './quotes.examples';
import { QuoteRequestForm } from './request-form';

function show(element: ReactNode) {
  const Stub = createRoutesStub([{ path: '/', Component: () => <>{element}</> }]);
  return render(<Stub initialEntries={['/']} />);
}

const inr = (rupees: number) => ({ amountMinor: rupees * 100, currency: 'INR' as const });

const address = (id: string, pinCode: string, isDefaultShipping = false): Address => ({
  id: `0193e7a0-0000-7000-8000-0000000000${id}`,
  label: null,
  fullName: `Buyer ${id}`,
  phone: '+919876543210',
  line1: '1 Example Road',
  line2: null,
  landmark: null,
  city: 'Bengaluru',
  state: 'KA',
  pinCode,
  country: 'IN',
  isDefaultShipping,
  isDefaultBilling: false,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
});

describe('the lines and amounts of a quotation', () => {
  it('says how a size is sold now, and never how many there are', () => {
    const now = { saleMode: 'buy', availability: 'in_stock', slug: null } as const;
    expect(lineNowText(now)).toBe('Now: can be bought directly in the store, in stock.');
    expect(lineNowText({ ...now, saleMode: 'quote_only', availability: 'out_of_stock' })).toBe(
      'Now: sold on quotation only, out of stock.',
    );
    expect(lineNowText({ ...now, availability: 'not_tracked' })).not.toMatch(/in stock|out of/);
    expect(lineNowText({ ...now, availability: 'unavailable' })).toBe(
      'Now: not on sale at present.',
    );
  });

  it('links a size to its page and shows a described item in the buyer’s words', () => {
    const [bolt, bracket] = EXAMPLE_QUOTE.items;
    if (bolt?.now === undefined || bolt.now === null || bracket === undefined)
      throw new Error('The example has two lines');
    show(<QuoteRequestLines items={[{ ...bolt, now: { ...bolt.now, slug: 'bolt' } }, bracket]} />);
    expect(screen.getByRole('link')).toHaveAttribute('href', '/p/bolt?variant=DEMO-FF-5001');
    expect(screen.getByText('Demo product')).toBeInTheDocument();
    expect(screen.getByText('Steel bracket, 300 mm, painted black')).toBeInTheDocument();
  });

  it('shows the prices as sent, with a sample price called one', () => {
    show(<QuotedLines lines={EXAMPLE_REVISION.lines} />);
    const [first, second] = screen.getAllByRole('listitem');
    expect(first).toHaveTextContent('40 packs at ₹150 per pack of 10, demo price');
    expect(first).toHaveTextContent('₹6,000');
    expect(second).toHaveTextContent('12 packs at ₹410.50 per pack');
    expect(second).not.toHaveTextContent('demo price');
  });

  it('says that delivery is to be arranged and not in the total', () => {
    show(<QuoteAmounts totals={EXAMPLE_REVISION.totals} delivery={null} />);
    expect(screen.getByTestId('quote-delivery')).toHaveTextContent('To be arranged');
    expect(screen.getByText('Total without delivery')).toBeInTheDocument();
    expect(screen.getByText('Not shown')).toBeInTheDocument();
    expect(screen.getByText(/not a tax invoice/)).toBeInTheDocument();
  });

  it('shows a delivery charge of nothing as ₹0 and never as free', () => {
    const { container } = show(
      <QuoteAmounts
        totals={{ ...EXAMPLE_REVISION.totals, delivery: inr(0) }}
        delivery={{ code: 'VAN', name: 'Store van', demo: true }}
      />,
    );
    expect(screen.getByTestId('quote-delivery')).toHaveTextContent('₹0');
    expect(readableText(container)).toContain('Demo');
    expect(readableText(container)).not.toMatch(/free/i);
  });

  it('puts draft terms under the words that say so', () => {
    const { rerender } = render(<QuoteTermsText terms={EXAMPLE_REVISION.terms} />);
    const heading = 'Draft terms, not yet approved by the business owner';
    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument();
    rerender(<QuoteTermsText terms={{ ...EXAMPLE_REVISION.terms, approved: true }} />);
    expect(screen.queryByRole('heading', { name: heading })).toBeNull();
  });
});

describe('AcceptForm', () => {
  const near = address('01', '560001');
  const nearDefault = address('02', '560001', true);
  const far = address('03', '110001');

  const form = (quote: Quote, addresses: Address[], failed?: FormFailure) =>
    show(
      <AcceptForm
        quote={quote}
        addresses={addresses}
        attempt="attempt-0123456789"
        csrfToken="token"
        failed={failed}
      />,
    );

  it('says that accepting is handed to staff, and why, before the buyer accepts', () => {
    form(EXAMPLE_QUOTE, [near]);
    const outcome = screen.getByTestId('expected-outcome');
    expect(outcome).toHaveTextContent('no order is placed and nothing is charged now');
    expect(outcome).toHaveTextContent('Delivery is to be arranged.');
    expect(screen.getByRole('button', { name: 'Accept the quotation' })).toBeInTheDocument();
  });

  it('says that accepting places an order to pay for', () => {
    form(
      {
        ...EXAMPLE_QUOTE,
        acceptance: { ...EXAMPLE_QUOTE.acceptance, expectedOutcome: 'order', assistedReasons: [] },
      },
      [near],
    );
    expect(screen.getByTestId('expected-outcome')).toHaveTextContent('order that you then pay for');
    expect(screen.getByRole('button', { name: 'Accept and place the order' })).toBeInTheDocument();
  });

  it('carries the revision, its hash, the outcome and the attempt, and no amount', () => {
    const { container } = form(EXAMPLE_QUOTE, [near]);
    const hidden = Object.fromEntries(
      [...container.querySelectorAll<HTMLInputElement>('input[type="hidden"]')].map((input) => [
        input.name,
        input.value,
      ]),
    );
    expect(hidden).toEqual({
      _csrf: 'token',
      _intent: 'accept',
      revisionNo: '2',
      contentHash: EXAMPLE_HASH,
      expectedOutcome: 'assisted_review',
      attempt: 'attempt-0123456789',
    });
  });

  it('offers only the addresses in the quotation’s PIN code, the default one chosen', () => {
    form(EXAMPLE_QUOTE, [near, nearDefault, far]);
    const choices = screen.getAllByRole<HTMLInputElement>('radio');
    expect(choices.map((choice) => choice.value)).toEqual([near.id, nearDefault.id]);
    expect(choices[1]).toBeChecked();
    // The bill may go anywhere.
    expect(within(screen.getByRole('combobox')).getAllByRole('option')).toHaveLength(4);
  });

  it('leads to adding an address when none is in that PIN code', () => {
    form(EXAMPLE_QUOTE, [far]);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('link', { name: 'Add an address in 560001' })).toHaveAttribute(
      'href',
      `/account/addresses/new?next=%2Faccount%2Fquotes%2F${EXAMPLE_QUOTE_ID}`,
    );
  });

  it('keeps what was chosen after a refusal, and leaves the tick to the buyer', () => {
    form(EXAMPLE_QUOTE, [near, nearDefault], {
      ok: false,
      intent: 'accept',
      message: 'What accepting leads to has changed.',
      fields: {},
      values: { shipTo: near.id, poReference: 'PO-77' },
    });
    expect(screen.getByRole('alert')).toHaveTextContent('What accepting leads to has changed.');
    expect(screen.getAllByRole('radio')[0]).toBeChecked();
    expect(screen.getByRole('textbox')).toHaveValue('PO-77');
    expect(screen.getByRole('checkbox')).not.toBeChecked();
  });
});

describe('QuoteRequestForm', () => {
  it('starts with what it was given, names each row, and links to more rows', () => {
    const { container } = show(
      <QuoteRequestForm
        rows={2}
        rules={{ maxLines: 50, maxQuantity: 100_000 }}
        prefilled={[{ sku: 'DEMO-FF-5001', quantity: '3', name: 'Example bolt', demo: true }]}
        moreRows="/bulk-quote?rows=7"
        csrfToken="token"
        failed={undefined}
      />,
    );
    const first = within(screen.getByRole('group', { name: 'Item 1' }));
    expect(first.getByLabelText('Product code')).toHaveValue('DEMO-FF-5001');
    expect(first.getByLabelText('Packs')).toHaveValue(3);
    expect(first.getByText('Demo product')).toBeInTheDocument();
    const second = within(screen.getByRole('group', { name: 'Item 2' }));
    expect(second.getByLabelText('Product code')).toHaveValue('');
    expect(screen.getByRole('link', { name: 'More rows' })).toHaveAttribute(
      'href',
      '/bulk-quote?rows=7',
    );
    expect(container.querySelector('[name*="price" i]')).toBeNull();
  });
});

describe('what business buying adds to other pages', () => {
  const ok = { status: 'ok', data: EXAMPLE_BUSINESS_PRICES } as const;

  it('shows a verified business its prices for the chosen size, as demo prices for a sample', () => {
    show(<BusinessPriceSection prices={ok} sku="DEMO-FF-5001" demo />);
    const section = screen.getByRole('region', { name: 'Business prices' });
    expect(section).toHaveTextContent('Example Interiors');
    expect(section).toHaveTextContent('1 to 9 packs');
    expect(section).toHaveTextContent('₹160');
    expect(section).toHaveTextContent('demo prices');
  });

  it('draws nothing for anybody else, or for a size without such a price', () => {
    const nobody: (ApiResult<BusinessPrices> | null)[] = [
      null,
      { status: 'not_found' },
      { status: 'ok', data: { audience: 'all', business: null, sizes: [] } },
    ];
    for (const prices of nobody) {
      const { container, unmount } = show(
        <BusinessPriceSection prices={prices} sku="DEMO-FF-5001" demo />,
      );
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
    const { container } = show(<BusinessPriceSection prices={ok} sku="OTHER-1" demo />);
    expect(container).toBeEmptyDOMElement();
  });

  it('says for which business a cart is priced, and nothing to a private buyer', () => {
    const { container } = show(
      <BuyingForNote buyingAs={{ audience: 'all', business: null }} place="cart" />,
    );
    expect(container).toBeEmptyDOMElement();
    show(
      <BuyingForNote
        buyingAs={{ audience: 'business', business: EXAMPLE_BUSINESS_PRICES.business }}
        place="checkout"
      />,
    );
    expect(screen.getByText('Buying for Example Interiors')).toBeInTheDocument();
  });

  it('lists an order’s business, reference and quotation only where it has them', () => {
    expect(orderBusinessFacts({ business: null, poReference: null, quote: null })).toEqual([]);
    const facts = orderBusinessFacts({
      business: EXAMPLE_BUSINESS_PRICES.business,
      poReference: 'PO-77',
      quote: { id: EXAMPLE_QUOTE_ID, quoteNumber: 'QR-EXAMP-LE001', revisionNo: 2 },
    });
    expect(facts.map(([label]) => label)).toEqual([
      'Placed for',
      'Your purchase-order reference',
      'Made from quotation',
    ]);
    show(facts[2]?.[1]);
    expect(screen.getByRole('link')).toHaveAttribute('href', `/account/quotes/${EXAMPLE_QUOTE_ID}`);
  });
});
