import { Injectable } from '@nestjs/common';
import {
  demoMark,
  stockStateOf,
  type AdminStockDetail,
  type AdminStockListQuery,
  type AdminStockPage,
  type AdminStockRecord,
  type AdminWarehouse,
  type StockAdjust,
  type StockDetailQuery,
  type StockItem,
  type StockThreshold,
  type StockTrack,
  type UntrackedListQuery,
  type UntrackedPage,
  type WarehouseCreate,
  type WarehouseUpdate,
} from '@app/contracts';
import { PrismaService, Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import type { Principal } from '../../platform/http/access.js';
import { AuditService } from '../audit/index.js';
import { UserDirectory } from '../identity/index.js';

const ITEM_SELECT = {
  canonicalSku: true,
  name: true,
  product: { select: { id: true, title: true, isDemo: true, publicationState: true } },
} satisfies Prisma.VariantSelect;
type ItemRow = Prisma.VariantGetPayload<{ select: typeof ITEM_SELECT }>;

const RECORD_INCLUDE = {
  warehouse: { select: { id: true, code: true, name: true, status: true } },
  offer: { select: { variant: { select: ITEM_SELECT } } },
} satisfies Prisma.InventoryInclude;
type RecordRow = Prisma.InventoryGetPayload<{ include: typeof RECORD_INCLUDE }>;

/** A size as the stock and supplier screens name it. */
export function toStockItem(row: ItemRow): StockItem {
  return {
    sku: row.canonicalSku,
    productId: row.product.id,
    productTitle: row.product.title,
    variantName: row.name,
    demo: row.product.isDemo,
    publicationState: row.product.publicationState,
  };
}

function toRecord(row: RecordRow): AdminStockRecord {
  return {
    id: row.id,
    warehouse: row.warehouse,
    item: toStockItem(row.offer.variant),
    onHand: row.onHand,
    reserved: row.reserved,
    available: row.onHand - row.reserved,
    lowStockThreshold: row.lowStockThreshold,
    state: stockStateOf(row),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const NO_RECORD = new AppException('NOT_FOUND', { detail: 'There is no such stock record.' });
const NO_WAREHOUSE = new AppException('NOT_FOUND', { detail: 'There is no such warehouse.' });

function fieldProblem(path: string, code: string, message: string): AppException {
  return new AppException('VALIDATION_FAILED', { errors: [{ path, code, message }] });
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002'
  );
}

/** `text` as a pattern that matches it anywhere, with its own `%` and `_` taken literally. */
function containsPattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, '\\$&')}%`;
}

// The same two tests as `stockStateOf`, for the database to filter by.
const IS_OUT = Prisma.sql`i.on_hand - i.reserved <= 0`;
const IS_LOW = Prisma.sql`(i.on_hand - i.reserved > 0
  AND i.low_stock_threshold > 0
  AND i.on_hand - i.reserved <= i.low_stock_threshold)`;

/** Sizes on sale of published products that have no stock record anywhere. */
const UNTRACKED = {
  status: 'active',
  product: { publicationState: 'published' },
  offers: { some: { status: 'active' }, every: { inventory: { none: {} } } },
} satisfies Prisma.VariantWhereInput;

/**
 * Stock as staff keep it: warehouses, stock records and the changes people make to them.
 * Every change is one transaction that writes the new number, a line of history and an
 * audit event together.
 */
@Injectable()
export class InventoryAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly users: UserDirectory,
  ) {}

  // --- Warehouses -------------------------------------------------------------------------

  async listWarehouses(): Promise<AdminWarehouse[]> {
    const rows = await this.prisma.warehouse.findMany({
      orderBy: [{ code: 'asc' }],
      include: { _count: { select: { inventory: true } } },
    });
    return rows.map((row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      pincode: row.pincode,
      status: row.status,
      demo: row.isDemo,
      stockRecords: row._count.inventory,
    }));
  }

  private async getWarehouse(id: string): Promise<AdminWarehouse> {
    const found = (await this.listWarehouses()).find((warehouse) => warehouse.id === id);
    if (found === undefined) throw NO_WAREHOUSE;
    return found;
  }

  async createWarehouse(
    actor: Principal,
    body: WarehouseCreate,
    requestId: string,
  ): Promise<AdminWarehouse> {
    try {
      const id = await this.prisma.$transaction(async (transaction) => {
        const row = await transaction.warehouse.create({
          data: { code: body.code, name: body.name, pincode: body.pincode },
          select: { id: true },
        });
        await this.audit.record(transaction, {
          actorId: actor.userId,
          action: 'inventory.warehouse_created',
          targetType: 'warehouse',
          targetId: row.id,
          requestId,
          data: { code: body.code },
        });
        return row.id;
      });
      return await this.getWarehouse(id);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw fieldProblem('code', 'ALREADY_USED', 'There is already a warehouse with this code');
      }
      throw error;
    }
  }

  async updateWarehouse(
    actor: Principal,
    id: string,
    body: WarehouseUpdate,
    requestId: string,
  ): Promise<AdminWarehouse> {
    await this.prisma.$transaction(async (transaction) => {
      const before = await transaction.warehouse.findUnique({
        where: { id },
        select: { code: true, status: true },
      });
      if (before === null) throw NO_WAREHOUSE;
      await transaction.warehouse.update({
        where: { id },
        data: { name: body.name, pincode: body.pincode, status: body.status },
      });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'inventory.warehouse_updated',
        targetType: 'warehouse',
        targetId: id,
        requestId,
        data: { code: before.code, from: before.status, to: body.status },
      });
    });
    return this.getWarehouse(id);
  }

  // --- Stock records ----------------------------------------------------------------------

  async list(query: AdminStockListQuery): Promise<AdminStockPage> {
    const conditions: Prisma.Sql[] = [Prisma.sql`TRUE`];
    if (query.q !== undefined) {
      const pattern = containsPattern(query.q);
      conditions.push(Prisma.sql`(v.canonical_sku ILIKE ${pattern} OR p.title ILIKE ${pattern})`);
    }
    if (query.state === 'out') conditions.push(IS_OUT);
    if (query.state === 'low') conditions.push(IS_LOW);
    if (query.warehouseId !== undefined) {
      conditions.push(Prisma.sql`i.warehouse_id = ${query.warehouseId}::uuid`);
    }
    const from = Prisma.sql`
      FROM inventory i
      JOIN offers o ON o.id = i.offer_id
      JOIN variants v ON v.id = o.variant_id
      JOIN products p ON p.id = v.product_id
      WHERE ${Prisma.join(conditions, ' AND ')}`;

    const [ids, [matched], [counts], untracked] = await Promise.all([
      this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT i.id ${from}
        ORDER BY v.canonical_sku, i.id
        LIMIT ${query.pageSize}::int OFFSET ${(query.page - 1) * query.pageSize}::int`),
      this.prisma.$queryRaw<{ total: number }[]>(Prisma.sql`SELECT count(*)::int AS total ${from}`),
      this.prisma.$queryRaw<{ low: number; out: number }[]>(Prisma.sql`
        SELECT count(*) FILTER (WHERE ${IS_LOW})::int AS low,
               count(*) FILTER (WHERE ${IS_OUT})::int AS out
        FROM inventory i`),
      this.prisma.variant.count({ where: UNTRACKED }),
    ]);
    const rows = await this.prisma.inventory.findMany({
      where: { id: { in: ids.map((row) => row.id) } },
      include: RECORD_INCLUDE,
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    return {
      items: ids.flatMap(({ id }) => {
        const row = byId.get(id);
        return row === undefined ? [] : [toRecord(row)];
      }),
      page: query.page,
      pageSize: query.pageSize,
      total: matched?.total ?? 0,
      counts: { low: counts?.low ?? 0, out: counts?.out ?? 0 },
      untracked,
    };
  }

  async untracked(query: UntrackedListQuery): Promise<UntrackedPage> {
    const where: Prisma.VariantWhereInput =
      query.q === undefined
        ? UNTRACKED
        : { ...UNTRACKED, canonicalSku: { contains: query.q.toUpperCase() } };
    const [rows, total] = await Promise.all([
      this.prisma.variant.findMany({
        where,
        orderBy: [{ canonicalSku: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        select: ITEM_SELECT,
      }),
      this.prisma.variant.count({ where }),
    ]);
    return { items: rows.map(toStockItem), page: query.page, pageSize: query.pageSize, total };
  }

  async get(id: string, query: StockDetailQuery): Promise<AdminStockDetail> {
    const row = await this.prisma.inventory.findUnique({ where: { id }, include: RECORD_INCLUDE });
    if (row === null) throw NO_RECORD;
    const [reservations, movements, total, sums] = await Promise.all([
      this.prisma.stockReservation.findMany({
        where: { inventoryId: id, status: 'active' },
        orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }],
        take: 100,
      }),
      this.prisma.stockMovement.findMany({
        where: { inventoryId: id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.stockMovement.count({ where: { inventoryId: id } }),
      this.prisma.stockMovement.aggregate({
        where: { inventoryId: id },
        _sum: { deltaOnHand: true, deltaReserved: true },
      }),
    ]);
    const actors = await this.users.findByIds([
      ...new Set(movements.flatMap((movement) => movement.actorId ?? [])),
    ]);
    const historyTotals = {
      onHand: sums._sum.deltaOnHand ?? 0,
      reserved: sums._sum.deltaReserved ?? 0,
    };
    return {
      ...toRecord(row),
      reservations: reservations.map((reservation) => ({
        id: reservation.id,
        quantity: reservation.quantity,
        status: reservation.status,
        reference: { type: reservation.referenceType, id: reservation.referenceId },
        createdAt: reservation.createdAt.toISOString(),
        expiresAt: reservation.expiresAt?.toISOString() ?? null,
        closedAt: reservation.closedAt?.toISOString() ?? null,
      })),
      movements: {
        items: movements.map((movement) => ({
          id: movement.id,
          at: movement.createdAt.toISOString(),
          deltaOnHand: movement.deltaOnHand,
          deltaReserved: movement.deltaReserved,
          reason: movement.reason,
          note: movement.note,
          reference:
            movement.referenceType === null || movement.referenceId === null
              ? null
              : { type: movement.referenceType, id: movement.referenceId },
          actor:
            movement.actorId === null
              ? null
              : {
                  id: movement.actorId,
                  label: actors.get(movement.actorId)?.email ?? 'Account no longer exists',
                },
        })),
        page: query.page,
        pageSize: query.pageSize,
        total,
      },
      historyTotals,
      reconciled: historyTotals.onHand === row.onHand && historyTotals.reserved === row.reserved,
    };
  }

  private async getRecord(id: string): Promise<AdminStockRecord> {
    const row = await this.prisma.inventory.findUnique({ where: { id }, include: RECORD_INCLUDE });
    if (row === null) throw NO_RECORD;
    return toRecord(row);
  }

  /** Starts keeping stock of a size in a warehouse. */
  async track(actor: Principal, body: StockTrack, requestId: string): Promise<AdminStockRecord> {
    try {
      const id = await this.prisma.$transaction(async (transaction) => {
        const offer = await transaction.offer.findFirst({
          where: { variant: { canonicalSku: body.sku }, seller: { type: 'platform' } },
          orderBy: { createdAt: 'asc' },
          select: { id: true, variant: { select: { product: { select: { isDemo: true } } } } },
        });
        if (offer === null) {
          throw fieldProblem('sku', 'UNKNOWN', 'There is no size or pack with this product code');
        }
        const warehouse = await transaction.warehouse.findUnique({
          where: { id: body.warehouseId },
          select: { code: true, status: true },
        });
        if (warehouse === null) throw fieldProblem('warehouseId', 'UNKNOWN', 'Choose a warehouse');
        if (warehouse.status !== 'active') {
          throw fieldProblem('warehouseId', 'NOT_IN_USE', 'This warehouse is not in use');
        }
        const row = await transaction.inventory.create({
          data: {
            warehouseId: body.warehouseId,
            offerId: offer.id,
            onHand: body.openingQuantity,
            lowStockThreshold: body.lowStockThreshold,
          },
          select: { id: true },
        });
        if (body.openingQuantity > 0) {
          await transaction.stockMovement.create({
            data: {
              inventoryId: row.id,
              deltaOnHand: body.openingQuantity,
              deltaReserved: 0,
              reason: 'opening',
              actorId: actor.userId,
            },
          });
        }
        await this.audit.record(transaction, {
          actorId: actor.userId,
          action: 'inventory.stock_tracked',
          targetType: 'inventory',
          targetId: row.id,
          requestId,
          data: {
            sku: body.sku,
            ...demoMark(offer.variant.product.isDemo),
            warehouse: warehouse.code,
            openingQuantity: body.openingQuantity,
            lowStockThreshold: body.lowStockThreshold,
          },
        });
        return row.id;
      });
      return await this.getRecord(id);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw fieldProblem(
          'sku',
          'ALREADY_TRACKED',
          'This warehouse already has a stock record for this product code',
        );
      }
      throw error;
    }
  }

  async setThreshold(
    actor: Principal,
    id: string,
    body: StockThreshold,
    requestId: string,
  ): Promise<AdminStockRecord> {
    await this.prisma.$transaction(async (transaction) => {
      const before = await transaction.inventory.findUnique({
        where: { id },
        select: { lowStockThreshold: true },
      });
      if (before === null) throw NO_RECORD;
      await transaction.inventory.update({
        where: { id },
        data: { lowStockThreshold: body.lowStockThreshold },
      });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'inventory.threshold_changed',
        targetType: 'inventory',
        targetId: id,
        requestId,
        data: { from: before.lowStockThreshold, to: body.lowStockThreshold },
      });
    });
    return this.getRecord(id);
  }

  /**
   * Changes the packs on hand. The row is locked first, so the number the change is worked
   * out from is the number it is applied to; what is held for orders can never be taken.
   */
  async adjust(
    actor: Principal,
    id: string,
    body: StockAdjust,
    requestId: string,
  ): Promise<AdminStockRecord> {
    await this.prisma.$transaction(async (transaction) => {
      const [before] = await transaction.$queryRaw<{ onHand: number; reserved: number }[]>`
        SELECT on_hand AS "onHand", reserved FROM inventory WHERE id = ${id}::uuid FOR UPDATE`;
      if (before === undefined) throw NO_RECORD;

      const delta =
        body.kind === 'add'
          ? body.quantity
          : body.kind === 'remove'
            ? -body.quantity
            : body.quantity - before.onHand;
      if (delta === 0) {
        throw fieldProblem('quantity', 'NO_CHANGE', 'The record already holds this many');
      }
      const after = before.onHand + delta;
      if (after < before.reserved) {
        throw fieldProblem(
          'quantity',
          'BELOW_RESERVED',
          before.reserved === 0
            ? `There are only ${String(before.onHand)} on hand`
            : `${String(before.reserved)} are held for orders, so the number on hand cannot go below that`,
        );
      }
      if (after > 2_000_000_000) {
        throw fieldProblem('quantity', 'TOO_LARGE', 'This is more than a stock record can hold');
      }
      const changed = await transaction.$executeRaw`
        UPDATE inventory
        SET on_hand = on_hand + ${delta}::int, updated_at = now()
        WHERE id = ${id}::uuid AND on_hand + ${delta}::int >= reserved`;
      if (changed !== 1) throw new AppException('CONFLICT');

      await transaction.stockMovement.create({
        data: {
          inventoryId: id,
          deltaOnHand: delta,
          deltaReserved: 0,
          reason: body.reason,
          note: body.note,
          actorId: actor.userId,
        },
      });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'inventory.stock_adjusted',
        targetType: 'inventory',
        targetId: id,
        requestId,
        data: {
          kind: body.kind,
          quantity: body.quantity,
          delta,
          onHandBefore: before.onHand,
          onHandAfter: after,
          reason: body.reason,
          note: body.note,
        },
      });
    });
    return this.getRecord(id);
  }
}
