import type { AdminQuote, AdminQuoteListItem } from '@app/contracts';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { FormFailure } from '~/lib/form-state';
import { readableText } from '~/test/readable-text';
import { DraftEditor, draftKey, SavedDraft } from './quote-draft';
import {
  AcceptancePreview,
  AdminQuoteHistory,
  orderQuoteFacts,
  PublishedRevisions,
  QuoteQueue,
  RequestedLines,
} from './quotes';
import { ExampleStaffQuote } from './quotes-examples';
import { EXAMPLE_ADMIN_QUOTE, EXAMPLE_DRAFT } from './quotes.examples';

function show(element: ReactElement) {
  const router = createMemoryRouter([{ path: '*', element }]);
  return render(<RouterProvider router={router} />).container;
}

const QUOTE = EXAMPLE_ADMIN_QUOTE;
const WITH_DRAFT: AdminQuote = {
  ...QUOTE,
  revisions: [EXAMPLE_DRAFT, ...QUOTE.revisions],
  actions: { ...QUOTE.actions, publish: true },
};
const PART = { csrfToken: 'form-token', outcome: undefined };

describe('the queue', () => {
  const ITEM: AdminQuoteListItem = {
    id: QUOTE.id,
    quoteNumber: QUOTE.quoteNumber,
    status: 'submitted',
    createdAt: QUOTE.createdAt,
    updatedAt: QUOTE.updatedAt,
    requesterName: 'Example Buyer',
    businessName: null,
    deliveryPincode: '560001',
    lineCount: 2,
    revisionNo: null,
    total: null,
    validUntil: null,
    hasDraft: true,
    outcome: null,
    toFollowUp: false,
    demo: true,
  };

  it('says who a request is for, where it stands and that nothing was quoted yet', () => {
    const text = readableText(show(<QuoteQueue caption="1 quotation" quotes={[ITEM]} />));
    for (const words of [
      'Personal account',
      'Waiting for a quotation',
      'A draft is not published yet',
      'Not quoted yet',
      'No date yet',
      'Demo',
    ]) {
      expect(text).toContain(words);
    }
    expect(screen.getByRole('link', { name: QUOTE.quoteNumber })).toHaveAttribute(
      'href',
      `/admin/quotes/${QUOTE.id}`,
    );
  });

  it('marks an acceptance that waits for a follow-up, and tells one with an order apart', () => {
    const accepted = { ...ITEM, status: 'accepted' as const, hasDraft: false };
    const text = readableText(
      show(
        <QuoteQueue
          caption="2 quotations"
          quotes={[
            { ...accepted, outcome: 'assisted_review', toFollowUp: true },
            { ...accepted, id: QUOTE.requester.id, outcome: 'order', businessName: 'Example Co' },
          ]}
        />,
      ),
    );
    expect(text).toContain('To follow up');
    expect(text).toContain('With an order');
    expect(text).toContain('Example Co');
  });
});

describe('what was asked for', () => {
  it('gives the prices for reference, says "Demo product" beside a sample code, and no number of packs in stock', () => {
    const text = readableText(show(<RequestedLines items={QUOTE.items} />));
    expect(text).toMatch(/DEMO-FF-5001 Demo product/);
    expect(text).toContain('₹180, demo price');
    expect(text).toContain('₹160, demo price');
    expect(text).toContain('No stock record is kept of this size');
    expect(text).toContain('Steel bracket, 300 mm, painted black');
    expect(text).toContain('Not in the catalogue');
  });
});

