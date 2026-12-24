import { Injectable } from '@nestjs/common';
import type { PackUnit, PriceBand } from '@app/contracts';
import { PrismaService, Prisma } from '../../platform/database/index.js';
import {
  LISTED_VARIANT,
  ON_SALE_VARIANT,
  PUBLIC_PRODUCT,
  SELLING_OFFER,
} from '../catalogue/index.js';
import { STOCK_FOR_AVAILABILITY } from '../inventory/index.js';
import {
  QUOTE_VIEW,
  assess,
  currentRevisionOf,
  type Assessment,
  type OfferNow,
  type OffersNow,
  type QuoteRow,
} from './quote.rows.js';

type Db = Prisma.TransactionClient;
type Reader = PrismaService | Db;

/** The most quotations one sweep moves to "expired". */
export const QUOTE_EXPIRY_BATCH_SIZE = 100;

/** A size of the store that a line of a request or of a revision may name. */
export interface QuotableSize {
  offerId: string;
  sellerId: string;
  sku: string;
  title: string;
  variantName: string | null;
  packUnit: PackUnit;
  packQuantity: number;
  isDemo: boolean;
  /** What an order line keeps of the size (see `order_items.variant_snapshot`). */
  snapshot: Prisma.InputJsonObject;
}

const bandOf = (tier: {
  minQty: number;
  maxQty: number | null;
  tierPriceMinor: bigint;
}): PriceBand => ({
  minQuantity: tier.minQty,
  maxQuantity: tier.maxQty,
  priceMinor: Number(tier.tierPriceMinor),
});

/**
 * What the quotations module reads from the database, for its buyer's side and its staff
 * side alike: a quotation with all its rows, what the store knows now of the sizes it
 * names, and the facts that decide what an acceptance leads to. It also moves a quotation
 * whose date has passed to "expired", once.
 *
 * What the public may see is decided with the catalogue's own conditions, never with a
 * second version of them here.
 */
@Injectable()
export class QuoteStore {
  constructor(private readonly prisma: PrismaService) {}

  /** A quotation with everything a view needs. `where` carries the owner on a buyer's read. */
  load(reader: Reader, where: Prisma.QuoteWhereInput): Promise<QuoteRow | null> {
    return reader.quote.findFirst({ where, include: QUOTE_VIEW });
  }

  /** Every offer a quotation names: on its request and on each of its revisions. */
  offerIdsOf(row: QuoteRow): string[] {
    const ids = new Set<string>();
    for (const item of row.items) if (item.offerId !== null) ids.add(item.offerId);
    for (const revision of row.revisions) {
      for (const item of revision.items) if (item.offerId !== null) ids.add(item.offerId);
    }
    return [...ids];
  }

  /** What the store knows now of the sizes these offers sell. */
  async offersNow(reader: Reader, offerIds: readonly string[]): Promise<OffersNow> {
    const result = new Map<string, OfferNow>();
    if (offerIds.length === 0) return result;
    const offers = await reader.offer.findMany({
      where: { id: { in: [...offerIds] } },
      select: {
        id: true,
        variantId: true,
        unitPriceMinor: true,
        tiers: { orderBy: { minQty: 'asc' } },
        inventory: STOCK_FOR_AVAILABILITY,
        variant: {
          select: {
            productId: true,
            packUnit: true,
            packQuantity: true,
            product: { select: { slug: true } },
          },
        },
      },
    });
    const variantIds = [...new Set(offers.map((offer) => offer.variantId))];
    const productIds = [...new Set(offers.map((offer) => offer.variant.productId))];
    // On sale now, by which offer and how: the catalogue's own conditions, as a cart asks.
    const onSale = await reader.variant.findMany({
      where: { AND: [ON_SALE_VARIANT, { id: { in: variantIds } }], product: PUBLIC_PRODUCT },
      select: { offers: { ...SELLING_OFFER, select: { id: true, saleMode: true } } },
    });
    const selling = new Map(
      onSale.flatMap((variant) => variant.offers.map((offer) => [offer.id, offer.saleMode])),
    );
    const publicProducts = new Set(
      (
        await reader.product.findMany({
          where: { AND: [PUBLIC_PRODUCT, { id: { in: productIds } }] },
          select: { id: true },
        })
      ).map((product) => product.id),
    );
    for (const offer of offers) {
      const saleMode = selling.get(offer.id);
      result.set(offer.id, {
        offerId: offer.id,
        productId: offer.variant.productId,
        slug: publicProducts.has(offer.variant.productId) ? offer.variant.product.slug : null,
        sellable: saleMode !== undefined,
        direct: saleMode === 'buy',
        pack: { unit: offer.variant.packUnit, quantity: offer.variant.packQuantity },
        stock: offer.inventory,
        basePriceMinor: Number(offer.unitPriceMinor),
        bands: offer.tiers.filter((tier) => tier.audience === 'all').map(bandOf),
        businessBands: offer.tiers.filter((tier) => tier.audience === 'business').map(bandOf),
      });
    }
    return result;
  }

