import type {
  BasketDelivery,
  BasketDeliveryOption,
  BuyingAs,
  CheckoutIssue,
  IndianStateCode,
  OpenOrder,
  OrderAddress,
} from '@app/contracts';
import { sha256Hex } from '../../platform/security/tokens.js';
import { subtotalOf, type PricedLine } from '../cart/index.js';

// The order as it would be placed, worked out from the cart, the buyer's addresses and the
// delivery answer. Nothing here reads a database or a clock, so the same facts always give
// the same order and the same hash: that is what lets the server show an order, be handed
// its hash back, and tell whether anything changed in between.

/** An address of the buyer's address book, as far as an order copies it. */
export interface AddressFacts {
  id: string;
  fullName: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  pinCode: string;
  isDefaultShipping: boolean;
}

export interface CheckoutFacts {
  buyerId: string;
  lines: readonly PricedLine[];
  openOrder: OpenOrder | null;
  addresses: readonly AddressFacts[];
  /** What the buyer chose, as kept with the cart. */
  chosen: {
    shipToAddressId: string | null;
    billToAddressId: string | null;
    deliveryMethodCode: string | null;
  };
}

export interface CheckoutPlan {
  shipTo: AddressFacts | null;
  /** The address for the bill: the one chosen, otherwise the delivery address. */
  billTo: AddressFacts | null;
  /** The chosen billing address when it is still the buyer's; `null`: the delivery address. */
  billToAddressId: string | null;
}

/**
 * Which addresses the order goes to. The delivery address is the one chosen; if none was,
 * or the one chosen was deleted since, the address marked as the default for delivery; if
 * there is no such mark, the buyer's only address. Otherwise none: the buyer must choose.
 */
export function planAddresses(facts: Pick<CheckoutFacts, 'addresses' | 'chosen'>): CheckoutPlan {
  const { addresses, chosen } = facts;
  const byId = (id: string | null): AddressFacts | undefined =>
    id === null ? undefined : addresses.find((address) => address.id === id);
  const shipTo =
    byId(chosen.shipToAddressId) ??
    addresses.find((address) => address.isDefaultShipping) ??
    (addresses.length === 1 ? addresses[0] : undefined) ??
    null;
  const billChoice = byId(chosen.billToAddressId);
  return {
    shipTo,
    billTo: billChoice ?? shipTo,
    billToAddressId: billChoice?.id ?? null,
  };
}

/** The address as an order keeps it: a copy, with nothing that points back at the book. */
export function toOrderAddress(address: AddressFacts): OrderAddress {
  return {
    fullName: address.fullName,
    phone: address.phone,
    line1: address.line1,
    line2: address.line2,
    landmark: address.landmark,
    city: address.city,
    state: address.state as IndianStateCode,
    pinCode: address.pinCode,
    country: 'IN',
  };
}

/**
 * The method the order would go by. The one chosen, if this order can go by it. When none
 * was chosen and exactly one can be, that one: there is nothing to choose between.
 */
export function effectiveMethod(
  delivery: BasketDelivery | null,
  chosenCode: string | null,
): BasketDeliveryOption | null {
  if (delivery === null) return null;
  const selectable = delivery.methods.filter((method) => method.selectable);
  if (chosenCode !== null) return selectable.find((method) => method.code === chosenCode) ?? null;
  return selectable.length === 1 ? (selectable[0] ?? null) : null;
}

