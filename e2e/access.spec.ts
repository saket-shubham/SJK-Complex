import { randomUUID } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import {
  addAddress,
  apiSend,
  asAccount,
  createAccount,
  createSignedInAccount,
  PASSWORD,
  siteOrigin,
  signInAsDemo,
  uniqueBusinessName,
} from './accounts.js';
import { DEMO, DEMO_PASSWORD } from './settings.js';
import { openPage } from './support.js';

// Who may see and change what. Every check here goes straight to an address: typing it into
// the address bar, or calling the API without the site's pages. Hiding a link protects
// nothing; these tests show that the server refuses.

const ACCOUNT_PAGES = [
  '/account',
  '/account/profile',
  '/account/addresses',
  '/account/addresses/new',
  '/account/business',
  // A buyer's orders, their summaries and returns (Phase 8).
  '/account/orders',
  '/account/orders/0193e7a0-0000-7000-8000-0000000000aa',
  '/account/orders/0193e7a0-0000-7000-8000-0000000000aa/summary',
  '/account/returns',
  '/account/returns/new?order=0193e7a0-0000-7000-8000-0000000000aa',
  // Requests for a quotation, one of them, and one revision of it (Phase 9).
  '/account/quotes',
  '/account/quotes/0193e7a0-0000-7000-8000-0000000000aa',
  '/account/quotes/0193e7a0-0000-7000-8000-0000000000aa/revisions/1',
  // What a buyer keeps for later (Phase 11).
  '/account/wishlist',
  '/account/purchase-lists',
  '/account/purchase-lists/0193e7a0-0000-7000-8000-0000000000aa',
  // The checkout and a placed order are a buyer's own, though they sit in the store (Phase 7),
  // and so are the pages a buyer comes back to after paying (Phase 8).
  '/checkout',
  '/checkout/order/0193e7a0-0000-7000-8000-0000000000aa',
  '/checkout/payment-result?order=0193e7a0-0000-7000-8000-0000000000aa',
  '/order-confirmation/0193e7a0-0000-7000-8000-0000000000aa',
];

const STAFF_PAGES = [
  '/admin',
  '/admin/businesses',
  '/admin/settings',
  '/admin/audit',
  '/admin/catalogue',
  '/admin/catalogue/new',
  '/admin/catalogue/import',
  '/admin/categories',
  '/admin/brands',
  // Collections (Phase 11).
  '/admin/collections',
  '/admin/collections/0193e7a0-0000-7000-8000-0000000000aa',
  '/admin/inventory',
  '/admin/inventory/untracked',
  '/admin/inventory/warehouses',
  '/admin/suppliers',
  '/admin/delivery',
  '/admin/delivery/methods',
  // Orders, shipments and returns (Phase 8).
  '/admin/orders',
  '/admin/orders/0193e7a0-0000-7000-8000-0000000000aa',
  '/admin/shipments',
  '/admin/returns',
  '/admin/returns/0193e7a0-0000-7000-8000-0000000000aa',
  // Quotations (Phase 9).
  '/admin/quotes',
  '/admin/quotes/0193e7a0-0000-7000-8000-0000000000aa',
  // Customers and reports (Phase 10). The file of a report is in backoffice.spec.ts.
  '/admin/customers',
  '/admin/customers/0193e7a0-0000-7000-8000-0000000000aa',
  '/admin/reports',
];

