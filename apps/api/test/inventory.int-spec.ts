import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  adminStockDetailSchema,
  adminStockPageSchema,
  auditPageSchema,
  productDetailSchema,
  stockReconciliationSchema,
  stockStateOf,
  untrackedPageSchema,
  type AdminCategory,
  type AdminStockDetail,
  type AdminStockRecord,
  type AdminWarehouse,
} from '@app/contracts';
import { DEMO_PRODUCTS } from '../src/modules/catalogue/demo-catalogue.js';
import {
  DEMO_LOW_STOCK_SKUS,
  DEMO_OUT_OF_STOCK_SKUS,
  DEMO_UNTRACKED_SKUS,
  DEMO_WAREHOUSE,
  StockService,
  StockSweeper,
} from '../src/modules/inventory/index.js';
import { AppException } from '../src/platform/errors/app-exception.js';
import {
  hideTestCategories,
  makeCategory,
  makeComplete,
  makePublished,
  ok,
  seedCatalogue,
  tag,
} from './setup/catalogue.js';
import { TestBrowser, expectProblem, signedIn } from './setup/client.js';
import { makeStocked, makeWarehouse, reference, retireTestWarehouses } from './setup/stock.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

// Stock: the tests of the Phase 6 gate.
//
// "Simultaneous requests cannot oversell", "expired and cancelled reservations release
// once" and "movements reconcile" are tested against the real database with requests that
// really run at the same time: `Promise.all` over the service, each call in a transaction
// of its own on a connection of its own.

/** How each of a set of simultaneous calls ended. */
async function outcomes<T>(calls: readonly Promise<T>[]): Promise<{
  fulfilled: T[];
  refused: AppException[];
  failed: unknown[];
}> {
  const settled = await Promise.allSettled(calls);
  const fulfilled: T[] = [];
  const refused: AppException[] = [];
  const failed: unknown[] = [];
  for (const result of settled) {
    if (result.status === 'fulfilled') fulfilled.push(result.value);
    else if (result.reason instanceof AppException) refused.push(result.reason);
    else failed.push(result.reason);
  }
  return { fulfilled, refused, failed };
}