/** What stands between the buyer and placing the order, in the order they would meet it. */
export function checkoutIssues(
  facts: Pick<CheckoutFacts, 'lines' | 'openOrder' | 'chosen'>,
  plan: CheckoutPlan,
  delivery: BasketDelivery | null,
  method: BasketDeliveryOption | null,
): CheckoutIssue[] {
  const issues: CheckoutIssue[] = [];
  if (facts.openOrder !== null) {
    issues.push({
      code: 'ORDER_OPEN',
      message: `Your order ${facts.openOrder.orderNumber} is waiting for payment. Cancel it, or wait until its time is up, before placing another.`,
    });
  }
  if (facts.lines.length === 0) {
    issues.push({ code: 'CART_EMPTY', message: 'Your cart is empty.' });
    return issues;
  }
  if (facts.lines.some((line) => line.issue !== null)) {
    issues.push({
      code: 'CART_LINE',
      message: 'A line of your cart cannot be ordered as it stands. Put it right in your cart.',
    });
  }
  if (plan.shipTo === null) {
    issues.push({ code: 'NO_ADDRESS', message: 'Choose the address to deliver to.' });
    return issues;
  }
  if (delivery === null) return issues;
  if (!delivery.serviceable) {
    issues.push({
      code: 'NOT_DELIVERED_TO',
      message: `The store does not deliver to PIN code ${delivery.pincode}. Choose another address.`,
    });
    return issues;
  }
  if (method !== null) return issues;
  if (!delivery.methods.some((option) => option.selectable)) {
    issues.push({
      code: 'NO_DELIVERY_METHOD',
      message:
        delivery.methods.length === 0
          ? 'The store has set no delivery charge for this address yet, so this order cannot be placed.'
          : 'None of the store’s delivery methods can take this order to this address.',
    });
  } else if (facts.chosen.deliveryMethodCode === null) {
    issues.push({ code: 'METHOD_NOT_CHOSEN', message: 'Choose a delivery method.' });
  } else {
    issues.push({
      code: 'METHOD_NOT_AVAILABLE',
      message:
        'The delivery method you chose cannot take this order to this address. Choose another.',
    });
  }
  return issues;
}

/** The amounts of an order, in paise. Tax is zero: no tax treatment is approved (D6). */
export interface OrderAmounts {
  subtotalMinor: number;
  deliveryMinor: number;
  taxMinor: 0;
  totalMinor: number;
}

export function amountsOf(lines: readonly PricedLine[], deliveryMinor: number): OrderAmounts {
  const subtotalMinor = subtotalOf(lines);
  return { subtotalMinor, deliveryMinor, taxMinor: 0, totalMinor: subtotalMinor + deliveryMinor };
}

/**
 * The hash of an order as it would be placed: SHA-256 over everything an order copies and
 * charges. Arrays, in a fixed order, so that the same order always gives the same text.
 * A change of any price, quantity, name, address, method or charge gives another hash, and
 * so does a change of for whom the order is priced and placed (Phase 9): a buyer who was
 * shown an order as a business buyer and is none any more, or the other way round, is shown
 * the order again.
 */
export function pricingHashOf(order: {
  buyerId: string;
  lines: readonly PricedLine[];
  shipTo: OrderAddress;
  billTo: OrderAddress;
  method: { code: string; name: string };
  amounts: OrderAmounts;
  buyingAs: BuyingAs;
}): string {
  const address = (a: OrderAddress): unknown[] => [
    a.fullName,
    a.phone,
    a.line1,
    a.line2,
    a.landmark,
    a.city,
    a.state,
    a.pinCode,
    a.country,
  ];
  const canonical = [
    'order/2',
    order.buyerId,
    order.lines.map((line) => [
      line.source.offerId,
      line.source.sellerId,
      line.source.sku,
      line.source.title,
      line.source.variantName,
      line.source.packQuantity,
      line.source.packUnit,
      line.source.quantity,
      line.unitPriceMinor,
      line.lineTotalMinor,
    ]),
    address(order.shipTo),
    address(order.billTo),
    [order.method.code, order.method.name],
    [
      order.amounts.subtotalMinor,
      order.amounts.deliveryMinor,
      order.amounts.taxMinor,
      order.amounts.totalMinor,
    ],
    [order.buyingAs.audience, order.buyingAs.business?.id ?? null],
  ];
  return sha256Hex(JSON.stringify(canonical));
}
