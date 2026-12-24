import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import {
  MAX_QUOTE_QUANTITY,
  type BusinessPrices,
  type Quote,
  type QuoteAccept,
  type QuoteChangeRequest,
  type QuoteDecline,
  type QuoteListQuery,
  type QuotePage,
  type QuoteRequest,
  type QuoteRevisionDocument,
  type QuoteRules,
  type QuoteStatus,
} from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import { PrismaService, Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import { sha256Hex } from '../../platform/security/tokens.js';
import { BusinessService } from '../business/index.js';
import { ON_SALE_VARIANT, PUBLIC_PRODUCT, SELLING_OFFER } from '../catalogue/index.js';
import {
  OrderHooks,
  OrderWriter,
  OrdersService,
  toOrderAddress,
  type UnpaidOrderClosed,
  type UnpaidOrderListener,
} from '../orders/index.js';
import { OutboxService } from '../outbox/index.js';
import { newQuoteNumber } from './quote-number.js';
import { QUOTE_EVENTS } from './quote.events.js';
import { quoteOrderHashOf } from './quote.pricing.js';
import {
  actorOf,
  currentRevisionOf,
  firstLineTitleOf,
  inr,
  isDemoQuote,
  toAcceptance,
  toAccepted,
  toItem,
  toRevision,
  type QuoteRow,
  type RevisionItemRow,
} from './quote.rows.js';
import { QuoteStore } from './quote.store.js';
import { QUOTE_TERMS, termsOf } from './quote.terms.js';

type Db = Prisma.TransactionClient;

/** What an attempt to accept a quotation is filed under in `idempotency_keys`. */
const ACCEPT_QUOTE = 'quote.accept';

const NO_SUCH_QUOTE = 'There is no such quotation in your account.';
const NO_SUCH_ADDRESS = 'There is no such address in your account.';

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

/** The states in which a quotation still waits for the buyer or for staff. */
const OPEN: readonly QuoteStatus[] = ['submitted', 'quoted', 'changes_requested'];

export interface AcceptedQuote {
  quote: Quote;
  /** True when this attempt had already accepted the quotation: nothing was done again. */
  replayed: boolean;
}

/** Why a step is refused for a quotation that is not `quoted`. */
function notQuoted(status: QuoteStatus): AppException {
  return new AppException(status === 'expired' ? 'QUOTE_EXPIRED' : 'QUOTE_NOT_OPEN');
}

/**
 * Quotations, as their buyer uses them
 * (docs/adr/0022-business-purchasing-and-quotations-as-built.md).
 *
 * A quotation belongs to the account that asked for it: every read and every change has
 * the requester's id in its query, and another account's quotation is "not found", the
 * same as one that does not exist. A draft that staff are still writing is never part of
 * an answer here.
 *
 * No request names a price, an amount or a status. Accepting is one transaction that:
 *
 * 1. files the attempt under the key its sender made up, so that the same attempt sent
 *    twice, one after the other or at the same moment, accepts once;
 * 2. locks the quotation's row, with its requester in the query;
 * 3. refuses unless the quotation is quoted, the revision named is the one in force and
 *    its hash is the one the buyer was shown, its date has not passed, and the buyer may
 *    still act for the business it was made for;
 * 4. works the revision out again from its stored lines, and refuses if they no longer add
 *    up to what was published;
 * 5. decides what accepting leads to from facts now (an order, or staff arrange it), and
 *    refuses if that is not what the buyer was told;
 * 6. for an order: writes it through `OrderWriter`, the code that writes every order, at
 *    the quoted prices and with its stock held; a line that can no longer be ordered or
 *    supplied refuses the acceptance and leaves nothing behind;
 * 7. closes the quotation once, by a conditional update, with its history row.
 *
 * Nothing here says that anything was paid: an order made from a quotation waits for
 * payment like any other and is paid for through the store's checkout.
 */
@Injectable()
export class QuotesService implements OnModuleInit, UnpaidOrderListener {
  private readonly logger = new Logger(QuotesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly store: QuoteStore,
    private readonly business: BusinessService,
    private readonly orders: OrdersService,
    private readonly writer: OrderWriter,
    private readonly hooks: OrderHooks,
    private readonly outbox: OutboxService,
  ) {}

  onModuleInit(): void {
    this.hooks.onClosedUnpaid(this);
  }

  // --- Asking ------------------------------------------------------------------------------

  /** What a request may hold, and the terms a quotation would carry. */
  rules(): QuoteRules {
    return {
      maxLines: this.config.quotes.maxLines,
      maxQuantity: MAX_QUOTE_QUANTITY,
      terms: termsOf(QUOTE_TERMS.version, QUOTE_TERMS.sentences),
    };
  }

  /** Files a request. It is made for the verified business of the buyer, if they have one. */
  async request(userId: string, body: QuoteRequest): Promise<Quote> {
    const { maxLines } = this.config.quotes;
    if (body.items.length > maxLines) {
      throw new AppException('VALIDATION_FAILED', {
        errors: [
          {
            path: 'items',
            code: 'TOO_MANY',
            message: `A request has at most ${maxLines} lines.`,
          },
        ],
      });
    }
    const sizes = await this.store.quotableSizes(
      this.prisma,
      body.items.flatMap((item) => (item.sku === null ? [] : [item.sku])),
    );
    const errors: { path: string; code: string; message: string }[] = [];
    const seen = new Set<string>();
    body.items.forEach((item, index) => {
      if (item.sku === null) return;
      if (seen.has(item.sku)) {
        errors.push({
          path: `items.${index}.sku`,
          code: 'DUPLICATE',
          message: 'This product code is on another line already. Put the packs on one line.',
        });
      } else if (!sizes.has(item.sku)) {
        errors.push({
          path: `items.${index}.sku`,
          code: 'UNKNOWN',
          message: 'There is no such size in the store.',
        });
      }
      seen.add(item.sku);
    });
    if (errors.length > 0) throw new AppException('VALIDATION_FAILED', { errors });

    const standing = await this.business.buyerStanding(userId);
    const quoteId = await this.prisma.$transaction(async (transaction) => {
      const quote = await transaction.quote.create({
        data: {
          quoteNumber: await this.unusedNumber(transaction),
          requesterId: userId,
          businessId: standing.business?.id ?? null,
          status: 'submitted',
          deliveryPincode: body.deliveryPincode,
          note: body.note,
          items: {
            create: body.items.map((item, index) => {
              const size = item.sku === null ? undefined : sizes.get(item.sku);
              return size === undefined
                ? {
                    lineNo: index + 1,
                    description: item.description,
                    quantity: item.quantity,
                    note: item.note,
                  }
                : {
                    lineNo: index + 1,
                    offerId: size.offerId,
                    sku: size.sku,
                    title: size.title,
                    variantName: size.variantName,
                    packUnit: size.packUnit,
                    packQuantity: size.packQuantity,
                    isDemo: size.isDemo,
                    quantity: item.quantity,
                    note: item.note,
                  };
            }),
          },
          events: { create: { kind: 'requested', actorId: userId } },
        },
        select: { id: true },
      });
      await this.outbox.enqueue(transaction, {
        type: QUOTE_EVENTS.requested,
        payload: { quoteId: quote.id },
      });
      return quote.id;
    });
    this.logger.log({ quoteId }, 'Quotation asked for');
    return this.get(userId, quoteId);
  }

  // --- Reading -----------------------------------------------------------------------------

  /** The buyer's own quotations, newest first. */
  async list(userId: string, query: QuoteListQuery): Promise<QuotePage> {
    await this.store.expireDueOf(userId);
    const where = {
      requesterId: userId,
      ...(query.status === undefined ? {} : { status: query.status }),
    } satisfies Prisma.QuoteWhereInput;
    const [rows, total] = await Promise.all([
      this.prisma.quote.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          items: {
            orderBy: { lineNo: 'asc' },
            select: { title: true, description: true, isDemo: true },
          },
          business: { select: { legalName: true } },
          revisions: {
            where: { state: 'published' },
            select: {
              revisionNo: true,
              totalMinor: true,
              validUntil: true,
              deliveryIsDemo: true,
              items: { select: { isDemo: true } },
            },
          },
        },
      }),
      this.prisma.quote.count({ where }),
    ]);
    return {
      items: rows.map((row) => {
        const current = row.revisions.find((one) => one.revisionNo === row.currentRevisionNo);
        const [first] = row.items;
        return {
          id: row.id,
          quoteNumber: row.quoteNumber,
          status: row.status,
          createdAt: row.createdAt.toISOString(),
          deliveryPincode: row.deliveryPincode,
          lineCount: row.items.length,
          firstLineTitle: first === undefined ? '' : firstLineTitleOf(first),
          businessName: row.business?.legalName ?? null,
          revisionNo: current?.revisionNo ?? null,
          total: current === undefined ? null : inr(current.totalMinor),
          validUntil: current?.validUntil?.toISOString() ?? null,
          outcome: row.status === 'accepted' ? row.outcome : null,
          demo:
            row.items.some((item) => item.isDemo) ||
            (current !== undefined &&
              (current.deliveryIsDemo || current.items.some((item) => item.isDemo))),
        };
      }),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  /** One of the buyer's own quotations. Another account's is "not found". */
  async get(userId: string, quoteId: string): Promise<Quote> {
    const now = new Date();
    let row = await this.own(userId, quoteId);
    // A quotation whose date has passed has expired, whether or not the worker reached it.
    const current = currentRevisionOf(row);
    if (
      row.status === 'quoted' &&
      current !== null &&
      current.validUntil !== null &&
      current.validUntil <= now
    ) {
      await this.store.expireIfDue(quoteId, now);
      row = await this.own(userId, quoteId);
    }
    // The same for its order: one whose wait for payment is over has lapsed, which opens
    // the quotation again.
    if (
      row.status === 'accepted' &&
      row.order?.status === 'pending_payment' &&
      row.order.expiresAt <= now
    ) {
      await this.orders.get(userId, row.order.id);
      row = await this.own(userId, quoteId);
    }
    return this.view(row, now);
  }

  /** One published revision in full. A draft is "not found", like a revision there is not. */
  async revision(
    userId: string,
    quoteId: string,
    revisionNo: number,
  ): Promise<QuoteRevisionDocument> {
    const now = new Date();
    const row = await this.own(userId, quoteId);
    const wanted = row.revisions.find((one) => one.revisionNo === revisionNo);
    const offers = await this.store.offersNow(this.prisma, this.store.offerIdsOf(row));
    const revision = wanted === undefined ? null : toRevision(wanted, offers, now);
    if (revision === null) {
      throw new AppException('NOT_FOUND', {
        detail: 'There is no such revision of this quotation.',
      });
    }
    return {
      quote: {
        id: row.id,
        quoteNumber: row.quoteNumber,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
        deliveryPincode: row.deliveryPincode,
        business:
          row.business === null ? null : { id: row.business.id, name: row.business.legalName },
      },
      current: row.currentRevisionNo === revisionNo,
      revision,
    };
  }

  /**
   * The quantity prices kept for verified businesses, of each size of a product that is
   * sold directly. Only a business buyer is sent any: anybody else is told that they are
   * not one, and no price.
   */
  async businessPrices(slug: string, userId: string | undefined): Promise<BusinessPrices> {
    const product = await this.prisma.product.findFirst({
      where: { AND: [PUBLIC_PRODUCT, { slug }] },
      select: {
        variants: {
          where: ON_SALE_VARIANT,
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
          select: {
            canonicalSku: true,
            offers: {
              ...SELLING_OFFER,
              select: {
                saleMode: true,
                tiers: { where: { audience: 'business' }, orderBy: { minQty: 'asc' } },
              },
            },
          },
        },
      },
    });
    if (product === null) {
      throw new AppException('NOT_FOUND', { detail: 'There is no such product in the store.' });
    }
    const standing = await this.business.buyerStanding(userId);
    if (standing.audience !== 'business') return { audience: 'all', business: null, sizes: [] };
    return {
      audience: 'business',
      business: standing.business,
      sizes: product.variants.flatMap((variant) => {
        const offer = variant.offers[0];
        if (offer === undefined || offer.saleMode !== 'buy' || offer.tiers.length === 0) return [];
        return [
          {
            sku: variant.canonicalSku,
            priceTiers: offer.tiers.map((tier) => ({
              minQuantity: tier.minQty,
              maxQuantity: tier.maxQty,
              price: inr(tier.tierPriceMinor),
            })),
          },
        ];
      }),
    };
  }

  // --- Accepting ---------------------------------------------------------------------------

  /** Accepts the revision the buyer was shown. `key` names the attempt. */
  async accept(
    userId: string,
    quoteId: string,
    key: string,
    body: QuoteAccept,
  ): Promise<AcceptedQuote> {
    const requestHash = sha256Hex(
      JSON.stringify([
        'quote.accept/1',
        quoteId,
        body.revisionNo,
        body.contentHash,
        body.expectedOutcome,
        body.shipToAddressId,
        body.billToAddressId,
        body.poReference,
      ]),
    );
    const now = new Date();
    // A quotation whose date has passed expires first, in a step of its own, so that the
    // refusal below does not take the move back with it.
    await this.store.expireIfDue(quoteId, now);

    const result = await this.prisma.$transaction(async (transaction) => {
      // 1. The attempt. If another request with this key is still running, this statement
      // waits for it to finish and then finds its row.
      const filed = await transaction.$queryRaw<{ id: string }[]>(Prisma.sql`
        INSERT INTO idempotency_keys (id, scope, user_id, key, request_hash)
        VALUES (uuidv7(), ${ACCEPT_QUOTE}, ${userId}::uuid, ${key}, ${requestHash})
        ON CONFLICT (scope, user_id, key) DO NOTHING
        RETURNING id`);
      const [attempt] = filed;
      if (attempt === undefined) {
        const earlier = await transaction.idempotencyKey.findUnique({
          where: { scope_userId_key: { scope: ACCEPT_QUOTE, userId, key } },
          select: { requestHash: true, responseRef: true },
        });
        if (earlier?.requestHash !== requestHash || earlier.responseRef !== quoteId) {
          throw new AppException('CONFLICT', {
            detail: 'This attempt was already used for something else. Open the quotation again.',
          });
        }
        return { replayed: true, orderId: null, outcome: null };
      }

      // 2. The quotation, locked, and only its requester's.
      const locked = await transaction.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT id FROM quotes
        WHERE id = ${quoteId}::uuid AND requester_id = ${userId}::uuid
        FOR UPDATE`);
      if (locked.length === 0) throw new AppException('NOT_FOUND', { detail: NO_SUCH_QUOTE });
      const row = await this.store.load(transaction, { id: quoteId, requesterId: userId });
      if (row === null) throw new AppException('NOT_FOUND', { detail: NO_SUCH_QUOTE });

      // 3. Is it open, and is it the revision the buyer was shown?
      if (row.status !== 'quoted') throw notQuoted(row.status);
      const revision = currentRevisionOf(row);
      if (
        revision === null ||
        revision.revisionNo !== body.revisionNo ||
        revision.contentHash !== body.contentHash
      ) {
        throw new AppException('QUOTE_REVISION_STALE');
      }
      if (revision.validUntil === null || revision.validUntil <= now) {
        throw new AppException('QUOTE_EXPIRED');
      }
      const offers = await this.store.offersNow(transaction, this.store.offerIdsOf(row));
      const assessment = await this.store.assess(transaction, row, offers);
      if (assessment === null) throw new AppException('QUOTE_NOT_OPEN');
      if (assessment.blocked?.code === 'QUOTE_COMPANY_ACCESS') {
        throw new AppException('QUOTE_COMPANY_ACCESS');
      }

      // 4. Do its stored figures still add up to what was published?
      if (assessment.invalid !== null) {
        this.logger.warn(
          { quoteId, revisionNo: revision.revisionNo, problem: assessment.invalid },
          'A revision no longer adds up and was not accepted',
        );
        throw new AppException('QUOTE_INVALID');
      }

      // 5. What does accepting lead to now, and is that what the buyer was told?
      if (assessment.outcome !== body.expectedOutcome) throw new AppException('QUOTE_CHANGED');

      // The addresses: the buyer's own, and the delivery in the PIN code that was quoted for.
      const shipTo = await this.ownAddress(transaction, userId, body.shipToAddressId);
      if (shipTo.pinCode !== row.deliveryPincode) {
        const message = `This quotation is for delivery to PIN code ${row.deliveryPincode}. Choose an address there.`;
        throw new AppException('VALIDATION_FAILED', {
          errors: [{ path: 'shipToAddressId', code: 'PIN_MISMATCH', message }],
        });
      }
      const billTo =
        body.billToAddressId === null
          ? shipTo
          : await this.ownAddress(transaction, userId, body.billToAddressId);

      // 6. An order, written by the code that writes every order, with its stock held.
      let orderId: string | null = null;
      if (assessment.outcome === 'order') {
        if (assessment.blocked !== null) {
          const { blocked } = assessment;
          throw new AppException(
            blocked.code === 'INSUFFICIENT_STOCK' ? 'INSUFFICIENT_STOCK' : 'QUOTE_LINE_UNAVAILABLE',
            {
              detail: blocked.message,
              errors: [
                {
                  path: `lines.${String(blocked.lineNo ?? 0)}`,
                  code: blocked.code === 'INSUFFICIENT_STOCK' ? 'INSUFFICIENT' : 'UNAVAILABLE',
                  message: blocked.message,
                },
              ],
            },
          );
        }
        if (
          revision.contentHash === null ||
          revision.deliveryMethodCode === null ||
          revision.deliveryMethodName === null ||
          revision.deliveryMinor === null
        ) {
          throw new Error('A revision that leads to an order has no delivery or no hash');
        }
        const order = await this.writer.write(transaction, {
          buyerId: userId,
          cartId: null,
          businessId: row.businessId,
          amounts: {
            subtotalMinor: Number(revision.subtotalMinor),
            deliveryMinor: Number(revision.deliveryMinor),
            taxMinor: 0,
            totalMinor: Number(revision.totalMinor),
          },
          shipTo,
          billTo,
          method: { code: revision.deliveryMethodCode, name: revision.deliveryMethodName },
          deliveryIsDemo: revision.deliveryIsDemo,
          pricingHash: quoteOrderHashOf({
            buyerId: userId,
            quoteId,
            revisionNo: revision.revisionNo,
            contentHash: revision.contentHash,
            businessId: row.businessId,
            shipTo,
            billTo,
            poReference: body.poReference,
          }),
          quote: { id: quoteId, revisionNo: revision.revisionNo, poReference: body.poReference },
          now,
          lines: revision.items.map(orderLineOf),
        });
        orderId = order.id;
      }

      // 7. The quotation is closed once. (For staff to arrange, it keeps the address given.)
      const { count } = await transaction.quote.updateMany({
        where: { id: quoteId, status: 'quoted', currentRevisionNo: revision.revisionNo },
        data: {
          status: 'accepted',
          acceptedRevisionNo: revision.revisionNo,
          outcome: assessment.outcome,
          orderId,
          poReference: body.poReference,
          acceptedAt: now,
          ...(assessment.outcome === 'assisted_review' ? { shipTo } : {}),
        },
      });
      if (count !== 1) throw new AppException('QUOTE_NOT_OPEN');
      await transaction.quoteEvent.create({
        data: {
          quoteId,
          kind: 'accepted',
          revisionNo: revision.revisionNo,
          actorId: userId,
          createdAt: now,
        },
      });
      await this.outbox.enqueue(transaction, {
        type: QUOTE_EVENTS.accepted,
        payload: { quoteId },
      });
      await transaction.idempotencyKey.update({
        where: { id: attempt.id },
        data: { responseRef: quoteId },
      });
      return { replayed: false, orderId, outcome: assessment.outcome };
    });

    if (!result.replayed) {
      this.logger.log(
        { quoteId, outcome: result.outcome, orderId: result.orderId },
        'Quotation accepted',
      );
    }
    return { quote: await this.get(userId, quoteId), replayed: result.replayed };
  }

  // --- Declining, asking for changes, withdrawing ------------------------------------------

  /** Declines the revision in force. */
  async decline(userId: string, quoteId: string, body: QuoteDecline): Promise<Quote> {
    await this.answerRevision(userId, quoteId, body.revisionNo, 'declined', body.reason);
    return this.get(userId, quoteId);
  }

  /** Asks staff for a new revision, saying what should change. */
  async requestChanges(userId: string, quoteId: string, body: QuoteChangeRequest): Promise<Quote> {
    await this.answerRevision(userId, quoteId, body.revisionNo, 'changes_requested', body.note);
    return this.get(userId, quoteId);
  }

  /** Withdraws a request that is still open. */
  async withdraw(userId: string, quoteId: string): Promise<Quote> {
    const now = new Date();
    await this.prisma.$transaction(async (transaction) => {
      const quote = await this.locked(transaction, userId, quoteId);
      if (!OPEN.includes(quote.status)) throw notQuoted(quote.status);
      const { count } = await transaction.quote.updateMany({
        where: { id: quoteId, status: quote.status },
        data: { status: 'withdrawn' },
      });
      if (count !== 1) throw new AppException('QUOTE_NOT_OPEN');
      await transaction.quoteEvent.create({
        data: {
          quoteId,
          kind: 'withdrawn',
          revisionNo: quote.currentRevisionNo,
          actorId: userId,
          createdAt: now,
        },
      });
    });
    return this.get(userId, quoteId);
  }

  /** The buyer's answer to the revision in force that is not an acceptance. */
  private async answerRevision(
    userId: string,
    quoteId: string,
    revisionNo: number,
    to: 'declined' | 'changes_requested',
    note: string | null,
  ): Promise<void> {
    const now = new Date();
    await this.store.expireIfDue(quoteId, now);
    await this.prisma.$transaction(async (transaction) => {
      const quote = await this.locked(transaction, userId, quoteId);
      if (quote.status !== 'quoted') throw notQuoted(quote.status);
      if (quote.currentRevisionNo !== revisionNo) throw new AppException('QUOTE_REVISION_STALE');
      const { count } = await transaction.quote.updateMany({
        where: { id: quoteId, status: 'quoted', currentRevisionNo: revisionNo },
        data: { status: to },
      });
      if (count !== 1) throw new AppException('QUOTE_NOT_OPEN');
      await transaction.quoteEvent.create({
        data: { quoteId, kind: to, revisionNo, actorId: userId, note, createdAt: now },
      });
    });
  }

  // --- When an order made from a quotation closes unpaid -----------------------------------

  /**
   * Opens a quotation again when the order it made was cancelled or lapsed without having
   * been paid for. It runs in the transaction that closed the order, so the two happen
   * together; an order that was not made from a quotation changes nothing here. A
   * quotation whose date has meanwhile passed then expires like any other.
   */
  async closedUnpaid(transaction: Db, order: UnpaidOrderClosed): Promise<void> {
    const quote = await transaction.quote.findFirst({
      where: { orderId: order.orderId, status: 'accepted' },
      select: { id: true, currentRevisionNo: true },
    });
    if (quote === null) return;
    const { count } = await transaction.quote.updateMany({
      where: { id: quote.id, status: 'accepted', orderId: order.orderId },
      data: {
        status: 'quoted',
        acceptedRevisionNo: null,
        outcome: null,
        orderId: null,
        poReference: null,
        acceptedAt: null,
      },
    });
    if (count === 0) return;
    await transaction.quoteEvent.create({
      data: {
        quoteId: quote.id,
        kind: 'order_closed_unpaid',
        revisionNo: quote.currentRevisionNo,
        actorId: null,
        createdAt: order.at,
      },
    });
  }

  // --- Inside ------------------------------------------------------------------------------

  private async own(userId: string, quoteId: string): Promise<QuoteRow> {
    const row = await this.store.load(this.prisma, { id: quoteId, requesterId: userId });
    if (row === null) throw new AppException('NOT_FOUND', { detail: NO_SUCH_QUOTE });
    return row;
  }

  /** The buyer's own quotation, its row locked until the transaction ends. */
  private async locked(
    transaction: Db,
    userId: string,
    quoteId: string,
  ): Promise<{ status: QuoteStatus; currentRevisionNo: number | null }> {
    const rows = await transaction.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT id FROM quotes
      WHERE id = ${quoteId}::uuid AND requester_id = ${userId}::uuid
      FOR UPDATE`);
    const quote =
      rows.length === 0
        ? null
        : await transaction.quote.findFirst({
            where: { id: quoteId, requesterId: userId },
            select: { status: true, currentRevisionNo: true },
          });
    if (quote === null) throw new AppException('NOT_FOUND', { detail: NO_SUCH_QUOTE });
    return quote;
  }

  /** One of the buyer's own addresses, as an order keeps it. Another account's is "not found". */
  private async ownAddress(transaction: Db, userId: string, addressId: string) {
    const address = await transaction.address.findFirst({
      where: { id: addressId, userId },
      select: ADDRESS_FACTS,
    });
    if (address === null) throw new AppException('NOT_FOUND', { detail: NO_SUCH_ADDRESS });
    return toOrderAddress(address);
  }

  private async view(row: QuoteRow, now: Date): Promise<Quote> {
    const offers = await this.store.offersNow(this.prisma, this.store.offerIdsOf(row));
    const assessment = await this.store.assess(this.prisma, row, offers);
    const acceptance = toAcceptance(row, assessment);
    const current = currentRevisionOf(row);
    return {
      id: row.id,
      quoteNumber: row.quoteNumber,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      deliveryPincode: row.deliveryPincode,
      note: row.note,
      business:
        row.business === null ? null : { id: row.business.id, name: row.business.legalName },
      items: row.items.map((item) => toItem(item, offers)),
      currentRevision: current === null ? null : toRevision(current, offers, now),
      revisions: row.revisions.flatMap((revision) =>
        revision.state === 'draft' || revision.publishedAt === null || revision.validUntil === null
          ? []
          : [
              {
                revisionNo: revision.revisionNo,
                state: revision.state,
                publishedAt: revision.publishedAt.toISOString(),
                validUntil: revision.validUntil.toISOString(),
                total: inr(revision.totalMinor),
              },
            ],
      ),
      history: row.events.map((event) => ({
        kind: event.kind,
        at: event.createdAt.toISOString(),
        by: actorOf(event.actorId, row.requesterId),
        revisionNo: event.revisionNo,
        // What staff wrote for staff when they followed an acceptance up is not the buyer's.
        note: event.kind === 'review_handled' ? null : event.note,
      })),
      acceptance,
      actions: {
        accept: acceptance.canAccept,
        decline: row.status === 'quoted',
        requestChanges: row.status === 'quoted',
        withdraw: OPEN.includes(row.status),
      },
      accepted: toAccepted(row),
      demo: isDemoQuote(row),
    };
  }

  private async unusedNumber(transaction: Db): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const quoteNumber = newQuoteNumber();
      const taken = await transaction.quote.findUnique({
        where: { quoteNumber },
        select: { id: true },
      });
      if (taken === null) return quoteNumber;
    }
    throw new Error('No unused quotation number was found in five tries');
  }
}

/** A line of a revision as the order made from it keeps it: the revision's own copies. */
function orderLineOf(item: RevisionItemRow) {
  if (
    item.offerId === null ||
    item.sellerId === null ||
    item.sku === null ||
    item.title === null ||
    item.packUnit === null ||
    item.packQuantity === null ||
    item.variantSnapshot === null
  ) {
    throw new Error('A line that is not a size of the catalogue cannot go into an order');
  }
  return {
    offerId: item.offerId,
    sellerId: item.sellerId,
    sku: item.sku,
    title: item.title,
    variantName: item.variantName,
    packUnit: item.packUnit,
    packQuantity: item.packQuantity,
    isDemo: item.isDemo,
    quantity: item.quantity,
    unitPriceMinor: Number(item.unitPriceMinor),
    variantSnapshot: item.variantSnapshot as Prisma.InputJsonValue,
  };
}
