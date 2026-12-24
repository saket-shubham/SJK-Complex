// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testServer } from '~/test/server-context';
import {
  addSupportNote,
  getCustomer,
  getCustomers,
  getDashboard,
  getSupportNotes,
} from './backoffice.server';
import { readCustomerListState } from './customer-lists';
import { readForm } from './forms.server';

const ID = '0193e7a0-0000-7000-8000-0000000000aa';
const NOTE = {
  id: '0193e7a0-0000-7000-8000-0000000000bb',
  body: 'Called back.',
  createdAt: '2026-12-22T04:30:00.000Z',
  author: { id: ID, fullName: 'Meera Staff' },
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': status < 400 ? 'application/json' : 'application/problem+json',
    },
  });
}

interface Asked {
  path: string;
  method: string;
  body: unknown;
}

/** Replaces `fetch`: every request gets `answer`. Returns what was asked for. */
function stubApi(answer: () => Response) {
  const asked: Asked[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((address: string, init?: RequestInit) => {
      const url = new URL(address);
      asked.push({
        path: url.pathname.replace(/^\/api\/v1/, '') + url.search,
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      });
      return Promise.resolve(answer());
    }),
  );
  return asked;
}

const noteForm = (body: string) =>
  readForm(
    new Request('http://site.test/admin/orders/1', {
      method: 'POST',
      body: new URLSearchParams({ _csrf: 'token', _intent: 'add-note', body }),
    }),
  );

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('reading', () => {
  it('passes on the figures the API sent, in its order', async () => {
    const dashboard = { generatedAt: '2026-12-22T04:30:00.000Z', figures: [] };
    const asked = stubApi(() => json(dashboard));
    expect(await getDashboard(testServer().server)).toEqual({ status: 'ok', data: dashboard });
    expect(asked.map(({ path }) => path)).toEqual(['/admin/dashboard']);
  });

  it('asks for the customers that were searched for', async () => {
    const page = { items: [], page: 1, pageSize: 25, total: 0 };
    const asked = stubApi(() => json(page));
    const state = readCustomerListState(new URLSearchParams('q=asha&status=active'));
    expect(await getCustomers(testServer().server, state)).toEqual({ status: 'ok', data: page });
    expect(asked[0]?.path).toBe('/admin/customers?page=1&pageSize=25&q=asha&status=active');
  });

  it.each(['', 'abc', '../audit', `${ID}/notes`, undefined])(
    'answers "not found" for the id %j without asking',
    async (id) => {
      const asked = stubApi(() => json({}));
      const { server } = testServer();
      expect(await getCustomer(server, id)).toEqual({ status: 'not_found' });
      expect(await getSupportNotes(server, 'orders', id, 1)).toEqual({ status: 'not_found' });
      expect(asked).toEqual([]);
    },
  );

  it('asks for a page of the notes of the record', async () => {
    const page = { items: [NOTE], page: 2, pageSize: 20, total: 21 };
    const asked = stubApi(() => json(page));
    expect(await getSupportNotes(testServer().server, 'customers', ID, 2)).toEqual({
      status: 'ok',
      data: page,
    });
    expect(asked[0]?.path).toBe(`/admin/customers/${ID}/notes?page=2&pageSize=20`);
  });
});

describe('adding a note', () => {
  it('sends the text and nothing else', async () => {
    const asked = stubApi(() => json(NOTE, 201));
    const { server } = testServer();
    const answer = await addSupportNote(server, await noteForm('Called\r\nback.'), 'orders', ID);
    expect(answer).toEqual({ ok: true, intent: 'add-note', message: 'The note has been added.' });
    expect(asked).toEqual([
      { path: `/admin/orders/${ID}/notes`, method: 'POST', body: { body: 'Called\nback.' } },
    ]);
  });

  it('refuses an empty note before asking, and gives back what was typed', async () => {
    const asked = stubApi(() => json(NOTE));
    const answer = await addSupportNote(testServer().server, await noteForm('a'), 'orders', ID);
    expect(answer).toMatchObject({
      data: { ok: false, fields: { body: 'Write at least 3 characters' }, values: { body: 'a' } },
      init: { status: 422 },
    });
    expect(asked).toEqual([]);
  });

  it('keeps what was typed when the API cannot be reached', async () => {
    stubApi(() => json({}, 500));
    const answer = await addSupportNote(
      testServer().server,
      await noteForm('Called back.'),
      'customers',
      ID,
    );
    expect(answer).toMatchObject({
      data: { ok: false, values: { body: 'Called back.' }, reference: 'req-123' },
      init: { status: 503 },
    });
  });
});