const PRIVATE_API = [
  '/admin/dashboard',
  '/admin/customers',
  '/admin/customers/0193e7a0-0000-7000-8000-0000000000aa',
  '/admin/customers/0193e7a0-0000-7000-8000-0000000000aa/notes',
  '/admin/orders/0193e7a0-0000-7000-8000-0000000000aa/notes',
  '/admin/exports',
  '/admin/exports/orders',
  '/admin/exports/audit',
  '/me',
  '/me/addresses',
  '/me/business',
  '/admin/businesses',
  '/admin/users',
  '/admin/audit',
  '/admin/catalogue/products',
  '/admin/categories',
  '/admin/brands',
  '/admin/collections',
  '/admin/collections/0193e7a0-0000-7000-8000-0000000000aa',
  '/me/wishlist',
  '/me/wishlist/saved?slug=hex-bolt-m8-40mm-zinc',
  '/me/purchase-lists',
  '/me/purchase-lists/0193e7a0-0000-7000-8000-0000000000aa',
  '/admin/imports',
  '/admin/warehouses',
  '/admin/inventory',
  '/admin/inventory/untracked',
  '/admin/inventory/reconciliation',
  '/admin/suppliers',
  '/admin/delivery/pincodes',
  '/admin/delivery/methods',
  '/checkout',
  '/me/orders',
  '/me/orders/0193e7a0-0000-7000-8000-0000000000aa',
  '/me/orders/0193e7a0-0000-7000-8000-0000000000aa/summary',
  '/me/returns',
  '/me/returns/0193e7a0-0000-7000-8000-0000000000aa',
  '/admin/orders',
  '/admin/orders/0193e7a0-0000-7000-8000-0000000000aa',
  '/admin/shipments',
  '/admin/returns',
  '/admin/returns/0193e7a0-0000-7000-8000-0000000000aa',
  '/me/quotes',
  '/me/quotes/0193e7a0-0000-7000-8000-0000000000aa',
  '/me/quotes/0193e7a0-0000-7000-8000-0000000000aa/revisions/1',
  '/admin/quotes',
  '/admin/quotes/0193e7a0-0000-7000-8000-0000000000aa',
];

/** Asks for a page without following where it sends the visitor. */
function ask(context: APIRequestContext, path: string) {
  return context.get(path, { maxRedirects: 0 });
}

async function problemCode(response: { json(): Promise<unknown> }): Promise<unknown> {
  return ((await response.json()) as { code?: unknown }).code;
}

async function expectRefusedPage(page: Page, path: string): Promise<void> {
  const response = await openPage(page, path);
  expect(response?.status(), path).toBe(403);
  await expect(page.getByRole('heading', { level: 1 }), path).toHaveText(
    'This page is not available to your account',
  );
}

test.describe('a visitor who is not signed in', () => {
  test('is sent to sign in from every account and staff page, and sees none of it', async ({
    request,
  }) => {
    for (const path of [...ACCOUNT_PAGES, ...STAFF_PAGES]) {
      const response = await ask(request, path);
      expect(response.status(), path).toBe(302);
      expect(response.headers().location, path).toBe(`/login?next=${encodeURIComponent(path)}`);
      expect(await response.text(), path).not.toContain('Back office');
    }
  });

  test('cannot send a form to an account or staff page', async ({ request }) => {
    const origin = siteOrigin();
    for (const path of [
      '/account/profile',
      '/account/addresses/new',
      '/admin/settings',
      '/checkout',
      '/checkout/order/0193e7a0-0000-7000-8000-0000000000aa',
    ]) {
      const response = await request.post(path, {
        maxRedirects: 0,
        headers: { Origin: origin },
        form: { _intent: 'details', fullName: 'Nobody At All' },
      });
      expect(response.status(), path).toBe(302);
      expect(response.headers().location, path).toContain('/login');
    }
  });

  test('gets 401 from every private part of the API', async ({ request }) => {
    for (const path of PRIVATE_API) {
      const response = await request.get(`/api/v1${path}`);
      expect(response.status(), path).toBe(401);
      expect(response.headers()['content-type'], path).toContain('application/problem+json');
      expect(await problemCode(response), path).toBe('UNAUTHENTICATED');
    }
  });

  test('is asked to sign in by the page itself', async ({ page }) => {
    await page.goto('/admin/audit');
    await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Faudit$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
  });
});

