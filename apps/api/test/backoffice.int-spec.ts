import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DASHBOARD_FIGURES,
  DASHBOARD_FIGURE_KEYS,
  STAFF_ROLES,
  adminCustomerPageSchema,
  adminCustomerSchema,
  adminOrderSchema,
  dashboardFigureRoles,
  dashboardSchema,
  returnSchema,
  supportNotePageSchema,
  supportNoteSchema,
  type AdminCategory,
  type AdminCustomer,
  type AdminCustomerPage,
  type AdminWarehouse,
  type Dashboard,
  type DashboardFigureKey,
  type Order,
  type StaffRole,
  type SupportNote,
} from '@app/contracts';
import {
  hideTestCategories,
  makeCategory,
  makeComplete,
  makeDraft,
  makePublished,
  ok,
  tag,
  transition,
} from './setup/catalogue.js';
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
import {
  acceptQuote,
  closeOpenQuotes,
  publishRevision,
  quoteOf,
  requestQuote,
} from './setup/quotes.js';
import { makeStocked, makeWarehouse, retireTestWarehouses } from './setup/stock.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

// The staff dashboard, customers and support notes.
//
// What these tests are about: every figure of the dashboard is the number of records the
// database holds at that moment and the number the list behind it shows, and a member of
// staff is sent only the figures their roles may follow; a customer page holds what the
// people who help a customer need and nothing else about the person; only an
// administrator suspends an account, with a reason, and that ends its sessions; and a
// support note is written once, read by staff only, and never reaches the customer.

const NO_ID = '0193a5b0-0000-7000-8000-000000000000';

/** The list of the API behind each figure, with the filter of the figure's link. */
const LIST_OF: Record<DashboardFigureKey, string> = {
  orders_to_pack: '/admin/orders?status=confirmed',
  orders_packing: '/admin/orders?status=processing',
  orders_sent: '/admin/orders?status=shipped',
  payments_to_review: '/admin/orders?attention=1',
  refunds_refused: '/admin/orders?refund=failed',
  returns_to_decide: '/admin/returns?state=requested',
  shipments_to_review: '/admin/shipments?state=exception',
  business_applications: '/admin/businesses?status=submitted',
  quotes_waiting: '/admin/quotes?status=submitted',
  quotes_changes_requested: '/admin/quotes?status=changes_requested',
  quotes_to_follow_up: '/admin/quotes?accepted=to_follow_up',
  stock_low: '/admin/inventory?state=low',
  stock_out: '/admin/inventory?state=out',
  sizes_untracked: '/admin/inventory/untracked',
  products_draft: '/admin/catalogue/products?state=draft',
  products_in_review: '/admin/catalogue/products?state=in_review',
};

/** Each figure counted again, in SQL of the test's own. */
const COUNT_OF: Record<DashboardFigureKey, string> = {
  orders_to_pack: `SELECT count(*)::int AS n FROM orders WHERE status = 'confirmed'`,
  orders_packing: `SELECT count(*)::int AS n FROM orders WHERE status = 'processing'`,
  orders_sent: `SELECT count(*)::int AS n FROM orders WHERE status = 'shipped'`,
  payments_to_review: `
    SELECT count(DISTINCT a.order_id)::int AS n
    FROM payment_attempts a JOIN orders o ON o.id = a.order_id
    WHERE a.status = 'captured' AND a.refunded_minor < a.captured_minor
      AND (a.review IS NOT NULL OR o.status = 'cancelled')`,
  refunds_refused: `
    SELECT count(DISTINCT r.order_id)::int AS n
    FROM refunds r
    WHERE r.status = 'failed'
      AND NOT EXISTS (
        SELECT 1 FROM refunds l
        WHERE l.attempt_id = r.attempt_id AND l.status <> 'failed' AND l.id > r.id
          AND l.return_id IS NOT DISTINCT FROM r.return_id)`,
  returns_to_decide: `SELECT count(*)::int AS n FROM returns WHERE state = 'requested'`,
  shipments_to_review: `SELECT count(*)::int AS n FROM shipments WHERE state = 'exception'`,
  business_applications: `SELECT count(*)::int AS n FROM businesses WHERE status = 'submitted'`,
  quotes_waiting: `SELECT count(*)::int AS n FROM quotes WHERE status = 'submitted'`,
  quotes_changes_requested: `SELECT count(*)::int AS n FROM quotes WHERE status = 'changes_requested'`,
  quotes_to_follow_up: `
    SELECT count(*)::int AS n FROM quotes
    WHERE status = 'accepted' AND outcome = 'assisted_review' AND review_handled_at IS NULL`,
  stock_low: `
    SELECT count(*)::int AS n FROM inventory
    WHERE on_hand - reserved > 0 AND low_stock_threshold > 0
      AND on_hand - reserved <= low_stock_threshold`,
  stock_out: `SELECT count(*)::int AS n FROM inventory WHERE on_hand - reserved <= 0`,
  sizes_untracked: `
    SELECT count(*)::int AS n
    FROM variants v JOIN products p ON p.id = v.product_id
    WHERE v.status = 'active' AND p.publication_state = 'published'
      AND EXISTS (SELECT 1 FROM offers o WHERE o.variant_id = v.id AND o.status = 'active')
      AND NOT EXISTS (
        SELECT 1 FROM offers o JOIN inventory i ON i.offer_id = o.id WHERE o.variant_id = v.id)`,
  products_draft: `SELECT count(*)::int AS n FROM products WHERE publication_state = 'draft'`,
  products_in_review: `SELECT count(*)::int AS n FROM products WHERE publication_state = 'in_review'`,
};

const QUOTE_FIGURES = [
  'quotes_waiting',
  'quotes_changes_requested',
  'quotes_to_follow_up',
] as const;

