import type { Quote } from '@app/contracts';
import { render, screen } from '@testing-library/react';
import { createRoutesStub, RouterContextProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FormFailure } from '~/lib/form-state';
import AccountQuote, { action } from '~/routes/account-quote';
import { serverContext } from '~/server-context';
import { testServer } from '~/test/server-context';
import { EXAMPLE_HASH, EXAMPLE_QUOTE, EXAMPLE_QUOTE_ID } from './quotes.examples';

// The page of one quotation: what it offers in each state, and what its forms send and answer.

type PageProps = Parameters<typeof AccountQuote>[0];
type ActionArgs = Parameters<typeof action>[0];

const ADDRESS_ID = '0193e7a0-0000-7000-8000-0000000000a1';
const ADDRESS = {
  id: ADDRESS_ID,
  label: null,
  fullName: 'Example Buyer',
  phone: '+919876543210',
  line1: '1 Example Road',
  line2: null,
  landmark: null,
  city: 'Bengaluru',
  state: 'KA',
  pinCode: '560001',
  country: 'IN',
  isDefaultShipping: true,
  isDefaultBilling: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const NO_ACTIONS = { accept: false, decline: false, requestChanges: false, withdraw: false };
const NOT_OPEN: Quote['acceptance'] = {
  canAccept: false,
  revisionNo: 2,
  contentHash: EXAMPLE_HASH,
  expectedOutcome: null,
  assistedReasons: [],
  blocked: null,
};

function show(quote: Quote, actionData?: FormFailure) {
  const loaderData = {
    csrfToken: 'token',
    quote: { status: 'ok', data: quote },
    addresses: quote.actions.accept ? { status: 'ok', data: [ADDRESS] } : null,
    attempt: 'attempt-0123456789',
    notice: null,
  };
  const props = { loaderData, actionData, params: {}, matches: [] } as unknown as PageProps;
  const Stub = createRoutesStub([{ path: '/', Component: () => <AccountQuote {...props} /> }]);
  return render(<Stub initialEntries={['/']} />);
}

const buttons = () => screen.queryAllByRole('button').map((button) => button.textContent);

describe('the page of a quotation', () => {
  it('offers every step while a quotation is ready', () => {
    show(EXAMPLE_QUOTE);
    expect(buttons()).toEqual([
      'Accept the quotation',
      'Ask for changes',
      'Decline the quotation',
      'Withdraw request',
    ]);
    expect(screen.getByTestId('valid-until')).toHaveTextContent('15 Jan 2027');
    expect(screen.getByRole('link', { name: 'Revision 1' })).toHaveAttribute(
      'href',
      `/account/quotes/${EXAMPLE_QUOTE_ID}/revisions/1`,
    );
  });

  it('waits for the store before there is a quotation', () => {
    show({
      ...EXAMPLE_QUOTE,
      status: 'submitted',
      currentRevision: null,
      revisions: [],
      acceptance: { ...NOT_OPEN, revisionNo: null, contentHash: null },
      actions: { ...NO_ACTIONS, withdraw: true },
    });
    expect(screen.getByTestId('no-quotation-yet')).toBeInTheDocument();
    expect(buttons()).toEqual(['Withdraw request']);
  });

  it('says why a quotation cannot be accepted, and what to do', () => {
    show({
      ...EXAMPLE_QUOTE,
      acceptance: {
        ...NOT_OPEN,
        expectedOutcome: 'order',
        blocked: { code: 'INSUFFICIENT_STOCK', message: 'Line 1 cannot be supplied in full now.' },
      },
      actions: { ...EXAMPLE_QUOTE.actions, accept: false },
    });
    const blocked = screen.getByTestId('accept-blocked');
    expect(blocked).toHaveTextContent('Line 1 cannot be supplied in full now.');
    expect(blocked).toHaveTextContent('Ask for changes below');
    expect(buttons()).not.toContain('Accept the quotation');
  });

  it('says a refusal at the top when its form is gone', () => {
    show(
      { ...EXAMPLE_QUOTE, status: 'expired', acceptance: NOT_OPEN, actions: NO_ACTIONS },
      { ok: false, intent: 'accept', message: 'The date has passed.', fields: {}, values: {} },
    );
    expect(screen.getByTestId('quote-refused')).toHaveTextContent('The date has passed.');
    expect(buttons()).toEqual([]);
    expect(screen.getByRole('link', { name: 'Send a new request' })).toBeInTheDocument();
  });

  it('leads from an accepted quotation to its order, and to nobody’s order when staff arrange it', () => {
    const accepted = {
      revisionNo: 2,
      outcome: 'order' as const,
      acceptedAt: '2026-12-21T06:00:00.000Z',
      poReference: 'PO-77',
      order: { id: ADDRESS_ID, orderNumber: 'HW-1', status: 'pending_payment' as const },
      shipTo: null,
      reviewHandled: false,
    };
    const quote: Quote = {
      ...EXAMPLE_QUOTE,
      status: 'accepted',
      acceptance: NOT_OPEN,
      actions: NO_ACTIONS,
      accepted,
    };
    const { unmount } = show(quote);
    expect(screen.getByRole('link', { name: 'Go to the order to pay' })).toHaveAttribute(
      'href',
      `/checkout/order/${ADDRESS_ID}`,
    );
    unmount();
    show({ ...quote, accepted: { ...accepted, outcome: 'assisted_review', order: null } });
    expect(screen.getByTestId('assisted-next')).toHaveTextContent('nothing was charged');
    expect(screen.queryByRole('link', { name: /order/ })).toBeNull();
  });
});

describe('sending the forms of the page', () => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  const SESSION = {
    authenticated: true,
    mfaPending: false,
    csrfToken: 'form-token-form-token',
    user: {
      id: ADDRESS_ID,
      email: 'buyer@example.com',
      fullName: 'Example Buyer',
      phone: null,
      emailVerified: true,
      mfaEnabled: false,
      isStaff: false,
      roles: [],
      mfaEnrolmentRequired: false,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
  };

  /** Sends a form to the page. Returns what was asked of the API and what the page answered. */
  async function send(fields: Record<string, string>, answer: () => Response) {
    const sent: { path: string; key: string | null; body: unknown }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init: RequestInit) => {
        const { pathname } = new URL(url);
        if (pathname.endsWith('/auth/session')) return Promise.resolve(json(SESSION));
        sent.push({
          path: pathname,
          key: new Headers(init.headers).get('Idempotency-Key'),
          body: typeof init.body === 'string' ? JSON.parse(init.body) : null,
        });
        return Promise.resolve(answer());
      }),
    );
    const context = new RouterContextProvider();
    context.set(serverContext, testServer().server);
    const request = new Request(`http://127.0.0.1:5173/account/quotes/${EXAMPLE_QUOTE_ID}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ _csrf: 'form-token', ...fields }).toString(),
    });
    const args = { request, params: { id: EXAMPLE_QUOTE_ID }, context } as unknown as ActionArgs;
    try {
      const result = await action(args);
      return { sent, location: null, status: result.init?.status, failure: result.data };
    } catch (thrown) {
      if (!(thrown instanceof Response)) throw thrown;
      return { sent, location: thrown.headers.get('Location'), status: thrown.status };
    }
  }
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const ACCEPT = {
    _intent: 'accept',
    shipTo: ADDRESS_ID,
    billTo: '',
    poReference: 'PO-77',
    terms: 'on',
    revisionNo: '2',
    contentHash: EXAMPLE_HASH,
    expectedOutcome: 'order',
    attempt: 'attempt-0123456789',
  };
  const accepted = (order: unknown) => ({
    ...EXAMPLE_QUOTE,
    status: 'accepted',
    acceptance: NOT_OPEN,
    actions: NO_ACTIONS,
    accepted: {
      revisionNo: 2,
      outcome: order === null ? 'assisted_review' : 'order',
      acceptedAt: '2026-12-21T06:00:00.000Z',
      poReference: 'PO-77',
      order,
      shipTo: null,
      reviewHandled: false,
    },
  });
  const refusal = (code: string, status: number) => () =>
    json(
      { type: 'about:blank', title: 'No', status, code, detail: 'No.', requestId: 'r-1' },
      status,
    );

  it('accepts what the page showed, with the attempt’s key and no amount, and goes to the order', async () => {
    const order = { id: ADDRESS_ID, orderNumber: 'HW-1', status: 'pending_payment' };
    const result = await send(ACCEPT, () => json(accepted(order)));
    expect(result.sent).toEqual([
      {
        path: `/api/v1/me/quotes/${EXAMPLE_QUOTE_ID}/accept`,
        key: 'attempt-0123456789',
        body: {
          revisionNo: 2,
          contentHash: EXAMPLE_HASH,
          expectedOutcome: 'order',
          shipToAddressId: ADDRESS_ID,
          billToAddressId: null,
          poReference: 'PO-77',
          acceptTerms: true,
        },
      },
    ]);
    expect(result.location).toBe(`/checkout/order/${ADDRESS_ID}?notice=placed`);
  });

  it('comes back to the quotation when staff arrange it', async () => {
    const result = await send(ACCEPT, () => json(accepted(null)));
    expect(result.location).toBe(`/account/quotes/${EXAMPLE_QUOTE_ID}?notice=accepted`);
  });

  it('says nothing of an acceptance when the answer holds none', async () => {
    // The same attempt, sent again after its order closed without payment.
    const result = await send(ACCEPT, () =>
      json({ ...EXAMPLE_QUOTE, status: 'quoted', accepted: null }),
    );
    expect(result.location).toBe(`/account/quotes/${EXAMPLE_QUOTE_ID}`);
  });

  it.each([
    ['QUOTE_REVISION_STALE', 409, /newer quotation/],
    ['QUOTE_EXPIRED', 409, /has passed/],
    ['QUOTE_NOT_OPEN', 409, /can no longer be done/],
    ['QUOTE_INVALID', 409, /do not add up/],
    ['QUOTE_CHANGED', 409, /has changed/],
    ['QUOTE_LINE_UNAVAILABLE', 409, /no longer be ordered/],
    ['INSUFFICIENT_STOCK', 409, /cannot supply/],
    ['QUOTE_COMPANY_ACCESS', 403, /no longer act for/],
  ])('has its own words for %s, and hands the tick back empty', async (code, status, words) => {
    const result = await send(ACCEPT, refusal(code, status));
    expect(result.status).toBe(status);
    expect(result.failure?.message).toMatch(words);
    expect(result.failure?.values.terms).toBeUndefined();
    expect(result.failure?.values.poReference).toBe('PO-77');
  });

  it('sends nothing without the tick, or when a hidden field is not the page’s', async () => {
    const { terms: _tick, ...unticked } = ACCEPT;
    const without = await send(unticked, () => json({}));
    expect(without.sent).toEqual([]);
    expect(without.failure?.fields).toEqual({ terms: 'Tick the box to accept the terms' });

    const altered = await send({ ...ACCEPT, contentHash: 'x' }, () => json({}));
    expect(altered.sent).toEqual([]);
    expect(altered.status).toBe(422);
    expect(altered.failure?.message).toMatch(/out of date/);
  });

  it('sends the other steps to their own routes', async () => {
    const ok = () => json(EXAMPLE_QUOTE);
    const changes = await send(
      { _intent: 'request-changes', revisionNo: '2', note: 'Fewer packs' },
      ok,
    );
    expect(changes.sent[0]?.path).toMatch(/\/request-changes$/);
    expect(changes.sent[0]?.body).toEqual({ revisionNo: 2, note: 'Fewer packs' });
    expect(changes.location).toMatch(/notice=changes-requested$/);

    const decline = await send({ _intent: 'decline', revisionNo: '2', reason: '' }, ok);
    expect(decline.sent[0]?.body).toEqual({ revisionNo: 2, reason: null });
    expect(decline.location).toMatch(/notice=declined$/);

    const withdraw = await send({ _intent: 'withdraw' }, ok);
    expect(withdraw.sent[0]?.path).toMatch(/\/withdraw$/);
    expect(withdraw.location).toMatch(/notice=withdrawn$/);
  });
});
