import { Injectable } from '@nestjs/common';
import {
  MAX_CART_LINES,
  quantityProblem,
  quantityRuleText,
  type BasketDelivery,
  type BuyingAs,
  type Cart,
  type CartItemAdd,
  type CartItemUpdate,
  type CartMergeResponse,
  type OpenOrder,
  type PricingAudience,
} from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import { PrismaService, Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import { randomToken, sha256Hex } from '../../platform/security/tokens.js';
import { BusinessService } from '../business/index.js';
import { ON_SALE_VARIANT, PUBLIC_PRODUCT, SELLING_OFFER } from '../catalogue/index.js';
import { DeliveryService } from '../delivery/index.js';
import { STOCK_FOR_AVAILABILITY, holdableOf } from '../inventory/index.js';
import {
  EMPTY_CART,
  priceLine,
  subtotalOf,
  toCart,
  unitPriceOf,
  type LineSource,
  type PricedLine,
} from './cart.pricing.js';

type Db = Prisma.TransactionClient;
type Reader = PrismaService | Db;

/**
 * Who is asking. A signed-in caller's cart is their account's. Anyone else's is the one
 * their browser's cart cookie names, if it names one.
 */
export interface CartCaller {
  userId: string | undefined;
  /** The value of the cart cookie, as the browser sent it. */
  guestToken: string | undefined;
}

/** The choices kept with a cart for its checkout. */
export interface CartChoices {
  shipToAddressId: string | null;
  billToAddressId: string | null;
  deliveryMethodCode: string | null;
}

/** An account's cart as the checkout needs it. */
export interface AccountCart {
  /** `null` when the account has no cart yet. */
  cartId: string | null;
  choices: CartChoices;
  lines: PricedLine[];
  openOrder: OpenOrder | null;
  /** For whom the lines were priced: a verified business of the buyer's, or nobody else. */
  buyingAs: BuyingAs;
}

export interface CartChange {
  cart: Cart;
  /** Set when a cart was made for a visitor, or its time extended: the cookie to set. */
  guestToken?: string;
}

/**
 * Every quantity price of an offer, lowest quantity first: those anyone may have and those
 * kept for verified businesses. Which of them apply is decided for each buyer by `bandsOf`;
 * a price for businesses never reaches anybody else.
 */
const EVERY_TIER = {
  orderBy: { minQty: 'asc' },
} satisfies Prisma.Offer$tiersArgs;

const WITH_OFFER = {
  offer: {
    include: {
      tiers: EVERY_TIER,
      inventory: STOCK_FOR_AVAILABILITY,
      variant: { include: { product: { select: { slug: true, title: true, isDemo: true } } } },
    },
  },
} satisfies Prisma.CartItemInclude;
type ItemRow = Prisma.CartItemGetPayload<{ include: typeof WITH_OFFER }>;
type OfferRow = ItemRow['offer'];

const LINE_ORDER = [
  { createdAt: 'asc' },
  { id: 'asc' },
] satisfies Prisma.CartItemOrderByWithRelationInput[];

const NO_SUCH_LINE = 'There is no such line in your cart.';

/**
 * "The store cannot supply that": a sentence that says so and never how many packs there
 * are. It names the quantity, which is what the buyer can change.
 */
function insufficient(message: string): AppException {
  return new AppException('INSUFFICIENT_STOCK', {
    detail: message,
    errors: [{ path: 'quantity', code: 'INSUFFICIENT', message }],
  });
}
const NO_CHOICES: CartChoices = {
  shipToAddressId: null,
  billToAddressId: null,
  deliveryMethodCode: null,
};

/**
 * The quantity prices that apply to a buyer: everybody's, and for a business buyer those
 * kept for verified businesses as well. For anybody else the second list is empty.
 */
function bandsOf(
  tiers: readonly {
    audience: PricingAudience;
    minQty: number;
    maxQty: number | null;
    tierPriceMinor: bigint;
  }[],
  audience: PricingAudience,
): Pick<LineSource, 'bands' | 'businessBands'> {
  const bandsFor = (wanted: PricingAudience) =>
    tiers
      .filter((tier) => tier.audience === wanted)
      .map((tier) => ({
        minQuantity: tier.minQty,
        maxQuantity: tier.maxQty,
        priceMinor: Number(tier.tierPriceMinor),
      }));
  return {
    bands: bandsFor('all'),
    businessBands: audience === 'business' ? bandsFor('business') : [],
  };
}

function sourceOf(
  item: { id: string; quantity: number; seenPriceMinor: bigint },
  offer: OfferRow,
  sold: boolean,
  audience: PricingAudience,
): LineSource {
  const { variant } = offer;
  return {
    id: item.id,
    offerId: offer.id,
    quantity: item.quantity,
    seenPriceMinor: Number(item.seenPriceMinor),
    sold,
    sellerId: offer.sellerId,
    basePriceMinor: Number(offer.unitPriceMinor),
    minQuantity: offer.minQty,
    quantityStep: offer.qtyStep,
    ...bandsOf(offer.tiers, audience),
    stock: offer.inventory,
    sku: variant.canonicalSku,
    variantName: variant.name,
    packUnit: variant.packUnit,
    packQuantity: variant.packQuantity,
    attributes: variant.attributes,
    weightG: variant.shippingWeightG,
    lengthMm: variant.shippingLengthMm,
    title: variant.product.title,
    slug: variant.product.slug,
    demo: variant.product.isDemo,
  };
}

/**
 * Carts (docs/adr/0020-cart-checkout-and-orders-as-built.md).
 *
 * A cart holds product codes and quantities. Every price in an answer is worked out here,
 * at the moment of the answer, from the offer as it is now and the prices anyone may have;
 * nothing a caller sends sets a price, and nothing stored in a cart is charged.
 *
 * - For whom a cart is priced is asked of the business module on every read: an active
 *   member of an approved business also has the prices kept for verified businesses, and
 *   pays the lowest that applies. Anybody else is priced as before. When that answer
 *   changes, the price of a line changes, and the buyer is told so like any other change.
 * - A line is only ever reached through the caller's own cart: another cart's line is "not
 *   found", the same as one that does not exist.
 * - A quantity is checked when it is set (the size's minimum and step, and whether the store
 *   could hold so many now) and again every time the cart is read, because the size's terms
 *   and the stock may have changed since. A line that no longer passes is kept and marked,
 *   so the buyer can see what happened and put it right.
 * - What is on sale is decided by the catalogue's own conditions, never by a second version
 *   of them here.
 * - Changes lock the cart's row, so that two requests for one cart run one after the other.
 */
@Injectable()
export class CartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly delivery: DeliveryService,
    private readonly business: BusinessService,
  ) {}

  // --- Reading -------------------------------------------------------------------------

  async read(caller: CartCaller): Promise<Cart> {
    return this.readWith(this.prisma, caller);
  }

  /** How many lines the caller's cart has. */
  async count(caller: CartCaller): Promise<number> {
    const cartId = await this.cartIdOf(this.prisma, caller);
    return cartId === null ? 0 : this.prisma.cartItem.count({ where: { cartId } });
  }

  /** What delivering the lines that can be ordered to a PIN code would cost. */
  async deliveryEstimate(caller: CartCaller, pincode: string): Promise<BasketDelivery> {
    const cartId = await this.cartIdOf(this.prisma, caller);
    const openOrder = await this.openOrderOf(this.prisma, caller.userId);
    const { audience } = await this.business.buyerStanding(caller.userId, this.prisma);
    const lines =
      cartId === null ? [] : await this.priced(this.prisma, cartId, openOrder === null, audience);
    return this.delivery.quoteBasket(pincode, basketOf(lines));
  }

  /**
   * An account's cart with its prices, for the checkout. With `lock`, the cart's row is
   * locked until the caller's transaction ends, so nothing changes under an order that is
   * being placed from it.
   */
  async forAccount(
    reader: Reader,
    userId: string,
    options: { lock?: boolean } = {},
  ): Promise<AccountCart> {
    const cart = await reader.cart.findFirst({
      where: { userId, status: 'active' },
      select: {
        id: true,
        shipToAddressId: true,
        billToAddressId: true,
        deliveryMethodCode: true,
      },
    });
    if (cart !== null && options.lock === true) await this.lock(reader, cart.id);
    const openOrder = await this.openOrderOf(reader, userId);
    const buyingAs = await this.business.buyerStanding(userId, reader);
    return {
      cartId: cart?.id ?? null,
      choices:
        cart === null
          ? NO_CHOICES
          : {
              shipToAddressId: cart.shipToAddressId,
              billToAddressId: cart.billToAddressId,
              deliveryMethodCode: cart.deliveryMethodCode,
            },
      lines:
        cart === null
          ? []
          : await this.priced(reader, cart.id, openOrder === null, buyingAs.audience),
      openOrder,
      buyingAs,
    };
  }

  /** Keeps what the buyer chose at checkout with their cart. Makes the cart if need be. */
  async keepChoices(transaction: Db, userId: string, choices: CartChoices): Promise<void> {
    const cartId = await this.accountCartId(transaction, userId);
    await transaction.cart.update({ where: { id: cartId }, data: choices });
  }

  /**
   * Records that the buyer has been shown each line's price as it is now. Called when an
   * order is placed and when the buyer says so on the cart page.
   */
  async markPricesSeen(transaction: Db, lines: readonly PricedLine[]): Promise<void> {
    for (const line of lines) {
      if (line.priceWasMinor === null || line.unitPriceMinor === null) continue;
      await transaction.cartItem.update({
        where: { id: line.source.id },
        data: { seenPriceMinor: BigInt(line.unitPriceMinor) },
      });
    }
  }

  // --- Changing ------------------------------------------------------------------------

  /** Adds packs of a size. What the cart already holds of the size is added to. */
  async add(caller: CartCaller, body: CartItemAdd): Promise<CartChange> {
    const guestToken = await this.prisma.$transaction(async (transaction) => {
      const variant = await transaction.variant.findFirst({
        where: { AND: [ON_SALE_VARIANT, { canonicalSku: body.sku }], product: PUBLIC_PRODUCT },
        select: { offers: { ...SELLING_OFFER, include: { tiers: EVERY_TIER } } },
      });
      const offer = variant?.offers[0];
      if (offer === undefined) {
        throw new AppException('NOT_FOUND', { detail: 'There is no such size in the store.' });
      }
      if (offer.saleMode !== 'buy') {
        throw new AppException('CONFLICT', {
          detail: 'This size is sold on quotation only and cannot be put in a cart.',
        });
      }

      const { cartId, guestToken: token } = await this.cartFor(transaction, caller);
      const existing = await transaction.cartItem.findUnique({
        where: { cartId_offerId: { cartId, offerId: offer.id } },
        select: { id: true, quantity: true },
      });
      if (existing === null) {
        const lines = await transaction.cartItem.count({ where: { cartId } });
        if (lines >= MAX_CART_LINES) {
          throw new AppException('CONFLICT', {
            detail: `A cart holds at most ${MAX_CART_LINES} different sizes. Remove one to add another.`,
          });
        }
      }

      const quantity = (existing?.quantity ?? 0) + body.quantity;
      await this.checkQuantity(transaction, offer, quantity, existing !== null);
      const { audience } = await this.business.buyerStanding(caller.userId, transaction);
      const seenPriceMinor = BigInt(
        unitPriceOf(
          { basePriceMinor: Number(offer.unitPriceMinor), ...bandsOf(offer.tiers, audience) },
          quantity,
        ),
      );
      if (existing === null) {
        await transaction.cartItem.create({
          data: { cartId, offerId: offer.id, quantity, seenPriceMinor },
        });
      } else {
        await transaction.cartItem.update({
          where: { id: existing.id },
          data: { quantity, seenPriceMinor },
        });
      }
      return token;
    });

    const cart = await this.read({
      userId: caller.userId,
      guestToken: guestToken ?? caller.guestToken,
    });
    return guestToken === undefined ? { cart } : { cart, guestToken };
  }

  /** Sets the quantity of one line. */
  async update(caller: CartCaller, itemId: string, body: CartItemUpdate): Promise<Cart> {
    await this.prisma.$transaction(async (transaction) => {
      const cartId = await this.lockedCartId(transaction, caller);
      const item = await transaction.cartItem.findFirst({
        where: { id: itemId, cartId },
        include: WITH_OFFER,
      });
      if (item === null) throw new AppException('NOT_FOUND', { detail: NO_SUCH_LINE });

      const sold = await this.soldOffers(transaction, [item.offer]);
      if (!sold.has(item.offerId)) {
        throw new AppException('CONFLICT', {
          detail: 'This size is no longer sold in the store. Remove the line.',
        });
      }
      await this.checkQuantity(transaction, item.offer, body.quantity, false);
      const { audience } = await this.business.buyerStanding(caller.userId, transaction);
      const source = sourceOf(item, item.offer, true, audience);
      await transaction.cartItem.update({
        where: { id: item.id },
        data: {
          quantity: body.quantity,
          seenPriceMinor: BigInt(unitPriceOf(source, body.quantity)),
        },
      });
    });
    return this.read(caller);
  }

  /** Takes one line out. */
  async remove(caller: CartCaller, itemId: string): Promise<Cart> {
    await this.prisma.$transaction(async (transaction) => {
      const cartId = await this.lockedCartId(transaction, caller);
      const { count } = await transaction.cartItem.deleteMany({ where: { id: itemId, cartId } });
      if (count === 0) throw new AppException('NOT_FOUND', { detail: NO_SUCH_LINE });
    });
    return this.read(caller);
  }

  /** The buyer has seen the prices as they are now: stop telling them that they changed. */
  async acknowledgePrices(caller: CartCaller): Promise<Cart> {
    await this.prisma.$transaction(async (transaction) => {
      const cartId = await this.cartIdOf(transaction, caller);
      if (cartId === null) return;
      await this.lock(transaction, cartId);
      const { audience } = await this.business.buyerStanding(caller.userId, transaction);
      await this.markPricesSeen(
        transaction,
        await this.priced(transaction, cartId, false, audience),
      );
    });
    return this.read(caller);
  }

  /**
   * Adds the lines of the cart the browser carried before its owner signed in to the
   * account's cart. A size both carts hold keeps the larger of the two quantities: the
   * sum would order more than the buyer chose on either side. The visitor's cart is then
   * closed, so doing this again adds nothing.
   */
  async merge(userId: string, guestToken: string | undefined): Promise<CartMergeResponse> {
    const counts = await this.prisma.$transaction(async (transaction) => {
      const result = { added: 0, combined: 0, skipped: 0 };
      const guestId =
        guestToken === undefined ? null : await this.guestCartId(transaction, guestToken);
      if (guestId === null) return result;

      // The account's cart first, then the visitor's: always the same order, so two merges
      // of the same pair cannot each wait for the other.
      const cartId = await this.accountCartId(transaction, userId);
      await this.lock(transaction, guestId);
      // One statement at a time: a transaction has one connection.
      const mine = await transaction.cartItem.findMany({ where: { cartId } });
      const theirs = await transaction.cartItem.findMany({
        where: { cartId: guestId },
        orderBy: LINE_ORDER,
      });
      const byOffer = new Map(mine.map((item) => [item.offerId, item]));
      let lines = mine.length;

      for (const item of theirs) {
        const existing = byOffer.get(item.offerId);
        if (existing !== undefined) {
          result.combined += 1;
          if (item.quantity > existing.quantity) {
            await transaction.cartItem.update({
              where: { id: existing.id },
              data: { quantity: item.quantity, seenPriceMinor: item.seenPriceMinor },
            });
          }
        } else if (lines >= MAX_CART_LINES) {
          result.skipped += 1;
        } else {
          lines += 1;
          result.added += 1;
          await transaction.cartItem.create({
            data: {
              cartId,
              offerId: item.offerId,
              quantity: item.quantity,
              seenPriceMinor: item.seenPriceMinor,
            },
          });
        }
      }

      await transaction.cartItem.deleteMany({ where: { cartId: guestId } });
      await transaction.cart.update({ where: { id: guestId }, data: { status: 'merged' } });
      return result;
    });
    return { ...counts, cart: await this.read({ userId, guestToken: undefined }) };
  }

  /**
   * Takes out of a cart what an order placed from it has now been paid for. A line goes
   * only if it still holds the ordered number of packs or fewer: a buyer who has since
   * raised the number keeps the line, and nothing they added afterwards is touched.
   * Returns how many lines went.
   *
   * It does not lock the cart's row: it runs with the order's row locked, and placing an
   * order locks the two the other way round. Deleting single lines needs no more.
   */
  async removeOrdered(
    transaction: Db,
    cartId: string,
    ordered: readonly { offerId: string; quantity: number }[],
  ): Promise<number> {
    let removed = 0;
    for (const line of ordered) {
      const { count } = await transaction.cartItem.deleteMany({
        where: { cartId, offerId: line.offerId, quantity: { lte: line.quantity } },
      });
      removed += count;
    }
    return removed;
  }

  /** Forgets visitors' carts whose time is up. Returns how many. Run by the worker. */
  async forgetExpired(now: Date = new Date()): Promise<number> {
    const { count } = await this.prisma.cart.deleteMany({
      where: { userId: null, expiresAt: { lt: now } },
    });
    return count;
  }

  // --- Inside --------------------------------------------------------------------------

  private async readWith(reader: Reader, caller: CartCaller): Promise<Cart> {
    const cartId = await this.cartIdOf(reader, caller);
    const openOrder = await this.openOrderOf(reader, caller.userId);
    const guestCartWaiting = await this.guestCartWaiting(reader, caller);
    const buyingAs = await this.business.buyerStanding(caller.userId, reader);
    if (cartId === null && openOrder === null && !guestCartWaiting) {
      return buyingAs.business === null ? EMPTY_CART : { ...EMPTY_CART, buyingAs };
    }
    const lines =
      cartId === null
        ? []
        : await this.priced(reader, cartId, openOrder === null, buyingAs.audience);
    return toCart(lines, { guestCartWaiting, openOrder, buyingAs });
  }

  /** The lines of a cart, oldest first, each with its price now and what stands in its way. */
  private async priced(
    reader: Reader,
    cartId: string,
    checkStock: boolean,
    audience: PricingAudience,
  ): Promise<PricedLine[]> {
    const items = await reader.cartItem.findMany({
      where: { cartId },
      orderBy: LINE_ORDER,
      include: WITH_OFFER,
    });
    if (items.length === 0) return [];
    const sold = await this.soldOffers(
      reader,
      items.map((item) => item.offer),
    );
    return items.map((item) =>
      priceLine(sourceOf(item, item.offer, sold.has(item.offerId), audience), { checkStock }),
    );
  }

  /**
   * Which of these offers sell their size to the public now, to be bought. The catalogue's
   * conditions decide it: the product is public, the size is on sale, and this offer is
   * the one the size is sold by.
   */
  private async soldOffers(
    reader: Reader,
    offers: readonly { id: string; variantId: string }[],
  ): Promise<Set<string>> {
    const variants = await reader.variant.findMany({
      where: {
        AND: [ON_SALE_VARIANT, { id: { in: offers.map((offer) => offer.variantId) } }],
        product: PUBLIC_PRODUCT,
      },
      select: { offers: { ...SELLING_OFFER, select: { id: true, saleMode: true } } },
    });
    return new Set(
      variants.flatMap((variant) =>
        variant.offers.filter((offer) => offer.saleMode === 'buy').map((offer) => offer.id),
      ),
    );
  }

  /**
   * Refuses a quantity the size is not sold in, or that the store could not hold now. The
   * stock answer is a word: no message says how many packs there are.
   */
  private async checkQuantity(
    reader: Reader,
    offer: { id: string; minQty: number; qtyStep: number },
    quantity: number,
    addingToLine: boolean,
  ): Promise<void> {
    const rule = { minQuantity: offer.minQty, quantityStep: offer.qtyStep };
    const problem = quantityProblem(quantity, rule);
    if (problem !== null) {
      const already = addingToLine ? ' Your cart already holds some of this size.' : '';
      throw new AppException('VALIDATION_FAILED', {
        errors: [
          {
            path: 'quantity',
            code: problem,
            message:
              problem === 'ABOVE_MAXIMUM'
                ? `One cart line holds at most 9,999 packs.${already}`
                : `${quantityRuleText(rule)}.${already}`,
          },
        ],
      });
    }

    const stock = await reader.inventory.findMany({
      where: { offerId: offer.id },
      ...STOCK_FOR_AVAILABILITY,
    });
    switch (holdableOf(stock, quantity)) {
      case 'yes':
        return;
      case 'not_tracked':
        throw new AppException('CONFLICT', {
          detail: 'The store keeps no stock record of this size, so it cannot be ordered yet.',
        });
      // Both name the quantity box, so that a form shows the reason beside it.
      case 'none':
        throw insufficient('This size is out of stock.');
      case 'not_enough':
        throw insufficient(
          addingToLine
            ? 'The store does not have this many packs at present, counting what is already in your cart.'
            : 'The store does not have this many packs at present. Try a smaller quantity.',
        );
    }
  }

  /** The id of the caller's cart, or `null` when they have none. */
  private async cartIdOf(reader: Reader, caller: CartCaller): Promise<string | null> {
    if (caller.userId !== undefined) {
      const cart = await reader.cart.findFirst({
        where: { userId: caller.userId, status: 'active' },
        select: { id: true },
      });
      return cart?.id ?? null;
    }
    return caller.guestToken === undefined ? null : this.guestCartId(reader, caller.guestToken);
  }

  /** The visitor's cart that a cookie names, while it is open and its time is not up. */
  private async guestCartId(reader: Reader, guestToken: string): Promise<string | null> {
    // A cookie is whatever a browser sends: anything too long to be ours is not looked up.
    if (guestToken.length > 128) return null;
    const cart = await reader.cart.findFirst({
      where: {
        guestTokenHash: sha256Hex(guestToken),
        status: 'active',
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });
    return cart?.id ?? null;
  }

  /** The caller's cart, locked. "Not found" when they have none: there is no line to reach. */
  private async lockedCartId(transaction: Db, caller: CartCaller): Promise<string> {
    const cartId = await this.cartIdOf(transaction, caller);
    if (cartId === null) throw new AppException('NOT_FOUND', { detail: NO_SUCH_LINE });
    await this.lock(transaction, cartId);
    return cartId;
  }

  /** The caller's cart, made if they have none, and locked. */
  private async cartFor(
    transaction: Db,
    caller: CartCaller,
  ): Promise<{ cartId: string; guestToken?: string }> {
    if (caller.userId !== undefined) {
      return { cartId: await this.accountCartId(transaction, caller.userId) };
    }
    const expiresAt = new Date(Date.now() + this.config.cart.guestDays * 86_400_000);
    const existing =
      caller.guestToken === undefined
        ? null
        : await this.guestCartId(transaction, caller.guestToken);
    if (existing !== null && caller.guestToken !== undefined) {
      await this.lock(transaction, existing);
      await transaction.cart.update({ where: { id: existing }, data: { expiresAt } });
      return { cartId: existing, guestToken: caller.guestToken };
    }
    const guestToken = randomToken();
    const created = await transaction.cart.create({
      data: { guestTokenHash: sha256Hex(guestToken), expiresAt },
      select: { id: true },
    });
    return { cartId: created.id, guestToken };
  }

  /** The account's one cart, made if it has none, and locked. */
  private async accountCartId(transaction: Db, userId: string): Promise<string> {
    // Two requests may both find no cart. The index that allows an account one open cart
    // lets one of them make it; the other then finds it.
    await transaction.$executeRaw(Prisma.sql`
      INSERT INTO carts (id, user_id) VALUES (uuidv7(), ${userId}::uuid)
      ON CONFLICT (user_id) WHERE status = 'active' DO NOTHING`);
    const rows = await transaction.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT id FROM carts WHERE user_id = ${userId}::uuid AND status = 'active' FOR UPDATE`);
    const [row] = rows;
    if (row === undefined) throw new Error('The account has no cart after one was made');
    return row.id;
  }

  private async lock(reader: Reader, cartId: string): Promise<void> {
    await reader.$queryRaw(Prisma.sql`SELECT 1 FROM carts WHERE id = ${cartId}::uuid FOR UPDATE`);
  }

  /**
   * The buyer's order from their cart that is waiting for payment and whose time is not
   * up, if any. An order made by accepting a quotation is not one of these (Phase 9): it
   * holds none of the cart's lines, and it does not keep the buyer from ordering from the
   * cart, nor the cart from being read with its stock.
   */
  private async openOrderOf(reader: Reader, userId: string | undefined): Promise<OpenOrder | null> {
    if (userId === undefined) return null;
    const order = await reader.order.findFirst({
      where: {
        buyerId: userId,
        status: 'pending_payment',
        expiresAt: { gt: new Date() },
        quoteId: null,
      },
      orderBy: { placedAt: 'desc' },
      select: { id: true, orderNumber: true, expiresAt: true },
    });
    return order === null
      ? null
      : {
          id: order.id,
          orderNumber: order.orderNumber,
          expiresAt: order.expiresAt.toISOString(),
        };
  }

  /** True for a signed-in caller whose browser still carries a visitor's cart with lines. */
  private async guestCartWaiting(reader: Reader, caller: CartCaller): Promise<boolean> {
    if (caller.userId === undefined || caller.guestToken === undefined) return false;
    const guestId = await this.guestCartId(reader, caller.guestToken);
    if (guestId === null) return false;
    return (await reader.cartItem.count({ where: { cartId: guestId } })) > 0;
  }
}

/** The lines that can be ordered, as a basket to deliver. */
export function basketOf(lines: readonly PricedLine[]): {
  items: { quantity: number; weightG: number | null; lengthMm: number | null }[];
  orderValueMinor: number;
} {
  return {
    items: lines
      .filter((line) => line.issue === null)
      .map((line) => ({
        quantity: line.source.quantity,
        weightG: line.source.weightG,
        lengthMm: line.source.lengthMm,
      })),
    orderValueMinor: subtotalOf(lines),
  };
}