  /**
   * The sizes these product codes name, as far as a quotation may name them: sizes the
   * public may see (on sale, on quotation only, out of stock or shown as unavailable) of a
   * product the public may see, that have an offer. A code that names nothing of the kind
   * is left out of the answer.
   */
  async quotableSizes(reader: Reader, skus: readonly string[]): Promise<Map<string, QuotableSize>> {
    const result = new Map<string, QuotableSize>();
    if (skus.length === 0) return result;
    const variants = await reader.variant.findMany({
      where: {
        AND: [LISTED_VARIANT, { canonicalSku: { in: [...skus] } }],
        product: PUBLIC_PRODUCT,
      },
      select: {
        canonicalSku: true,
        name: true,
        packUnit: true,
        packQuantity: true,
        attributes: true,
        shippingWeightG: true,
        shippingLengthMm: true,
        product: { select: { slug: true, title: true, isDemo: true } },
        offers: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            sellerId: true,
            status: true,
            unitPriceMinor: true,
            minQty: true,
            qtyStep: true,
          },
        },
      },
    });
    for (const variant of variants) {
      // The offer the size is sold by; for a size that is not on sale now, the one it had.
      const offer = variant.offers.find((one) => one.status === 'active') ?? variant.offers[0];
      if (offer === undefined) continue;
      result.set(variant.canonicalSku, {
        offerId: offer.id,
        sellerId: offer.sellerId,
        sku: variant.canonicalSku,
        title: variant.product.title,
        variantName: variant.name,
        packUnit: variant.packUnit,
        packQuantity: variant.packQuantity,
        isDemo: variant.product.isDemo,
        snapshot: {
          slug: variant.product.slug,
          attributes: variant.attributes,
          shippingWeightG: variant.shippingWeightG,
          shippingLengthMm: variant.shippingLengthMm,
          ordinaryPriceMinor: Number(offer.unitPriceMinor),
          minQuantity: offer.minQty,
          quantityStep: offer.qtyStep,
        },
      });
    }
    return result;
  }

  /** The PIN code's entry in the store's list, if it has one. */
  area(reader: Reader, pincode: string) {
    return reader.serviceablePincode.findUnique({
      where: { pincode },
      select: { city: true, state: true, isActive: true, isDemo: true },
    });
  }

  /**
   * Whether the requester may still act for the business a quotation was made for: an
   * active member of a business that is approved. Always true for a private request.
   */
  async companyAccess(
    reader: Reader,
    quote: { requesterId: string; businessId: string | null },
  ): Promise<boolean> {
    if (quote.businessId === null) return true;
    const count = await reader.membership.count({
      where: {
        userId: quote.requesterId,
        businessId: quote.businessId,
        status: 'active',
        business: { status: 'approved' },
      },
    });
    return count > 0;
  }

  /**
   * What accepting the revision in force would lead to now. `null` unless the quotation is
   * quoted and has such a revision.
   */
  async assess(reader: Reader, row: QuoteRow, offers: OffersNow): Promise<Assessment | null> {
    const revision = currentRevisionOf(row);
    if (row.status !== 'quoted' || revision === null) return null;
    const method =
      revision.deliveryMethodCode === null
        ? null
        : await reader.deliveryMethod.findUnique({
            where: { code: revision.deliveryMethodCode },
            select: { status: true },
          });
    const area = await this.area(reader, row.deliveryPincode);
    return assess(row, revision, offers, {
      methodActive: method?.status === 'active',
      pincodeServed: area?.isActive === true,
      companyAccess: await this.companyAccess(reader, row),
    });
  }

  // --- Expiry --------------------------------------------------------------------------

  /**
   * Moves one quotation to "expired" if it is quoted and the date of its revision in force
   * has passed. A conditional update: of two callers one finds nothing to do, and the
   * history gets one row. A newer revision published in between is left alone.
   */
  async expireIfDue(quoteId: string, now: Date = new Date()): Promise<boolean> {
    const due = await this.prisma.$queryRaw<{ id: string; revision_no: number }[]>(Prisma.sql`
      SELECT q.id, r.revision_no
      FROM quotes q
      JOIN quote_revisions r ON r.quote_id = q.id AND r.revision_no = q.current_revision_no
      WHERE q.id = ${quoteId}::uuid AND q.status = 'quoted' AND r.valid_until <= ${now}`);
    const [one] = due;
    return one === undefined ? false : this.expire(one.id, one.revision_no, now);
  }

  /** The same for every quotation of one requester: a list never shows a stale "ready". */
  async expireDueOf(requesterId: string, now: Date = new Date()): Promise<number> {
    const due = await this.prisma.$queryRaw<{ id: string; revision_no: number }[]>(Prisma.sql`
      SELECT q.id, r.revision_no
      FROM quotes q
      JOIN quote_revisions r ON r.quote_id = q.id AND r.revision_no = q.current_revision_no
      WHERE q.requester_id = ${requesterId}::uuid AND q.status = 'quoted'
        AND r.valid_until <= ${now}
      LIMIT ${QUOTE_EXPIRY_BATCH_SIZE}`);
    let expired = 0;
    for (const one of due) if (await this.expire(one.id, one.revision_no, now)) expired += 1;
    return expired;
  }

  /** One batch of the worker's sweep, the longest overdue first. Returns how many expired. */
  async expireDue(now: Date = new Date()): Promise<number> {
    const due = await this.prisma.$queryRaw<{ id: string; revision_no: number }[]>(Prisma.sql`
      SELECT q.id, r.revision_no
      FROM quotes q
      JOIN quote_revisions r ON r.quote_id = q.id AND r.revision_no = q.current_revision_no
      WHERE q.status = 'quoted' AND r.valid_until <= ${now}
      ORDER BY r.valid_until
      LIMIT ${QUOTE_EXPIRY_BATCH_SIZE}`);
    let expired = 0;
    for (const one of due) if (await this.expire(one.id, one.revision_no, now)) expired += 1;
    return expired;
  }

  private expire(quoteId: string, revisionNo: number, now: Date): Promise<boolean> {
    return this.prisma.$transaction(async (transaction) => {
      const { count } = await transaction.quote.updateMany({
        where: { id: quoteId, status: 'quoted', currentRevisionNo: revisionNo },
        data: { status: 'expired' },
      });
      if (count === 0) return false;
      await transaction.quoteEvent.create({
        data: { quoteId, kind: 'expired', revisionNo, actorId: null, createdAt: now },
      });
      return true;
    });
  }
}
