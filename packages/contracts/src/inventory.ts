import { z } from 'zod';
import { skuSchema } from './catalogue.js';
import { changeReasonSchema, publicationStateSchema } from './catalogue-admin.js';
import { pincodeSchema } from './delivery.js';

// Stock as staff manage it: warehouses, the stock of each size in each warehouse, the history
// of every change, and the stock that is held back for something not yet paid for.
//
// Quantities are in packs, the unit a price is for. What can be sold is `onHand - reserved`;
// it is worked out, never stored. Nothing here is sent to the public: a product page learns
// only whether a size is in stock (`availabilitySchema` in catalogue.ts).

// --- Warehouses ---------------------------------------------------------------------------

export const WAREHOUSE_STATUSES = ['active', 'inactive'] as const;
export const warehouseStatusSchema = z.enum(WAREHOUSE_STATUSES);
export type WarehouseStatus = z.infer<typeof warehouseStatusSchema>;

export const WAREHOUSE_STATUS_LABELS: Record<WarehouseStatus, string> = {
  active: 'In use',
  inactive: 'Not in use',
};

/** A warehouse's own short code: capitals and digits joined by single hyphens. */
export const warehouseCodeSchema = z
  .string()
  .min(2)
  .max(20)
  .regex(/^[A-Z0-9]+(?:-[A-Z0-9]+)*$/, 'must be capitals and digits joined by single hyphens');

export const adminWarehouseSchema = z.object({
  id: z.uuid(),
  code: warehouseCodeSchema,
  name: z.string(),
  pincode: pincodeSchema,
  status: warehouseStatusSchema,
  /** Sample data. A page that shows it says so. */
  demo: z.boolean(),
  /** How many stock records it holds. */
  stockRecords: z.int().nonnegative(),
});
export type AdminWarehouse = z.infer<typeof adminWarehouseSchema>;

/** `GET /admin/warehouses`, by code. */
export const adminWarehouseListSchema = z.object({ items: z.array(adminWarehouseSchema) });
export type AdminWarehouseList = z.infer<typeof adminWarehouseListSchema>;

const warehouseWording = {
  name: z.string().trim().min(2).max(100),
  pincode: pincodeSchema,
};

/** Body of `POST /admin/warehouses`. The code cannot be changed afterwards. */
export const warehouseCreateSchema = z.object({ code: warehouseCodeSchema, ...warehouseWording });
export type WarehouseCreate = z.infer<typeof warehouseCreateSchema>;

/** Body of `PATCH /admin/warehouses/:id`. */
export const warehouseUpdateSchema = z.object({
  ...warehouseWording,
  status: warehouseStatusSchema,
});
export type WarehouseUpdate = z.infer<typeof warehouseUpdateSchema>;

// --- Stock records ------------------------------------------------------------------------

/** The most packs one stock record or one change may hold. */
export const MAX_STOCK_QUANTITY = 1_000_000;

const quantitySchema = z.int().min(0).max(MAX_STOCK_QUANTITY);

/** How a stock record stands, for staff. */
export const STOCK_STATES = ['in_stock', 'low', 'out'] as const;
export const stockStateSchema = z.enum(STOCK_STATES);
export type StockState = z.infer<typeof stockStateSchema>;

/**
 * The words are about what can be sold, not about what is on the shelf: a record whose
 * every pack is held back for an order has stock and yet "none available".
 */
export const STOCK_STATE_LABELS: Record<StockState, string> = {
  in_stock: 'Available',
  low: 'Low',
  out: 'None available',
};

/**
 * `out` when nothing can be sold, `low` when what can be sold is at or below the level staff
 * set for the record (a level of 0 means "never flag"), otherwise `in_stock`.
 */
export function stockStateOf(record: {
  onHand: number;
  reserved: number;
  lowStockThreshold: number;
}): StockState {
  const available = record.onHand - record.reserved;
  if (available <= 0) return 'out';
  if (record.lowStockThreshold > 0 && available <= record.lowStockThreshold) return 'low';
  return 'in_stock';
}

/** The size or pack a stock record is of. */
export const stockItemSchema = z.object({
  sku: z.string(),
  productId: z.uuid(),
  productTitle: z.string(),
  /** What tells the size from the others of its product. */
  variantName: z.string().nullable(),
  /** A sample product. A page that shows its code says so in words. */
  demo: z.boolean(),
  publicationState: publicationStateSchema,
});
export type StockItem = z.infer<typeof stockItemSchema>;

