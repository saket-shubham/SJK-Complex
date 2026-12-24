import { Controller, Get, Post, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { MetadataScanner, ModulesContainer } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { MfaSetupResponse } from '@app/contracts';
import { ACCESS_RULE_KEY, RequireUser, type AccessRule } from '../src/platform/http/access.js';
import { totpCode, totpStep } from '../src/platform/security/totp.js';
import {
  SITE_ORIGIN,
  TestBrowser,
  createUser,
  expectProblem,
  signedIn,
  uniqueEmail,
} from './setup/client.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

/** A route somebody forgot to give an access rule. */
@Controller('probe-access')
class UndeclaredController {
  @Get('forgotten')
  forgotten(): unknown {
    return { reached: true };
  }

  @Post('change')
  @RequireUser()
  change(): unknown {
    return { changed: true };
  }
}

interface RouteInfo {
  controller: string;
  handler: string;
  method: string;
  rule: AccessRule | undefined;
}

/** Every controller the running application has loaded. */
function controllersOf(testApp: TestApp): object[] {
  const modules = testApp.app.get(ModulesContainer);
  return [...modules.values()].flatMap((module) =>
    [...module.controllers.values()].map((wrapper) => wrapper.instance),
  );
}

/** Every route of the running application, with the access rule it declares. */
function routesOf(testApp: TestApp): RouteInfo[] {
  const scanner = new MetadataScanner();
  return controllersOf(testApp).flatMap((instance) => {
    const prototype = Object.getPrototypeOf(instance) as object;
    const classRule = Reflect.getMetadata(ACCESS_RULE_KEY, instance.constructor) as
      AccessRule | undefined;
    return scanner.getAllMethodNames(prototype).flatMap((name) => {
      const handler = (prototype as Record<string, object>)[name] as object;
      if (Reflect.getMetadata(PATH_METADATA, handler) === undefined) return [];
      const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod;
      const own = Reflect.getMetadata(ACCESS_RULE_KEY, handler) as AccessRule | undefined;
      return [
        {
          controller: instance.constructor.name,
          handler: name,
          method: RequestMethod[method],
          rule: own ?? classRule,
        },
      ];
    });
  });
}

describe('who may call what', () => {
  let testApp: TestApp;
  const browser = (): TestBrowser => new TestBrowser(testApp.url);

  beforeAll(async () => {
    testApp = await createTestApp({ controllers: [UndeclaredController] });
  });

  afterAll(async () => {
    await testApp.close();
  });

  describe('access rules', () => {
    it('every route of the application declares who may call it', () => {
      const routes = routesOf(testApp).filter(
        (route) => route.controller !== 'UndeclaredController',
      );

      expect(routes.length).toBeGreaterThan(30);
      expect(routes.filter((route) => route.rule === undefined)).toEqual([]);
    });

    it('nothing under /admin or /me is open to everyone', () => {
      const open = controllersOf(testApp).flatMap((instance) => {
        const type = instance.constructor;
        const path = String(Reflect.getMetadata(PATH_METADATA, type) ?? '');
        if (!/^(admin|me)(\/|$)/.test(path)) return [];
        return routesOf(testApp)
          .filter((route) => route.controller === type.name && route.rule?.kind === 'public')
          .map((route) => `${route.controller}.${route.handler}`);
      });

      expect(open).toEqual([]);
    });

    it('refuses everyone on a route that declares nothing, even an administrator', async () => {
      const { browser: admin } = await signedIn(testApp, { roles: ['admin'] });

      await expectProblem(await browser().get('/probe-access/forgotten'), 403, 'FORBIDDEN');
      await expectProblem(await admin.get('/probe-access/forgotten'), 403, 'FORBIDDEN');
    });

    it('lets everyone read the catalogue and the health probes', async () => {
      expect((await browser().get('/categories')).status).toBe(200);
      expect((await browser().get('/health')).status).toBe(200);
    });
  });

  describe('direct requests to the API', () => {
    const OWN_ROUTES: ReadonlyArray<[method: string, path: string]> = [
      ['GET', '/me'],
      ['PATCH', '/me'],
      ['POST', '/me/password'],
      ['POST', '/me/mfa/setup'],
      ['GET', '/me/addresses'],
      ['POST', '/me/addresses'],
      ['GET', '/me/business'],
      ['PUT', '/me/business'],
      ['POST', '/business-applications'],
      ['POST', '/cart/merge'],
      ['GET', '/checkout'],
      ['PUT', '/checkout'],
      ['POST', '/orders'],
      ['GET', '/me/orders/0193a5b0-0000-7000-8000-000000000000'],
      ['POST', '/me/orders/0193a5b0-0000-7000-8000-000000000000/cancel'],
      // Quotations (Phase 9)
      ['POST', '/quotes'],
      ['GET', '/me/quotes'],
      ['GET', '/me/quotes/0193a5b0-0000-7000-8000-000000000000'],
      ['GET', '/me/quotes/0193a5b0-0000-7000-8000-000000000000/revisions/1'],
      ['POST', '/me/quotes/0193a5b0-0000-7000-8000-000000000000/accept'],
      ['POST', '/me/quotes/0193a5b0-0000-7000-8000-000000000000/decline'],
      ['POST', '/me/quotes/0193a5b0-0000-7000-8000-000000000000/request-changes'],
      ['POST', '/me/quotes/0193a5b0-0000-7000-8000-000000000000/withdraw'],
      // The wish list, purchase lists and reordering (Phase 11)
      ['GET', '/me/wishlist'],
      ['GET', '/me/wishlist/saved'],
      ['POST', '/me/wishlist'],
      ['DELETE', '/me/wishlist/0193a5b0-0000-7000-8000-000000000000'],
      ['GET', '/me/purchase-lists'],
      ['POST', '/me/purchase-lists'],
      ['GET', '/me/purchase-lists/0193a5b0-0000-7000-8000-000000000000'],
      ['PATCH', '/me/purchase-lists/0193a5b0-0000-7000-8000-000000000000'],
      ['DELETE', '/me/purchase-lists/0193a5b0-0000-7000-8000-000000000000'],
      ['POST', '/me/purchase-lists/0193a5b0-0000-7000-8000-000000000000/items'],
      ['POST', '/me/purchase-lists/0193a5b0-0000-7000-8000-000000000000/add-to-cart'],
      ['POST', '/me/orders/0193a5b0-0000-7000-8000-000000000000/reorder'],
    ];
    const NO_ID = '0193a5b0-0000-7000-8000-000000000000';
    const STAFF_ROUTES: ReadonlyArray<[method: string, path: string, roles: string]> = [
      ['GET', '/admin/businesses', 'sales'],
      ['GET', '/admin/businesses/0193a5b0-0000-7000-8000-000000000000', 'sales'],
      ['POST', '/admin/businesses/0193a5b0-0000-7000-8000-000000000000/review', 'sales'],
      ['POST', '/admin/businesses/0193a5b0-0000-7000-8000-000000000000/members', 'sales'],
      ['GET', '/admin/users', 'admin'],
      ['GET', '/admin/users/lookup?email=someone@test.example', 'admin'],
      ['PUT', '/admin/users/0193a5b0-0000-7000-8000-000000000000/roles', 'admin'],
      ['POST', '/admin/users/0193a5b0-0000-7000-8000-000000000000/mfa/reset', 'admin'],
      ['GET', '/admin/audit', 'admin'],
      ['GET', '/admin/categories', 'catalogue'],
      ['GET', `/admin/categories/${NO_ID}`, 'catalogue'],
      ['POST', '/admin/categories', 'admin'],
      ['PATCH', `/admin/categories/${NO_ID}`, 'catalogue'],
      ['POST', `/admin/categories/${NO_ID}/availability`, 'admin'],
      ['POST', `/admin/categories/${NO_ID}/attributes`, 'catalogue'],
      ['PATCH', `/admin/category-attributes/${NO_ID}`, 'catalogue'],
      ['DELETE', `/admin/category-attributes/${NO_ID}`, 'catalogue'],
      ['GET', '/admin/brands', 'catalogue'],
      ['POST', '/admin/brands', 'catalogue'],
      ['PATCH', `/admin/brands/${NO_ID}`, 'catalogue'],
      ['GET', '/admin/catalogue/products', 'catalogue'],
      ['POST', '/admin/catalogue/products', 'catalogue'],
      ['GET', `/admin/catalogue/products/${NO_ID}`, 'catalogue'],
      ['PATCH', `/admin/catalogue/products/${NO_ID}`, 'catalogue'],
      ['DELETE', `/admin/catalogue/products/${NO_ID}`, 'catalogue'],
      ['POST', `/admin/catalogue/products/${NO_ID}/transition`, 'catalogue'],
      ['POST', `/admin/catalogue/products/${NO_ID}/variants`, 'catalogue'],
      ['PATCH', `/admin/catalogue/variants/${NO_ID}`, 'catalogue'],
      ['POST', `/admin/catalogue/variants/${NO_ID}/price-tiers`, 'catalogue'],
      ['DELETE', `/admin/catalogue/price-tiers/${NO_ID}`, 'catalogue'],
      ['POST', `/admin/catalogue/products/${NO_ID}/media`, 'catalogue'],
      ['POST', `/admin/catalogue/media/${NO_ID}/approve`, 'catalogue'],
      ['DELETE', `/admin/catalogue/media/${NO_ID}`, 'catalogue'],
      ['GET', `/admin/catalogue/media/${NO_ID}/file`, 'catalogue'],
      ['GET', '/admin/imports', 'catalogue'],
      ['POST', '/admin/imports', 'catalogue'],
      ['GET', `/admin/imports/${NO_ID}`, 'catalogue'],
      ['POST', `/admin/imports/${NO_ID}/commit`, 'catalogue'],
      ['GET', `/admin/imports/${NO_ID}/rejected`, 'catalogue'],
      ['GET', '/admin/warehouses', 'inventory'],
      ['POST', '/admin/warehouses', 'inventory'],
      ['PATCH', `/admin/warehouses/${NO_ID}`, 'inventory'],
      ['GET', '/admin/inventory', 'inventory'],
      ['GET', '/admin/inventory/untracked', 'inventory'],
      ['GET', '/admin/inventory/reconciliation', 'inventory'],
      ['GET', `/admin/inventory/${NO_ID}`, 'inventory'],
      ['POST', '/admin/inventory', 'inventory'],
      ['PATCH', `/admin/inventory/${NO_ID}`, 'inventory'],
      ['POST', `/admin/inventory/${NO_ID}/adjust`, 'inventory'],
      ['GET', '/admin/suppliers', 'inventory'],
      ['GET', `/admin/suppliers/${NO_ID}`, 'inventory'],
      ['POST', '/admin/suppliers', 'inventory'],
      ['PATCH', `/admin/suppliers/${NO_ID}`, 'inventory'],
      ['POST', `/admin/suppliers/${NO_ID}/decision`, 'admin'],
      ['PUT', `/admin/suppliers/${NO_ID}/items`, 'inventory'],
      ['DELETE', `/admin/supplier-items/${NO_ID}`, 'inventory'],
      ['GET', '/admin/delivery/pincodes', 'inventory'],
      ['POST', '/admin/delivery/pincodes', 'inventory'],
      ['PATCH', '/admin/delivery/pincodes/999999', 'inventory'],
      ['GET', '/admin/delivery/methods', 'inventory'],
      ['GET', `/admin/delivery/methods/${NO_ID}`, 'inventory'],
      ['POST', '/admin/delivery/methods', 'inventory'],
      ['PATCH', `/admin/delivery/methods/${NO_ID}`, 'inventory'],
      ['PUT', `/admin/delivery/methods/${NO_ID}/rates`, 'inventory'],
      ['DELETE', `/admin/delivery/rates/${NO_ID}`, 'inventory'],
    ];

    it('answers 401 to a visitor who is not signed in, on every account and staff route', async () => {
      const visitor = browser();
      for (const [method, path] of [...OWN_ROUTES, ...STAFF_ROUTES]) {
        const response = await visitor.request(method, path, {
          body: method === 'GET' ? undefined : {},
        });
        const problem = await expectProblem(response, 401, 'UNAUTHENTICATED');
        // The answer does not say which roles would be enough, or that the route is for staff.
        expect(JSON.stringify(problem), `${method} ${path}`).not.toMatch(/admin|staff|role/i);
      }
    });

    it('answers 403 to a signed-in customer on every staff route', async () => {
      const { browser: customer } = await signedIn(testApp);
      for (const [method, path] of STAFF_ROUTES) {
        const response = await customer.request(method, path, {
          body: method === 'GET' ? undefined : {},
        });
        await expectProblem(response, 403, 'FORBIDDEN');
      }
    });

    it('lets sales staff review businesses but not manage staff or read the audit log', async () => {
      const { browser: sales } = await signedIn(testApp, { roles: ['staff_sales'] });

      expect((await sales.get('/admin/businesses')).status).toBe(200);
      for (const [method, path, roles] of STAFF_ROUTES) {
        if (roles !== 'admin') continue;
        const response = await sales.request(method, path, {
          body: method === 'GET' ? undefined : {},
        });
        await expectProblem(response, 403, 'FORBIDDEN');
      }
    });

    it('keeps staff of another department out of business reviews', async () => {
      const { browser: catalogue } = await signedIn(testApp, { roles: ['staff_catalogue'] });
      await expectProblem(await catalogue.get('/admin/businesses'), 403, 'FORBIDDEN');
    });

    it('keeps sales staff out of every catalogue route', async () => {
      const { browser: sales } = await signedIn(testApp, { roles: ['staff_sales'] });
      for (const [method, path, roles] of STAFF_ROUTES) {
        if (roles !== 'catalogue') continue;
        const response = await sales.request(method, path, {
          body: method === 'GET' ? undefined : {},
        });
        await expectProblem(response, 403, 'FORBIDDEN');
      }
    });

    it('lets catalogue staff into the catalogue routes, but adding, hiding and restricting a category stay with the administrator', async () => {
      const { browser: catalogue } = await signedIn(testApp, { roles: ['staff_catalogue'] });

      for (const [method, path, roles] of STAFF_ROUTES) {
        const response = await catalogue.request(method, path, {
          body: method === 'GET' ? undefined : {},
        });
        if (roles === 'catalogue') {
          // Let in: the answer is about the request (found, not found, not valid), never
          // about who is asking.
          expect([200, 404, 422], `${method} ${path}`).toContain(response.status);
        } else {
          await expectProblem(response, 403, 'FORBIDDEN');
        }
      }
    });

    it('keeps sales, catalogue and order staff out of every stock, supplier and delivery route', async () => {
      for (const role of ['staff_sales', 'staff_catalogue', 'staff_orders', 'staff_support']) {
        const { browser: other } = await signedIn(testApp, { roles: [role] });
        for (const [method, path, roles] of STAFF_ROUTES) {
          if (roles !== 'inventory') continue;
          const response = await other.request(method, path, {
            body: method === 'GET' ? undefined : {},
          });
          await expectProblem(response, 403, 'FORBIDDEN');
        }
      }
    });

    it('lets inventory staff into the stock, supplier and delivery routes, but approving a supplier stays with the administrator', async () => {
      const { browser: inventory } = await signedIn(testApp, { roles: ['staff_inventory'] });

      for (const [method, path, roles] of STAFF_ROUTES) {
        const response = await inventory.request(method, path, {
          body: method === 'GET' ? undefined : {},
        });
        if (roles === 'inventory') {
          expect([200, 404, 422], `${method} ${path}`).toContain(response.status);
        } else {
          await expectProblem(response, 403, 'FORBIDDEN');
        }
      }
    });

    it('lists every stock, supplier and delivery route there is, so that none goes untested', () => {
      const listed = STAFF_ROUTES.filter(([, , roles]) => roles === 'inventory').length;
      const declared = routesOf(testApp).filter((route) =>
        [
          'AdminInventoryController',
          'AdminSuppliersController',
          'AdminDeliveryController',
        ].includes(route.controller),
      );

      // One of them, approving a supplier, is listed under the administrator.
      expect(declared).toHaveLength(listed + 1);
      expect(
        declared.filter((route) => route.rule?.kind !== 'staff').map((route) => route.handler),
      ).toEqual([]);
    });

    it('lets an administrator into every staff route', async () => {
      const { browser: admin } = await signedIn(testApp, { roles: ['admin'] });

      expect((await admin.get('/admin/businesses')).status).toBe(200);
      expect((await admin.get('/admin/users')).status).toBe(200);
      expect((await admin.get('/admin/audit')).status).toBe(200);
    });

    it('reads roles from the database on every request: a removed role stops working at once', async () => {
      const { browser: staff, user } = await signedIn(testApp, { roles: ['staff_sales'] });
      expect((await staff.get('/admin/businesses')).status).toBe(200);

      await testApp.prisma.userRole.deleteMany({ where: { userId: user.id } });

      await expectProblem(await staff.get('/admin/businesses'), 403, 'FORBIDDEN');
    });

    it('takes no notice of a role the caller claims for themselves', async () => {
      const { browser: customer } = await signedIn(testApp);

      const response = await customer.get('/admin/users', {
        headers: { 'X-Role': 'admin', 'X-User-Roles': 'admin', Authorization: 'Bearer admin' },
      });
      await expectProblem(response, 403, 'FORBIDDEN');

      const updated = await customer.patch('/me', {
        fullName: 'Still A Customer',
        phone: null,
        roles: ['admin'],
        isStaff: true,
      });
      expect(updated.status).toBe(200);
      expect(
        await testApp.prisma.userRole.count({ where: { user: { fullName: 'Still A Customer' } } }),
      ).toBe(0);
    });
  });

  describe('protection against forged requests', () => {
    it('refuses a request that changes something without a form token', async () => {
      const { browser: visitor } = await signedIn(testApp);

      await expectProblem(
        await visitor.patch(
          '/me',
          { fullName: 'Changed By Forgery', phone: null },
          { csrf: 'none' },
        ),
        403,
        'CSRF_FAILED',
      );
      expect((await visitor.session()).user?.fullName).not.toBe('Changed By Forgery');
    });

    it('refuses a request from another site even when it carries a valid token', async () => {
      const { browser: visitor } = await signedIn(testApp);
      const token = await visitor.csrfToken();

      for (const origin of ['https://evil.example', 'http://localhost:5174', 'null']) {
        await expectProblem(
          await visitor.patch(
            '/me',
            { fullName: 'Changed By Forgery', phone: null },
            { csrf: token, origin },
          ),
          403,
          'CSRF_FAILED',
        );
      }
      // The same request from the site itself is accepted.
      expect(
        (
          await visitor.patch(
            '/me',
            { fullName: 'Changed By Me', phone: null },
            { csrf: token, origin: SITE_ORIGIN },
          )
        ).status,
      ).toBe(200);
    });

    it('refuses a cross-site request that hides where it came from', async () => {
      const { browser: visitor } = await signedIn(testApp);
      const token = await visitor.csrfToken();

      await expectProblem(
        await visitor.patch(
          '/me',
          { fullName: 'Changed By Forgery', phone: null },
          { csrf: token, origin: null, headers: { 'Sec-Fetch-Site': 'cross-site' } },
        ),
        403,
        'CSRF_FAILED',
      );
    });

    it('refuses a token that was issued to another browser', async () => {
      const { browser: victim } = await signedIn(testApp);
      const { browser: attacker } = await signedIn(testApp);
      const attackersToken = await attacker.csrfToken();

      await expectProblem(
        await victim.patch(
          '/me',
          { fullName: 'Changed By Forgery', phone: null },
          { csrf: attackersToken },
        ),
        403,
        'CSRF_FAILED',
      );
    });

    it('refuses a token from before sign-in once the browser is signed in, and the other way round', async () => {
      const user = await createUser(testApp);
      const visitor = browser();
      const before = await visitor.csrfToken();
      await visitor.signIn(user.email, user.password);

      await expectProblem(
        await visitor.patch('/me', { fullName: 'Old Token', phone: null }, { csrf: before }),
        403,
        'CSRF_FAILED',
      );

      const during = await visitor.csrfToken();
      await visitor.delete('/auth/session');
      await expectProblem(
        await visitor.post('/auth/password/forgot', { email: user.email }, { csrf: during }),
        403,
        'CSRF_FAILED',
      );
    });

    it('refuses a token that has been altered or made up', async () => {
      const { browser: visitor } = await signedIn(testApp);
      const token = await visitor.csrfToken();
      const altered = `${token.slice(0, -2)}${token.endsWith('AA') ? 'BB' : 'AA'}`;

      for (const forged of [altered, 'made-up', `${'A'.repeat(22)}.${'A'.repeat(43)}`, '']) {
        await expectProblem(
          await visitor.patch(
            '/me',
            { fullName: 'Changed By Forgery', phone: null },
            { csrf: forged === '' ? 'none' : forged },
          ),
          403,
          'CSRF_FAILED',
        );
      }
    });

    it('protects sign-in itself, so another site cannot sign a visitor in to its own account', async () => {
      const attacker = await createUser(testApp);
      const victim = browser();

      const response = await victim.post(
        '/auth/session',
        { email: attacker.email, password: attacker.password },
        { csrf: 'none', origin: 'https://evil.example' },
      );

      await expectProblem(response, 403, 'CSRF_FAILED');
      expect(victim.cookies.has('session')).toBe(false);
    });

    it('protects registration and password recovery, so mail cannot be triggered from another site', async () => {
      const visitor = browser();
      for (const [path, body] of [
        [
          '/auth/register',
          { fullName: 'Asha Rao', email: uniqueEmail(), password: 'a long enough password' },
        ],
        ['/auth/password/forgot', { email: uniqueEmail() }],
        ['/auth/resend-verification', { email: uniqueEmail() }],
      ] as const) {
        await expectProblem(await visitor.post(path, body, { csrf: 'none' }), 403, 'CSRF_FAILED');
      }
    });

    it('tells an ended session to sign in again, not that its form is out of date', async () => {
      const { browser: visitor, user } = await signedIn(testApp);
      const token = await visitor.csrfToken();
      await testApp.prisma.session.updateMany({
        where: { userId: user.id },
        data: { revokedAt: new Date(), revokedReason: 'sign_out' },
      });

      await expectProblem(
        await visitor.patch('/me', { fullName: 'Too Late', phone: null }, { csrf: token }),
        401,
        'SESSION_EXPIRED',
      );
    });

    it('does not ask for a token on requests that only read', async () => {
      const { browser: visitor } = await signedIn(testApp);
      expect((await visitor.get('/me', { origin: 'https://evil.example' })).status).toBe(200);
    });

    it('never lets another site read an answer: no CORS permission for an unknown origin', async () => {
      const { browser: visitor } = await signedIn(testApp);
      const response = await visitor.get('/me', { headers: { Origin: 'https://evil.example' } });

      expect(response.headers.get('access-control-allow-origin')).toBeNull();
    });

    it('issues a token only together with the cookie it is tied to, and keeps both out of caches', async () => {
      const visitor = browser();
      const response = await visitor.get('/auth/csrf');

      expect(response.headers.get('cache-control')).toBe('no-store');
      const cookie = response.headers.getSetCookie().find((line) => line.startsWith('csrf='));
      expect(cookie).toMatch(/^csrf=[A-Za-z0-9_-]{22}; Path=\/; HttpOnly; SameSite=Lax$/);
      // A second request keeps the same cookie and gets a different token.
      const again = await visitor.get('/auth/csrf');
      expect(again.headers.getSetCookie()).toEqual([]);
      expect(((await again.json()) as { csrfToken: string }).csrfToken).not.toBe(
        ((await response.json()) as { csrfToken: string }).csrfToken,
      );
    });
  });
});

describe('a site served over https', () => {
  let testApp: TestApp;
  const ORIGIN = 'https://shop.test.example';

  beforeAll(async () => {
    testApp = await createTestApp({ env: { PUBLIC_ORIGIN: ORIGIN, CORS_ALLOWED_ORIGINS: ORIGIN } });
  });

  afterAll(async () => {
    await testApp.close();
  });

  it('marks its cookies Secure and ties them to the host with the __Host- prefix', async () => {
    const user = await createUser(testApp);
    const visitor = new TestBrowser(testApp.url);
    const token = await visitor.csrfToken();

    const response = await visitor.post(
      '/auth/session',
      { email: user.email, password: user.password },
      { csrf: token, origin: ORIGIN },
    );

    expect(response.status).toBe(200);
    const cookies = response.headers.getSetCookie();
    expect(cookies.find((line) => line.startsWith('__Host-session='))).toMatch(
      /^__Host-session=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; SameSite=Lax; Secure; Max-Age=\d+$/,
    );
    expect(visitor.cookies.has('__Host-csrf')).toBe(true);
    expect(cookies.join('\n')).not.toMatch(/Domain=/i);
  });

  it('no longer accepts form posts from the development address', async () => {
    const visitor = new TestBrowser(testApp.url);
    const token = await visitor.csrfToken();

    await expectProblem(
      await visitor.post(
        '/auth/password/forgot',
        { email: uniqueEmail() },
        { csrf: token, origin: SITE_ORIGIN },
      ),
      403,
      'CSRF_FAILED',
    );
  });
});

describe('where staff must use two-step sign-in', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp({ env: { STAFF_MFA_REQUIRED: 'true' } });
  });

  afterAll(async () => {
    await testApp.close();
  });

  it('keeps a member of staff out of the back office until they have switched it on', async () => {
    const { browser: staff } = await signedIn(testApp, { roles: ['admin'] });

    await expectProblem(await staff.get('/admin/users'), 403, 'MFA_ENROLMENT_REQUIRED');
    expect((await staff.session()).user).toMatchObject({
      isStaff: true,
      mfaEnrolmentRequired: true,
    });
    // Their own account still works, which is where they switch it on.
    expect((await staff.get('/me')).status).toBe(200);

    const setup = (await (await staff.post('/me/mfa/setup')).json()) as MfaSetupResponse;
    const code = totpCode(setup.secret, totpStep(new Date()));
    expect((await staff.post('/me/mfa/confirm', { code })).status).toBe(200);

    expect((await staff.get('/admin/users')).status).toBe(200);
    expect((await staff.session()).user).toMatchObject({
      mfaEnabled: true,
      mfaEnrolmentRequired: false,
    });
  });

  it('does not let staff switch it off again', async () => {
    const { browser: staff, user } = await signedIn(testApp, { roles: ['staff_sales'] });
    const setup = (await (await staff.post('/me/mfa/setup')).json()) as MfaSetupResponse;
    await staff.post('/me/mfa/confirm', { code: totpCode(setup.secret, totpStep(new Date())) });

    await expectProblem(
      await staff.post('/me/mfa/disable', { password: user.password }),
      403,
      'FORBIDDEN',
    );
  });

  it('asks nothing extra of customers', async () => {
    const { browser: customer } = await signedIn(testApp);
    expect((await customer.session()).user?.mfaEnrolmentRequired).toBe(false);
    expect((await customer.get('/me/addresses')).status).toBe(200);
  });
});
