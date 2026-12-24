// @vitest-environment node
import type { AdminQuote, StaffRole } from '@app/contracts';
import { RouterContextProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXAMPLE_ADMIN_QUOTE, EXAMPLE_DRAFT } from '~/components/admin/quotes.examples';
import type { FormOutcome } from '~/lib/form-state';
import { serverContext } from '~/server-context';
import { testServer } from '~/test/server-context';
import { action } from './admin-quote';

// What the staff page of a quotation does with a form: who may send one, what the API is
// asked, and what the page says when the answer is no.

const QUOTE: AdminQuote = {
  ...EXAMPLE_ADMIN_QUOTE,
  revisions: [EXAMPLE_DRAFT, ...EXAMPLE_ADMIN_QUOTE.revisions],
};
const DRAFT_FORM = {
  _intent: 'save-draft',
  basedOn: EXAMPLE_DRAFT.updatedAt,
  sku_1: '',
  description_1: '',
  quantity_1: '',
  price_1: '',
  sku_2: 'ABC-1',
  quantity_2: '3',
  price_2: '20.50',
  delivery: 'arrange',
  charge: '',
  validUntil: '2027-01-10',
};

interface Sent {
  call: string;
  body: unknown;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Stands in for the API: a session with `role`, the quotation, and `answer` for a change. */
function stubApi(role: StaffRole, answer: () => Response = () => json(QUOTE)) {
  const sent: Sent[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const path = new URL(url).pathname.replace(/^\/api\/v1/, '');
      if (path === '/auth/session') {
        return Promise.resolve(
          json({
            authenticated: true,
            mfaPending: false,
            csrfToken: 'form-token',
            user: {
              id: '0198c1f0-0000-7000-8000-000000000001',
              email: 'staff@shop.example',
              fullName: 'Example Staff',
              phone: null,
              roles: [role],
              isStaff: true,
              mfaEnabled: true,
              mfaEnrolmentRequired: false,
              createdAt: '2026-12-01T10:00:00.000Z',
            },
          }),
        );
      }
      const method = init?.method ?? 'GET';
      if (method === 'GET') return Promise.resolve(json(QUOTE));
      sent.push({
        call: `${method} ${path}`,
        body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      });
      return Promise.resolve(answer());
    }),
  );
  return sent;
}

const problem =
  (code: string, status: number, errors?: { path: string; message: string }[]) => () =>
    json(
      {
        type: 'about:blank',
        title: 'Refused',
        status,
        code,
        detail: 'The API said no.',
        requestId: 'req-123',
        ...(errors !== undefined
          ? { errors: errors.map((error) => ({ code: 'WRONG', ...error })) }
          : {}),
      },
      status,
    );