describe('what accepting would lead to', () => {
  const preview = (change: Partial<AdminQuote>) =>
    readableText(show(<AcceptancePreview quote={{ ...QUOTE, ...change }} />));

  it('says that it comes to staff, and why', () => {
    const text = preview({});
    expect(text).toContain('Accepting revision 2 would come to staff for a follow-up');
    expect(text).toContain('Delivery is to be arranged.');
  });

  it('says that it places an order, and what stands in the way', () => {
    const text = preview({
      acceptancePreview: {
        expectedOutcome: 'order',
        assistedReasons: [],
        blocked: { code: 'INSUFFICIENT_STOCK', message: 'A line cannot be supplied in full.' },
      },
    });
    expect(text).toContain('Accepting revision 2 would place an order');
    expect(text).toContain('cannot accept revision 2 as things stand');
    expect(text).toContain('A line cannot be supplied in full.');
  });

  it('asks for a new revision when the figures no longer add up', () => {
    expect(preview({ needsNewRevision: true })).toContain('a new revision is needed');
  });

  it('says nothing while no quotation waits for its buyer', () => {
    expect(preview({ acceptancePreview: null })).toBe('');
  });
});

describe('the published revisions', () => {
  it('never include the draft, and open on the latest', () => {
    show(<PublishedRevisions revisions={WITH_DRAFT.revisions} />);
    expect(screen.queryByTestId('revision-3')).toBeNull();
    expect(screen.getByTestId('revision-2')).toHaveAttribute('open');
    expect(screen.getByTestId('revision-1')).not.toHaveAttribute('open');
    const text = readableText(screen.getByTestId('revision-2'));
    expect(text).toContain('To be arranged');
    expect(text).toContain('Draft terms, not yet approved by the business owner');
    expect(text).toContain('15 Jan 2027');
  });

  it('say so when there are none', () => {
    expect(readableText(show(<PublishedRevisions revisions={[EXAMPLE_DRAFT]} />))).toContain(
      'Nothing has been published yet',
    );
  });
});

