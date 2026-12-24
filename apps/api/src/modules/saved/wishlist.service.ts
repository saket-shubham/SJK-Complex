import { Injectable } from '@nestjs/common';
import {
  WISHLIST_MAX_ITEMS,
  type Wishlist,
  type WishlistItem,
  type WishlistSave,
  type WishlistSize,
  type WishlistState,
} from '@app/contracts';
import { PrismaService, type Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import { CatalogueService, ON_SALE_VARIANT, PUBLIC_PRODUCT } from '../catalogue/index.js';
import { SIZE_ON_SALE, offerOf, sizesOnSale, type SizeOnSale } from './list-lines.js';
import { lockSavedThingsOf } from './saved-lock.js';

// The wish list: products an account saved to look at again.
//
// An entry is a product and, where the buyer was looking at one, a size. Nothing else is
// stored. What an entry shows is read from the catalogue at the moment of the answer, through
// the conditions every public list uses: a product the public may no longer see is not
// described at all, and the entry says only that it is no longer sold.

const ENTRY = {
  id: true,
  createdAt: true,
  productId: true,
  variantId: true,
  product: { select: { slug: true } },
} satisfies Prisma.WishlistItemSelect;
type EntryRow = Prisma.WishlistItemGetPayload<{ select: typeof ENTRY }>;

const NO_ENTRY = new AppException('NOT_FOUND', {
  detail: 'There is no such entry in your wish list.',
});

function toSize(size: SizeOnSale): WishlistSize | undefined {
  const offer = offerOf(size);
  if (offer === undefined) return undefined;
  return {
    sku: size.canonicalSku,
    name: size.name,
    pack: { quantity: size.packQuantity, unit: size.packUnit },
    price: { amountMinor: Number(offer.unitPriceMinor), currency: 'INR' },
    saleMode: offer.saleMode,
    minQuantity: offer.minQty,
    quantityStep: offer.qtyStep,
  };
}

@Injectable()
export class WishlistService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalogue: CatalogueService,
  ) {}

  /** The account's saved products, the newest first. */
  async list(userId: string): Promise<Wishlist> {
    const rows = await this.prisma.wishlistItem.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: ENTRY,
    });
    return { items: await this.describe(rows), limit: WISHLIST_MAX_ITEMS };
  }

  /** Which of these products the account has saved. Only products the public can see. */
  async state(userId: string, slugs: readonly string[]): Promise<WishlistState> {
    const rows = await this.prisma.wishlistItem.findMany({
      where: { userId, product: { AND: [PUBLIC_PRODUCT, { slug: { in: [...slugs] } }] } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: ENTRY,
    });
    const codes = await this.codesOnSale(rows);
    return {
      saved: rows.map((row) => ({
        slug: row.product.slug,
        itemId: row.id,
        savedSku: row.variantId === null ? null : (codes.get(row.variantId) ?? null),
      })),
    };
  }

  /**
   * Saves a product, once. Saving it again changes nothing, except that a size named with it
   * becomes the entry's size.
   */
  async save(userId: string, body: WishlistSave): Promise<WishlistItem> {
    const id = await this.prisma.$transaction(async (transaction) => {
      // One save at a time for an account, so that the limit holds when two arrive together.
      await lockSavedThingsOf(transaction, userId);
      const product = await transaction.product.findFirst({
        where: { slug: body.slug, ...PUBLIC_PRODUCT },
        select: { id: true },
      });
      if (product === null) {
        throw new AppException('NOT_FOUND', { detail: 'There is no such product in the store.' });
      }
      let variantId: string | undefined;
      if (body.sku !== undefined) {
        const variant = await transaction.variant.findFirst({
          where: { AND: [ON_SALE_VARIANT, { canonicalSku: body.sku, productId: product.id }] },
          select: { id: true },
        });
        if (variant === null) {
          throw new AppException('VALIDATION_FAILED', {
            errors: [
              {
                path: 'sku',
                code: 'NOT_ON_SALE',
                message: 'This is not a size of this product that is on sale.',
              },
            ],
          });
        }
        variantId = variant.id;
      }

      const existing = await transaction.wishlistItem.findUnique({
        where: { userId_productId: { userId, productId: product.id } },
        select: { id: true, variantId: true },
      });
      if (existing !== null) {
        if (variantId !== undefined && existing.variantId !== variantId) {
          await transaction.wishlistItem.update({
            where: { id: existing.id },
            data: { variantId },
          });
        }
        return existing.id;
      }
      if ((await transaction.wishlistItem.count({ where: { userId } })) >= WISHLIST_MAX_ITEMS) {
        throw new AppException('CONFLICT', {
          detail: `A wish list holds at most ${WISHLIST_MAX_ITEMS} products. Remove one to save another.`,
        });
      }
      const created = await transaction.wishlistItem.create({
        data: { userId, productId: product.id, variantId: variantId ?? null },
        select: { id: true },
      });
      return created.id;
    });

    const row = await this.prisma.wishlistItem.findFirst({ where: { id, userId }, select: ENTRY });
    const [item] = row === null ? [] : await this.describe([row]);
    if (item === undefined) throw NO_ENTRY;
    return item;
  }

  /** Removes an entry of the account's own. Another account's is "not found". */
  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.wishlistItem.deleteMany({ where: { id, userId } });
    if (count === 0) throw NO_ENTRY;
  }

  /** Entries as they are shown: each with what the catalogue says of its product now. */
  private async describe(rows: readonly EntryRow[]): Promise<WishlistItem[]> {
    if (rows.length === 0) return [];
    const cards = await this.catalogue.cards(rows.map((row) => row.productId));
    const cardOf = new Map(cards.map((card) => [card.slug, card]));
    const productIds = rows
      .filter((row) => cardOf.has(row.product.slug))
      .map((row) => row.productId);
    const sizes =
      productIds.length === 0
        ? []
        : await this.prisma.variant.findMany({
            where: {
              AND: [ON_SALE_VARIANT, { productId: { in: productIds } }],
              product: PUBLIC_PRODUCT,
            },
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
            select: SIZE_ON_SALE,
          });
    const sizesOf = new Map<string, SizeOnSale[]>();
    for (const size of sizes) {
      if (offerOf(size) === undefined) continue;
      const known = sizesOf.get(size.productId);
      if (known === undefined) sizesOf.set(size.productId, [size]);
      else known.push(size);
    }

    return rows.map((row) => {
      const product = cardOf.get(row.product.slug) ?? null;
      const base = { id: row.id, savedAt: row.createdAt.toISOString() };
      // A product the public may no longer see: its entry says so and nothing more.
      if (product === null) {
        return { ...base, product: null, savedSku: null, size: null, sizeNoLongerSold: false };
      }
      const onSale = sizesOf.get(row.productId) ?? [];
      if (row.variantId === null) {
        const only = onSale.length === 1 ? onSale[0] : undefined;
        return {
          ...base,
          product,
          savedSku: null,
          size: only === undefined ? null : (toSize(only) ?? null),
          sizeNoLongerSold: false,
        };
      }
      const saved = onSale.find((size) => size.id === row.variantId);
      const size = saved === undefined ? undefined : toSize(saved);
      return {
        ...base,
        product,
        savedSku: size?.sku ?? null,
        size: size ?? null,
        // A size was saved (or was, before it was deleted) and cannot be had any more.
        sizeNoLongerSold: size === undefined,
      };
    });
  }

  /** The product codes of the saved sizes that are on sale now, by size. */
  private async codesOnSale(rows: readonly EntryRow[]): Promise<Map<string, string>> {
    const ids = rows.flatMap((row) => (row.variantId === null ? [] : [row.variantId]));
    if (ids.length === 0) return new Map();
    const sizes = await this.prisma.variant.findMany(sizesOnSale(ids));
    return new Map(
      sizes
        .filter((size) => offerOf(size) !== undefined)
        .map((size) => [size.id, size.canonicalSku]),
    );
  }
}
