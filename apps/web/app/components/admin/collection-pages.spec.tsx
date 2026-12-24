import type { AdminCollectionDetail, StaffRole } from '@app/contracts';
import { render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { createRoutesStub, RouterContextProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AdminCollectionPage, { action } from '~/routes/admin-collection';
import { serverContext } from '~/server-context';
import { testServer } from '~/test/server-context';

// The staff page of one collection: what it shows in each state, and what its buttons ask
// the API for.

const ID = '0193e7a0-0000-7000-8000-0000000000aa';
const HINGE = '0193e7a0-0000-7000-8000-0000000000b1';
const LATCH = '0193e7a0-0000-7000-8000-0000000000b2';

const COLLECTION: AdminCollectionDetail = {
  id: ID,
  slug: 'fit-a-door',
  title: 'Fit an internal door',
  summary: 'Hinges, a latch and the screws for them.',
  status: 'hidden',
  demo: false,
  sortOrder: 10,
  productCount: 2,
  publicCount: 1,
  updatedAt: '2026-12-21T10:00:00.000Z',
  maxProducts: 60,
  products: [
    {
      productId: HINGE,
      slug: 'hinge',
      title: 'Hinge',
      sku: 'DEMO-H-1',
      demo: true,
      isPublic: true,
    },
    { productId: LATCH, slug: 'latch', title: 'Latch', sku: null, demo: false, isPublic: false },
  ],
};

type PageProps = ComponentProps<typeof AdminCollectionPage>;

function draw(
  change: Partial<AdminCollectionDetail> = {},
  { isAdmin = false, created = false } = {},
) {
  const props = {
    loaderData: {
      csrfToken: 'token',
      collection: { status: 'ok', data: { ...COLLECTION, ...change } },
      isAdmin,
      created,
    },
  } as unknown as PageProps;
  const Stub = createRoutesStub([
    { path: '/', Component: () => <AdminCollectionPage {...props} /> },
  ]);
  render(<Stub initialEntries={['/']} />);
}

describe('the staff page of a collection', () => {
  it('names a sample product as one beside its code, and says what the public does not see', () => {
    draw();
    const row = screen.getByRole('row', { name: /DEMO-H-1/ });
    expect(within(row).getByText('Demo product')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Latch/ })).toHaveTextContent('Not shown');
    expect(screen.getByText('The public cannot see this collection.')).toBeInTheDocument();
  });

  it('offers only the moves that are possible', () => {
    draw();
    const names = screen
      .getAllByRole('button', { name: /Move/ })
      .map((button) => button.textContent);
    expect(names).toEqual(['Move down: Hinge', 'Move up: Latch']);
  });

  it('lets only an administrator show or hide it', () => {
    draw();
    expect(screen.queryByRole('button', { name: /this collection/ })).toBeNull();
    expect(
      screen.getByText('Only an administrator can show or hide a collection.'),
    ).toBeInTheDocument();
  });

  it('gives an administrator the button for the other state', () => {
    draw({ status: 'shown', publicCount: 0 }, { isAdmin: true });
    expect(screen.getByRole('button', { name: 'Hide this collection' })).toBeInTheDocument();
    expect(screen.getByText(/it is not listed in the store/)).toBeInTheDocument();
  });

  it('says after it was made that it is hidden', () => {
    draw({ products: [], productCount: 0, publicCount: 0 }, { created: true });
    expect(screen.getByRole('status')).toHaveTextContent('It is hidden.');
    expect(screen.getByText('This collection has no products yet.')).toBeInTheDocument();
  });
});

/** Sends a form to the page's action as a member of staff. Returns what the API was asked. */
async function send(role: StaffRole, fields: Record<string, string>) {
  const asked: { call: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      const path = new URL(url).pathname.replace(/^\/api\/v1/, '');
      const session = {
        authenticated: true,
        mfaPending: false,
        user: {
          id: ID,
          email: 'staff@shop.example',
          fullName: 'Asha Staff',
          phone: null,
          roles: [role],
          isStaff: true,
          mfaEnabled: true,
          mfaEnrolmentRequired: false,
          createdAt: '2026-12-01T10:00:00.000Z',
        },
        csrfToken: 'token',
      };
      const isSession = !path.startsWith('/admin/');
      if (!isSession) {
        asked.push({
          call: `${init.method ?? 'GET'} ${path}`,
          body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
        });
      }
      return Promise.resolve(
        new Response(JSON.stringify(isSession ? session : COLLECTION), {
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    }),
  );
  const context = new RouterContextProvider();
  context.set(serverContext, testServer({}, { session: 'abc' }).server);
  const request = new Request(`http://127.0.0.1:5173/admin/collections/${ID}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ _csrf: 'token', ...fields }).toString(),
  });
  const args = { request, params: { id: ID }, context } as unknown as Parameters<typeof action>[0];
  const answer = await action(args).catch((thrown: unknown) => thrown);
  return { asked, answer };
}

describe('the actions of the page', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('move a product by sending the whole order that the page showed, with two swapped', async () => {
    const { asked, answer } = await send('staff_catalogue', {
      _intent: 'move-up',
      productId: LATCH,
      order: `${HINGE},${LATCH}`,
    });
    expect(asked).toEqual([
      { call: `PUT /admin/collections/${ID}/order`, body: { productIds: [LATCH, HINGE] } },
    ]);
    expect(answer).toMatchObject({ ok: true });
  });

  it('add by product code and remove by id', async () => {
    const added = await send('staff_catalogue', { _intent: 'add-product', sku: 'demo-h-1' });
    expect(added.asked).toEqual([
      { call: `POST /admin/collections/${ID}/products`, body: { sku: 'DEMO-H-1' } },
    ]);
    const removed = await send('staff_catalogue', { _intent: 'remove-product', productId: HINGE });
    expect(removed.asked[0]?.call).toBe(`DELETE /admin/collections/${ID}/products/${HINGE}`);
  });

  it('do not ask the API to show a collection for anybody but an administrator', async () => {
    const fields = { _intent: 'visibility', status: 'shown', reason: 'Agreed with the owner' };
    const refusal = await send('staff_catalogue', fields);
    expect(refusal.asked).toEqual([]);
    expect(refusal.answer).toMatchObject({ init: { status: 403 } });

    const allowed = await send('admin', fields);
    expect(allowed.asked).toEqual([
      {
        call: `POST /admin/collections/${ID}/visibility`,
        body: { status: 'shown', reason: 'Agreed with the owner' },
      },
    ]);
  });

  it('change nothing for a form that is not one of the page’s', async () => {
    const { asked, answer } = await send('staff_catalogue', {
      _intent: 'move-up',
      productId: HINGE,
      order: `${HINGE},${LATCH}`,
    });
    expect(asked).toEqual([]);
    expect(answer).toMatchObject({ init: { status: 422 } });
  });
});
