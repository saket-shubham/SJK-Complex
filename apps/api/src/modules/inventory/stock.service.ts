import { Injectable, Logger } from '@nestjs/common';
import { MAX_STOCK_QUANTITY, type StockReconciliation } from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import { PrismaService, Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';

/** What stock is held for: a checkout, an order, a quotation. The pair is the hold's name. */
export interface StockReference {
  /** A short word for the kind of thing, such as `checkout`. At most 40 characters. */
  type: string;
  /** Its id. At most 64 characters. */
  id: string;
}

export interface StockLine {
  sku: string;
  /** Packs. */
  quantity: number;
}

export interface ReserveRequest {
  reference: StockReference;
  lines: readonly StockLine[];
  /** How long to hold. The configured time when left out. */
  ttlSeconds?: number;
}

export interface HeldLine {
  reservationId: string;
  inventoryId: string;
  sku: string;
  quantity: number;
}

export interface ReserveResult {
  held: HeldLine[];
  /** False when the reference already held exactly this: nothing was changed. */
  created: boolean;
  /** When the hold runs out. `null` for a hold that was secured and has no time limit. */
  expiresAt: Date | null;
}

export interface ClosedHold {
  reservationId: string;
  inventoryId: string;
  quantity: number;
  reference: StockReference;
}

type Db = Prisma.TransactionClient;
type CloseAs = 'released' | 'committed' | 'expired';

interface LockedRow {
  id: string;
  offerId: string;
  onHand: number;
  reserved: number;
  sellable: boolean;
}

const MOVEMENT_REASON = {
  released: 'reservation_released',
  expired: 'reservation_expired',
  committed: 'sale',
} as const;

/** The most reservations one sweep closes in one transaction. */
export const EXPIRY_BATCH_SIZE = 200;

/** The CHECK on `inventory` that keeps `reserved` between zero and `on_hand`. */
const FIGURES_CHECK = 'inventory_non_negative_check';

/** True when the database refused a change because it would break `FIGURES_CHECK`. */
function refusedByFiguresCheck(error: unknown): boolean {
  const seen = new Set<unknown>();
  for (let current = error; typeof current === 'object' && current !== null;) {
    if (seen.has(current)) break;
    seen.add(current);
    const { message, cause } = current as { message?: unknown; cause?: unknown };
    if (typeof message === 'string' && message.includes(FIGURES_CHECK)) return true;
    current = cause;
  }
  return false;
}

/**
 * Holding stock back, and giving it back (docs/adr/0019-stock-suppliers-and-delivery-as-built.md).
 *
 * Three numbers describe a stock record: packs on hand, packs reserved, and what can be
 * sold, which is the first minus the second and is never stored. The rules:
 *
 * - `reserve` locks the stock rows it may draw on, in the order of their ids, before it
 *   reads them. Two requests for the same stock therefore run one after the other, and the
 *   second sees what the first left. Every line is checked against the locked figures
 *   before anything is written, so a request is held whole or not at all.
 * - The change itself is still a conditional `UPDATE ... WHERE on_hand - reserved >= qty`,
 *   and the table has a CHECK that `reserved` stays between zero and `on_hand`. Either one
 *   alone would stop an oversell if the code above it were wrong.
 * - A hold is closed (released, run out of time, or sold) by a statement that only touches
 *   holds still `active`. Whoever comes second finds nothing to close, so stock is given
 *   back once however often it is asked for.
 * - Every change appends a row to `stock_movements` in the same transaction. The sum of a
 *   record's movements is its numbers; `reconcile` checks that.
 *
 * A reference names a hold: asking again with the same reference and the same lines
 * changes nothing and answers as the first time did.
 *
 * Each method takes an optional transaction, so that a later phase can hold stock in the
 * same transaction that creates the order it is for.
 */
@Injectable()
export class StockService {
  private readonly logger = new Logger(StockService.name);
  /** Stock records already reported as stuck, so that each sweep does not say it again. */
  private readonly reportedStuck = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
  ) {}

  /**
   * Holds every line, or none. Throws `INSUFFICIENT_STOCK`, naming each product code that
   * could not be held, without saying how many there are.
   */
  reserve(request: ReserveRequest, transaction?: Db): Promise<ReserveResult> {
    return transaction === undefined
      ? this.prisma.$transaction((own) => this.reserveIn(own, request))
      : this.reserveIn(transaction, request);
  }

  /** Gives back what `reference` holds. Returns what was released: nothing the second time. */
  release(reference: StockReference, transaction?: Db): Promise<ClosedHold[]> {
    return this.closeByReference(reference, 'released', transaction);
  }

  /**
   * Turns what `reference` holds into a sale: the packs leave the warehouse. Returns what
   * was sold: nothing if the hold had already run out, which the caller must check.
   */
  commit(reference: StockReference, transaction?: Db): Promise<ClosedHold[]> {
    return this.closeByReference(reference, 'committed', transaction);
  }

  /**
   * Keeps what `reference` holds until it is committed or released: its holds no longer
   * run out of time. For an order that has been paid for, whose goods must wait for it
   * until they are sent. Returns how many holds were kept, which the caller must check.
   *
   * It is all or nothing: when even one of the reference's holds has already run out or
   * been given back, none is kept and the answer is 0, because an order cannot be confirmed
   * with part of its goods. The holds are locked in the order of their ids, as everywhere
   * else. A sweep that comes afterwards passes over a hold with no time limit. The stock
   * figures do not change, so no movement is written.
   */
  secure(given: StockReference, transaction?: Db): Promise<number> {
    const reference = StockService.checkedReference(given);
    const run = async (db: Db): Promise<number> => {
      const holds = await db.$queryRaw<{ status: string }[]>`
        SELECT status::text AS status
        FROM stock_reservations
        WHERE reference_type = ${reference.type} AND reference_id = ${reference.id}
        ORDER BY id
        FOR UPDATE`;
      if (holds.length === 0 || holds.some((hold) => hold.status !== 'active')) return 0;
      await db.$executeRaw`
        UPDATE stock_reservations
        SET expires_at = NULL, updated_at = now()
        WHERE reference_type = ${reference.type}
          AND reference_id = ${reference.id}
          AND status = 'active'`;
      return holds.length;
    };
    return transaction === undefined ? this.prisma.$transaction(run) : run(transaction);
  }

  /**
   * Gives back the stock of holds whose time is up, at most `EXPIRY_BATCH_SIZE` of them.
   * Safe to run from several workers at once: each takes the holds the others have not.
   *
   * A stock record whose holds cannot be given back (see below) is passed over and reported;
   * it does not keep the holds of other records from being given back.
   */
  async expireDue(now: Date = new Date()): Promise<number> {
    const due = Prisma.sql`expires_at <= ${now}::timestamptz`;
    const options = { skipLocked: true, limit: EXPIRY_BATCH_SIZE };
    try {
      const closed = await this.prisma.$transaction((transaction) =>
        this.close(transaction, due, 'expired', options),
      );
      return closed.length;
    } catch (error) {
      if (!refusedByFiguresCheck(error)) throw error;
    }

    // One stock record in the batch has figures that do not cover its holds: something
    // changed it around this service. The database refused the whole batch, and would
    // refuse it again at every sweep, so that no hold anywhere would be given back. The
    // records are therefore taken one at a time, each in a transaction of its own; the one
    // that is wrong is left as it is, for a person to put right, and the others are served.
    const records = await this.prisma.$queryRaw<{ inventoryId: string }[]>(Prisma.sql`
      SELECT DISTINCT inventory_id AS "inventoryId"
      FROM stock_reservations
      WHERE status = 'active' AND ${due}
      ORDER BY inventory_id`);
    let closed = 0;
    for (const { inventoryId } of records) {
      try {
        const rows = await this.prisma.$transaction((transaction) =>
          this.close(
            transaction,
            Prisma.sql`${due} AND inventory_id = ${inventoryId}::uuid`,
            'expired',
            options,
          ),
        );
        closed += rows.length;
      } catch (error) {
        if (!refusedByFiguresCheck(error)) throw error;
        this.reportStuck(inventoryId);
      }
    }
    return closed;
  }

  /** Says once, for each stock record, that its holds cannot be given back. Identifiers only. */
  private reportStuck(inventoryId: string): void {
    if (this.reportedStuck.has(inventoryId)) return;
    if (this.reportedStuck.size < 1_000) this.reportedStuck.add(inventoryId);
    this.logger.error(
      { inventoryId },
      'The holds of a stock record cannot be given back: its figures do not cover them',
    );
  }

  /**
   * Checks every stock record against its history and against the holds in force. In a
   * sound database it finds nothing; a difference means a change was made around this
   * service.
   */
  async reconcile(): Promise<StockReconciliation> {
    const [counted] = await this.prisma.$queryRaw<{ records: number }[]>`
      SELECT count(*)::int AS records FROM inventory`;
    const differences = await this.prisma.$queryRaw<
      {
        inventoryId: string;
        sku: string;
        onHand: number;
        historyOnHand: number;
        reserved: number;
        historyReserved: number;
        heldByReservations: number;
      }[]
    >`
      SELECT i.id AS "inventoryId",
             v.canonical_sku AS sku,
             i.on_hand AS "onHand",
             COALESCE(m.on_hand, 0) AS "historyOnHand",
             i.reserved,
             COALESCE(m.reserved, 0) AS "historyReserved",
             COALESCE(r.held, 0) AS "heldByReservations"
      FROM inventory i
      JOIN offers o ON o.id = i.offer_id
      JOIN variants v ON v.id = o.variant_id
      LEFT JOIN (
        SELECT inventory_id,
               SUM(delta_on_hand)::int AS on_hand,
               SUM(delta_reserved)::int AS reserved
        FROM stock_movements
        GROUP BY inventory_id
      ) m ON m.inventory_id = i.id
      LEFT JOIN (
        SELECT inventory_id, SUM(qty)::int AS held
        FROM stock_reservations
        WHERE status = 'active'
        GROUP BY inventory_id
      ) r ON r.inventory_id = i.id
      WHERE i.on_hand <> COALESCE(m.on_hand, 0)
         OR i.reserved <> COALESCE(m.reserved, 0)
         OR i.reserved <> COALESCE(r.held, 0)
      ORDER BY i.id
      LIMIT 100`;
    return {
      checkedAt: new Date().toISOString(),
      records: counted?.records ?? 0,
      differences,
    };
  }

  private static checkedReference(reference: StockReference): StockReference {
    const type = reference.type.trim();
    const id = reference.id.trim();
    if (type === '' || type.length > 40 || id === '' || id.length > 64) {
      throw new Error('A stock reference needs a type of 1 to 40 and an id of 1 to 64 characters');
    }
    return { type, id };
  }

  /** The lines with each product code once, in the order of the codes. */
  private static merged(lines: readonly StockLine[]): StockLine[] {
    const bySku = new Map<string, number>();
    for (const line of lines) {
      if (!Number.isInteger(line.quantity) || line.quantity < 1) {
        throw new Error('A stock line needs a whole number of packs, at least 1');
      }
      bySku.set(line.sku, (bySku.get(line.sku) ?? 0) + line.quantity);
    }
    if (bySku.size === 0) throw new Error('There is nothing to hold');
    return [...bySku]
      .map(([sku, quantity]) => ({ sku, quantity }))
      .sort((a, b) => (a.sku < b.sku ? -1 : 1));
  }

  private async reserveIn(transaction: Db, request: ReserveRequest): Promise<ReserveResult> {
    const reference = StockService.checkedReference(request.reference);
    const lines = StockService.merged(request.lines);
    const ttlSeconds = request.ttlSeconds ?? this.config.stock.reservationTtlSeconds;

    const variants = await transaction.variant.findMany({
      where: { canonicalSku: { in: lines.map((line) => line.sku) } },
      select: {
        canonicalSku: true,
        offers: { orderBy: { createdAt: 'asc' }, take: 1, select: { id: true } },
      },
    });
    const offerBySku = new Map(
      variants.flatMap((variant) => {
        const [offer] = variant.offers;
        return offer === undefined ? [] : [[variant.canonicalSku, offer.id] as const];
      }),
    );

    // The lock. Rows are taken in the order of their ids whatever the request asks for, so
    // two requests that want the same rows can never each hold one the other is waiting for.
    const offerIds = [...offerBySku.values()];
    const locked =
      offerIds.length === 0
        ? []
        : await transaction.$queryRaw<LockedRow[]>(Prisma.sql`
            SELECT i.id,
                   i.offer_id AS "offerId",
                   i.on_hand AS "onHand",
                   i.reserved,
                   (w.status = 'active') AS sellable
            FROM inventory i
            JOIN warehouses w ON w.id = i.warehouse_id
            WHERE i.offer_id = ANY(${offerIds}::uuid[])
            ORDER BY i.id
            FOR UPDATE OF i`);

    // Asked before? Only now, with the rows locked, is the answer certain: a request with
    // the same reference that was running a moment ago has finished.
    const existing = await transaction.stockReservation.findMany({
      where: { referenceType: reference.type, referenceId: reference.id },
      select: {
        id: true,
        inventoryId: true,
        quantity: true,
        status: true,
        expiresAt: true,
        inventory: { select: { offerId: true } },
      },
    });
    if (existing.length > 0) {
      const skuByOffer = new Map([...offerBySku].map(([sku, offerId]) => [offerId, sku]));
      const same =
        existing.length === lines.length &&
        existing.every((row) => {
          const sku = skuByOffer.get(row.inventory.offerId);
          const line = lines.find((candidate) => candidate.sku === sku);
          return row.status === 'active' && line?.quantity === row.quantity;
        });
      if (!same) {
        throw new AppException('CONFLICT', {
          detail: 'Stock has already been held or given back under this reference.',
        });
      }
      return {
        held: existing.map((row) => ({
          reservationId: row.id,
          inventoryId: row.inventoryId,
          sku: skuByOffer.get(row.inventory.offerId) ?? '',
          quantity: row.quantity,
        })),
        created: false,
        expiresAt: existing.reduce<Date | null>(
          (earliest, row) =>
            row.expiresAt !== null && (earliest === null || row.expiresAt < earliest)
              ? row.expiresAt
              : earliest,
          null,
        ),
      };
    }

    // Every line is settled against the locked figures before anything is written.
    const plan: { sku: string; quantity: number; inventoryId: string }[] = [];
    const short: { path: string; code: string; message: string }[] = [];
    for (const line of lines) {
      const rows = locked.filter((row) => row.offerId === offerBySku.get(line.sku));
      const source = rows.find((row) => row.sellable && row.onHand - row.reserved >= line.quantity);
      if (line.quantity > MAX_STOCK_QUANTITY || source === undefined) {
        short.push(
          rows.length === 0
            ? { path: line.sku, code: 'NOT_TRACKED', message: 'The store keeps no stock of this' }
            : { path: line.sku, code: 'INSUFFICIENT', message: 'There are not enough in stock' },
        );
      } else {
        plan.push({ sku: line.sku, quantity: line.quantity, inventoryId: source.id });
      }
    }
    if (short.length > 0) throw new AppException('INSUFFICIENT_STOCK', { errors: short });

    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
    const held: HeldLine[] = [];
    for (const step of plan) {
      const changed = await transaction.$executeRaw`
        UPDATE inventory
        SET reserved = reserved + ${step.quantity}::int, updated_at = now()
        WHERE id = ${step.inventoryId}::uuid
          AND on_hand - reserved >= ${step.quantity}::int`;
      if (changed !== 1) {
        // Cannot happen while the row is locked. If it does, nothing may be half-held.
        throw new AppException('INSUFFICIENT_STOCK', {
          errors: [
            { path: step.sku, code: 'INSUFFICIENT', message: 'There are not enough in stock' },
          ],
        });
      }
      const reservation = await transaction.stockReservation.create({
        data: {
          inventoryId: step.inventoryId,
          quantity: step.quantity,
          referenceType: reference.type,
          referenceId: reference.id,
          expiresAt,
        },
        select: { id: true },
      });
      held.push({
        reservationId: reservation.id,
        inventoryId: step.inventoryId,
        sku: step.sku,
        quantity: step.quantity,
      });
    }
    await transaction.stockMovement.createMany({
      data: plan.map((step) => ({
        inventoryId: step.inventoryId,
        deltaOnHand: 0,
        deltaReserved: step.quantity,
        reason: 'reservation_made' as const,
        referenceType: reference.type,
        referenceId: reference.id,
      })),
    });
    return { held, created: true, expiresAt };
  }

  private closeByReference(
    given: StockReference,
    as: CloseAs,
    transaction: Db | undefined,
  ): Promise<ClosedHold[]> {
    const reference = StockService.checkedReference(given);
    const filter = Prisma.sql`reference_type = ${reference.type} AND reference_id = ${reference.id}`;
    const options = { skipLocked: false };
    return transaction === undefined
      ? this.prisma.$transaction((own) => this.close(own, filter, as, options))
      : this.close(transaction, filter, as, options);
  }

  /**
   * Closes the active holds that match `filter`, and changes the stock they held.
   *
   * The holds are locked in the order of their ids, and a hold that someone else closed
   * while this statement waited is no longer `active` and is left out. The sweep skips
   * locked holds instead of waiting, so it never stands in the way of a release.
   */
  private async close(
    transaction: Db,
    filter: Prisma.Sql,
    as: CloseAs,
    options: { skipLocked: boolean; limit?: number },
  ): Promise<ClosedHold[]> {
    const limit =
      options.limit === undefined ? Prisma.empty : Prisma.sql`LIMIT ${options.limit}::int`;
    const lock = options.skipLocked ? Prisma.sql`FOR UPDATE SKIP LOCKED` : Prisma.sql`FOR UPDATE`;
    const rows = await transaction.$queryRaw<
      {
        id: string;
        inventoryId: string;
        quantity: number;
        referenceType: string;
        referenceId: string;
      }[]
    >(Prisma.sql`
      WITH due AS (
        SELECT id
        FROM stock_reservations
        WHERE status = 'active' AND ${filter}
        ORDER BY id
        ${limit}
        ${lock}
      )
      UPDATE stock_reservations AS r
      SET status = ${as}::reservation_status, closed_at = now(), updated_at = now()
      FROM due
      WHERE r.id = due.id AND r.status = 'active'
      RETURNING r.id,
                r.inventory_id AS "inventoryId",
                r.qty AS quantity,
                r.reference_type AS "referenceType",
                r.reference_id AS "referenceId"`);
    if (rows.length === 0) return [];

    // One change for each stock record, in the order of their ids, as `reserve` locks them.
    const byInventory = new Map<string, number>();
    for (const row of rows) {
      byInventory.set(row.inventoryId, (byInventory.get(row.inventoryId) ?? 0) + row.quantity);
    }
    const sold = as === 'committed';
    for (const [inventoryId, quantity] of [...byInventory].sort(([a], [b]) => (a < b ? -1 : 1))) {
      await transaction.$executeRaw`
        UPDATE inventory
        SET reserved = reserved - ${quantity}::int,
            on_hand = on_hand - ${sold ? quantity : 0}::int,
            updated_at = now()
        WHERE id = ${inventoryId}::uuid`;
    }
    await transaction.stockMovement.createMany({
      data: rows.map((row) => ({
        inventoryId: row.inventoryId,
        deltaOnHand: sold ? -row.quantity : 0,
        deltaReserved: -row.quantity,
        reason: MOVEMENT_REASON[as],
        referenceType: row.referenceType,
        referenceId: row.referenceId,
      })),
    });
    return rows.map((row) => ({
      reservationId: row.id,
      inventoryId: row.inventoryId,
      quantity: row.quantity,
      reference: { type: row.referenceType, id: row.referenceId },
    }));
  }
}
