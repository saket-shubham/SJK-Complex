import { BusinessPriceSection, BuyingForNote } from './business-parts';
import { OutcomeNote } from './quote-actions';
import {
  QuoteAmounts,
  QuotedLines,
  QuoteHistory,
  QuoteRequestLines,
  QuoteTermsText,
} from './quote-parts';
import { EXAMPLE_BUSINESS_PRICES, EXAMPLE_QUOTE, EXAMPLE_REVISION } from './quotes.examples';

// The parts of the quotation pages on /design-system, drawn with a made-up request.

const NOTE = 'mt-3 max-w-prose text-sm text-ink-muted';

/** A request as it was sent, and the quotation that answers it. */
export function ExampleQuotation() {
  return (
    <div className="max-w-2xl space-y-5">
      <QuoteRequestLines items={EXAMPLE_QUOTE.items} />
      <QuotedLines lines={EXAMPLE_REVISION.lines} />
      <div className="max-w-md">
        <QuoteAmounts totals={EXAMPLE_REVISION.totals} delivery={EXAMPLE_REVISION.delivery} />
      </div>
      <QuoteTermsText terms={EXAMPLE_REVISION.terms} heading="h4" />
      <p className={NOTE}>
        The request first, then the quotation. Delivery that is to be arranged is not part of the
        total, and the total says so. All of it is made up.
      </p>
    </div>
  );
}

/** What accepting leads to, in its two forms, and the steps of a request. */
export function ExampleQuoteSteps() {
  return (
    <div className="space-y-6">
      <div className="grid max-w-4xl gap-6 md:grid-cols-2">
        <OutcomeNote outcome="order" reasons={[]} />
        <OutcomeNote outcome="assisted_review" reasons={['Delivery is to be arranged.']} />
      </div>
      <QuoteHistory entries={EXAMPLE_QUOTE.history} />
      <p className={NOTE}>
        Before a buyer accepts, the page says which of the two will happen. These steps are made up.
      </p>
    </div>
  );
}

/** The prices kept for a verified business, and the note on its cart. */
export function ExampleBusinessPrices() {
  return (
    <div className="max-w-2xl">
      <BuyingForNote
        buyingAs={{ audience: 'business', business: EXAMPLE_BUSINESS_PRICES.business }}
        place="cart"
      />
      <BusinessPriceSection
        prices={{ status: 'ok', data: EXAMPLE_BUSINESS_PRICES }}
        sku="DEMO-FF-5001"
        demo
      />
      <p className={NOTE}>
        Only a signed-in member of a verified business sees these. Everybody else sees nothing here.
        The product code is that of a demo product.
      </p>
    </div>
  );
}