test.describe('a customer', () => {
  test('is refused every staff page, in the store’s frame', async ({ page }) => {
    await createSignedInAccount(page);

    for (const path of STAFF_PAGES) {
      await expectRefusedPage(page, path);
      // Not the back office with its menu: the store, as for any other customer page.
      await expect(page.getByRole('banner').getByRole('link', { name: 'Cart' })).toBeVisible();
      await expect(page.getByRole('navigation', { name: /Back office/ })).toHaveCount(0);
      expect(await page.content(), path).not.toMatch(/Audit log|Back office/);
    }
  });

  test('is refused by the staff API, whatever the page would have shown', async ({ page }) => {
    await createSignedInAccount(page);

    for (const path of ['/admin/businesses', '/admin/users', '/admin/audit']) {
      const response = await page.request.get(`/api/v1${path}`);
      expect(response.status(), path).toBe(403);
      expect(await problemCode(response), path).toBe('FORBIDDEN');
    }

    const id = randomUUID();
    const attempts = [
      apiSend(page.request, 'POST', `/admin/businesses/${id}/review`, {
        decision: 'approve',
        note: 'Approving my own application',
      }),
      apiSend(page.request, 'PUT', `/admin/users/${id}/roles`, {
        roles: ['admin'],
        reason: 'Making myself an administrator',
      }),
    ];
    for (const attempt of attempts) {
      const response = await attempt;
      expect(response.status()).toBe(403);
      expect(await problemCode(response)).toBe('FORBIDDEN');
    }
  });

  test('cannot send a staff form by posting it directly', async ({ page }) => {
    await createSignedInAccount(page);
    await openPage(page, '/account');
    const token = await page.locator('input[name="_csrf"]').first().inputValue();

    const response = await page.request.post('/admin/settings', {
      headers: { Origin: siteOrigin() },
      form: { _csrf: token, _intent: 'find', email: DEMO.customer.email },
    });

    expect(response.status()).toBe(403);
    expect(await response.text()).not.toContain(DEMO.customer.name);
  });

  test('has no staff link in the account area', async ({ page }) => {
    await createSignedInAccount(page);
    await openPage(page, '/account');

    await expect(page.getByRole('main').getByRole('link', { name: /back office/i })).toHaveCount(0);
  });
});