describe('the back office', () => {
  let testApp: TestApp;
  let admin: TestBrowser;
  let adminUser: TestUser;
  const staffOf = {} as Record<StaffRole, TestBrowser>;
  let category: AdminCategory;
  let warehouse: AdminWarehouse;
  let area: DeliveryArea;
  /** Accounts that asked for a quotation, to close what they left open. */
  const askers: string[] = [];

  interface Bought {
    browser: TestBrowser;
    user: TestUser;
    order: Order;
  }

  /** A buyer with an order of two packs that waits for payment. */
  const placed = async (fullName?: string): Promise<Bought> => {
    const made = await signedIn(testApp, fullName === undefined ? {} : { fullName });
    await addAddress(made.browser, area.pincode);
    const item = await makeSellable(admin, category.id, warehouse.id, 20);
    await addToCart(made.browser, item.sku, 2);
    return { ...made, order: await placeOrder(made.browser) };
  };
  /** The same, paid for. */
  const bought = async (fullName?: string): Promise<Bought> => {
    const made = await placed(fullName);
    return { ...made, order: (await payFor(testApp, made.browser, made.order)).order };
  };
  /** One more paid order for a buyer who has an address already. */
  const another = async (browser: TestBrowser): Promise<Order> => {
    const item = await makeSellable(admin, category.id, warehouse.id, 20);
    await addToCart(browser, item.sku, 1);
    return (await payFor(testApp, browser, await placeOrder(browser))).order;
  };

  const dashboardOf = async (who: TestBrowser): Promise<Dashboard> =>
    dashboardSchema.parse(await ok(await who.get('/admin/dashboard')));
  const figureOf = (dashboard: Dashboard, key: DashboardFigureKey) => {
    const figure = dashboard.figures.find((one) => one.key === key);
    if (figure === undefined) throw new Error(`The dashboard has no figure ${key}`);
    return figure;
  };
  const counted = async (key: DashboardFigureKey): Promise<number> => {
    const [row] = await testApp.prisma.$queryRawUnsafe<{ n: number }[]>(COUNT_OF[key]);
    return row?.n ?? -1;
  };
  const listed = async (key: DashboardFigureKey): Promise<number> => {
    const path = LIST_OF[key];
    const answer = await ok<{ total: number }>(
      await admin.get(`${path}${path.includes('?') ? '&' : '?'}pageSize=1`),
    );
    return answer.total;
  };

  beforeAll(async () => {
    testApp = await createTestApp();
    ({ browser: admin, user: adminUser } = await signedIn(testApp, {
      roles: ['admin'],
      fullName: 'Head Administrator',
    }));
    for (const role of STAFF_ROLES) {
      staffOf[role] =
        role === 'admin'
          ? admin
          : (await signedIn(testApp, { roles: [role], fullName: `Member ${role}` })).browser;
    }
    category = await makeCategory(admin);
    warehouse = await makeWarehouse(admin);
    area = await makeArea(admin, 4_900);
  });

  afterAll(async () => {
    await closeOpenQuotes(testApp, askers);
    await retireCheckoutFixtures(testApp);
    await retireTestWarehouses(testApp);
    await hideTestCategories(testApp);
    await testApp.close();
  });

  describe('the dashboard', () => {
    /** At least one record behind every figure. */
    beforeAll(async () => {
      const orders = staffOf.staff_orders;
      // To pack, being packed, sent.
      await bought();
      await staffStep(orders, (await bought()).order.id, 'start-packing');
      const sent = await bought();
      await staffStep(orders, sent.order.id, 'start-packing');
      await staffStep(orders, sent.order.id, 'ship', {
        carrier: 'Test Carrier',
        trackingRef: null,
      });

      // A payment of another amount: it waits for staff.
      const short = await placed();
      const ref = await startPayment(short.browser, short.order.id);
      await deliver(
        testApp,
        providerEvent('payment.captured', ref, short.order.totals.total.amountMinor - 100),
      );

      // A refund the provider refused.
      await refuseRefundOf(await cancelled());

      // A return that waits for a decision.
      const back = await bought();
      await deliverOrder(orders, back.order.id);
      const asked = await back.browser.post(`/me/orders/${back.order.id}/returns`, {
        lines: [{ lineNo: 1, quantity: 1 }],
        reason: 'damaged',
      });
      expect(asked.status, await asked.clone().text()).toBe(201);

      // A shipment under review.
      const lost = await bought();
      await staffStep(orders, lost.order.id, 'start-packing');
      await staffStep(orders, lost.order.id, 'ship', {
        carrier: 'Test Carrier',
        trackingRef: null,
      });
      await ok(
        await orders.post(`/admin/orders/${lost.order.id}/tracking`, {
          kind: 'exception',
          exceptionReason: 'delivery_failed',
        }),
      );

      // A business that applied.
      const { browser: applicant } = await signedIn(testApp);
      const applied = await applicant.post('/business-applications', {
        legalName: `Dashboard Traders ${tag()} LLP`,
        tradeName: 'Dashboard Traders',
        businessType: 'llp',
        contactPhone: '9876543210',
      });
      expect(applied.status).toBe(201);

      // Quotations: asked for, changes asked for, and accepted without an order.
      const sales = staffOf.staff_sales;
      const asker = await signedIn(testApp);
      askers.push(asker.user.id);
      const address = await addAddress(asker.browser, area.pincode);
      const wanted = await makeSellable(admin, category.id, warehouse.id, 20);
      await requestQuote(asker.browser, area.pincode, [{ sku: wanted.sku, quantity: 3 }]);
      const changing = await requestQuote(asker.browser, area.pincode, [
        { sku: wanted.sku, quantity: 3 },
      ]);
      await publishRevision(sales, changing.id, {
        delivery: null,
        items: [{ requestLineNo: 1, sku: wanted.sku, quantity: 3, unitPriceMinor: 8_000 }],
      });
      await ok(
        await asker.browser.post(`/me/quotes/${changing.id}/request-changes`, {
          revisionNo: 1,
          note: 'Can you do better for three packs?',
        }),
      );
      const arranged = await requestQuote(asker.browser, area.pincode, [
        { description: 'Stainless steel anchor bolts, M12, grade 316', quantity: 40 },
      ]);
      await publishRevision(sales, arranged.id, {
        delivery: null,
        items: [
          {
            requestLineNo: 1,
            description: 'Anchor bolt M12, grade 316',
            quantity: 40,
            unitPriceMinor: 15_050,
          },
        ],
      });
      await acceptQuote(asker.browser, await quoteOf(asker.browser, arranged.id), {
        shipToAddressId: address.id,
      });

      // Stock: low, out, and a size on sale that nobody counts.
      await makeStocked(admin, category.id, warehouse.id, 2, 5);
      await makeStocked(admin, category.id, warehouse.id, 0);
      await makePublished(admin, category.id);

      // Products: a draft, and one sent for review.
      await makeDraft(admin, category.id);
      const complete = await makeComplete(admin, category.id);
      await ok(await transition(admin, complete.id, 'submit'));
    });

    /** A buyer whose paid order they cancelled, which asked for a refund. */
    const cancelled = async (): Promise<Bought> => {
      const made = await bought();
      await ok(await made.browser.post(`/me/orders/${made.order.id}/cancel`));
      return made;
    };
    /** The provider refuses the newest refund of an order. */
    const refuseRefundOf = async ({ order }: Bought): Promise<void> => {
      const attempt = await testApp.prisma.paymentAttempt.findFirstOrThrow({
        where: { orderId: order.id, status: 'captured' },
      });
      const refund = await testApp.prisma.refund.findFirstOrThrow({
        where: { orderId: order.id, status: 'pending' },
        orderBy: { createdAt: 'desc' },
      });
      // The provider's reference for the refund, as the worker would have stored it.
      await testApp.prisma.refund.update({
        where: { id: refund.id },
        data: { providerRef: `refused_${refund.id}` },
      });
      await testApp.prisma.outboxEvent.updateMany({
        where: { type: 'payment.refund_requested', state: 'pending' },
        data: { nextAttemptAt: new Date(Date.now() + 3_600_000) },
      });
      await deliver(
        testApp,
        providerEvent('refund.failed', attempt.providerRef, Number(refund.amountMinor), {
          refundRef: `refused_${refund.id}`,
        }),
      );
      expect(
        (await testApp.prisma.refund.findUniqueOrThrow({ where: { id: refund.id } })).status,
      ).toBe('failed');
    };

    it('counts every figure from the database, as the list behind it does', async () => {
      const dashboard = await dashboardOf(admin);

      expect(dashboard.figures.map((figure) => figure.key)).toEqual([...DASHBOARD_FIGURE_KEYS]);
      for (const key of DASHBOARD_FIGURE_KEYS) {
        const figure = figureOf(dashboard, key);
        expect(figure.count, `${key} against the database`).toBe(await counted(key));
        expect(figure.count, `${key} against its list`).toBe(await listed(key));
        // The set-up made a record for each.
        expect(figure.count, `${key} has a record`).toBeGreaterThan(0);
        expect(figure).toMatchObject({
          label: DASHBOARD_FIGURES[key].label,
          counts: DASHBOARD_FIGURES[key].counts,
          href: DASHBOARD_FIGURES[key].href,
        });
      }
      expect(Date.now() - Date.parse(dashboard.generatedAt)).toBeLessThan(60_000);
    });

    it('is counted again each time it is asked', async () => {
      const before = await dashboardOf(admin);
      const more = await bought();

      const after = await dashboardOf(admin);
      expect(figureOf(after, 'orders_to_pack').count).toBe(
        figureOf(before, 'orders_to_pack').count + 1,
      );

      await staffStep(staffOf.staff_orders, more.order.id, 'start-packing');
      const later = await dashboardOf(admin);
      expect(figureOf(later, 'orders_to_pack').count).toBe(
        figureOf(before, 'orders_to_pack').count,
      );
      expect(figureOf(later, 'orders_packing').count).toBe(
        figureOf(before, 'orders_packing').count + 1,
      );
    });

    it('stops counting a refused refund once another refund makes it good', async () => {
      const made = await cancelled();
      const before = figureOf(await dashboardOf(admin), 'refunds_refused').count;
      await refuseRefundOf(made);

      expect(figureOf(await dashboardOf(admin), 'refunds_refused').count).toBe(before + 1);
      const list = await ok<{ items: { id: string }[] }>(
        await admin.get(`/admin/orders?refund=failed&q=${made.order.orderNumber}`),
      );
      expect(list.items.map((one) => one.id)).toEqual([made.order.id]);

      const attempt = await testApp.prisma.paymentAttempt.findFirstOrThrow({
        where: { orderId: made.order.id, status: 'captured' },
      });
      adminOrderSchema.parse(
        await ok(
          await staffOf.staff_orders.post(`/admin/payments/${attempt.id}/refund`, {
            reason: 'The first refund was refused',
          }),
        ),
      );
      expect(figureOf(await dashboardOf(admin), 'refunds_refused').count).toBe(before);
      expect(await counted('refunds_refused')).toBe(before);
      const after = await ok<{ total: number }>(
        await admin.get(`/admin/orders?refund=failed&q=${made.order.orderNumber}`),
      );
      expect(after.total).toBe(0);
    });

    it('sends each role the figures whose list it may open, and no others', async () => {
      const expected: Record<StaffRole, DashboardFigureKey[]> = {
        staff_catalogue: ['products_draft', 'products_in_review'],
        staff_inventory: ['stock_low', 'stock_out', 'sizes_untracked'],
        staff_orders: [
          'orders_to_pack',
          'orders_packing',
          'orders_sent',
          'payments_to_review',
          'refunds_refused',
          'returns_to_decide',
          'shipments_to_review',
          ...QUOTE_FIGURES,
        ],
        staff_sales: ['business_applications', ...QUOTE_FIGURES],
        staff_support: [
          'orders_to_pack',
          'orders_packing',
          'orders_sent',
          'payments_to_review',
          'refunds_refused',
          'returns_to_decide',
          'shipments_to_review',
          ...QUOTE_FIGURES,
        ],
        admin: [...DASHBOARD_FIGURE_KEYS],
      };
      for (const role of STAFF_ROLES) {
        const dashboard = await dashboardOf(staffOf[role]);
        expect(
          dashboard.figures.map((figure) => figure.key),
          role,
        ).toEqual(expected[role]);
        // The table of the contracts says the same.
        expect(expected[role]).toEqual(
          DASHBOARD_FIGURE_KEYS.filter((key) => dashboardFigureRoles(key).includes(role)),
        );
        // And the list behind each figure opens for the role.
        for (const figure of dashboard.figures) {
          expect(
            (await staffOf[role].get(LIST_OF[figure.key])).status,
            `${role} ${figure.key}`,
          ).toBe(200);
        }
      }
    });

    it('adds the figures of every role somebody holds', async () => {
      const { browser } = await signedIn(testApp, { roles: ['staff_sales', 'staff_catalogue'] });

      expect((await dashboardOf(browser)).figures.map((figure) => figure.key)).toEqual([
        'business_applications',
        ...QUOTE_FIGURES,
        'products_draft',
        'products_in_review',
      ]);
    });

    it('is for staff only', async () => {
      const { browser } = await signedIn(testApp);

      await expectProblem(await browser.get('/admin/dashboard'), 403, 'FORBIDDEN');
      await expectProblem(
        await new TestBrowser(testApp.url).get('/admin/dashboard'),
        401,
        'UNAUTHENTICATED',
      );
    });

    it('holds numbers of records and nothing else: no money, no trend', async () => {
      const response = await admin.get('/admin/dashboard');
      expect(response.headers.get('cache-control')).toBe('no-store');
      const body = (await response.json()) as { figures: Record<string, unknown>[] };

      expect(Object.keys(body).sort()).toEqual(['figures', 'generatedAt']);
      for (const figure of body.figures) {
        expect(Object.keys(figure).sort()).toEqual([
          'count',
          'counts',
          'href',
          'includesDemo',
          'key',
          'label',
        ]);
        expect(Number.isInteger(figure.count)).toBe(true);
      }
      expect(JSON.stringify(body)).not.toMatch(/amount|revenue|sales|INR|trend|yesterday|today/i);
    });

    it('says when a figure counts sample records', async () => {
      const draft = await makeDraft(admin, category.id);
      const demoDrafts = () =>
        testApp.prisma.product.count({ where: { publicationState: 'draft', isDemo: true } });
      expect(figureOf(await dashboardOf(admin), 'products_draft').includesDemo).toBe(
        (await demoDrafts()) > 0,
      );

      await testApp.prisma.product.update({ where: { id: draft.id }, data: { isDemo: true } });
      expect(figureOf(await dashboardOf(admin), 'products_draft').includesDemo).toBe(true);
      // Another figure is not touched by it.
      expect(figureOf(await dashboardOf(admin), 'products_in_review').includesDemo).toBe(
        (await testApp.prisma.product.count({
          where: { publicationState: 'in_review', isDemo: true },
        })) > 0,
      );

      await testApp.prisma.product.update({ where: { id: draft.id }, data: { isDemo: false } });
      expect(figureOf(await dashboardOf(admin), 'products_draft').includesDemo).toBe(
        (await demoDrafts()) > 0,
      );
    });

    it('marks a stock figure for a sample warehouse as the stock report does', async () => {
      const sample = await makeWarehouse(admin);
      await makeStocked(admin, category.id, sample.id, 0);
      const demoOut = async () => {
        const [row] = await testApp.prisma.$queryRaw<{ n: number }[]>`
          SELECT count(*)::int AS n
          FROM inventory i
          JOIN warehouses w ON w.id = i.warehouse_id
          JOIN offers o ON o.id = i.offer_id
          JOIN variants v ON v.id = o.variant_id
          JOIN products p ON p.id = v.product_id
          WHERE i.on_hand - i.reserved <= 0 AND (p.is_demo OR w.is_demo)`;
        return (row?.n ?? 0) > 0;
      };
      expect(figureOf(await dashboardOf(admin), 'stock_out').includesDemo).toBe(await demoOut());

      // A real product in a sample warehouse: the record is sample data all the same.
      await testApp.prisma.warehouse.update({ where: { id: sample.id }, data: { isDemo: true } });
      expect(await demoOut()).toBe(true);
      expect(figureOf(await dashboardOf(admin), 'stock_out').includesDemo).toBe(true);
      await testApp.prisma.warehouse.update({ where: { id: sample.id }, data: { isDemo: false } });
    });

    it('marks an order figure when an order holds a sample line', async () => {
      const made = await bought();
      const demoToPack = async () =>
        (await testApp.prisma.order.count({
          where: {
            status: 'confirmed',
            OR: [{ deliveryIsDemo: true }, { items: { some: { isDemo: true } } }],
          },
        })) > 0;
      expect(figureOf(await dashboardOf(admin), 'orders_to_pack').includesDemo).toBe(
        await demoToPack(),
      );
      // An order keeps what it was placed with, so the mark is told of a business instead:
      // an application of a demo account marks its figure.
      expect(made.order.status).toBe('confirmed');
      expect(figureOf(await dashboardOf(admin), 'business_applications').includesDemo).toBe(
        (await testApp.prisma.business.count({
          where: {
            status: 'submitted',
            memberships: {
              some: { status: 'active', user: { email: { endsWith: '@shop.example' } } },
            },
          },
        })) > 0,
      );
    });
  });

  describe('customers', () => {
    const customersOf = async (who: TestBrowser, query: string): Promise<AdminCustomerPage> =>
      adminCustomerPageSchema.parse(await ok(await who.get(`/admin/customers?${query}`)));
    const customerOf = async (who: TestBrowser, id: string): Promise<AdminCustomer> =>
      adminCustomerSchema.parse(await ok(await who.get(`/admin/customers/${id}`)));

    it('finds an account by part of its name or email address, in any case', async () => {
      const mark = tag();
      const { user } = await signedIn(testApp, {
        fullName: `Kavya ${mark} Menon`,
        prefix: `kv${mark.toLowerCase()}`,
      });
      await signedIn(testApp, { fullName: `Kiran ${mark} Rao` });

      const byName = await customersOf(staffOf.staff_support, `q=${mark.toLowerCase()}`);
      expect(byName.total).toBe(2);
      // The newest account first.
      expect(byName.items.map((one) => one.fullName)).toEqual([
        `Kiran ${mark} Rao`,
        `Kavya ${mark} Menon`,
      ]);

      const byEmail = await customersOf(staffOf.staff_sales, `q=KV${mark}`);
      expect(byEmail.items.map((one) => one.id)).toEqual([user.id]);
      expect(byEmail.items[0]).toEqual({
        id: user.id,
        fullName: `Kavya ${mark} Menon`,
        email: user.email,
        emailVerified: true,
        status: 'active',
        createdAt: expect.any(String) as string,
        staff: false,
        business: null,
      });

      expect((await customersOf(staffOf.staff_orders, `q=nobody-${mark}-anywhere`)).total).toBe(0);
    });

    it('finds the buyer of an order by its whole number, for those who may read orders', async () => {
      const { user, order } = await bought();

      for (const role of ['staff_support', 'staff_orders', 'admin'] as const) {
        const found = await customersOf(staffOf[role], `q=${order.orderNumber.toLowerCase()}`);
        expect(
          found.items.map((one) => one.id),
          role,
        ).toEqual([user.id]);
      }
      // Part of a number finds nobody, and sales staff are not led from an order to a person.
      expect(
        (await customersOf(staffOf.staff_support, `q=${order.orderNumber.slice(0, -2)}`)).total,
      ).toBe(0);
      expect((await customersOf(staffOf.staff_sales, `q=${order.orderNumber}`)).total).toBe(0);
    });

    it('pages, filters by status and refuses a search that is too short', async () => {
      const mark = tag();
      for (const name of ['One', 'Two', 'Three']) {
        await signedIn(testApp, { fullName: `${name} ${mark}` });
      }

      const first = await customersOf(staffOf.staff_support, `q=${mark}&pageSize=2`);
      expect(first).toMatchObject({ page: 1, pageSize: 2, total: 3 });
      expect(first.items.map((one) => one.fullName)).toEqual([`Three ${mark}`, `Two ${mark}`]);
      const second = await customersOf(staffOf.staff_support, `q=${mark}&pageSize=2&page=2`);
      expect(second.items.map((one) => one.fullName)).toEqual([`One ${mark}`]);

      expect((await customersOf(staffOf.staff_support, `q=${mark}&status=suspended`)).total).toBe(
        0,
      );
      expect((await customersOf(staffOf.staff_support, `q=${mark}&status=active`)).total).toBe(3);
      // Without a search the list is every account, newest first.
      const all = await customersOf(staffOf.staff_support, 'pageSize=1');
      expect(all.total).toBe(await testApp.prisma.user.count());

      for (const query of ['q=a', 'q=', 'status=closed', 'page=0', 'pageSize=101']) {
        await expectProblem(
          await staffOf.staff_support.get(`/admin/customers?${query}`),
          422,
          'VALIDATION_FAILED',
        );
      }
    });

    it('is for support, order and sales staff', async () => {
      const { browser, user } = await signedIn(testApp);

      for (const role of ['staff_catalogue', 'staff_inventory'] as const) {
        await expectProblem(await staffOf[role].get('/admin/customers?q=test'), 403, 'FORBIDDEN');
        await expectProblem(
          await staffOf[role].get(`/admin/customers/${user.id}`),
          403,
          'FORBIDDEN',
        );
      }
      await expectProblem(await browser.get('/admin/customers?q=test'), 403, 'FORBIDDEN');
      await expectProblem(await browser.get(`/admin/customers/${user.id}`), 403, 'FORBIDDEN');
      await expectProblem(
        await new TestBrowser(testApp.url).get(`/admin/customers/${user.id}`),
        401,
        'UNAUTHENTICATED',
      );
      for (const role of ['staff_support', 'staff_orders', 'staff_sales', 'admin'] as const) {
        expect((await staffOf[role].get(`/admin/customers/${user.id}`)).status, role).toBe(200);
      }
    });

    it('shows one account with what leads to its orders and returns, and nothing else about the person', async () => {
      const { browser, user, order } = await bought(`Meera ${tag()} Pillai`);
      await testApp.prisma.user.update({
        where: { id: user.id },
        data: { phone: '+919812345678' },
      });
      await deliverOrder(staffOf.staff_orders, order.id);
      const asked = returnSchema.parse(
        await (
          await browser.post(`/me/orders/${order.id}/returns`, {
            lines: [{ lineNo: 1, quantity: 1 }],
            reason: 'damaged',
          })
        ).json(),
      );
      const second = await another(browser);

      const response = await staffOf.staff_support.get(`/admin/customers/${user.id}`);
      expect(response.headers.get('cache-control')).toBe('no-store');
      const raw = (await response.json()) as Record<string, unknown>;
      // Exactly these, and no more.
      expect(Object.keys(raw).sort()).toEqual([
        'actions',
        'business',
        'createdAt',
        'email',
        'emailVerified',
        'fullName',
        'id',
        'noteCount',
        'orders',
        'quotes',
        'returns',
        'staff',
        'status',
      ]);
      const customer = adminCustomerSchema.parse(raw);
      expect(customer).toMatchObject({
        id: user.id,
        email: user.email,
        emailVerified: true,
        status: 'active',
        staff: false,
        business: null,
        noteCount: 0,
        actions: { suspend: false, reinstate: false },
      });
      expect(customer.orders).toEqual({
        total: 2,
        // The newest first.
        items: [
          {
            id: second.id,
            orderNumber: second.orderNumber,
            status: 'confirmed',
            placedAt: second.placedAt,
            total: second.totals.total,
            demo: false,
          },
          {
            id: order.id,
            orderNumber: order.orderNumber,
            status: 'delivered',
            placedAt: order.placedAt,
            total: order.totals.total,
            demo: false,
          },
        ],
      });
      expect(customer.returns).toEqual({
        total: 1,
        items: [
          {
            id: asked.id,
            orderId: order.id,
            orderNumber: order.orderNumber,
            state: 'requested',
            createdAt: asked.createdAt,
            demo: false,
          },
        ],
      });

      // Nothing of the address book, the phone number or the way the account signs in.
      const text = JSON.stringify(raw);
      for (const secret of [
        '9812345678',
        '9876543210',
        '12 Test Road',
        'argon2',
        'password',
        'mfa',
        'session',
      ]) {
        expect(text.toLowerCase(), secret).not.toContain(secret.toLowerCase());
      }

      // The lists the page links to hold the same records.
      const orders = await ok<{ total: number; items: { id: string }[] }>(
        await staffOf.staff_support.get(`/admin/orders?buyerId=${user.id}`),
      );
      expect(orders.items.map((one) => one.id)).toEqual([second.id, order.id]);
      const returns = await ok<{ total: number; items: { id: string }[] }>(
        await staffOf.staff_support.get(`/admin/returns?buyerId=${user.id}`),
      );
      expect(returns.items.map((one) => one.id)).toEqual([asked.id]);
      const byNumber = await ok<{ items: { id: string }[] }>(
        await staffOf.staff_support.get(`/admin/returns?q=${order.orderNumber.toLowerCase()}`),
      );
      expect(byNumber.items.map((one) => one.id)).toEqual([asked.id]);
    });

    it('carries the ten newest orders and says how many there are', async () => {
      const { browser, user, order } = await bought();
      let newest = order;
      for (let more = 0; more < 11; more += 1) newest = await another(browser);

      const customer = await customerOf(staffOf.staff_orders, user.id);
      expect(customer.orders?.total).toBe(12);
      expect(customer.orders?.items).toHaveLength(10);
      expect(customer.orders?.items[0]?.id).toBe(newest.id);
      expect(customer.orders?.items.map((one) => one.id)).not.toContain(order.id);
      // The list behind the page's link has them all.
      const all = await ok<{ total: number }>(
        await staffOf.staff_orders.get(`/admin/orders?buyerId=${user.id}&pageSize=1`),
      );
      expect(all.total).toBe(12);
    }, 60_000);

    it('keeps orders and returns from a role that may not read them', async () => {
      const { user } = await bought();

      const forSales = await customerOf(staffOf.staff_sales, user.id);
      expect(forSales.orders).toBeNull();
      expect(forSales.returns).toBeNull();
      expect(forSales.email).toBe(user.email);
      // Quotations are theirs to read.
      expect(forSales.quotes).toEqual({ total: 0, items: [] });
      // And the lists themselves stay shut.
      await expectProblem(
        await staffOf.staff_sales.get(`/admin/orders?buyerId=${user.id}`),
        403,
        'FORBIDDEN',
      );
    });

    it('leads to the quotations the account asked for', async () => {
      const { browser, user } = await signedIn(testApp);
      askers.push(user.id);
      const wanted = await makeSellable(admin, category.id, warehouse.id, 20);
      const first = await requestQuote(browser, area.pincode, [{ sku: wanted.sku, quantity: 2 }]);
      const second = await requestQuote(browser, area.pincode, [
        { description: 'Brass hinges to a drawing', quantity: 10 },
      ]);
      await publishRevision(staffOf.staff_sales, second.id, {
        delivery: null,
        items: [
          {
            requestLineNo: 1,
            description: 'Brass hinge to drawing',
            quantity: 10,
            unitPriceMinor: 25_000,
          },
        ],
      });
      const stored = await testApp.prisma.quote.findMany({
        where: { requesterId: user.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });

      for (const role of ['staff_support', 'staff_orders', 'staff_sales', 'admin'] as const) {
        const customer = await customerOf(staffOf[role], user.id);
        expect(customer.quotes, role).toEqual({
          total: 2,
          items: stored.map((quote) => ({
            id: quote.id,
            quoteNumber: quote.quoteNumber,
            status: quote.status,
            createdAt: quote.createdAt.toISOString(),
            demo: false,
          })),
        });
      }
      expect(stored.map((quote) => [quote.id, quote.status])).toEqual([
        [second.id, 'quoted'],
        [first.id, 'submitted'],
      ]);
      // A reference and a state: no price, no line and no note of the quotation.
      const raw = JSON.stringify((await customerOf(admin, user.id)).quotes);
      expect(raw).not.toMatch(/amount|Brass|total":\s*\{/);
    });

    it('names the business an account belongs to', async () => {
      const { browser, user } = await signedIn(testApp);
      const name = `Customer Page Traders ${tag()} LLP`;
      const applied = await browser.post('/business-applications', {
        legalName: name,
        businessType: 'llp',
        contactPhone: '9876543210',
      });
      expect(applied.status).toBe(201);
      const business = (await applied.json()) as { id: string };

      const customer = await customerOf(staffOf.staff_sales, user.id);
      expect(customer.business).toEqual({
        id: business.id,
        name,
        status: 'submitted',
        role: 'owner',
      });
      const listed = await customersOf(staffOf.staff_sales, `q=${user.email}`);
      expect(listed.items[0]?.business).toEqual(customer.business);
    });

    it('says when an account is also a member of staff', async () => {
      const page = await customersOf(admin, `q=${adminUser.email}`);
      expect(page.items).toMatchObject([{ id: adminUser.id, staff: true }]);
      const customer = await customerOf(admin, adminUser.id);
      expect(customer.staff).toBe(true);
      expect(customer.actions).toEqual({ suspend: false, reinstate: false });
    });

    it('answers "not found" for an account that does not exist', async () => {
      await expectProblem(await admin.get(`/admin/customers/${NO_ID}`), 404, 'NOT_FOUND');
      await expectProblem(await admin.get('/admin/customers/not-an-id'), 422, 'VALIDATION_FAILED');
    });
  });

  describe('suspending an account', () => {
    const suspend = (who: TestBrowser, id: string, body: Record<string, unknown> = {}) =>
      who.post(`/admin/customers/${id}/suspend`, {
        reason: 'Chargebacks on three orders',
        ...body,
      });
    const reinstate = (who: TestBrowser, id: string) =>
      who.post(`/admin/customers/${id}/reinstate`, { reason: 'Settled with the customer' });

    it('is for administrators, with a reason', async () => {
      const { user } = await signedIn(testApp);

      for (const role of STAFF_ROLES.filter((one) => one !== 'admin')) {
        await expectProblem(await suspend(staffOf[role], user.id), 403, 'FORBIDDEN');
        await expectProblem(await reinstate(staffOf[role], user.id), 403, 'FORBIDDEN');
      }
      for (const reason of [undefined, '', 'no', 'x'.repeat(501)]) {
        await expectProblem(
          await admin.post(`/admin/customers/${user.id}/suspend`, { reason }),
          422,
          'VALIDATION_FAILED',
        );
      }
      expect((await testApp.prisma.user.findUniqueOrThrow({ where: { id: user.id } })).status).toBe(
        'active',
      );
      expect(
        await testApp.prisma.auditEvent.count({
          where: { action: 'account.suspended', targetId: user.id },
        }),
      ).toBe(0);

      // An administrator is offered it; nobody else is.
      const forAdmin = adminCustomerSchema.parse(
        await ok(await admin.get(`/admin/customers/${user.id}`)),
      );
      expect(forAdmin.actions).toEqual({ suspend: true, reinstate: false });
      const forSupport = adminCustomerSchema.parse(
        await ok(await staffOf.staff_support.get(`/admin/customers/${user.id}`)),
      );
      expect(forSupport.actions).toEqual({ suspend: false, reinstate: false });
    });

    it('ends the account’s sessions, refuses its sign-in and writes an audit entry', async () => {
      const { browser, user } = await signedIn(testApp);
      const elsewhere = new TestBrowser(testApp.url);
      await elsewhere.signIn(user.email, user.password);
      expect((await browser.get('/me/orders')).status).toBe(200);

      const suspended = adminCustomerSchema.parse(await ok(await suspend(admin, user.id)));
      expect(suspended.status).toBe('suspended');
      expect(suspended.actions).toEqual({ suspend: false, reinstate: true });

      // Both browsers are signed out, and neither gets back in.
      expect((await browser.get('/me/orders')).status).toBe(401);
      expect((await elsewhere.get('/me/orders')).status).toBe(401);
      await expectProblem(
        await new TestBrowser(testApp.url).post('/auth/session', {
          email: user.email,
          password: user.password,
        }),
        403,
        'ACCOUNT_SUSPENDED',
      );
      const sessions = await testApp.prisma.session.findMany({ where: { userId: user.id } });
      expect(sessions).toHaveLength(2);
      expect(sessions.every((one) => one.revokedReason === 'suspended')).toBe(true);

      const [entry] = await testApp.prisma.auditEvent.findMany({
        where: { action: 'account.suspended', targetId: user.id },
      });
      expect(entry).toMatchObject({ actorId: adminUser.id, targetType: 'user' });
      // The reason and a count. Nothing that names the person.
      expect(entry?.data).toEqual({ reason: 'Chargebacks on three orders', sessionsEnded: 2 });
      expect(JSON.stringify(entry?.data)).not.toContain(user.email);

      // The list can be narrowed to suspended accounts.
      const listed = adminCustomerPageSchema.parse(
        await ok(
          await staffOf.staff_support.get(`/admin/customers?status=suspended&q=${user.email}`),
        ),
      );
      expect(listed.items).toMatchObject([{ id: user.id, status: 'suspended' }]);

      // Once.
      await expectProblem(await suspend(admin, user.id), 409, 'CONFLICT');
      expect(
        await testApp.prisma.auditEvent.count({
          where: { action: 'account.suspended', targetId: user.id },
        }),
      ).toBe(1);
    });

    it('is lifted by reinstating, after which the account signs in again', async () => {
      const { user } = await signedIn(testApp);
      await expectProblem(await reinstate(admin, user.id), 409, 'CONFLICT');
      await ok(await suspend(admin, user.id));

      const back = adminCustomerSchema.parse(await ok(await reinstate(admin, user.id)));
      expect(back.status).toBe('active');
      expect(back.actions).toEqual({ suspend: true, reinstate: false });
      const browser = new TestBrowser(testApp.url);
      await browser.signIn(user.email, user.password);
      expect((await browser.get('/me/orders')).status).toBe(200);

      const [entry] = await testApp.prisma.auditEvent.findMany({
        where: { action: 'account.reinstated', targetId: user.id },
      });
      expect(entry?.data).toEqual({ reason: 'Settled with the customer', sessionsEnded: 0 });
      await expectProblem(await reinstate(admin, user.id), 409, 'CONFLICT');
    });

    it('is not for one’s own account, a member of staff or nobody', async () => {
      const own = await expectProblem(await suspend(admin, adminUser.id), 409, 'CONFLICT');
      expect(own.detail).toContain('your own account');

      const { user: clerk } = await signedIn(testApp, { roles: ['staff_orders'] });
      const staffed = await expectProblem(await suspend(admin, clerk.id), 409, 'CONFLICT');
      expect(staffed.detail).toContain('staff role');
      expect(
        (await testApp.prisma.user.findUniqueOrThrow({ where: { id: clerk.id } })).status,
      ).toBe('active');

      await expectProblem(await suspend(admin, NO_ID), 404, 'NOT_FOUND');
      // The admin is still signed in.
      expect((await admin.get('/admin/dashboard')).status).toBe(200);
    });
  });

  describe('support notes', () => {
    const write = (who: TestBrowser, path: string, body: unknown) =>
      who.post(`${path}/notes`, { body });
    const written = async (who: TestBrowser, path: string, body: string): Promise<SupportNote> =>
      supportNoteSchema.parse(await ok(await write(who, path, body)));
    const notesOf = async (who: TestBrowser, path: string, query = '') =>
      supportNotePageSchema.parse(await ok(await who.get(`${path}/notes${query}`)));

    it('are written about a customer and read newest first, with who wrote them', async () => {
      const { user } = await signedIn(testApp);
      const path = `/admin/customers/${user.id}`;

      const first = await written(
        staffOf.staff_support,
        path,
        '  Asked for a call back on Monday.  ',
      );
      expect(first).toEqual({
        id: expect.any(String) as string,
        body: 'Asked for a call back on Monday.',
        createdAt: expect.any(String) as string,
        author: { id: expect.any(String) as string, fullName: 'Member staff_support' },
      });
      await written(staffOf.staff_orders, path, 'Called back.\nWants the order split in two.');
      await written(staffOf.staff_sales, path, 'Offered a business account.');

      const page = await notesOf(staffOf.staff_support, path);
      expect(page).toMatchObject({ page: 1, pageSize: 20, total: 3 });
      expect(page.items.map((note) => [note.author.fullName, note.body])).toEqual([
        ['Member staff_sales', 'Offered a business account.'],
        ['Member staff_orders', 'Called back.\nWants the order split in two.'],
        ['Member staff_support', 'Asked for a call back on Monday.'],
      ]);
      expect(
        (await notesOf(admin, path, '?pageSize=2&page=2')).items.map((note) => note.id),
      ).toEqual([first.id]);
      const customer = adminCustomerSchema.parse(await ok(await staffOf.staff_support.get(path)));
      expect(customer.noteCount).toBe(3);
    });

    it('are written about an order by those who may read orders', async () => {
      const { order } = await bought();
      const path = `/admin/orders/${order.id}`;

      const note = await written(staffOf.staff_support, path, 'The buyer rang about the delivery.');
      expect(note.author.fullName).toBe('Member staff_support');
      await written(staffOf.staff_orders, path, 'Packed with extra padding as asked.');

      const page = await notesOf(staffOf.staff_orders, path);
      expect(page.items.map((one) => one.body)).toEqual([
        'Packed with extra padding as asked.',
        'The buyer rang about the delivery.',
      ]);
      expect((await staffOrderOf(staffOf.staff_orders, order.id)).noteCount).toBe(2);

      // Sales staff may not read orders, so not their notes either.
      await expectProblem(
        await write(staffOf.staff_sales, path, 'A note from sales'),
        403,
        'FORBIDDEN',
      );
      await expectProblem(await staffOf.staff_sales.get(`${path}/notes`), 403, 'FORBIDDEN');
    });

    it('are for staff who help customers, and for nobody else', async () => {
      const { browser, user, order } = await bought();
      const about = [`/admin/customers/${user.id}`, `/admin/orders/${order.id}`];

      for (const path of about) {
        for (const role of ['staff_catalogue', 'staff_inventory'] as const) {
          await expectProblem(await write(staffOf[role], path, 'Not my desk'), 403, 'FORBIDDEN');
          await expectProblem(await staffOf[role].get(`${path}/notes`), 403, 'FORBIDDEN');
        }
        // The customer themselves, and a visitor.
        await expectProblem(await write(browser, path, 'About myself'), 403, 'FORBIDDEN');
        await expectProblem(await browser.get(`${path}/notes`), 403, 'FORBIDDEN');
        await expectProblem(
          await new TestBrowser(testApp.url).get(`${path}/notes`),
          401,
          'UNAUTHENTICATED',
        );
      }
      expect(await testApp.prisma.supportNote.count({ where: { customerId: user.id } })).toBe(0);
      expect(await testApp.prisma.supportNote.count({ where: { orderId: order.id } })).toBe(0);
    });

    it('take a text of a sensible length about something that exists', async () => {
      const { user } = await signedIn(testApp);
      const path = `/admin/customers/${user.id}`;

      for (const body of [undefined, '', '  ', 'ab', 'x'.repeat(2001), 12]) {
        const refused = await expectProblem(
          await write(staffOf.staff_support, path, body),
          422,
          'VALIDATION_FAILED',
        );
        expect(refused.errors?.map((error) => error.path)).toEqual(['body']);
      }
      await written(staffOf.staff_support, path, 'x'.repeat(2000));

      await expectProblem(
        await write(staffOf.staff_support, `/admin/customers/${NO_ID}`, 'About nobody'),
        404,
        'NOT_FOUND',
      );
      await expectProblem(
        await write(staffOf.staff_support, `/admin/orders/${NO_ID}`, 'About nothing'),
        404,
        'NOT_FOUND',
      );
      await expectProblem(
        await staffOf.staff_support.get(`/admin/orders/${NO_ID}/notes`),
        404,
        'NOT_FOUND',
      );
    });

    it('cannot be changed or removed: there is no route for it, and the database refuses', async () => {
      const { user } = await signedIn(testApp);
      const path = `/admin/customers/${user.id}`;
      const note = await written(staffOf.staff_support, path, 'Written once.');

      for (const method of ['PUT', 'PATCH', 'DELETE'] as const) {
        expect(
          (await admin.request(method, `${path}/notes/${note.id}`, { body: { body: 'Changed' } }))
            .status,
        ).toBe(404);
        expect(
          (await admin.request(method, `${path}/notes`, { body: { body: 'Changed' } })).status,
        ).toBe(404);
      }
      await expect(
        testApp.prisma.supportNote.update({ where: { id: note.id }, data: { body: 'Changed' } }),
      ).rejects.toThrow(/append-only/);
      await expect(testApp.prisma.supportNote.delete({ where: { id: note.id } })).rejects.toThrow(
        /append-only/,
      );
      await expect(testApp.prisma.$executeRawUnsafe('TRUNCATE support_notes')).rejects.toThrow(
        /append-only/,
      );
      expect((await notesOf(admin, path)).items).toMatchObject([
        { id: note.id, body: 'Written once.' },
      ]);
    });

    it('are about one customer or one order, never both and never neither', async () => {
      const { user, order } = await bought();
      const note = (data: Record<string, unknown>) =>
        testApp.prisma.supportNote.create({
          data: { authorId: adminUser.id, body: 'Straight into the table', ...data },
        });

      await expect(note({})).rejects.toThrow();
      await expect(note({ customerId: user.id, orderId: order.id })).rejects.toThrow();
      await expect(note({ customerId: user.id, body: '   ' })).rejects.toThrow();
      await note({ customerId: user.id });
      await note({ orderId: order.id });
    });

    it('never reach the customer', async () => {
      const { browser, user, order } = await bought();
      const secret = `Internal-${tag()}-only`;
      await written(
        staffOf.staff_support,
        `/admin/customers/${user.id}`,
        `${secret} about the person`,
      );
      await written(
        staffOf.staff_support,
        `/admin/orders/${order.id}`,
        `${secret} about the order`,
      );
      await testApp.deliverOutbox();

      // Everything the customer can read about themselves and the order.
      for (const path of [
        '/auth/session',
        '/me/orders',
        `/me/orders/${order.id}`,
        `/me/orders/${order.id}/summary`,
        '/me/returns',
        '/me/addresses',
        '/cart',
      ]) {
        const response = await browser.get(path);
        expect(response.status, path).toBe(200);
        expect(await response.text(), path).not.toContain(secret);
      }
      expect(JSON.stringify(await orderOf(browser, order.id))).not.toContain('noteCount');
      // And nothing was sent to them about it.
      expect(testApp.mailbox.filter((mail) => mail.text.includes(secret))).toEqual([]);
      // Nor is a note an audit entry: the row is its own record.
      expect(
        await testApp.prisma.auditEvent.count({
          where: { targetId: { in: [user.id, order.id] }, action: { startsWith: 'support' } },
        }),
      ).toBe(0);
    });
  });
});
