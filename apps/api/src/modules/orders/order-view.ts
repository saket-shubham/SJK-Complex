import {
  orderAddressSchema,
  type Money,
  type Order,
  type OrderActor,
  type OrderLine,
  type OrderPayment,
  type Refund,
  type Shipment,
} from '@app/contracts';
import type { Prisma } from '../../platform/database/index.js';

/** Everything of an order that its buyer's view is made from. */
export const ORDER_VIEW = {
  items: {
    orderBy: { lineNo: 'asc' },
    include: {
      returnItems: { select: { quantity: true, returned: { select: { state: true } } } },
    },
  },
  history: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  shipment: true,
  document: { select: { number: true } },
  returns: {
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true, state: true, createdAt: true },
  },
} satisfies Prisma.OrderInclude;
export type OrderViewRow = Prisma.OrderGetPayload<{ include: typeof ORDER_VIEW }>;
type ItemRow = OrderViewRow['items'][number];
type ShipmentRow = NonNullable<OrderViewRow['shipment']>;

export const inr = (amountMinor: bigint): Money => ({
  amountMinor: Number(amountMinor),
  currency: 'INR',
});

const DAY_MS = 86_400_000;

/**
 * Until when a return may be asked for: so many days after delivery. `null` for an order
 * that was not delivered, and where the store takes no returns (0 days).
 */
export function returnWindowEnd(
  order: { status: string; closedAt: Date | null },
  windowDays: number,
): Date | null {
  if (order.status !== 'delivered' || order.closedAt === null || windowDays <= 0) return null;
  return new Date(order.closedAt.getTime() + windowDays * DAY_MS);
}

/** How many packs of a line are in a return that was not refused. */
export function returnedQuantity(item: Pick<ItemRow, 'returnItems'>): number {
  return item.returnItems
    .filter((one) => one.returned.state !== 'rejected')
    .reduce((total, one) => total + one.quantity, 0);
}

/** A line as it was placed. The order's own copy: no product or price is read for it. */
export function toLine(item: Omit<ItemRow, 'returnItems'>): Omit<OrderLine, 'returnableQuantity'> {
  return {
    lineNo: item.lineNo,
    sku: item.sku,
    title: item.title,
    variantName: item.variantName,
    pack: { quantity: item.packQuantity, unit: item.packUnit },
    demo: item.isDemo,
    quantity: item.quantity,
    unitPrice: inr(item.unitPriceMinor),
    lineTotal: inr(item.lineTotalMinor),
  };
}

export function toShipment(row: ShipmentRow): Shipment {
  return {
    state: row.state,
    carrier: row.carrier,
    trackingRef: row.trackingRef,
    createdAt: row.createdAt.toISOString(),
    shippedAt: row.shippedAt?.toISOString() ?? null,
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
  };
}

/** Who took a step, as far as the buyer is told: themselves, the store, or nobody. */
export function actorOf(actorId: string | null, buyerId: string): OrderActor {
  if (actorId === null) return 'system';
  return actorId === buyerId ? 'buyer' : 'store';
}

export function totalsOf(
  row: Pick<OrderViewRow, 'subtotalMinor' | 'deliveryMinor' | 'taxMinor' | 'totalMinor'>,
): Order['totals'] {
  return {
    subtotal: inr(row.subtotalMinor),
    delivery: inr(row.deliveryMinor),
    tax: { status: 'not_configured', amount: inr(row.taxMinor) },
    total: inr(row.totalMinor),
  };
}

/** True when a line or the delivery charge of the order was sample data. */
export function isDemoOrder(row: {
  deliveryIsDemo: boolean;
  items: readonly { isDemo: boolean }[];
}): boolean {
  return row.deliveryIsDemo || row.items.some((item) => item.isDemo);
}

/** An order as its buyer sees it. Everything shown is the order's own copy. */
export function toOrder(
  row: OrderViewRow,
  money: { payment: OrderPayment; refunds: Refund[] },
  returnWindowDays: number,
  now: Date,
): Order {
  const windowEnd = returnWindowEnd(row, returnWindowDays);
  const returnable = windowEnd !== null && windowEnd > now;
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    status: row.status,
    placedAt: row.placedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    closedAt: row.closedAt?.toISOString() ?? null,
    lines: row.items.map((item) => ({
      ...toLine(item),
      returnableQuantity: returnable ? Math.max(0, item.quantity - returnedQuantity(item)) : 0,
    })),
    shipTo: orderAddressSchema.parse(row.shipTo),
    billTo: orderAddressSchema.parse(row.billTo),
    delivery: {
      code: row.deliveryMethodCode,
      name: row.deliveryMethodName,
      demo: row.deliveryIsDemo,
    },
    totals: totalsOf(row),
    payment: money.payment,
    shipment: row.shipment === null ? null : toShipment(row.shipment),
    timeline: row.history.map((step) => ({
      status: step.toStatus,
      at: step.createdAt.toISOString(),
      by: actorOf(step.actorId, row.buyerId),
    })),
    canCancel: row.status === 'pending_payment' || row.status === 'confirmed',
    summaryNumber: row.document?.number ?? null,
    refunds: money.refunds,
    returns: row.returns.map((one) => ({
      id: one.id,
      state: one.state,
      createdAt: one.createdAt.toISOString(),
    })),
    returnWindowEndsAt: windowEnd?.toISOString() ?? null,
  };
}
