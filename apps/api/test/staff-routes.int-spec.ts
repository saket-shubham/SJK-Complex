import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { MetadataScanner, ModulesContainer } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ORDER_STATUSES,
  STAFF_ROLES,
  STAFF_ROUTES,
  STAFF_ROUTE_ROLES,
  STOCK_ADJUSTMENT_REASONS,
  isStaffRouteKey,
  returnSchema,
  type AdminCategory,
  type AdminStockRecord,
  type AdminWarehouse,
  type Order,
  type OrderStatus,
  type StaffRole,
  type StockAdjustmentReason,
} from '@app/contracts';
import { ACCESS_RULE_KEY, type AccessRule } from '../src/platform/http/access.js';
import { hideTestCategories, makeCategory, makeDraft, ok, transition } from './setup/catalogue.js';
import {
  addAddress,
  addToCart,
  makeArea,
  makeSellable,
  placeOrder,
  retireCheckoutFixtures,
  type DeliveryArea,
} from './setup/checkout.js';
import { TestBrowser, expectProblem, signedIn, type TestUser } from './setup/client.js';
import {
  deliver,
  deliverOrder,
  orderOf,
  payFor,
  providerEvent,
  staffOrderOf,
  staffStep,
  startPayment,
} from './setup/payments.js';
import { makeStocked, makeWarehouse, retireTestWarehouses } from './setup/stock.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

// The staff role matrix, and the rules no member of staff can go around.
//
// What these tests are about: the table of `packages/contracts/src/staff-routes.ts` and the
// routes of the running application say the same thing, route by route; each role, signed
// in, is refused by every staff route the table does not give it and let through by every
// one it does; and an administrator, who may call everything, still cannot mark an order
// as paid, send an order nobody paid for, refund more than came in, publish a product that
// is not complete or make anybody a seller.

const NO_ID = '0193a5b0-0000-7000-8000-000000000000';

interface StaffRoute {
  key: string;
  method: string;
  path: string;
  where: string;
  rule: AccessRule | undefined;
}

const pathsOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value ?? '']).map((one) => String(one));

/** Every route of the running application, as the router knows it, with its access rule. */
function routesOf(testApp: TestApp): StaffRoute[] {
  const scanner = new MetadataScanner();
  const modules = testApp.app.get(ModulesContainer);
  const controllers = [...modules.values()].flatMap((module) =>
    [...module.controllers.values()].map((wrapper) => wrapper.instance),
  );
  return controllers.flatMap((instance) => {
    const type = instance.constructor;
    const prototype = Object.getPrototypeOf(instance) as object;
    const classRule = Reflect.getMetadata(ACCESS_RULE_KEY, type) as AccessRule | undefined;
    return scanner.getAllMethodNames(prototype).flatMap((name) => {
      const handler = (prototype as Record<string, object>)[name] as object;
      const own = Reflect.getMetadata(PATH_METADATA, handler) as unknown;
      if (own === undefined) return [];
      const method = RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod];
      const rule =
        (Reflect.getMetadata(ACCESS_RULE_KEY, handler) as AccessRule | undefined) ?? classRule;
      return pathsOf(Reflect.getMetadata(PATH_METADATA, type)).flatMap((prefix) =>
        pathsOf(own).map((sub) => {
          const path = `/${[prefix, sub]
            .map((part) => part.replace(/^\/+|\/+$/g, ''))
            .filter((part) => part !== '')
            .join('/')}`;
          return { key: `${method} ${path}`, method, path, where: `${type.name}.${name}`, rule };
        }),
      );
    });
  });
}

/** The roles a rule lets through, written out as the table writes them. */
function rolesOf(rule: AccessRule | undefined): StaffRole[] {
  if (rule?.kind !== 'staff') return [];
  // No role named: any member of staff. An administrator always passes.
  const allowed = rule.roles.length === 0 ? STAFF_ROLES : [...rule.roles, 'admin' as const];
  return STAFF_ROLES.filter((role) => allowed.includes(role));
}

/** A route's address with something in the place of each parameter. */
function addressOf(path: string): string {
  const address = path.replace(/:(\w+)/g, (_, name: string) =>
    name === 'pincode' ? '999999' : NO_ID,
  );
  // A report is only counted, so that walking the table makes no file and no audit entry.
  return address.startsWith('/admin/exports/') ? `${address}?check=1` : address;
}