test.describe('a member of staff with one role', () => {
  test('reaches the pages of that role and is refused the administrator’s', async ({ page }) => {
    await signInAsDemo(page, DEMO.sales);

    const businesses = await openPage(page, '/admin/businesses');
    expect(businesses?.status()).toBe(200);
    await expect(page.getByRole('banner')).toContainText('Back office');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Businesses');

    for (const path of ['/admin/settings', '/admin/audit']) {
      await expectRefusedPage(page, path);
      // Refused inside the back office: this is a member of staff.
      await expect(page.getByRole('banner')).toContainText('Back office');
    }

    for (const path of ['/admin/users', '/admin/audit']) {
      const response = await page.request.get(`/api/v1${path}`);
      expect(response.status(), path).toBe(403);
    }
    const promoted = await apiSend(page.request, 'PUT', `/admin/users/${randomUUID()}/roles`, {
      roles: ['admin'],
      reason: 'Sales staff promoting somebody',
    });
    expect(promoted.status()).toBe(403);
  });

  test('gets "not found" for a business that does not exist', async ({ page }) => {
    await signInAsDemo(page, DEMO.sales);

    for (const path of [`/admin/businesses/${randomUUID()}`, '/admin/businesses/not-an-id']) {
      const response = await openPage(page, path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
    }
  });
});

test.describe('requests that do not come from the site’s own pages', () => {
  test('the API refuses a change without the form token, or from another site', async ({
    page,
  }) => {
    await createSignedInAccount(page);
    const origin = siteOrigin();
    const issued = await page.request.get('/api/v1/auth/csrf');
    const { csrfToken } = (await issued.json()) as { csrfToken: string };
    const change = { fullName: 'Changed By Another Site', phone: null };

    const attempts = {
      'no token': { Origin: origin },
      'a made-up token': { Origin: origin, 'X-CSRF-Token': 'made-up' },
      'another site': { Origin: 'https://elsewhere.example', 'X-CSRF-Token': csrfToken },
      'another site, said by the browser': {
        'Sec-Fetch-Site': 'cross-site',
        'X-CSRF-Token': csrfToken,
      },
    };
    for (const [what, headers] of Object.entries(attempts)) {
      const response = await page.request.patch('/api/v1/me', { headers, data: change });
      expect(response.status(), what).toBe(403);
      expect(await problemCode(response), what).toBe('CSRF_FAILED');
    }

    const me = (await (await page.request.get('/api/v1/me')).json()) as { fullName: string };
    expect(me.fullName).toBe('Asha Verma');

    // With both in order the same request is accepted: the refusals above were about where
    // the request came from, nothing else.
    const accepted = await page.request.patch('/api/v1/me', {
      headers: { Origin: origin, 'X-CSRF-Token': csrfToken },
      data: { fullName: 'Asha V', phone: null },
    });
    expect(accepted.status()).toBe(200);
  });

  test('a page refuses a form posted from another site', async ({ page }) => {
    await createSignedInAccount(page);
    await openPage(page, '/account/profile');
    const token = await page.locator('input[name="_csrf"]').first().inputValue();

    const response = await page.request.post('/account/profile', {
      headers: { Origin: 'https://elsewhere.example' },
      form: { _csrf: token, _intent: 'details', fullName: 'Changed By Another Site', phone: '' },
    });

    expect(response.status()).toBeGreaterThanOrEqual(400);
    expect(response.status()).toBeLessThan(500);
    const me = (await (await page.request.get('/api/v1/me')).json()) as { fullName: string };
    expect(me.fullName).toBe('Asha Verma');
  });

  test('signing in cannot be done to a visitor from another site', async ({ request }) => {
    const account = await createAccount();
    const issued = await request.get('/api/v1/auth/csrf');
    const { csrfToken } = (await issued.json()) as { csrfToken: string };

    const response = await request.post('/api/v1/auth/session', {
      headers: { Origin: 'https://elsewhere.example', 'X-CSRF-Token': csrfToken },
      data: { email: account.email, password: PASSWORD },
    });

    expect(response.status()).toBe(403);
    expect(await problemCode(response)).toBe('CSRF_FAILED');
    expect((await request.get('/api/v1/me')).status()).toBe(401);
  });
});

test.describe('one account and another', () => {
  test('an address of another account does not exist as far as this one can tell', async ({
    page,
  }) => {
    const owner = await createAccount('Owner Of The Address');
    const addressId = await asAccount(owner.email, PASSWORD, (context) => addAddress(context));
    await createSignedInAccount(page, 'Somebody Else');

    // The page.
    const response = await openPage(page, `/account/addresses/${addressId}`);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
    expect(await page.content()).not.toContain('14 Mill Road');

    // The API: reading, changing and deleting.
    const read = await page.request.get(`/api/v1/me/addresses/${addressId}`);
    expect(read.status()).toBe(404);
    const changed = await apiSend(page.request, 'PUT', `/me/addresses/${addressId}`, {
      label: 'Taken over',
      fullName: 'Somebody Else',
      phone: '9123456780',
      line1: '1 Other Street',
      city: 'Delhi',
      state: 'DL',
      pinCode: '110001',
    });
    expect(changed.status()).toBe(404);
    const deleted = await apiSend(page.request, 'DELETE', `/me/addresses/${addressId}`);
    expect(deleted.status()).toBe(404);

    // The buttons of the list, sent with the other account's id.
    await openPage(page, '/account/addresses');
    const token = await page.locator('input[name="_csrf"]').first().inputValue();
    const marked = await page.request.post('/account/addresses', {
      headers: { Origin: siteOrigin() },
      form: { _csrf: token, _intent: 'default-shipping', id: addressId },
    });
    expect(marked.status()).toBe(422);
    expect(await marked.text()).toContain('That address is no longer in your list.');

    // Nothing about it has changed for its owner.
    const kept = await asAccount(owner.email, PASSWORD, async (context) => {
      const list = await context.get(`${siteOrigin()}/api/v1/me/addresses`);
      return (await list.json()) as { items: { id: string; label: string; line1: string }[] };
    });
    expect(kept.items).toEqual([
      expect.objectContaining({ id: addressId, label: 'Workshop', line1: '14 Mill Road' }),
    ]);
  });

  test('a list shows only the signed-in account’s own addresses', async ({ page }) => {
    const other = await createAccount('Another Person');
    await asAccount(other.email, PASSWORD, (context) =>
      addAddress(context, { label: 'Private Store Room', line1: '77 Hidden Lane' }),
    );
    await createSignedInAccount(page);
    await addAddress(page.request, { label: 'Mine' });

    await openPage(page, '/account/addresses');
    await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText(['Mine']);
    expect(await page.content()).not.toContain('77 Hidden Lane');
  });

  test('a business is seen by its own members only', async ({ page }) => {
    const owner = await createAccount('Business Owner');
    const name = uniqueBusinessName();
    await asAccount(owner.email, PASSWORD, async (context) => {
      const sent = await apiSend(context, 'POST', '/business-applications', {
        legalName: name,
        businessType: 'partnership',
        contactPhone: '9876543210',
      });
      expect(sent.status()).toBe(201);
    });
    await createSignedInAccount(page, 'Somebody Else');

    await openPage(page, '/account/business');
    await expect(page.getByRole('main')).toContainText('Your account is a personal account');
    expect(await page.content()).not.toContain(name);
    // Its details cannot be changed from outside it either.
    const changed = await apiSend(page.request, 'PUT', '/me/business', {
      legalName: 'Taken Over Traders',
      businessType: 'other',
      contactPhone: '9123456780',
    });
    expect(changed.status()).toBe(404);
  });
});

test.describe('business buyer terms', () => {
  test('do not apply while an application is only waiting for review', async ({ page }) => {
    await signInAsDemo(page, DEMO.applicant);

    await openPage(page, '/account/business');
    const main = page.getByRole('main');
    await expect(main).toContainText('Waiting for review');
    await expect(main).toContainText('Do not apply to your account');
    await expect(main).not.toContainText('Apply to your account', { ignoreCase: false });

    const mine = (await (await page.request.get('/api/v1/me/business')).json()) as {
      pricingAudience: string;
      business: { status: string };
    };
    expect(mine).toMatchObject({ pricingAudience: 'all', business: { status: 'submitted' } });
  });

  test('cannot be claimed by saying so in a request', async ({ page }) => {
    await signInAsDemo(page, DEMO.applicant);

    // The applicant sends their own details again with a status and an audience added. The
    // API reads the fields it knows; the rest is not a way in.
    const before = (await (await page.request.get('/api/v1/me/business')).json()) as {
      business: Record<string, unknown>;
    };
    const claimed = await apiSend(page.request, 'PUT', '/me/business', {
      legalName: before.business.legalName,
      tradeName: before.business.tradeName,
      businessType: before.business.businessType,
      gstin: before.business.gstin,
      contactPhone: before.business.contactPhone,
      status: 'approved',
      pricingAudience: 'business',
      reviewedAt: new Date().toISOString(),
    });
    expect([200, 422]).toContain(claimed.status());
    const profile = await page.request.patch('/api/v1/me', {
      headers: {
        Origin: siteOrigin(),
        'X-CSRF-Token': (
          (await (await page.request.get('/api/v1/auth/csrf')).json()) as {
            csrfToken: string;
          }
        ).csrfToken,
      },
      data: {
        fullName: DEMO.applicant.name,
        phone: null,
        pricingAudience: 'business',
        roles: ['admin'],
      },
    });
    expect([200, 422]).toContain(profile.status());

    const after = (await (await page.request.get('/api/v1/me/business')).json()) as {
      pricingAudience: string;
      business: { status: string };
    };
    expect(after).toMatchObject({ pricingAudience: 'all', business: { status: 'submitted' } });
    const me = (await (await page.request.get('/api/v1/me')).json()) as {
      roles: string[];
      isStaff: boolean;
    };
    expect(me).toMatchObject({ roles: [], isStaff: false });

    // Approving it takes a member of staff: the applicant is refused.
    const { business } = (await (await page.request.get('/api/v1/me/business')).json()) as {
      business: { id: string };
    };
    const approved = await apiSend(
      page.request,
      'POST',
      `/admin/businesses/${business.id}/review`,
      {
        decision: 'approve',
        note: 'Approving my own application',
      },
    );
    expect(approved.status()).toBe(403);
  });

  test('apply to a member of a verified business, and to nobody else', async ({ page }) => {
    await signInAsDemo(page, DEMO.businessOwner);
    await openPage(page, '/account/business');
    await expect(page.getByRole('main')).toContainText('Verified');
    await expect(page.getByRole('main')).toContainText('Apply to your account');
    await expect(page.getByRole('main')).not.toContainText('Do not apply to your account');

    const personal = await asAccount(DEMO.customer.email, DEMO_PASSWORD, async (context) => {
      const mine = await context.get(`${siteOrigin()}/api/v1/me/business`);
      return (await mine.json()) as { pricingAudience: string; business: unknown };
    });
    expect(personal).toMatchObject({ pricingAudience: 'all', business: null });
  });
});

test.describe('what a private page tells browsers and search engines', () => {
  test('never to keep a copy, and never to index it', async ({ page }) => {
    await createSignedInAccount(page);

    for (const path of ['/account', '/account/profile', '/account/addresses']) {
      const response = await openPage(page, path);
      expect(response?.headers()['cache-control'], path).toBe('no-store');
      await expect(page.locator('meta[name="robots"]'), path).toHaveAttribute(
        'content',
        'noindex, nofollow',
      );
      await expect(page.locator('link[rel="canonical"]'), path).toHaveCount(0);
    }
  });
});
