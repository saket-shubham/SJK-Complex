import { Injectable } from '@nestjs/common';
import type {
  BasketDelivery,
  BasketDeliveryOption,
  Checkout,
  CheckoutChoices,
  CheckoutIssue,
  Money,
  OrderAddress,
} from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import { PrismaService, type Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import { CartService, basketOf, toCartLine, type AccountCart } from '../cart/index.js';
import { DeliveryService } from '../delivery/index.js';
import {
  amountsOf,
  checkoutIssues,
  effectiveMethod,
  planAddresses,
  pricingHashOf,
  toOrderAddress,
  type AddressFacts,
  type OrderAmounts,
} from './checkout.pricing.js';

type Db = Prisma.TransactionClient;
type Reader = PrismaService | Db;

const ADDRESS_FACTS = {
  id: true,
  fullName: true,
  phone: true,
  line1: true,
  line2: true,
  landmark: true,
  city: true,
  state: true,
  pinCode: true,
  isDefaultShipping: true,
} satisfies Prisma.AddressSelect;

/** An order that can be placed: everything it would copy and charge. */
export interface ReadyOrder {
  shipTo: OrderAddress;
  billTo: OrderAddress;
  method: BasketDeliveryOption;
  /** The method, its charge or the PIN code's entry is sample data. */
  deliveryIsDemo: boolean;
  amounts: OrderAmounts;
  pricingHash: string;
  /** The verified business the order is placed for. `null`: for the buyer alone. */
  businessId: string | null;
}

/** The checkout as the server works it out now. */
export interface CheckoutState {
  cart: AccountCart;
  shipToAddressId: string | null;
  billToAddressId: string | null;
  shipTo: OrderAddress | null;
  billTo: OrderAddress | null;
  delivery: BasketDelivery | null;
  method: BasketDeliveryOption | null;
  issues: CheckoutIssue[];
  /** Set exactly when there are no issues. */
  ready: ReadyOrder | null;
}

const inr = (amountMinor: number): Money => ({ amountMinor, currency: 'INR' });

/**
 * The checkout: the order as it would be placed now.
 *
 * The buyer's choices (addresses, delivery method) are kept with their cart, so a checkout
 * that was left can be picked up again. Everything else is worked out on every read: the
 * prices from the cart, the delivery answer for the chosen address and the whole basket,
 * and the total. Nothing the buyer's browser sends is an amount.
 */
@Injectable()
export class CheckoutService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly carts: CartService,
    private readonly delivery: DeliveryService,
  ) {}

  async view(userId: string): Promise<Checkout> {
    return this.toCheckout(await this.state(this.prisma, userId));
  }

  /** Keeps the buyer's choices and answers with the order as it would now be placed. */
  async choose(userId: string, choices: CheckoutChoices): Promise<Checkout> {
    await this.prisma.$transaction(async (transaction) => {
      // Another account's address is "not found", the same as one that does not exist.
      const addressIds = [choices.shipToAddressId, choices.billToAddressId].filter(
        (id): id is string => id !== null,
      );
      if (addressIds.length > 0) {
        const own = await transaction.address.count({
          where: { id: { in: [...new Set(addressIds)] }, userId },
        });
        if (own !== new Set(addressIds).size) {
          throw new AppException('NOT_FOUND', {
            detail: 'There is no such address in your account.',
          });
        }
      }
      if (choices.deliveryMethodCode !== null) {
        const method = await transaction.deliveryMethod.findUnique({
          where: { code: choices.deliveryMethodCode },
          select: { id: true },
        });
        if (method === null) {
          throw new AppException('VALIDATION_FAILED', {
            errors: [
              {
                path: 'deliveryMethodCode',
                code: 'UNKNOWN',
                message: 'The store has no such delivery method.',
              },
            ],
          });
        }
      }
      await this.carts.keepChoices(transaction, userId, choices);
    });
    return this.view(userId);
  }

  /**
   * The checkout worked out from what `reader` sees. With `lock`, the cart stays locked
   * until the caller's transaction ends: an order is placed from exactly what was read.
   */
  async state(
    reader: Reader,
    userId: string,
    options: { lock?: boolean } = {},
  ): Promise<CheckoutState> {
    const cart = await this.carts.forAccount(reader, userId, options);
    const addresses: AddressFacts[] = await reader.address.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: ADDRESS_FACTS,
    });
    const facts = {
      buyerId: userId,
      lines: cart.lines,
      openOrder: cart.openOrder,
      addresses,
      chosen: cart.choices,
    };
    const plan = planAddresses(facts);
    const delivery =
      plan.shipTo === null || cart.lines.length === 0
        ? null
        : await this.delivery.quoteBasket(plan.shipTo.pinCode, basketOf(cart.lines), reader);
    const method = effectiveMethod(delivery, cart.choices.deliveryMethodCode);
    const issues = checkoutIssues(facts, plan, delivery, method);

    const shipTo = plan.shipTo === null ? null : toOrderAddress(plan.shipTo);
    const billTo = plan.billTo === null ? null : toOrderAddress(plan.billTo);
    let ready: ReadyOrder | null = null;
    if (
      issues.length === 0 &&
      shipTo !== null &&
      billTo !== null &&
      delivery !== null &&
      method !== null &&
      method.charge !== null
    ) {
      const amounts = amountsOf(cart.lines, method.charge.amountMinor);
      ready = {
        shipTo,
        billTo,
        method,
        deliveryIsDemo: method.demo || delivery.demo,
        amounts,
        pricingHash: pricingHashOf({
          buyerId: userId,
          lines: cart.lines,
          shipTo,
          billTo,
          method,
          amounts,
          buyingAs: cart.buyingAs,
        }),
        businessId: cart.buyingAs.business?.id ?? null,
      };
    }
    return {
      cart,
      shipToAddressId: plan.shipTo?.id ?? null,
      billToAddressId: plan.billToAddressId,
      shipTo,
      billTo,
      delivery,
      method,
      issues,
      ready,
    };
  }

  toCheckout(state: CheckoutState): Checkout {
    const subtotal = amountsOf(state.cart.lines, 0).subtotalMinor;
    const deliveryMinor = state.method?.charge?.amountMinor ?? null;
    return {
      lines: state.cart.lines.map(toCartLine),
      shipToAddressId: state.shipToAddressId,
      billToAddressId: state.billToAddressId,
      deliveryMethodCode: state.method?.code ?? state.cart.choices.deliveryMethodCode,
      shipTo: state.shipTo,
      billTo: state.billTo,
      delivery: state.delivery,
      totals: {
        subtotal: inr(subtotal),
        delivery: deliveryMinor === null ? null : inr(deliveryMinor),
        tax: { status: 'not_configured', amount: inr(0) },
        total: deliveryMinor === null ? null : inr(subtotal + deliveryMinor),
      },
      issues: state.issues,
      pricingHash: state.ready?.pricingHash ?? null,
      paymentWindowMinutes: Math.max(1, Math.round(this.config.orders.paymentWindowSeconds / 60)),
      openOrder: state.cart.openOrder,
      buyingAs: state.cart.buyingAs,
    };
  }
}