describe('the staff role matrix', () => {
  let testApp: TestApp;
  let routes: StaffRoute[];
  const staffOf = {} as Record<StaffRole, TestBrowser>;
  const userOf = {} as Record<StaffRole, TestUser>;
  let admin: TestBrowser;

  beforeAll(async () => {
    testApp = await createTestApp();
    routes = routesOf(testApp);
    for (const role of STAFF_ROLES) {
      const made = await signedIn(testApp, { roles: [role], fullName: `Matrix ${role}` });
      staffOf[role] = made.browser;
      userOf[role] = made.user;
    }
    admin = staffOf.admin;
  });

  afterAll(async () => {
    await retireCheckoutFixtures(testApp);
    await retireTestWarehouses(testApp);
    await hideTestCategories(testApp);
    await testApp.close();
  });

  describe('the table and the router', () => {
    it('has every staff route of the application', () => {
      const staffRoutes = routes.filter(
        (route) => route.rule?.kind === 'staff' || route.path.startsWith('/admin'),
      );
      expect(staffRoutes.length).toBeGreaterThan(100);

      // A route that is missing here is named, so that whoever added it knows what to do.
      const missing = staffRoutes
        .filter((route) => !isStaffRouteKey(route.key))
        .map(
          (route) =>
            `${route.key} (${route.where}) is not in STAFF_ROUTE_ROLES of packages/contracts/src/staff-routes.ts: add it with its roles`,
        );
      expect(missing).toEqual([]);
    });

    it('has no route the application does not answer', () => {
      const known = new Set(routes.map((route) => route.key));

      expect(STAFF_ROUTES.map((route) => route.key).filter((key) => !known.has(key))).toEqual([]);
      expect(STAFF_ROUTES).toHaveLength(Object.keys(STAFF_ROUTE_ROLES).length);
    });

    it('keeps every staff route under /admin, and nothing else there', () => {
      expect(
        routes
          .filter((route) => route.rule?.kind === 'staff' && !route.path.startsWith('/admin/'))
          .map((route) => route.key),
      ).toEqual([]);
      expect(
        routes
          .filter((route) => route.path.startsWith('/admin') && route.rule?.kind !== 'staff')
          .map((route) => route.key),
      ).toEqual([]);
    });

    it('names the same roles as each route declares', () => {
      const differing = routes
        .filter((route) => isStaffRouteKey(route.key))
        .flatMap((route) => {
          const declared = rolesOf(route.rule);
          const tabled = STAFF_ROLES.filter((role) =>
            (
              STAFF_ROUTE_ROLES[route.key as keyof typeof STAFF_ROUTE_ROLES] as readonly string[]
            ).includes(role),
          );
          return declared.join(',') === tabled.join(',')
            ? []
            : [
                `${route.key}: the route says ${declared.join(', ')}; the table says ${tabled.join(', ')}`,
              ];
        });

      expect(differing).toEqual([]);
    });

    it('gives an administrator every route, and no route to nobody', () => {
      for (const route of STAFF_ROUTES) {
        expect(route.roles, route.key).toContain('admin');
        expect(new Set(route.roles).size, route.key).toBe(route.roles.length);
        for (const role of route.roles) expect(STAFF_ROLES, route.key).toContain(role);
        expect(route.roles, route.key).not.toContain('seller');
      }
    });
  });

  describe('direct requests, signed in as each role', () => {
    const send = (who: TestBrowser, route: { method: string; path: string }) =>
      who.request(route.method, addressOf(route.path), route.method === 'GET' ? {} : { body: {} });

    for (const role of STAFF_ROLES) {
      it(`${role} is let through where the table says so and refused everywhere else`, async () => {
        const wrong: string[] = [];
        let refused = 0;
        for (const route of STAFF_ROUTES) {
          const response = await send(staffOf[role], route);
          const allowed = route.roles.includes(role);
          if (allowed) {
            // Whatever the route then says about the made-up reference or the empty body,
            // it is not "you may not" and not a fault.
            if ([401, 403].includes(response.status) || response.status >= 500) {
              wrong.push(`${route.key} answered ${String(response.status)} to ${role}`);
            }
          } else {
            refused += 1;
            const body = (await response.json()) as { code?: string };
            if (response.status !== 403 || body.code !== 'FORBIDDEN') {
              wrong.push(`${route.key} answered ${String(response.status)} to ${role}, not 403`);
            }
          }
        }
        expect(wrong).toEqual([]);
        // An administrator is refused nowhere; every other role somewhere.
        if (role === 'admin') expect(refused).toBe(0);
        else expect(refused).toBeGreaterThan(20);
      }, 120_000);
    }

    it('refuses a customer and a visitor on every staff route', async () => {
      const { browser: customer } = await signedIn(testApp);
      const visitor = new TestBrowser(testApp.url);
      const wrong: string[] = [];

      for (const route of STAFF_ROUTES) {
        const asCustomer = await send(customer, route);
        if (asCustomer.status !== 403) {
          wrong.push(`${route.key} answered ${String(asCustomer.status)} to a customer`);
        }
        const asVisitor = await send(visitor, route);
        if (asVisitor.status !== 401) {
          wrong.push(`${route.key} answered ${String(asVisitor.status)} to a visitor`);
        }
      }
      expect(wrong).toEqual([]);
    }, 120_000);

    it('gives support staff reading, notes and the decision on a return, and no more', () => {
      // One line of the table, read by hand: the people who help with an order.
      expect(STAFF_ROUTE_ROLES['GET /admin/orders/:id']).toEqual([
        'staff_orders',
        'staff_support',
        'admin',
      ]);
      const forSupport = STAFF_ROUTES.filter((route) => route.roles.includes('staff_support'));
      // Everything support staff may change: no step of an order, no refund, no stock.
      expect(
        forSupport.filter((route) => route.method !== 'GET').map((route) => route.key),
      ).toEqual([
        'POST /admin/customers/:id/notes',
        'POST /admin/orders/:id/notes',
        'POST /admin/returns/:id/accept',
        'POST /admin/returns/:id/reject',
      ]);
      // And they take no report away: only the list of reports, which is empty for them.
      expect(
        forSupport
          .filter((route) => route.path.startsWith('/admin/exports'))
          .map((route) => route.key),
      ).toEqual(['GET /admin/exports']);
    });
  });

  describe('rules no role goes around', () => {
    let category: AdminCategory;
    let warehouse: AdminWarehouse;
    let area: DeliveryArea;
    let buyer: TestBrowser;

    const placed = async (packs = 1): Promise<Order> => {
      const item = await makeSellable(admin, category.id, warehouse.id, 20);
      await addToCart(buyer, item.sku, packs);
      return placeOrder(buyer);
    };
    const paid = async (packs = 1): Promise<Order> =>
      (await payFor(testApp, buyer, await placed(packs))).order;
    const statusOf = async (orderId: string): Promise<OrderStatus> =>
      (await testApp.prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status;

    beforeAll(async () => {
      category = await makeCategory(admin);
      warehouse = await makeWarehouse(admin);
      area = await makeArea(admin, 4_900);
      ({ browser: buyer } = await signedIn(testApp));
      await addAddress(buyer, area.pincode);
    });

    const STEPS = ['start-packing', 'ship', 'deliver', 'cancel'] as const;
    const BODY: Record<(typeof STEPS)[number], Record<string, unknown>> = {
      'start-packing': {},
      ship: { carrier: 'Test Carrier', trackingRef: 'TC-2002' },
      deliver: {},
      cancel: { reason: 'Cancelled by the role-matrix test' },
    };
    /** What each step of staff makes of an order, by where the order stands. */
    const PERMITTED: Record<OrderStatus, Partial<Record<(typeof STEPS)[number], OrderStatus>>> = {
      pending_payment: {},
      confirmed: { 'start-packing': 'processing', cancel: 'cancelled' },
      processing: { ship: 'shipped', cancel: 'cancelled' },
      shipped: { deliver: 'delivered' },
      delivered: {},
      cancelled: {},
      expired: {},
    };

    /**
     * An order of the test's own that stands at `status`. An order whose time to pay ran
     * out is not made here: it takes the payment window to pass, and `payments.int-spec.ts`
     * shows that it is closed like a cancelled one.
     */
    const orderAt = async (status: Exclude<OrderStatus, 'expired'>): Promise<Order> => {
      const orders = staffOf.staff_orders;
      if (status === 'pending_payment') return placed();
      const order = await paid();
      if (status === 'confirmed') return order;
      if (status === 'cancelled') {
        await ok(await buyer.post(`/me/orders/${order.id}/cancel`));
        return order;
      }
      await staffStep(orders, order.id, 'start-packing');
      if (status === 'processing') return order;
      await staffStep(orders, order.id, 'ship', BODY.ship);
      if (status === 'shipped') return order;
      await staffStep(orders, order.id, 'deliver');
      return order;
    };

    it('takes an order only the steps that follow from where it stands', async () => {
      expect(Object.keys(PERMITTED).sort()).toEqual([...ORDER_STATUSES].sort());
      const orders = staffOf.staff_orders;

      const made = ORDER_STATUSES.filter((one) => one !== 'expired');
      for (const status of made) {
        // Every step that does not follow is refused, by an administrator too, and the
        // order stays where it was.
        const standing = await orderAt(status);
        expect(await statusOf(standing.id)).toBe(status);
        for (const step of STEPS.filter((one) => PERMITTED[status][one] === undefined)) {
          for (const who of [orders, admin]) {
            await expectProblem(
              await who.post(`/admin/orders/${standing.id}/${step}`, BODY[step]),
              409,
              'CONFLICT',
            );
          }
          expect(await statusOf(standing.id), `${status}: ${step}`).toBe(status);
        }
        // Every step that follows is taken, each on an order of its own.
        for (const step of STEPS.filter((one) => PERMITTED[status][one] !== undefined)) {
          const fresh = await orderAt(status);
          const after = await staffStep(orders, fresh.id, step, BODY[step]);
          expect(after.status, `${status}: ${step}`).toBe(PERMITTED[status][step]);
          const history = await testApp.prisma.orderStatusHistory.findFirstOrThrow({
            where: { orderId: fresh.id },
            orderBy: { createdAt: 'desc' },
          });
          expect(history).toMatchObject({
            fromStatus: status,
            toStatus: PERMITTED[status][step],
            actorId: userOf.staff_orders.id,
          });
        }
        if (status === 'pending_payment')
          await ok(await buyer.post(`/me/orders/${standing.id}/cancel`));
      }
    }, 180_000);

    it('has no way for staff to say that an order was paid', async () => {
      // No staff route is about taking a payment: the one route under payments refunds.
      const aboutPaying = STAFF_ROUTES.filter((route) =>
        /pay|paid|captur|confirm|settle/i.test(route.path),
      ).map((route) => route.key);
      expect(aboutPaying).toEqual(['POST /admin/payments/:id/refund']);

      // And an order that waits for payment is moved by no step, whatever the body says.
      const order = await placed(2);
      const claims = { status: 'confirmed', paid: true, paymentStatus: 'captured', amountMinor: 1 };
      for (const step of STEPS) {
        await expectProblem(
          await admin.post(`/admin/orders/${order.id}/${step}`, { ...BODY[step], ...claims }),
          409,
          'CONFLICT',
        );
      }
      for (const method of ['PUT', 'PATCH'] as const) {
        expect(
          (await admin.request(method, `/admin/orders/${order.id}`, { body: claims })).status,
        ).toBe(404);
      }
      expect(await statusOf(order.id)).toBe('pending_payment');
      expect((await staffOrderOf(admin, order.id)).status).toBe('pending_payment');
      expect((await orderOf(buyer, order.id)).status).toBe('pending_payment');
      // Nothing was secured for it and no payment was recorded.
      expect(
        await testApp.prisma.paymentAttempt.count({
          where: { orderId: order.id, status: 'captured' },
        }),
      ).toBe(0);
      await ok(await buyer.post(`/me/orders/${order.id}/cancel`));
    });

    it('refunds what was received, once, and never an amount somebody names', async () => {
      // A payment that arrives for an order already cancelled waits for staff.
      const order = await placed(2);
      const total = order.totals.total.amountMinor;
      const ref = await startPayment(buyer, order.id);
      const attempt = await testApp.prisma.paymentAttempt.findFirstOrThrow({
        where: { orderId: order.id, providerRef: ref },
      });
      await ok(await buyer.post(`/me/orders/${order.id}/cancel`));
      await deliver(testApp, providerEvent('payment.captured', attempt.providerRef, total));
      const refund = (body: Record<string, unknown>) =>
        admin.post(`/admin/payments/${attempt.id}/refund`, body);

      // Without a reason, nothing.
      await expectProblem(await refund({ amountMinor: total * 10 }), 422, 'VALIDATION_FAILED');
      // An amount in the request is not read: what is refunded is what came in.
      await ok(
        await refund({ reason: 'Paid after the order was cancelled', amountMinor: total * 10 }),
      );
      const rows = await testApp.prisma.refund.findMany({ where: { orderId: order.id } });
      expect(rows.map((row) => Number(row.amountMinor))).toEqual([total]);
      const after = await testApp.prisma.paymentAttempt.findUniqueOrThrow({
        where: { id: attempt.id },
      });
      expect(Number(after.refundedMinor)).toBe(Number(after.capturedMinor));

      // A second refund of the same payment has nothing left to give back.
      await expectProblem(await refund({ reason: 'Once more' }), 409, 'CONFLICT');
      expect(await testApp.prisma.refund.count({ where: { orderId: order.id } })).toBe(1);
      // The database keeps the sum within what was received, whoever writes.
      await expect(
        testApp.prisma.paymentAttempt.update({
          where: { id: attempt.id },
          data: { refundedMinor: BigInt(total) + 1n },
        }),
      ).rejects.toThrow();
      // And the order stays closed: a refund reopens nothing.
      expect(await statusOf(order.id)).toBe('cancelled');
    });

    it('writes every refund staff cause into the audit log, by its reference', async () => {
      const orders = staffOf.staff_orders;
      // Cancelled by staff after payment.
      const first = await paid();
      await staffStep(orders, first.id, 'cancel', BODY.cancel);
      // Returned and received.
      const second = await paid(2);
      await deliverOrder(orders, second.id);
      const request = await buyer.post(`/me/orders/${second.id}/returns`, {
        lines: [{ lineNo: 1, quantity: 1 }],
        reason: 'damaged',
      });
      expect(request.status).toBe(201);
      const asked = returnSchema.parse(await request.json());
      await ok(await orders.post(`/admin/returns/${asked.id}/accept`, {}));
      await ok(await orders.post(`/admin/returns/${asked.id}/receive`, {}));
      // Sent, not delivered, given up.
      const third = await paid();
      await staffStep(orders, third.id, 'start-packing');
      await staffStep(orders, third.id, 'ship', BODY.ship);
      await ok(
        await orders.post(`/admin/orders/${third.id}/tracking`, {
          kind: 'exception',
          exceptionReason: 'delivery_failed',
        }),
      );
      await ok(
        await orders.post(`/admin/orders/${third.id}/tracking/resolve`, {
          resolution: 'cancel_and_refund',
          note: 'The carrier lost the parcel',
        }),
      );

      const refunds = await testApp.prisma.refund.findMany({
        where: { orderId: { in: [first.id, second.id, third.id] } },
      });
      expect(refunds).toHaveLength(3);
      const expected: Record<string, string> = {
        [first.id]: 'order.cancelled_by_staff',
        [second.id]: 'return.received',
        [third.id]: 'order.cancelled_undelivered',
      };
      for (const refund of refunds) {
        const entries = await testApp.prisma.auditEvent.findMany({
          where: { data: { path: ['refundId'], equals: refund.id } },
        });
        expect(entries.map((entry) => entry.action)).toEqual([expected[refund.orderId]]);
        expect(entries[0]?.actorId).toBe(userOf.staff_orders.id);
        // The amount that was asked of the provider, and references. Nothing about a
        // card or an account, and nobody's name.
        const data = entries[0]?.data as Record<string, unknown>;
        expect(data.refundMinor).toBe(Number(refund.amountMinor));
        expect(JSON.stringify(data)).not.toMatch(/card|upi|@|password|token/i);
      }
    }, 60_000);

    it('writes every stock adjustment into the audit log, with its reason', async () => {
      const { record } = await makeStocked(admin, category.id, warehouse.id, 50);
      const clerk = staffOf.staff_inventory;
      const REMOVES: readonly StockAdjustmentReason[] = ['damaged', 'lost', 'returned_to_supplier'];
      const adjustments = () =>
        testApp.prisma.auditEvent.findMany({
          where: { action: 'inventory.stock_adjusted', actorId: userOf.staff_inventory.id },
          orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
        });
      expect(await adjustments()).toHaveLength(0);

      let onHand = 50;
      for (const [index, reason] of STOCK_ADJUSTMENT_REASONS.entries()) {
        const kind = REMOVES.includes(reason) ? 'remove' : 'add';
        const quantity = index + 1;
        const after = await ok<AdminStockRecord>(
          await clerk.post(`/admin/inventory/${record.id}/adjust`, {
            kind,
            quantity,
            reason,
            note: `Adjustment ${String(index + 1)} of the audit test`,
          }),
        );
        onHand += kind === 'add' ? quantity : -quantity;
        expect(after.onHand).toBe(onHand);

        const entries = await adjustments();
        expect(entries, reason).toHaveLength(index + 1);
        expect(entries[index]?.data, reason).toMatchObject({ reason });
        expect(JSON.stringify(entries[index]?.data), reason).toContain(
          `Adjustment ${String(index + 1)} of the audit test`,
        );
      }
      // One movement for each, and they add up to what is on hand.
      const movements = await testApp.prisma.stockMovement.findMany({
        where: { inventoryId: record.id, actorId: userOf.staff_inventory.id },
      });
      expect(movements.map((movement) => movement.reason).sort()).toEqual(
        [...STOCK_ADJUSTMENT_REASONS].sort(),
      );

      // Without a reason or a note nothing is adjusted and nothing is written.
      for (const body of [
        { kind: 'add', quantity: 1, note: 'No reason given' },
        { kind: 'add', quantity: 1, reason: 'received' },
        { kind: 'add', quantity: 1, reason: 'sale', note: 'Not a reason of staff' },
      ]) {
        await expectProblem(
          await admin.post(`/admin/inventory/${record.id}/adjust`, body),
          422,
          'VALIDATION_FAILED',
        );
      }
      expect(
        (await testApp.prisma.inventory.findUniqueOrThrow({ where: { id: record.id } })).onHand,
      ).toBe(onHand);
      expect(await adjustments()).toHaveLength(STOCK_ADJUSTMENT_REASONS.length);
    });

    it('publishes no product that is not complete, for an administrator either', async () => {
      const draft = await makeDraft(admin, category.id);
      const stateOf = async () =>
        (await testApp.prisma.product.findUniqueOrThrow({ where: { id: draft.id } }))
          .publicationState;

      for (const who of [admin, staffOf.staff_catalogue]) {
        const response = await transition(who, draft.id, 'publish');
        expect([403, 409, 422]).toContain(response.status);
      }
      expect(await stateOf()).toBe('draft');
      // Sent for review as it is, it still cannot be published: the check runs then too.
      const submitted = await transition(admin, draft.id, 'submit');
      if (submitted.status === 200) {
        const response = await transition(admin, draft.id, 'publish');
        expect([409, 422]).toContain(response.status);
      } else {
        expect([409, 422]).toContain(submitted.status);
      }
      expect(await stateOf()).not.toBe('published');
      expect((await new TestBrowser(testApp.url).get(`/products/${draft.slug}`)).status).toBe(404);
    });

    it('makes nobody a seller', async () => {
      const { user } = await signedIn(testApp);

      const refused = await expectProblem(
        await admin.put(`/admin/users/${user.id}/roles`, {
          roles: ['seller'],
          reason: 'Trying to grant the reserved role',
        }),
        422,
        'VALIDATION_FAILED',
      );
      expect(refused.errors?.[0]?.path).toMatch(/^roles/);
      await expectProblem(
        await admin.put(`/admin/users/${user.id}/roles`, {
          roles: ['staff_orders', 'seller'],
          reason: 'Trying to slip it in beside another',
        }),
        422,
        'VALIDATION_FAILED',
      );
      expect(await testApp.prisma.userRole.count({ where: { userId: user.id } })).toBe(0);
      // The database refuses it too.
      await expect(
        testApp.prisma.$executeRaw`
          INSERT INTO user_roles (user_id, role) VALUES (${user.id}::uuid, 'seller')`,
      ).rejects.toThrow();
      // And no staff route is about sellers.
      expect(STAFF_ROUTES.filter((route) => /seller|settle|payout/i.test(route.path))).toEqual([]);
      expect(routes.filter((route) => /seller|settle|payout/i.test(route.path))).toEqual([]);
    });

    it('lets nobody change their own roles, an administrator included', async () => {
      const response = await admin.put(`/admin/users/${userOf.admin.id}/roles`, {
        roles: ['admin', 'staff_orders'],
        reason: 'Giving myself more',
      });

      expect([403, 409]).toContain(response.status);
      expect(
        (await testApp.prisma.userRole.findMany({ where: { userId: userOf.admin.id } })).map(
          (row) => row.role,
        ),
      ).toEqual(['admin']);
    });
  });
});