describe('stock', () => {
  let testApp: TestApp;
  let stock: StockService;
  let admin: TestBrowser;
  let staff: TestBrowser;
  let staffId: string;
  let category: AdminCategory;
  let warehouse: AdminWarehouse;

  const figures = (inventoryId: string): Promise<{ onHand: number; reserved: number }> =>
    testApp.prisma.inventory.findUniqueOrThrow({
      where: { id: inventoryId },
      select: { onHand: true, reserved: true },
    });
  const movementsOf = (inventoryId: string) =>
    testApp.prisma.stockMovement.findMany({
      where: { inventoryId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  /** The differences reconciliation finds among the given records. */
  const differencesAmong = async (ids: readonly string[]) =>
    (await stock.reconcile()).differences.filter((row) => ids.includes(row.inventoryId));
  const stocked = (quantity: number, lowStockThreshold = 0) =>
    makeStocked(admin, category.id, warehouse.id, quantity, lowStockThreshold);
  const detail = async (id: string): Promise<AdminStockDetail> =>
    adminStockDetailSchema.parse(await ok(await staff.get(`/admin/inventory/${id}`)));
  const closeWarehouse = async (target: AdminWarehouse): Promise<void> => {
    await ok(
      await staff.patch(`/admin/warehouses/${target.id}`, {
        name: target.name,
        pincode: target.pincode,
        status: 'inactive',
      }),
    );
  };

  beforeAll(async () => {
    testApp = await createTestApp();
    stock = testApp.app.get(StockService);
    ({ browser: admin } = await signedIn(testApp, { roles: ['admin'] }));
    const inventoryStaff = await signedIn(testApp, { roles: ['staff_inventory'] });
    staff = inventoryStaff.browser;
    staffId = inventoryStaff.user.id;
    category = await makeCategory(admin);
    warehouse = await makeWarehouse(staff);
  });

  afterAll(async () => {
    await hideTestCategories(testApp);
    await retireTestWarehouses(testApp);
    await testApp.close();
  });

  describe('holding stock at the same moment', () => {
    it('never holds more than there is: thirty requests for ten packs, ten succeed', async () => {
      const { sku, record } = await stocked(10);

      const result = await outcomes(
        Array.from({ length: 30 }, () =>
          stock.reserve({ reference: reference(), lines: [{ sku, quantity: 1 }] }),
        ),
      );

      expect(result.failed).toEqual([]);
      expect(result.fulfilled).toHaveLength(10);
      expect(result.refused).toHaveLength(20);
      expect(new Set(result.refused.map((error) => error.code))).toEqual(
        new Set(['INSUFFICIENT_STOCK']),
      );
      expect(await figures(record.id)).toEqual({ onHand: 10, reserved: 10 });
      expect(
        await testApp.prisma.stockReservation.aggregate({
          where: { inventoryId: record.id, status: 'active' },
          _sum: { quantity: true },
          _count: true,
        }),
      ).toEqual({ _sum: { quantity: 10 }, _count: 10 });
      expect(await differencesAmong([record.id])).toEqual([]);
    });

    it('holds whole requests only: twelve requests for three of seven packs, two succeed', async () => {
      const { sku, record } = await stocked(7);

      const result = await outcomes(
        Array.from({ length: 12 }, () =>
          stock.reserve({ reference: reference(), lines: [{ sku, quantity: 3 }] }),
        ),
      );

      expect(result.failed).toEqual([]);
      expect(result.fulfilled).toHaveLength(2);
      expect(await figures(record.id)).toEqual({ onHand: 7, reserved: 6 });
      // The one pack left can still be had.
      await stock.reserve({ reference: reference(), lines: [{ sku, quantity: 1 }] });
      expect(await figures(record.id)).toEqual({ onHand: 7, reserved: 7 });
    });

    it('holds every line of an order or none, whatever order the lines come in, without deadlock', async () => {
      const first = await stocked(5);
      const second = await stocked(5);
      const lines = [
        { sku: first.sku, quantity: 1 },
        { sku: second.sku, quantity: 1 },
      ];

      const result = await outcomes(
        Array.from({ length: 20 }, (_unused, index) =>
          stock.reserve({
            reference: reference(),
            lines: index % 2 === 0 ? lines : [...lines].reverse(),
          }),
        ),
      );

      // A deadlock would show as a failure that is not a refusal.
      expect(result.failed).toEqual([]);
      expect(result.fulfilled).toHaveLength(5);
      expect(result.refused).toHaveLength(15);
      expect(await figures(first.record.id)).toEqual({ onHand: 5, reserved: 5 });
      expect(await figures(second.record.id)).toEqual({ onHand: 5, reserved: 5 });
      expect(await differencesAmong([first.record.id, second.record.id])).toEqual([]);
    });

    it('holds nothing of an order when one line cannot be had, and names that line only', async () => {
      const plenty = await stocked(5);
      const none = await stocked(0);

      const attempt = stock.reserve({
        reference: reference(),
        lines: [
          { sku: plenty.sku, quantity: 2 },
          { sku: none.sku, quantity: 1 },
        ],
      });

      await expect(attempt).rejects.toMatchObject({
        code: 'INSUFFICIENT_STOCK',
        errors: [{ path: none.sku, code: 'INSUFFICIENT' }],
      });
      expect(await figures(plenty.record.id)).toEqual({ onHand: 5, reserved: 0 });
      expect(await movementsOf(plenty.record.id)).toHaveLength(1);
    });

    it('never says how many there are when it refuses', async () => {
      const { sku } = await stocked(3);
      const error = await stock
        .reserve({ reference: reference(), lines: [{ sku, quantity: 4 }] })
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(AppException);
      const said = (error as AppException).errors?.map((entry) => `${entry.code} ${entry.message}`);
      expect(said?.join(' ')).not.toMatch(/\d/);
    });

    it('adds lines for the same size together before it checks', async () => {
      const { sku, record } = await stocked(5);
      const twice = [
        { sku, quantity: 3 },
        { sku, quantity: 3 },
      ];

      await expect(stock.reserve({ reference: reference(), lines: twice })).rejects.toMatchObject({
        code: 'INSUFFICIENT_STOCK',
      });
      expect(await figures(record.id)).toEqual({ onHand: 5, reserved: 0 });
    });
  });

  describe('asking twice', () => {
    it('holds once however often the same reference asks, one after another or at once', async () => {
      const { sku, record } = await stocked(10);
      const request = { reference: reference('checkout'), lines: [{ sku, quantity: 4 }] };

      const first = await stock.reserve(request);
      const second = await stock.reserve(request);
      const together = await outcomes(Array.from({ length: 8 }, () => stock.reserve(request)));

      expect(first.created).toBe(true);
      expect(second.created).toBe(false);
      expect(second.held).toEqual(first.held);
      expect(second.expiresAt).toEqual(first.expiresAt);
      expect(together.failed).toEqual([]);
      expect(together.refused).toEqual([]);
      expect(together.fulfilled.every((result) => !result.created)).toBe(true);
      expect(await figures(record.id)).toEqual({ onHand: 10, reserved: 4 });
    });

    it('holds once when the same reference asks for the first time from eight places at once', async () => {
      const { sku, record } = await stocked(10);
      const request = { reference: reference('checkout'), lines: [{ sku, quantity: 4 }] };

      const result = await outcomes(Array.from({ length: 8 }, () => stock.reserve(request)));

      expect(result.failed).toEqual([]);
      expect(result.refused).toEqual([]);
      expect(result.fulfilled.filter((answer) => answer.created)).toHaveLength(1);
      expect(await figures(record.id)).toEqual({ onHand: 10, reserved: 4 });
      expect(await differencesAmong([record.id])).toEqual([]);
    });

    it('refuses a reference that comes back asking for something else', async () => {
      const { sku, record } = await stocked(10);
      const held = reference();
      await stock.reserve({ reference: held, lines: [{ sku, quantity: 2 }] });

      await expect(
        stock.reserve({ reference: held, lines: [{ sku, quantity: 3 }] }),
      ).rejects.toMatchObject({ code: 'CONFLICT' });
      expect(await figures(record.id)).toEqual({ onHand: 10, reserved: 2 });
    });

    it('refuses a reference whose hold has been given back', async () => {
      const { sku, record } = await stocked(10);
      const held = reference();
      const request = { reference: held, lines: [{ sku, quantity: 2 }] };
      await stock.reserve(request);
      await stock.release(held);

      await expect(stock.reserve(request)).rejects.toMatchObject({ code: 'CONFLICT' });
      expect(await figures(record.id)).toEqual({ onHand: 10, reserved: 0 });
    });
  });

  describe('giving stock back', () => {
    it('releases once, however many times and from however many places it is asked', async () => {
      const { sku, record } = await stocked(10);
      const held = reference('order');
      await stock.reserve({ reference: held, lines: [{ sku, quantity: 4 }] });

      const result = await outcomes(Array.from({ length: 10 }, () => stock.release(held)));
      const again = await stock.release(held);

      expect(result.failed).toEqual([]);
      expect(result.fulfilled.flat()).toHaveLength(1);
      expect(again).toEqual([]);
      expect(await figures(record.id)).toEqual({ onHand: 10, reserved: 0 });
      const reasons = (await movementsOf(record.id)).map((movement) => movement.reason);
      expect(reasons).toEqual(['opening', 'reservation_made', 'reservation_released']);
      expect(await differencesAmong([record.id])).toEqual([]);
    });

    it('gives back a hold that has run out of time, once, with several sweeps at work', async () => {
      const { sku, record } = await stocked(10);
      const held = reference('checkout');
      const { held: lines } = await stock.reserve({
        reference: held,
        lines: [{ sku, quantity: 3 }],
      });
      await testApp.prisma.stockReservation.updateMany({
        where: { id: { in: lines.map((line) => line.reservationId) } },
        data: { expiresAt: new Date(Date.now() - 1_000) },
      });
      const sweeper = testApp.app.get(StockSweeper);

      await Promise.all([
        ...Array.from({ length: 6 }, () => stock.expireDue()),
        sweeper.runOnce(),
        sweeper.runOnce(),
      ]);
      await stock.expireDue();

      expect(await figures(record.id)).toEqual({ onHand: 10, reserved: 0 });
      expect(
        await testApp.prisma.stockReservation.findMany({
          where: { inventoryId: record.id },
          select: { status: true, quantity: true },
        }),
      ).toEqual([{ status: 'expired', quantity: 3 }]);
      const reasons = (await movementsOf(record.id)).map((movement) => movement.reason);
      expect(reasons).toEqual(['opening', 'reservation_made', 'reservation_expired']);
      // Nothing is left to release or to sell.
      expect(await stock.release(held)).toEqual([]);
      expect(await stock.commit(held)).toEqual([]);
      expect(await figures(record.id)).toEqual({ onHand: 10, reserved: 0 });
    });

    it('gives back the holds of other records when one record cannot give its own back', async () => {
      const wrong = await stocked(10);
      const sound = await stocked(10);
      await stock.reserve({ reference: reference(), lines: [{ sku: wrong.sku, quantity: 3 }] });
      await stock.reserve({ reference: reference(), lines: [{ sku: sound.sku, quantity: 4 }] });
      await testApp.prisma.stockReservation.updateMany({
        where: { inventoryId: { in: [wrong.record.id, sound.record.id] } },
        data: { expiresAt: new Date(Date.now() - 1_000) },
      });
      const statusOf = async (inventoryId: string) =>
        (
          await testApp.prisma.stockReservation.findMany({
            where: { inventoryId },
            select: { status: true },
          })
        ).map((hold) => hold.status);
      // Changed around the service: the record says nothing is held, and a hold says three.
      await testApp.prisma.inventory.update({
        where: { id: wrong.record.id },
        data: { reserved: 0 },
      });
      try {
        await expect(stock.expireDue()).resolves.toBeGreaterThanOrEqual(1);
        // A sweep, and a second one: neither is stopped by the record that is wrong.
        await testApp.app.get(StockSweeper).runOnce();

        expect(await figures(sound.record.id)).toEqual({ onHand: 10, reserved: 0 });
        expect(await statusOf(sound.record.id)).toEqual(['expired']);
        expect(await differencesAmong([sound.record.id])).toEqual([]);
        // The record that is wrong is left exactly as it was, for a person to put right.
        expect(await figures(wrong.record.id)).toEqual({ onHand: 10, reserved: 0 });
        expect(await statusOf(wrong.record.id)).toEqual(['active']);
        expect(await movementsOf(wrong.record.id)).toHaveLength(2);
        expect(await differencesAmong([wrong.record.id])).toHaveLength(1);
      } finally {
        await testApp.prisma.inventory.update({
          where: { id: wrong.record.id },
          data: { reserved: 3 },
        });
      }

      // Put right, its hold is given back at the next sweep like any other.
      await stock.expireDue();
      expect(await figures(wrong.record.id)).toEqual({ onHand: 10, reserved: 0 });
      expect(await statusOf(wrong.record.id)).toEqual(['expired']);
      expect(await differencesAmong([wrong.record.id])).toEqual([]);
    });

    it('leaves a hold alone whose time is not up', async () => {
      const { sku, record } = await stocked(10);
      await stock.reserve({
        reference: reference(),
        lines: [{ sku, quantity: 3 }],
        ttlSeconds: 600,
      });

      await stock.expireDue();

      expect(await figures(record.id)).toEqual({ onHand: 10, reserved: 3 });
    });

    it('closes each hold once when a release and the sweep reach it together', async () => {
      const { sku, record } = await stocked(40);
      const holds = Array.from({ length: 12 }, () => reference('order'));
      for (const held of holds) {
        await stock.reserve({ reference: held, lines: [{ sku, quantity: 2 }] });
      }
      await testApp.prisma.stockReservation.updateMany({
        where: { inventoryId: record.id },
        data: { expiresAt: new Date(Date.now() - 1_000) },
      });

      const result = await outcomes<unknown>([
        ...holds.map((held) => stock.release(held)),
        ...Array.from({ length: 4 }, () => stock.expireDue()),
      ]);
      await stock.expireDue();

      expect(result.failed).toEqual([]);
      expect(result.refused).toEqual([]);
      expect(await figures(record.id)).toEqual({ onHand: 40, reserved: 0 });
      const closing = (await movementsOf(record.id)).filter((movement) =>
        ['reservation_released', 'reservation_expired'].includes(movement.reason),
      );
      expect(closing).toHaveLength(12);
      expect(closing.reduce((sum, movement) => sum + movement.deltaReserved, 0)).toBe(-24);
      expect(
        await testApp.prisma.stockReservation.count({
          where: { inventoryId: record.id, status: 'active' },
        }),
      ).toBe(0);
      expect(await differencesAmong([record.id])).toEqual([]);
    });

    it('sells what is held: the packs leave the warehouse, once', async () => {
      const { sku, record } = await stocked(10);
      const held = reference('order');
      await stock.reserve({ reference: held, lines: [{ sku, quantity: 3 }] });

      const result = await outcomes(Array.from({ length: 6 }, () => stock.commit(held)));

      expect(result.failed).toEqual([]);
      expect(result.fulfilled.flat()).toHaveLength(1);
      expect(await figures(record.id)).toEqual({ onHand: 7, reserved: 0 });
      const [, , sale] = await movementsOf(record.id);
      expect(sale).toMatchObject({
        reason: 'sale',
        deltaOnHand: -3,
        deltaReserved: -3,
        referenceType: held.type,
        referenceId: held.id,
      });
      expect(await stock.release(held)).toEqual([]);
      expect(await differencesAmong([record.id])).toEqual([]);
    });

    it('keeps a hold for an order that was paid for: it no longer runs out, and nothing else changes', async () => {
      const { sku, record } = await stocked(10);
      const held = reference('order');
      await stock.reserve({ reference: held, lines: [{ sku, quantity: 4 }], ttlSeconds: 60 });

      const kept = await outcomes(Array.from({ length: 5 }, () => stock.secure(held)));

      expect(kept.failed).toEqual([]);
      // Keeping a hold that is already kept keeps it again: each call finds the one hold.
      expect(kept.fulfilled).toEqual([1, 1, 1, 1, 1]);
      const hold = await testApp.prisma.stockReservation.findFirstOrThrow({
        where: { referenceId: held.id },
      });
      expect(hold).toMatchObject({ status: 'active', expiresAt: null, closedAt: null });
      expect(await figures(record.id)).toEqual({ onHand: 10, reserved: 4 });
      // The figures did not change, so the history has no new line.
      expect((await movementsOf(record.id)).map((movement) => movement.reason)).toEqual([
        'opening',
        'reservation_made',
      ]);

      // No sweep takes it, however late.
      await stock.expireDue(new Date(Date.now() + 365 * 86_400_000));
      expect(await figures(record.id)).toEqual({ onHand: 10, reserved: 4 });
      const view = await detail(record.id);
      expect(view.reservations).toMatchObject([{ quantity: 4, status: 'active', expiresAt: null }]);
      expect(await differencesAmong([record.id])).toEqual([]);

      // It is still sold or given back once, like any hold.
      expect(await stock.commit(held)).toHaveLength(1);
      expect(await figures(record.id)).toEqual({ onHand: 6, reserved: 0 });
      expect(await stock.secure(held)).toBe(0);
    });

    it('keeps every hold of a reference or none, and none once one has run out', async () => {
      const first = await stocked(10);
      const second = await stocked(10);
      const held = reference('order');
      await stock.reserve({
        reference: held,
        lines: [
          { sku: first.sku, quantity: 2 },
          { sku: second.sku, quantity: 3 },
        ],
        ttlSeconds: 60,
      });
      // One of the two holds is given back around the service's own paths: by the sweep,
      // which saw only that one as due.
      await testApp.prisma.stockReservation.updateMany({
        where: { referenceId: held.id, inventoryId: second.record.id },
        data: { expiresAt: new Date(Date.now() - 1_000) },
      });
      expect(await stock.expireDue()).toBeGreaterThanOrEqual(1);

      expect(await stock.secure(held)).toBe(0);

      const holds = await testApp.prisma.stockReservation.findMany({
        where: { referenceId: held.id },
        orderBy: { quantity: 'asc' },
        select: { status: true, expiresAt: true },
      });
      expect(holds[0]?.status).toBe('active');
      // The hold that is left was not kept: it still has its time limit.
      expect(holds[0]?.expiresAt).not.toBeNull();
      expect(holds[1]?.status).toBe('expired');
      expect(await stock.secure(reference('order'))).toBe(0);
    });

    it('either keeps a hold or lets the sweep have it when the two meet, never both', async () => {
      for (let round = 0; round < 5; round += 1) {
        const { sku, record } = await stocked(10);
        const held = reference('order');
        await stock.reserve({ reference: held, lines: [{ sku, quantity: 2 }], ttlSeconds: 60 });
        const due = new Date(Date.now() + 120_000);

        const [kept] = await Promise.all([stock.secure(held), stock.expireDue(due)]);

        const hold = await testApp.prisma.stockReservation.findFirstOrThrow({
          where: { referenceId: held.id },
        });
        if (kept === 1) {
          expect(hold).toMatchObject({ status: 'active', expiresAt: null });
          expect(await figures(record.id)).toEqual({ onHand: 10, reserved: 2 });
        } else {
          expect(hold.status).toBe('expired');
          expect(await figures(record.id)).toEqual({ onHand: 10, reserved: 0 });
        }
        expect(await differencesAmong([record.id])).toEqual([]);
      }
    });

    it('holds nothing when the transaction it was asked in fails afterwards', async () => {
      const { sku, record } = await stocked(10);
      const held = reference('order');

      await expect(
        testApp.prisma.$transaction(async (transaction) => {
          await stock.reserve({ reference: held, lines: [{ sku, quantity: 5 }] }, transaction);
          throw new Error('The order could not be saved');
        }),
      ).rejects.toThrow('The order could not be saved');

      expect(await figures(record.id)).toEqual({ onHand: 10, reserved: 0 });
      expect(await movementsOf(record.id)).toHaveLength(1);
      expect(await testApp.prisma.stockReservation.count({ where: { referenceId: held.id } })).toBe(
        0,
      );
    });
  });

  describe('what can be held', () => {
    it('refuses a size the store keeps no stock of, and says so', async () => {
      const product = await makePublished(admin, category.id);
      const sku = product.variants[0]?.sku ?? '';

      await expect(
        stock.reserve({ reference: reference(), lines: [{ sku, quantity: 1 }] }),
      ).rejects.toMatchObject({
        code: 'INSUFFICIENT_STOCK',
        errors: [{ path: sku, code: 'NOT_TRACKED' }],
      });
    });

    it('does not sell from a warehouse that is not in use', async () => {
      const closed = await makeWarehouse(staff);
      const { sku, record } = await makeStocked(admin, category.id, closed.id, 10);
      await closeWarehouse(closed);

      await expect(
        stock.reserve({ reference: reference(), lines: [{ sku, quantity: 1 }] }),
      ).rejects.toMatchObject({ errors: [{ path: sku, code: 'INSUFFICIENT' }] });
      expect(await figures(record.id)).toEqual({ onHand: 10, reserved: 0 });
    });

    it('draws on another warehouse when the first has too few', async () => {
      const other = await makeWarehouse(staff);
      const { sku, record } = await stocked(1);
      const second = await ok<AdminStockRecord>(
        await staff.post('/admin/inventory', { sku, warehouseId: other.id, openingQuantity: 5 }),
      );

      const { held } = await stock.reserve({
        reference: reference(),
        lines: [{ sku, quantity: 3 }],
      });

      expect(held).toHaveLength(1);
      expect(held[0]?.inventoryId).toBe(second.id);
      expect(await figures(record.id)).toEqual({ onHand: 1, reserved: 0 });
      expect(await figures(second.id)).toEqual({ onHand: 5, reserved: 3 });
    });
  });

  describe('rules the database keeps by itself', () => {
    it('refuses a record with more held than there is, or with a negative number', async () => {
      const { record } = await stocked(5);
      const write = (data: { onHand?: number; reserved?: number; lowStockThreshold?: number }) =>
        testApp.prisma.inventory.update({ where: { id: record.id }, data });

      await expect(write({ reserved: 6 })).rejects.toThrow(/inventory_non_negative_check/);
      await expect(write({ reserved: -1 })).rejects.toThrow(/inventory_non_negative_check/);
      await expect(write({ onHand: -1 })).rejects.toThrow(/inventory_non_negative_check/);
      await expect(write({ lowStockThreshold: -1 })).rejects.toThrow(
        /inventory_low_stock_threshold_check/,
      );
      expect(await figures(record.id)).toEqual({ onHand: 5, reserved: 0 });
    });

    it('lets nobody change or remove a line of the history', async () => {
      const { record } = await stocked(5);
      const [opening] = await movementsOf(record.id);
      const id = opening?.id ?? '';

      await expect(
        testApp.prisma.stockMovement.update({ where: { id }, data: { deltaOnHand: 500 } }),
      ).rejects.toThrow(/append-only/);
      await expect(testApp.prisma.stockMovement.delete({ where: { id } })).rejects.toThrow(
        /append-only/,
      );
      await expect(testApp.prisma.$executeRaw`TRUNCATE stock_movements`).rejects.toThrow(
        /append-only/,
      );
      expect(await movementsOf(record.id)).toHaveLength(1);
    });

    it('refuses a hold of nothing, a closed hold without its closing time, and a movement that moves nothing', async () => {
      const { record } = await stocked(5);
      const hold = {
        inventoryId: record.id,
        referenceType: 'test',
        referenceId: tag(),
        expiresAt: new Date(),
      };

      await expect(
        testApp.prisma.stockReservation.create({ data: { ...hold, quantity: 0 } }),
      ).rejects.toThrow(/stock_reservations_qty_check/);
      await expect(
        testApp.prisma.stockReservation.create({
          data: { ...hold, quantity: 1, status: 'released' },
        }),
      ).rejects.toThrow(/stock_reservations_closed_check/);
      await expect(
        testApp.prisma.stockMovement.create({
          data: { inventoryId: record.id, deltaOnHand: 0, deltaReserved: 0, reason: 'other' },
        }),
      ).rejects.toThrow(/stock_movements_moves_check/);
    });
  });

  describe('reconciliation', () => {
    it('finds nothing wrong with a record that was only changed through the service', async () => {
      const { sku, record } = await stocked(20);
      const sold = reference('order');
      const dropped = reference('order');
      await stock.reserve({ reference: sold, lines: [{ sku, quantity: 6 }] });
      await stock.reserve({ reference: dropped, lines: [{ sku, quantity: 5 }] });
      await stock.reserve({ reference: reference(), lines: [{ sku, quantity: 2 }] });
      await stock.commit(sold);
      await stock.release(dropped);
      await ok(
        await staff.post(`/admin/inventory/${record.id}/adjust`, {
          kind: 'add',
          quantity: 10,
          reason: 'received',
          note: 'Delivery from a supplier',
        }),
      );

      expect(await figures(record.id)).toEqual({ onHand: 24, reserved: 2 });
      expect(await differencesAmong([record.id])).toEqual([]);
      const view = await detail(record.id);
      expect(view.historyTotals).toEqual({ onHand: 24, reserved: 2 });
      expect(view.reconciled).toBe(true);
    });

    it('finds a record that was changed around the service, and says by how much', async () => {
      const { sku, record } = await stocked(8);
      await testApp.prisma.inventory.update({ where: { id: record.id }, data: { onHand: 11 } });
      try {
        const report = stockReconciliationSchema.parse(
          await ok(await staff.get('/admin/inventory/reconciliation')),
        );
        expect(report.differences.filter((row) => row.inventoryId === record.id)).toEqual([
          {
            inventoryId: record.id,
            sku,
            onHand: 11,
            historyOnHand: 8,
            reserved: 0,
            historyReserved: 0,
            heldByReservations: 0,
          },
        ]);
        expect((await detail(record.id)).reconciled).toBe(false);
      } finally {
        await testApp.prisma.inventory.update({ where: { id: record.id }, data: { onHand: 8 } });
      }
      expect(await differencesAmong([record.id])).toEqual([]);
    });

    it('finds a hold that the reserved number does not account for', async () => {
      const { sku, record } = await stocked(8);
      await stock.reserve({ reference: reference(), lines: [{ sku, quantity: 3 }] });
      // The hold is marked closed without its stock being given back.
      await testApp.prisma.stockReservation.updateMany({
        where: { inventoryId: record.id },
        data: { status: 'released', closedAt: new Date() },
      });
      try {
        const [difference] = await differencesAmong([record.id]);
        expect(difference).toMatchObject({
          reserved: 3,
          historyReserved: 3,
          heldByReservations: 0,
        });
      } finally {
        // Put right, so that this record does not show as a difference to anything else.
        await testApp.prisma.stockReservation.updateMany({
          where: { inventoryId: record.id },
          data: { status: 'active', closedAt: null },
        });
      }
      expect(await differencesAmong([record.id])).toEqual([]);
    });

    it('the sweep checks when it is time to, and not again before its interval has passed', async () => {
      const sweeper = new StockSweeper(stock, testApp.config);

      const first = await sweeper.runOnce();
      const second = await sweeper.runOnce();

      expect(first.differences).not.toBeNull();
      expect(second.differences).toBeNull();
    });
  });

  describe('what staff do', () => {
    it('starts a stock record with its opening quantity as the first line of history', async () => {
      const { sku, record } = await stocked(12, 5);

      expect(record).toMatchObject({
        warehouse: { id: warehouse.id, code: warehouse.code },
        item: { sku, publicationState: 'published', demo: false },
        onHand: 12,
        reserved: 0,
        available: 12,
        lowStockThreshold: 5,
        state: 'in_stock',
      });
      const view = await detail(record.id);
      expect(view.movements.items).toHaveLength(1);
      expect(view.movements.items[0]).toMatchObject({
        deltaOnHand: 12,
        deltaReserved: 0,
        reason: 'opening',
      });
      expect(view.reconciled).toBe(true);
    });

    it('refuses a second record for the same size in the same warehouse, an unknown code and a warehouse not in use', async () => {
      const { sku } = await stocked(1);
      const closed = await makeWarehouse(staff);
      await closeWarehouse(closed);

      const twice = await expectProblem(
        await staff.post('/admin/inventory', { sku, warehouseId: warehouse.id }),
        422,
        'VALIDATION_FAILED',
      );
      expect(twice.errors).toMatchObject([{ path: 'sku', code: 'ALREADY_TRACKED' }]);
      const unknown = await expectProblem(
        await staff.post('/admin/inventory', { sku: `X${tag()}`, warehouseId: warehouse.id }),
        422,
        'VALIDATION_FAILED',
      );
      expect(unknown.errors).toMatchObject([{ path: 'sku', code: 'UNKNOWN' }]);
      const notInUse = await expectProblem(
        await staff.post('/admin/inventory', { sku, warehouseId: closed.id }),
        422,
        'VALIDATION_FAILED',
      );
      expect(notInUse.errors).toMatchObject([{ path: 'warehouseId', code: 'NOT_IN_USE' }]);
    });

    it('adds, takes off and sets the packs on hand, each with a line of history and an audit event', async () => {
      const { record } = await stocked(10);
      const adjust = (body: Record<string, unknown>) =>
        staff.post(`/admin/inventory/${record.id}/adjust`, body);

      const added = await ok<AdminStockRecord>(
        await adjust({ kind: 'add', quantity: 5, reason: 'received', note: 'Delivery note 114' }),
      );
      const removed = await ok<AdminStockRecord>(
        await adjust({ kind: 'remove', quantity: 2, reason: 'damaged', note: 'Two boxes crushed' }),
      );
      const counted = await ok<AdminStockRecord>(
        await adjust({
          kind: 'set',
          quantity: 9,
          reason: 'count_correction',
          note: 'Counted on the shelf',
        }),
      );

      expect([added.onHand, removed.onHand, counted.onHand]).toEqual([15, 13, 9]);
      const view = await detail(record.id);
      expect(
        view.movements.items.map((movement) => [movement.deltaOnHand, movement.reason]),
      ).toEqual([
        [-4, 'count_correction'],
        [-2, 'damaged'],
        [5, 'received'],
        [10, 'opening'],
      ]);
      expect(view.movements.items[0]).toMatchObject({
        note: 'Counted on the shelf',
        actor: { id: staffId },
      });
      expect(view.reconciled).toBe(true);

      const events = await testApp.prisma.auditEvent.findMany({
        where: { targetType: 'inventory', targetId: record.id, action: 'inventory.stock_adjusted' },
        orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
      });
      expect(events.map((event) => event.actorId)).toEqual([staffId, staffId, staffId]);
      expect(events[2]?.data).toEqual({
        kind: 'set',
        quantity: 9,
        delta: -4,
        onHandBefore: 13,
        onHandAfter: 9,
        reason: 'count_correction',
        note: 'Counted on the shelf',
      });
    });

    it('refuses a change without a reason or a note, one that changes nothing, and one below zero', async () => {
      const { record } = await stocked(4);
      const adjust = (body: Record<string, unknown>) =>
        staff.post(`/admin/inventory/${record.id}/adjust`, body);
      const body = { kind: 'remove', quantity: 1, reason: 'lost', note: 'Not on the shelf' };

      await expectProblem(await adjust({ ...body, note: undefined }), 422, 'VALIDATION_FAILED');
      await expectProblem(await adjust({ ...body, reason: undefined }), 422, 'VALIDATION_FAILED');
      await expectProblem(await adjust({ ...body, reason: 'sale' }), 422, 'VALIDATION_FAILED');
      await expectProblem(await adjust({ ...body, quantity: 0 }), 422, 'VALIDATION_FAILED');
      await expectProblem(await adjust({ ...body, quantity: -3 }), 422, 'VALIDATION_FAILED');
      const same = await expectProblem(
        await adjust({ ...body, kind: 'set', quantity: 4 }),
        422,
        'VALIDATION_FAILED',
      );
      expect(same.errors).toMatchObject([{ path: 'quantity', code: 'NO_CHANGE' }]);
      const tooMany = await expectProblem(
        await adjust({ ...body, quantity: 5 }),
        422,
        'VALIDATION_FAILED',
      );
      expect(tooMany.errors).toMatchObject([{ path: 'quantity', code: 'BELOW_RESERVED' }]);
      expect(await figures(record.id)).toEqual({ onHand: 4, reserved: 0 });
      expect(await movementsOf(record.id)).toHaveLength(1);
    });

    it('never lets an adjustment take what is held for an order', async () => {
      const { sku, record } = await stocked(10);
      await stock.reserve({ reference: reference('order'), lines: [{ sku, quantity: 6 }] });
      const adjust = (body: Record<string, unknown>) =>
        staff.post(`/admin/inventory/${record.id}/adjust`, {
          reason: 'count_correction',
          note: 'Counted on the shelf',
          ...body,
        });

      await expectProblem(await adjust({ kind: 'remove', quantity: 5 }), 422, 'VALIDATION_FAILED');
      await expectProblem(await adjust({ kind: 'set', quantity: 5 }), 422, 'VALIDATION_FAILED');
      const exact = await ok<AdminStockRecord>(await adjust({ kind: 'set', quantity: 6 }));
      expect(exact.available).toBe(0);
      expect(await figures(record.id)).toEqual({ onHand: 6, reserved: 6 });
    });

    it('takes packs off once each when ten people do it at the same moment', async () => {
      const { record } = await stocked(5);

      const responses = await Promise.all(
        Array.from({ length: 10 }, () =>
          staff.post(`/admin/inventory/${record.id}/adjust`, {
            kind: 'remove',
            quantity: 1,
            reason: 'damaged',
            note: 'Broken in the aisle',
          }),
        ),
      );

      const statuses = responses.map((response) => response.status).sort();
      expect(statuses).toEqual([200, 200, 200, 200, 200, 422, 422, 422, 422, 422]);
      expect(await figures(record.id)).toEqual({ onHand: 0, reserved: 0 });
      expect(await differencesAmong([record.id])).toEqual([]);
    });

    it('flags a record as low or out by the level staff set, in the list as in the record', async () => {
      const low = await stocked(3, 5);
      const out = await stocked(0, 5);
      const fine = await stocked(6, 5);
      const unflagged = await stocked(1);
      const list = async (query: string) =>
        adminStockPageSchema.parse(
          await ok(await staff.get(`/admin/inventory?warehouseId=${warehouse.id}&${query}`)),
        );

      expect([low, out, fine, unflagged].map((made) => made.record.state)).toEqual([
        'low',
        'out',
        'in_stock',
        'in_stock',
      ]);
      const lowIds = async () =>
        (await list(`state=low&q=${low.sku.slice(0, 1)}&pageSize=100`)).items;
      const lowList = await list(`state=low&q=${low.sku}`);
      const outList = await list(`state=out&q=${out.sku}`);
      expect(lowList.items.map((item) => item.id)).toEqual([low.record.id]);
      expect(outList.items.map((item) => item.id)).toEqual([out.record.id]);
      expect((await list(`state=low&q=${fine.sku}`)).items).toEqual([]);
      expect((await list(`state=low&q=${unflagged.sku}`)).items).toEqual([]);
      expect((await list(`state=out&q=${low.sku}`)).items).toEqual([]);
      // The database's two tests and `stockStateOf` are the same tests.
      expect((await lowIds()).every((item) => stockStateOf(item) === 'low')).toBe(true);
      expect(lowList.counts.low).toBeGreaterThanOrEqual(1);
      expect(lowList.counts.out).toBeGreaterThanOrEqual(1);

      const raised = await ok<AdminStockRecord>(
        await staff.patch(`/admin/inventory/${fine.record.id}`, { lowStockThreshold: 6 }),
      );
      expect(raised.state).toBe('low');
      expect((await list(`state=low&q=${fine.sku}`)).items).toMatchObject([
        { id: fine.record.id, state: 'low' },
      ]);
    });

    it('finds a record by part of its code or of its title, taking % and _ as they are', async () => {
      const { sku, record, product } = await stocked(2);
      const find = async (q: string) =>
        adminStockPageSchema.parse(
          await ok(await staff.get(`/admin/inventory?q=${encodeURIComponent(q)}`)),
        );

      expect((await find(sku.slice(1, 9).toLowerCase())).items.map((item) => item.id)).toEqual([
        record.id,
      ]);
      expect((await find(product.title.slice(5))).items.map((item) => item.id)).toEqual([
        record.id,
      ]);
      expect((await find('%%%')).total).toBe(0);
      expect((await find('________________________')).total).toBe(0);
    });

    it('lists a size on sale that has no stock record, until it has one', async () => {
      const product = await makePublished(admin, category.id);
      const sku = product.variants[0]?.sku ?? '';
      const untracked = async () =>
        untrackedPageSchema.parse(await ok(await staff.get(`/admin/inventory/untracked?q=${sku}`)));

      expect((await untracked()).items).toMatchObject([{ sku, productId: product.id }]);
      await ok(await staff.post('/admin/inventory', { sku, warehouseId: warehouse.id }));
      expect((await untracked()).items).toEqual([]);
    });

    it('shows the holds in force on a record, the one that runs out first at the top', async () => {
      const { sku, record } = await stocked(10);
      const later = reference('checkout');
      const sooner = reference('checkout');
      const gone = reference('checkout');
      await stock.reserve({ reference: later, lines: [{ sku, quantity: 1 }], ttlSeconds: 900 });
      await stock.reserve({ reference: sooner, lines: [{ sku, quantity: 2 }], ttlSeconds: 300 });
      await stock.reserve({ reference: gone, lines: [{ sku, quantity: 4 }] });
      await stock.release(gone);

      const view = await detail(record.id);

      expect(view.reservations.map((hold) => [hold.reference.id, hold.quantity])).toEqual([
        [sooner.id, 2],
        [later.id, 1],
      ]);
      expect(view.reservations.every((hold) => hold.status === 'active')).toBe(true);
      expect(view).toMatchObject({ onHand: 10, reserved: 3, available: 7 });
    });

    it('keeps warehouses: adds one, refuses a code twice, and records each change', async () => {
      const made = await makeWarehouse(staff);

      const twice = await expectProblem(
        await staff.post('/admin/warehouses', {
          code: made.code,
          name: 'Test warehouse again',
          pincode: '560002',
        }),
        422,
        'VALIDATION_FAILED',
      );
      expect(twice.errors).toMatchObject([{ path: 'code', code: 'ALREADY_USED' }]);
      await expectProblem(
        await staff.post('/admin/warehouses', {
          code: 'lower',
          name: 'Test warehouse',
          pincode: '560002',
        }),
        422,
        'VALIDATION_FAILED',
      );
      const changed = await ok<AdminWarehouse>(
        await staff.patch(`/admin/warehouses/${made.id}`, {
          name: `${made.name} annex`,
          pincode: '560003',
          status: 'inactive',
        }),
      );
      expect(changed).toMatchObject({ code: made.code, pincode: '560003', status: 'inactive' });
      const actions = (
        await testApp.prisma.auditEvent.findMany({
          where: { targetType: 'warehouse', targetId: made.id },
          orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
        })
      ).map((event) => event.action);
      expect(actions).toEqual(['inventory.warehouse_created', 'inventory.warehouse_updated']);
    });

    it('answers 404 for a record that does not exist', async () => {
      const none = '0193a5b0-0000-7000-8000-000000000000';
      await expectProblem(await staff.get(`/admin/inventory/${none}`), 404, 'NOT_FOUND');
      await expectProblem(
        await staff.post(`/admin/inventory/${none}/adjust`, {
          kind: 'add',
          quantity: 1,
          reason: 'received',
          note: 'Delivery note 115',
        }),
        404,
        'NOT_FOUND',
      );
      await expectProblem(
        await staff.patch(`/admin/inventory/${none}`, { lowStockThreshold: 1 }),
        404,
        'NOT_FOUND',
      );
    });
  });

  describe('who may change stock', () => {
    it('lets inventory staff and administrators adjust, and nobody else', async () => {
      const { record } = await stocked(10);
      const body = { kind: 'add', quantity: 1, reason: 'received', note: 'Delivery note 116' };
      const path = `/admin/inventory/${record.id}/adjust`;
      const { browser: customer } = await signedIn(testApp);
      const { browser: catalogue } = await signedIn(testApp, { roles: ['staff_catalogue'] });
      const { browser: sales } = await signedIn(testApp, { roles: ['staff_sales'] });
      const { browser: orders } = await signedIn(testApp, { roles: ['staff_orders'] });

      await expectProblem(
        await new TestBrowser(testApp.url).post(path, body),
        401,
        'UNAUTHENTICATED',
      );
      for (const refused of [customer, catalogue, sales, orders]) {
        await expectProblem(await refused.post(path, body), 403, 'FORBIDDEN');
        await expectProblem(await refused.get(`/admin/inventory/${record.id}`), 403, 'FORBIDDEN');
      }
      expect(await figures(record.id)).toEqual({ onHand: 10, reserved: 0 });

      expect((await staff.post(path, body)).status).toBe(200);
      expect((await admin.post(path, body)).status).toBe(200);
      expect(await figures(record.id)).toEqual({ onHand: 12, reserved: 0 });
    });

    it('takes the number from nowhere but the fields it checked', async () => {
      const { record } = await stocked(10);

      const response = await staff.post(`/admin/inventory/${record.id}/adjust`, {
        kind: 'add',
        quantity: 1,
        reason: 'received',
        note: 'Delivery note 117',
        onHand: 5_000,
        reserved: -5,
        available: 5_000,
      });

      expect(response.status).toBe(200);
      expect(await figures(record.id)).toEqual({ onHand: 11, reserved: 0 });
    });
  });

  describe('what the public is told', () => {
    const read = (slug: string): Promise<Response> =>
      fetch(`${testApp.url}/api/v1/products/${slug}`);
    const page = async (slug: string) => productDetailSchema.parse(await ok(await read(slug)));

    it('says in stock, out of stock or nothing, and never a number', async () => {
      const { product, sku, record } = await stocked(7);
      const untracked = await makePublished(admin, category.id);

      expect((await page(product.slug)).variants[0]?.availability).toBe('in_stock');
      expect((await page(untracked.slug)).variants[0]?.availability).toBe('not_tracked');

      const held = reference('checkout');
      await stock.reserve({ reference: held, lines: [{ sku, quantity: 7 }] });
      expect((await page(product.slug)).variants[0]?.availability).toBe('out_of_stock');
      await stock.release(held);
      expect((await page(product.slug)).variants[0]?.availability).toBe('in_stock');

      const text = await (await read(product.slug)).text();
      expect(text).not.toMatch(/onHand|on_hand|reserved|lowStock|warehouse|inventory/i);
      expect(text).not.toContain(record.id);
    });

    it('keeps an out-of-stock product in the store, with its page and its price', async () => {
      const { product } = await stocked(0);

      const detailPage = await page(product.slug);

      expect(detailPage.variants[0]?.availability).toBe('out_of_stock');
      expect(detailPage.variants[0]?.price.amountMinor).toBe(18_000);
    });

    it('does not count the stock of a warehouse that is not in use', async () => {
      const closed = await makeWarehouse(staff);
      const { product } = await makeStocked(admin, category.id, closed.id, 9);
      await closeWarehouse(closed);

      expect((await page(product.slug)).variants[0]?.availability).toBe('out_of_stock');
    });
  });

  describe('the sample stock', () => {
    const demoRecords = () =>
      testApp.prisma.inventory.findMany({
        where: { warehouse: { code: DEMO_WAREHOUSE.code } },
        select: {
          id: true,
          onHand: true,
          reserved: true,
          lowStockThreshold: true,
          offer: { select: { variant: { select: { canonicalSku: true } } } },
        },
      });
    const sampleAvailability = async (sku: string): Promise<string | undefined> => {
      const variant = await testApp.prisma.variant.findUniqueOrThrow({
        where: { canonicalSku: sku },
        select: { product: { select: { slug: true } } },
      });
      const page = productDetailSchema.parse(
        await ok(await fetch(`${testApp.url}/api/v1/products/${variant.product.slug}`)),
      );
      return page.variants.find((size) => size.sku === sku)?.availability;
    };

    beforeAll(async () => {
      await seedCatalogue(testApp);
    });

    it('is one warehouse marked as demo, with a record for every sample size but the ones left out', async () => {
      const warehouseRow = await testApp.prisma.warehouse.findUniqueOrThrow({
        where: { code: DEMO_WAREHOUSE.code },
      });
      const sizes = DEMO_PRODUCTS.flatMap((product) => product.variants.map((size) => size.sku));
      const tracked = new Set(
        (await demoRecords()).map((record) => record.offer.variant.canonicalSku),
      );

      expect(warehouseRow).toMatchObject({ isDemo: true, status: 'active' });
      expect(sizes.filter((sku) => !tracked.has(sku)).sort()).toEqual(
        [...DEMO_UNTRACKED_SKUS].sort(),
      );
    });

    it('adds nothing and changes nothing when the seed runs again', async () => {
      const before = await demoRecords();
      const movements = await testApp.prisma.stockMovement.count({
        where: { inventory: { warehouse: { code: DEMO_WAREHOUSE.code } } },
      });

      await seedCatalogue(testApp);

      expect(await demoRecords()).toEqual(before);
      expect(
        await testApp.prisma.stockMovement.count({
          where: { inventory: { warehouse: { code: DEMO_WAREHOUSE.code } } },
        }),
      ).toBe(movements);
    });

    it('adds up: every sample record agrees with its history', async () => {
      const ids = (await demoRecords()).map((record) => record.id);
      expect(ids.length).toBeGreaterThan(50);
      expect(await differencesAmong(ids)).toEqual([]);
    });

    it('shows a sample size as in stock, out of stock or neither, as the sample data says', async () => {
      const [out = ''] = DEMO_OUT_OF_STOCK_SKUS;
      const [low = ''] = DEMO_LOW_STOCK_SKUS;
      const [untracked = ''] = DEMO_UNTRACKED_SKUS;

      expect(await sampleAvailability(out)).toBe('out_of_stock');
      // Low is a word for staff. A visitor is told it is in stock.
      expect(await sampleAvailability(low)).toBe('in_stock');
      expect(await sampleAvailability(untracked)).toBe('not_tracked');
    });
  });

  describe('the catalogue beside it', () => {
    it('keeps a draft that has a stock record: it cannot be deleted', async () => {
      const draft = await makeComplete(admin, category.id);
      const sku = draft.variants[0]?.sku ?? '';
      await ok(await staff.post('/admin/inventory', { sku, warehouseId: warehouse.id }));

      await expectProblem(
        await admin.delete(`/admin/catalogue/products/${draft.id}`),
        409,
        'CONFLICT',
      );
      expect(await testApp.prisma.product.count({ where: { id: draft.id } })).toBe(1);
    });

    it('writes every stock change to the audit log, where an administrator can read it', async () => {
      const { record } = await stocked(3, 2);
      await ok(await staff.patch(`/admin/inventory/${record.id}`, { lowStockThreshold: 4 }));

      const log = auditPageSchema.parse(
        await ok(await admin.get('/admin/audit?action=inventory.threshold_changed&pageSize=100')),
      );
      const entry = log.items.find((item) => item.targetId === record.id);

      expect(entry).toMatchObject({
        targetType: 'inventory',
        actor: { id: staffId },
        data: { from: 2, to: 4 },
      });
    });
  });
});