const stockRecordFields = {
  id: z.uuid(),
  warehouse: z.object({
    id: z.uuid(),
    code: z.string(),
    name: z.string(),
    status: warehouseStatusSchema,
  }),
  item: stockItemSchema,
  /** Packs in the warehouse. */
  onHand: z.int().nonnegative(),
  /** Packs held back for something not yet paid for. Never more than `onHand`. */
  reserved: z.int().nonnegative(),
  /** `onHand - reserved`: what can still be sold. */
  available: z.int().nonnegative(),
  lowStockThreshold: z.int().nonnegative(),
  state: stockStateSchema,
  updatedAt: z.iso.datetime(),
};

/** One stock record in the staff list. */
export const adminStockRecordSchema = z.object(stockRecordFields);
export type AdminStockRecord = z.infer<typeof adminStockRecordSchema>;

/** Query of `GET /admin/inventory`. */
export const adminStockListQuerySchema = z.object({
  /** Part of a product code or of a title. */
  q: z.string().trim().min(1).max(100).optional(),
  /** Only records that are low, or that have nothing available. */
  state: z.enum(['low', 'out']).optional(),
  warehouseId: z.uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type AdminStockListQuery = z.infer<typeof adminStockListQuerySchema>;

/** `GET /admin/inventory`, by product code. */
export const adminStockPageSchema = z.object({
  items: z.array(adminStockRecordSchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(100),
  total: z.int().nonnegative(),
  /** Across every record, whatever the filter: how many are low and how many have none. */
  counts: z.object({ low: z.int().nonnegative(), out: z.int().nonnegative() }),
  /** Sizes of published products that are on sale and have no stock record anywhere. */
  untracked: z.int().nonnegative(),
});
export type AdminStockPage = z.infer<typeof adminStockPageSchema>;

/** Body of `POST /admin/inventory`: start keeping stock of a size in a warehouse. */
export const stockTrackSchema = z.object({
  sku: skuSchema,
  warehouseId: z.uuid(),
  /** Packs in the warehouse now. */
  openingQuantity: quantitySchema.default(0),
  lowStockThreshold: quantitySchema.default(0),
});
export type StockTrack = z.infer<typeof stockTrackSchema>;

/** Body of `PATCH /admin/inventory/:id`. */
export const stockThresholdSchema = z.object({ lowStockThreshold: quantitySchema });
export type StockThreshold = z.infer<typeof stockThresholdSchema>;

/**
 * How an adjustment changes the packs on hand: `add` and `remove` by a number, `set` to the
 * number that was counted.
 */
export const STOCK_ADJUSTMENT_KINDS = ['add', 'remove', 'set'] as const;
export const stockAdjustmentKindSchema = z.enum(STOCK_ADJUSTMENT_KINDS);
export type StockAdjustmentKind = z.infer<typeof stockAdjustmentKindSchema>;

export const STOCK_ADJUSTMENT_KIND_LABELS: Record<StockAdjustmentKind, string> = {
  add: 'Add packs',
  remove: 'Take packs off',
  set: 'Set to a counted number',
};

/** Why staff changed the packs on hand. */
export const STOCK_ADJUSTMENT_REASONS = [
  'received',
  'count_correction',
  'damaged',
  'lost',
  'returned_to_supplier',
  'customer_return',
  'other',
] as const;
export const stockAdjustmentReasonSchema = z.enum(STOCK_ADJUSTMENT_REASONS);
export type StockAdjustmentReason = z.infer<typeof stockAdjustmentReasonSchema>;

/** Every reason a movement can carry: the staff's reasons and the system's own. */
export const STOCK_MOVEMENT_REASONS = [
  'opening',
  ...STOCK_ADJUSTMENT_REASONS,
  'reservation_made',
  'reservation_released',
  'reservation_expired',
  'sale',
] as const;
export const stockMovementReasonSchema = z.enum(STOCK_MOVEMENT_REASONS);
export type StockMovementReason = z.infer<typeof stockMovementReasonSchema>;

export const STOCK_MOVEMENT_REASON_LABELS: Record<StockMovementReason, string> = {
  opening: 'Opening quantity',
  received: 'Received from a supplier',
  count_correction: 'Corrected after a count',
  damaged: 'Damaged',
  lost: 'Lost',
  returned_to_supplier: 'Returned to a supplier',
  customer_return: 'Returned by a customer',
  other: 'Other',
  reservation_made: 'Held back',
  reservation_released: 'Hold released',
  reservation_expired: 'Hold ran out of time',
  sale: 'Sold',
};

/** Body of `POST /admin/inventory/:id/adjust`. */
export const stockAdjustSchema = z
  .object({
    kind: stockAdjustmentKindSchema,
    quantity: quantitySchema,
    reason: stockAdjustmentReasonSchema,
    /** What happened, in the member of staff's own words. Kept in the history. */
    note: changeReasonSchema.max(300),
  })
  .superRefine((value, context) => {
    if (value.kind !== 'set' && value.quantity === 0) {
      context.addIssue({
        code: 'custom',
        path: ['quantity'],
        message: 'Enter how many packs, at least 1',
      });
    }
  });
export type StockAdjust = z.infer<typeof stockAdjustSchema>;

/** One line of a stock record's history. */
export const stockMovementSchema = z.object({
  id: z.uuid(),
  at: z.iso.datetime(),
  deltaOnHand: z.int(),
  deltaReserved: z.int(),
  /** A string, not the enum, so that an older page still lists movements of a newer kind. */
  reason: z.string(),
  note: z.string().nullable(),
  /** What the movement was for, when it was for something: a held order, for one. */
  reference: z.object({ type: z.string(), id: z.string() }).nullable(),
  /** The member of staff who made the change. `null` for the system. */
  actor: z.object({ id: z.uuid(), label: z.string() }).nullable(),
});
export type StockMovement = z.infer<typeof stockMovementSchema>;

export const RESERVATION_STATUSES = ['active', 'committed', 'released', 'expired'] as const;
export const reservationStatusSchema = z.enum(RESERVATION_STATUSES);
export type ReservationStatus = z.infer<typeof reservationStatusSchema>;

export const RESERVATION_STATUS_LABELS: Record<ReservationStatus, string> = {
  active: 'Holding',
  committed: 'Sold',
  released: 'Released',
  expired: 'Ran out of time',
};

/** Packs held back for an order: until it is paid for, and then until it is sent. */
export const stockReservationSchema = z.object({
  id: z.uuid(),
  quantity: z.int().positive(),
  status: reservationStatusSchema,
  reference: z.object({ type: z.string(), id: z.string() }),
  createdAt: z.iso.datetime(),
  /** When the hold runs out. `null` for a paid order: its goods are held until they are sent. */
  expiresAt: z.iso.datetime().nullable(),
  closedAt: z.iso.datetime().nullable(),
});
export type StockReservation = z.infer<typeof stockReservationSchema>;

/** Query of `GET /admin/inventory/:id`: which page of the history. */
export const stockDetailQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type StockDetailQuery = z.infer<typeof stockDetailQuerySchema>;

/** One stock record with its holds and its history. */
export const adminStockDetailSchema = z.object({
  ...stockRecordFields,
  /** The holds that are still in force, the one that runs out first at the top. */
  reservations: z.array(stockReservationSchema),
  /** The history, newest first. */
  movements: z.object({
    items: z.array(stockMovementSchema),
    page: z.int().min(1),
    pageSize: z.int().min(1).max(100),
    total: z.int().nonnegative(),
  }),
  /**
   * What the whole history adds up to. It must equal `onHand` and `reserved`; `reconciled`
   * says whether it does.
   */
  historyTotals: z.object({ onHand: z.int(), reserved: z.int() }),
  reconciled: z.boolean(),
});
export type AdminStockDetail = z.infer<typeof adminStockDetailSchema>;

/** A size that is on sale and has no stock record. */
export const untrackedItemSchema = stockItemSchema;
export type UntrackedItem = z.infer<typeof untrackedItemSchema>;

/** Query of `GET /admin/inventory/untracked`. */
export const untrackedListQuerySchema = z.object({
  /** Part of a product code. */
  q: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type UntrackedListQuery = z.infer<typeof untrackedListQuerySchema>;

/** `GET /admin/inventory/untracked`, by product code. */
export const untrackedPageSchema = z.object({
  items: z.array(untrackedItemSchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(100),
  total: z.int().nonnegative(),
});
export type UntrackedPage = z.infer<typeof untrackedPageSchema>;

/** A stock record whose numbers and history do not agree. There should never be one. */
export const stockDifferenceSchema = z.object({
  inventoryId: z.uuid(),
  sku: z.string(),
  onHand: z.int(),
  historyOnHand: z.int(),
  reserved: z.int(),
  historyReserved: z.int(),
  /** Packs the holds in force add up to. It must equal `reserved`. */
  heldByReservations: z.int(),
});
export type StockDifference = z.infer<typeof stockDifferenceSchema>;

/** `GET /admin/inventory/reconciliation`: every record checked against its history. */
export const stockReconciliationSchema = z.object({
  checkedAt: z.iso.datetime(),
  /** How many stock records were checked. */
  records: z.int().nonnegative(),
  /** The first hundred that do not agree. Empty when all is well. */
  differences: z.array(stockDifferenceSchema),
});
export type StockReconciliation = z.infer<typeof stockReconciliationSchema>;