async function send(fields: Record<string, string>) {
  const { server } = testServer({}, { session: 'token' });
  const context = new RouterContextProvider();
  context.set(serverContext, server);
  const url = `http://127.0.0.1:5173/admin/quotes/${QUOTE.id}`;
  const answer: unknown = await action({
    request: new Request(url, {
      method: 'POST',
      body: new URLSearchParams({ _csrf: 'form-token', ...fields }),
    }),
    params: { id: QUOTE.id },
    context,
  } as unknown as Parameters<typeof action>[0]);
  // An accepted form is the outcome itself; a refused one is React Router's `data`.
  const wrapped = answer as { data?: FormOutcome; init?: { status?: number } };
  return wrapped.data === undefined
    ? { status: 200, outcome: answer as FormOutcome }
    : { status: wrapped.init?.status, outcome: wrapped.data };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('saving the draft', () => {
  it('sends the lines in paise, without the empty row', async () => {
    const sent = stubApi('staff_sales');
    expect((await send(DRAFT_FORM)).outcome.ok).toBe(true);
    expect(sent).toEqual([
      {
        call: `PUT /admin/quotes/${QUOTE.id}/draft`,
        body: {
          validUntil: '2027-01-10',
          noteToBuyer: null,
          delivery: null,
          items: [
            {
              requestLineNo: null,
              sku: 'ABC-1',
              description: null,
              quantity: 3,
              unitPriceMinor: 2050,
              note: null,
            },
          ],
        },
      },
    ]);
  });

  it.each(['staff_orders', 'staff_support'] as const)(
    'is refused to %s, who may only read, before the API is asked',
    async (role) => {
      const sent = stubApi(role);
      await expect(send(DRAFT_FORM)).rejects.toMatchObject({ init: { status: 403 } });
      expect(sent).toEqual([]);
    },
  );

  it('does not replace a draft that somebody else saved in the meantime', async () => {
    const sent = stubApi('staff_sales');
    const { status, outcome } = await send({ ...DRAFT_FORM, basedOn: '2026-12-21T08:00:00.000Z' });
    expect(status).toBe(409);
    expect(outcome.message).toContain('Somebody else saved this draft');
    expect(outcome).toMatchObject({ values: { sku_2: 'ABC-1' } });
    expect(sent).toEqual([]);
  });

  it('puts the API’s complaint beside the row the line was typed in', async () => {
    stubApi(
      'staff_sales',
      problem('VALIDATION_FAILED', 422, [{ path: 'items.0.sku', message: 'No such size.' }]),
    );
    const { status, outcome } = await send(DRAFT_FORM);
    expect(status).toBe(422);
    expect(outcome).toMatchObject({ fields: { sku_2: 'No such size.' }, message: undefined });
  });

  it('says that the quotation has moved on', async () => {
    stubApi('staff_sales', problem('QUOTE_NOT_OPEN', 409));
    const { outcome } = await send(DRAFT_FORM);
    expect(outcome.message).toMatch(/^This can no longer be done/);
  });
});

describe('publishing', () => {
  const PUBLISH = {
    _intent: 'publish',
    revisionNo: '3',
    draftUpdatedAt: EXAMPLE_DRAFT.updatedAt,
  };

  it('names the draft and its last save, and nothing else', async () => {
    const sent = stubApi('admin');
    expect((await send(PUBLISH)).outcome.message).toContain('Revision 3 has been published');
    expect(sent).toEqual([
      {
        call: `POST /admin/quotes/${QUOTE.id}/publish`,
        body: { revisionNo: 3, draftUpdatedAt: EXAMPLE_DRAFT.updatedAt },
      },
    ]);
  });

  it.each([
    [problem('CONFLICT', 409), 'The draft was changed after this page was opened'],
    [
      problem('VALIDATION_FAILED', 422, [{ path: 'items', message: 'Empty.' }]),
      'it needs at least one line',
    ],
    [
      problem('VALIDATION_FAILED', 422, [{ path: 'validUntil', message: 'Past.' }]),
      'the last day it could be accepted has passed',
    ],
  ])('says in words why it was refused (%#)', async (answer, words) => {
    stubApi('staff_sales', answer);
    expect((await send(PUBLISH)).outcome.message).toContain(words);
  });

  it('refuses a form whose hidden fields were changed', async () => {
    const sent = stubApi('staff_sales');
    expect((await send({ ...PUBLISH, revisionNo: 'x' })).status).toBe(422);
    expect(sent).toEqual([]);
  });
});

describe('closing and following up', () => {
  it('send the reason and the note', async () => {
    const sent = stubApi('staff_sales');
    await send({ _intent: 'close', reason: 'We cannot supply this.' });
    await send({ _intent: 'follow-up', note: 'Arranged by telephone.' });
    expect(sent).toEqual([
      {
        call: `POST /admin/quotes/${QUOTE.id}/close`,
        body: { reason: 'We cannot supply this.' },
      },
      {
        call: `POST /admin/quotes/${QUOTE.id}/review-handled`,
        body: { note: 'Arranged by telephone.' },
      },
    ]);
  });

  it('ask for a reason and a note before the API is asked', async () => {
    const sent = stubApi('staff_sales');
    expect((await send({ _intent: 'close', reason: 'No' })).outcome).toHaveProperty(
      'fields.reason',
    );
    expect((await send({ _intent: 'follow-up', note: '' })).outcome).toHaveProperty('fields.note');
    expect((await send({ _intent: 'pay' })).status).toBe(422);
    expect(sent).toEqual([]);
  });
});
