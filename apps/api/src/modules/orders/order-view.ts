import {
  orderAddressSchema,
  type Money,
  type Order,
  type OrderActor,
  type OrderLine,
  type OrderPayment,
  type OrderQuoteRef,
  type BusinessRef,
  type Refund,
  type Shipment,
} from '@app/contracts';
import type { Prisma } from '../../platform/database/index.js';
import { SHIPMENT_VIEW, toTrackingEvent } from './tracking-events.js';

/**
 * Where an order came from (Phase 9): the quotation it was made from, and the verified
 * business it was placed for. Only their references and names are read; everything the
 * order charges is its own copy.
 */
export const ORDER_ORIGIN = {
  quote: { select: { id: true, quoteNumber: true } },
  business: { select: { id: true, legalName: true } },
} satisfies Prisma.OrderInclude;

interface OrderOriginRow {
  poReference: string | null;
  quoteRevisionNo: number | null;
  quote: { id: string; quoteNumber: string } | null;
  business: { id: string; legalName: string } | null;
}

/** The purchase-order reference, the quotation and the business of an order, as shown. */
export function originOf(row: OrderOriginRow): {
  poReference: string | null;
  quote: OrderQuoteRef | null;
  business: BusinessRef | null;
} {
  return {
    poReference: row.poReference,
    quote:
      row.quote === null || row.quoteRevisionNo === null
        ? null
        : { id: row.quote.id, quoteNumber: row.quote.quoteNumber, revisionNo: row.quoteRevisionNo },
    business: row.business === null ? null : { id: row.business.id, name: row.business.legalName },
  };
}

/** Everything of an order that its buyer's view is made from. */
export const ORDER_VIEW = {
  items: {
    orderBy: { lineNo: 'asc' },
    include: {
      returnItems: { select: { quantity: true, returned: { select: { state: true } } } },
    },
  },
  history: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
  shipment: { include: SHIPMENT_VIEW },
  document: { select: { number: true } },
  returns: {
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { id: true, state: true, createdAt: true },
  },
  ...ORDER_ORIGIN,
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
    simulated: row.isDemo,
    events: row.events.map(toTrackingEvent),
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
    ...originOf(row),
  };
}