describe('the draft form', () => {
  it('starts with what is stored and one empty row, and names no total', () => {
    show(<DraftEditor quote={WITH_DRAFT} {...PART} askedRows={0} />);
    expect(screen.getByRole('heading', { name: 'Write revision 3' })).toBeInTheDocument();
    const first = within(screen.getByTestId('draft-row-1'));
    expect(first.getByLabelText('Product code')).toHaveValue('DEMO-FF-5001');
    expect(first.getByLabelText('Price of one pack, in rupees')).toHaveValue('150.00');
    expect(first.getByText('Demo product')).toBeInTheDocument();
    const last = within(screen.getByTestId('draft-row-3'));
    expect(last.getByLabelText('Product code')).toHaveValue('');
    expect(screen.queryByTestId('draft-row-4')).toBeNull();
    expect(screen.getByLabelText('Delivery')).toHaveValue('EXAMPLE-VAN');
    expect(document.querySelector('input[name="basedOn"]')).toHaveValue(EXAMPLE_DRAFT.updatedAt);
    expect(document.querySelector('input[name="request_1"]')).toHaveValue('1');
    expect(document.querySelector('[name*="total" i]')).toBeNull();
    expect(screen.getByRole('link', { name: 'Add rows' })).toHaveAttribute(
      'href',
      `/admin/quotes/${QUOTE.id}?rows=6#draft`,
    );
  });

  it('shows the rows the address asks for, up to what the store allows', () => {
    const quote = { ...WITH_DRAFT, rules: { ...QUOTE.rules, maxLines: 5 } };
    show(<DraftEditor quote={quote} {...PART} askedRows={9} />);
    expect(screen.getByTestId('draft-row-5')).toBeInTheDocument();
    expect(screen.queryByTestId('draft-row-6')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Add rows' })).toBeNull();
    expect(screen.getByText(/A quotation has at most 5 lines/)).toBeInTheDocument();
  });

  it('puts a message beside the box that is wrong before anything is sent', async () => {
    show(<DraftEditor quote={WITH_DRAFT} {...PART} askedRows={0} />);
    const box = within(screen.getByTestId('draft-row-1')).getByLabelText(
      'Price of one pack, in rupees',
    );
    fireEvent.change(box, { target: { value: 'ten' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => {
      expect(box).toHaveAccessibleDescription(/Enter the price of one pack in rupees/);
    });
  });

  it('keeps what was typed after a refusal, in as many rows as were sent', () => {
    const failed: FormFailure = {
      ok: false,
      intent: 'save-draft',
      message: undefined,
      fields: { sku_5: 'There is no such size in the store.' },
      values: { sku_1: 'OTHER-1', quantity_1: '2', price_1: '9', sku_5: 'NONE-1', quantity_5: '1' },
    };
    show(<DraftEditor quote={WITH_DRAFT} {...PART} outcome={failed} askedRows={0} />);
    const first = within(screen.getByTestId('draft-row-1'));
    expect(first.getByLabelText('Product code')).toHaveValue('OTHER-1');
    // The row now names another size, so what is known of the stored one is not said of it.
    expect(first.queryByText('Demo product')).toBeNull();
    expect(screen.getByTestId('draft-row-5')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Line 5, product code' })).toBeInTheDocument();
  });

  it('is keyed by what is stored', () => {
    expect(draftKey(WITH_DRAFT)).toBe(EXAMPLE_DRAFT.updatedAt);
    expect(draftKey(QUOTE)).not.toBe(draftKey({ revisions: [] }));
  });
});

describe('the draft as saved', () => {
  it('shows what would be sent, and publishes it by its number and its last save', () => {
    const container = show(<SavedDraft quote={WITH_DRAFT} {...PART} mayWrite />);
    const text = readableText(container);
    expect(text).toContain('₹11,076.50');
    expect(text).toContain('Draft terms, not yet approved by the business owner');
    expect(screen.getByRole('button', { name: 'Publish revision 3' })).toBeInTheDocument();
    expect(document.querySelector('input[name="revisionNo"]')).toHaveValue('3');
    expect(document.querySelector('input[name="draftUpdatedAt"]')).toHaveValue(
      EXAMPLE_DRAFT.updatedAt,
    );
  });

  it('has no button for somebody who may only read, or when the server does not offer it', () => {
    show(<SavedDraft quote={WITH_DRAFT} {...PART} mayWrite={false} />);
    show(<SavedDraft quote={{ ...WITH_DRAFT, actions: QUOTE.actions }} {...PART} mayWrite />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('still says why publishing was refused when the draft is gone', () => {
    const failed: FormFailure = {
      ok: false,
      intent: 'publish',
      message: 'The draft was changed.',
      fields: {},
      values: {},
    };
    show(<SavedDraft quote={QUOTE} {...PART} outcome={failed} mayWrite />);
    expect(screen.getByRole('alert')).toHaveTextContent('The draft was changed.');
  });
});

describe('the history and the example', () => {
  it('names the member of staff and gives what the buyer wrote', () => {
    const text = readableText(show(<AdminQuoteHistory entries={QUOTE.history} />));
    expect(text).toContain('Example Member of Staff');
    expect(text).toContain('The buyer');
    expect(text).toContain('Please quote 40 packs of the bolt.');
  });

  it('draws every status on /design-system', () => {
    expect(readableText(show(<ExampleStaffQuote />))).toContain('Closed by the store');
  });
});

describe('an order that came from a quotation', () => {
  it('has a row for each thing that is set, and none for any other order', () => {
    expect(orderQuoteFacts({ quote: null, poReference: null, business: null })).toEqual([]);
    const facts = orderQuoteFacts({
      quote: { id: QUOTE.id, quoteNumber: QUOTE.quoteNumber, revisionNo: 2 },
      poReference: 'PO-77',
      business: { id: QUOTE.requester.id, name: 'Example Interiors' },
    });
    expect(facts.map(([label]) => label)).toEqual([
      'Placed for the business',
      'Made from quotation',
      "Buyer's purchase-order reference",
    ]);
    show(<div>{facts[1]?.[1]}</div>);
    expect(screen.getByRole('link')).toHaveAttribute('href', `/admin/quotes/${QUOTE.id}`);
  });
});
