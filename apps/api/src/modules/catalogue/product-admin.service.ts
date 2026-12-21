import { Inject, Injectable } from '@nestjs/common';
import {
  API_BASE_PATH,
  demoMark,
  PRODUCT_TRANSITION_RULES,
  PUBLICATION_STATE_LABELS,
  type AdminProduct,
  type AdminProductListQuery,
  type AdminProductPage,
  type AdminVariant,
  type AttributeValues,
  type AuditAction,
  type CategoryAttribute,
  type PriceTierCreate,
  type ProductCreate,
  type ProductTransition,
  type ProductTransitionRequest,
  type ProductUpdate,
  type VariantCreate,
  type VariantUpdate,
} from '@app/contracts';
import { PrismaService, type Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import type { Principal } from '../../platform/http/access.js';
import { AuditService } from '../audit/index.js';
import { checkAttributeValues } from './attributes.js';
import { brokeRule, fieldProblem, fieldProblems, isUniqueViolation } from './catalogue.errors.js';
import { definitionsOf, valuesOf } from './catalogue.rows.js';
import { MEDIA_STORAGE, type MediaStorage } from './media.storage.js';
import { publicationBlockers, type PublishableProduct } from './publication.js';
import { firstFreeSlug, slugify } from './slugs.js';

const PRODUCT_INCLUDE = {
  category: { include: { attributes: true, parent: { include: { attributes: true } } } },
  brand: true,
  variants: {
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    include: {
      offers: {
        orderBy: { createdAt: 'asc' },
        include: { tiers: { orderBy: [{ audience: 'asc' }, { minQty: 'asc' }] } },
      },
    },
  },
  media: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] },
} satisfies Prisma.ProductInclude;
type ProductRow = Prisma.ProductGetPayload<{ include: typeof PRODUCT_INCLUDE }>;
type VariantRow = ProductRow['variants'][number];

/** The most quantity prices one variant may have for one audience. */
const MAX_TIERS = 10;

const NO_PRODUCT = new AppException('NOT_FOUND', { detail: 'There is no such product.' });
const NO_VARIANT = new AppException('NOT_FOUND', { detail: 'There is no such variant.' });

const TRANSITION_ACTIONS: Record<ProductTransition, AuditAction> = {
  submit: 'catalogue.product_submitted',
  send_back: 'catalogue.product_sent_back',
  publish: 'catalogue.product_published',
  unpublish: 'catalogue.product_unpublished',
};

function toAdminVariant(row: VariantRow): AdminVariant {
  const offer = row.offers[0];
  return {
    id: row.id,
    sku: row.canonicalSku,
    name: row.name,
    attributes: valuesOf(row.attributes) as AttributeValues,
    pack: { quantity: row.packQuantity, unit: row.packUnit },
    status: row.status,
    sortOrder: row.sortOrder,
    priceMinor: Number(offer?.unitPriceMinor ?? 0),
    minQuantity: offer?.minQty ?? 1,
    quantityStep: offer?.qtyStep ?? 1,
    saleMode: offer?.saleMode ?? 'buy',
    priceTiers: (offer?.tiers ?? []).map((tier) => ({
      id: tier.id,
      audience: tier.audience,
      minQuantity: tier.minQty,
      maxQuantity: tier.maxQty,
      priceMinor: Number(tier.tierPriceMinor),
    })),
    shippingWeightG: row.shippingWeightG,
    shippingLengthMm: row.shippingLengthMm,
  };
}

function toPublishable(row: ProductRow): PublishableProduct {
  return {
    description: row.description,
    attributes: valuesOf(row.attributes),
    category: {
      status: row.category.status,
      restricted: row.category.isRestricted,
      parent:
        row.category.parent === null
          ? null
          : {
              status: row.category.parent.status,
              restricted: row.category.parent.isRestricted,
            },
    },
    brand: row.brand === null ? null : { status: row.brand.status },
    definitions: definitionsOf(row.category),
    variants: row.variants.map((variant) => {
      const offer = variant.offers[0];
      return {
        sku: variant.canonicalSku,
        status: variant.status,
        attributes: valuesOf(variant.attributes),
        offer:
          offer === undefined
            ? null
            : {
                status: offer.status,
                saleMode: offer.saleMode,
                priceMinor: Number(offer.unitPriceMinor),
              },
      };
    }),
  };
}

function attributeSchemaOf(row: ProductRow): CategoryAttribute[] {
  const own = new Set(row.category.attributes.map((attribute) => attribute.code));
  const inherited = (row.category.parent?.attributes ?? []).filter(
    (attribute) => !own.has(attribute.code),
  );
  return [...inherited, ...row.category.attributes]
    .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label))
    .map((attribute) => ({
      id: attribute.id,
      code: attribute.code,
      label: attribute.label,
      dataType: attribute.dataType,
      unit: attribute.unit,
      required: attribute.isRequired,
      filterable: attribute.isFilterable,
      allowedValues: attribute.allowedValues,
      sortOrder: attribute.sortOrder,
    }));
}

function toAdminProduct(row: ProductRow): AdminProduct {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    state: row.publicationState,
    demo: row.isDemo,
    featured: row.isFeatured,
    category: { id: row.category.id, name: row.category.name },
    brand: row.brand === null ? null : { id: row.brand.id, name: row.brand.name },
    updatedAt: row.updatedAt.toISOString(),
    description: row.description,
    attributes: valuesOf(row.attributes) as AttributeValues,
    everPublished: row.firstPublishedAt !== null,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    variants: row.variants.map(toAdminVariant),
    media: row.media.map((media) => ({
      id: media.id,
      fileName: media.fileName,
      contentType: media.contentType,
      byteSize: media.byteSize,
      width: media.width,
      height: media.height,
      altText: media.altText,
      source: media.source,
      licence: media.licence,
      approved: media.approvedAt !== null,
      approvedAt: media.approvedAt?.toISOString() ?? null,
      url: `${API_BASE_PATH}/admin/catalogue/media/${media.id}/file`,
    })),
    attributeSchema: attributeSchemaOf(row),
    blockers: publicationBlockers(toPublishable(row)),
  };
}

/**
 * Products as staff manage them: drafts, their variants and prices, and the steps that make
 * a product public and take it out of the store again.
 *
 * Three rules hold everywhere in this service:
 *   - a product becomes public only through `publish`, and only when nothing blocks it;
 *   - a change to a published product that would leave it incomplete is refused;
 *   - every change is written to the audit log in the same transaction.
 */
@Injectable()
export class ProductAdminService {
  private platformSeller: Promise<string> | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(MEDIA_STORAGE) private readonly storage: MediaStorage,
  ) {}

  /** The store's own seller record. Every offer belongs to it. */
  sellerId(): Promise<string> {
    this.platformSeller ??= this.prisma.seller
      .findFirstOrThrow({ where: { type: 'platform' }, select: { id: true } })
      .then((seller) => seller.id);
    return this.platformSeller;
  }

  async list(query: AdminProductListQuery): Promise<AdminProductPage> {
    const contains = { contains: query.q ?? '', mode: 'insensitive' as const };
    const where: Prisma.ProductWhereInput = {
      ...(query.state === undefined ? {} : { publicationState: query.state }),
      ...(query.categoryId === undefined
        ? {}
        : {
            OR: [{ categoryId: query.categoryId }, { category: { parentId: query.categoryId } }],
          }),
      ...(query.q === undefined
        ? {}
        : {
            AND: [
              {
                OR: [
                  { title: contains },
                  { slug: contains },
                  { variants: { some: { canonicalSku: contains } } },
                ],
              },
            ],
          }),
    };
    const [rows, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          category: { select: { id: true, name: true } },
          brand: { select: { id: true, name: true } },
          variants: {
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
            select: { canonicalSku: true },
          },
        },
      }),
      this.prisma.product.count({ where }),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        slug: row.slug,
        title: row.title,
        state: row.publicationState,
        demo: row.isDemo,
        featured: row.isFeatured,
        category: row.category,
        brand: row.brand,
        updatedAt: row.updatedAt.toISOString(),
        variantCount: row.variants.length,
        firstSku: row.variants[0]?.canonicalSku ?? null,
      })),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  async get(id: string): Promise<AdminProduct> {
    return toAdminProduct(await this.load(this.prisma, id));
  }

  private async load(client: Prisma.TransactionClient, id: string): Promise<ProductRow> {
    const row = await client.product.findUnique({ where: { id }, include: PRODUCT_INCLUDE });
    if (row === null) throw NO_PRODUCT;
    return row;
  }

  /**
   * Run at the end of every change to a product: if it is public, it must still pass the
   * checks that let it become public. Throwing here undoes the whole change.
   */
  private async assertStillPublishable(
    transaction: Prisma.TransactionClient,
    productId: string,
  ): Promise<void> {
    const row = await this.load(transaction, productId);
    if (row.publicationState !== 'published') return;
    const blockers = publicationBlockers(toPublishable(row));
    if (blockers.length === 0) return;
    throw new AppException('CONFLICT', {
      detail: `This product is published, and the change would leave it incomplete: ${blockers
        .map((blocker) => blocker.message)
        .join(' ')} Correct that as well, or take the product out of the store first.`,
    });
  }

  private async touch(transaction: Prisma.TransactionClient, productId: string): Promise<void> {
    await transaction.product.update({ where: { id: productId }, data: { updatedAt: new Date() } });
  }

  private async assertCategoryAndBrand(
    transaction: Prisma.TransactionClient,
    categoryId: string,
    brandId: string | null | undefined,
  ) {
    const category = await transaction.category.findUnique({
      where: { id: categoryId },
      include: { attributes: true, parent: { include: { attributes: true } } },
    });
    if (category === null) {
      throw fieldProblem('categoryId', 'NOT_FOUND', 'That category does not exist');
    }
    if (brandId !== null && brandId !== undefined) {
      const brand = await transaction.brand.count({ where: { id: brandId } });
      if (brand === 0) throw fieldProblem('brandId', 'NOT_FOUND', 'That brand does not exist');
    }
    return category;
  }

  async create(actor: Principal, body: ProductCreate, requestId: string): Promise<AdminProduct> {
    const base = body.slug ?? slugify(body.title);
    if (base === '') {
      throw fieldProblem('title', 'INVALID', 'The title needs at least one letter or digit');
    }
    try {
      const id = await this.prisma.$transaction(async (transaction) => {
        await this.assertCategoryAndBrand(transaction, body.categoryId, body.brandId);
        const taken = await transaction.product.findMany({
          where: { slug: { startsWith: base } },
          select: { slug: true },
        });
        const slugs = new Set(taken.map((row) => row.slug));
        if (body.slug !== undefined && slugs.has(body.slug)) {
          throw fieldProblem('slug', 'ALREADY_USED', 'There is already a product at this address');
        }
        const row = await transaction.product.create({
          data: {
            slug: firstFreeSlug(base, slugs),
            title: body.title,
            description: body.description,
            categoryId: body.categoryId,
            brandId: body.brandId ?? null,
            isDemo: body.demo,
            isFeatured: body.featured,
            createdBy: actor.userId,
          },
          select: { id: true, slug: true },
        });
        await this.audit.record(transaction, {
          actorId: actor.userId,
          action: 'catalogue.product_created',
          targetType: 'product',
          targetId: row.id,
          requestId,
          data: { slug: row.slug },
        });
        return row.id;
      });
      return await this.get(id);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppException('CONFLICT', {
          detail: 'A product with this address was created at the same moment. Try again.',
        });
      }
      throw error;
    }
  }

  async update(
    actor: Principal,
    id: string,
    body: ProductUpdate,
    requestId: string,
  ): Promise<AdminProduct> {
    await this.prisma.$transaction(async (transaction) => {
      const before = await transaction.product.findUnique({
        where: { id },
        select: { categoryId: true },
      });
      if (before === null) throw NO_PRODUCT;
      const category = await this.assertCategoryAndBrand(
        transaction,
        body.categoryId,
        body.brandId,
      );
      const checked = checkAttributeValues(definitionsOf(category), body.attributes);
      if (checked.problems.length > 0) {
        throw fieldProblems(
          checked.problems.map((problem) => ({
            path: `attributes.${problem.code}`,
            code: 'INVALID',
            message: problem.message,
          })),
        );
      }
      await transaction.product.update({
        where: { id },
        data: {
          title: body.title,
          description: body.description,
          categoryId: body.categoryId,
          brandId: body.brandId ?? null,
          attributes: checked.values,
          isDemo: body.demo,
          isFeatured: body.featured,
        },
      });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'catalogue.product_updated',
        targetType: 'product',
        targetId: id,
        requestId,
        data: { categoryChanged: before.categoryId !== body.categoryId },
      });
      await this.assertStillPublishable(transaction, id);
    });
    return this.get(id);
  }

  /** Deletes a product that has never been public. One that has is unpublished instead. */
  async remove(actor: Principal, id: string, requestId: string): Promise<void> {
    const keys = await this.prisma.$transaction(async (transaction) => {
      const row = await transaction.product.findUnique({
        where: { id },
        select: {
          slug: true,
          firstPublishedAt: true,
          media: { select: { storageKey: true } },
        },
      });
      if (row === null) throw NO_PRODUCT;
      if (row.firstPublishedAt !== null) {
        throw new AppException('CONFLICT', {
          detail:
            'This product has been in the store, so it is kept. Take it out of the store instead.',
        });
      }
      // A stock record or a supplier's terms are kept with their history; the database
      // refuses to drop a size that has either, and this says why before it has to.
      const kept = await transaction.offer.count({
        where: {
          variant: { productId: id },
          OR: [{ inventory: { some: {} } }, { supplierItems: { some: {} } }],
        },
      });
      if (kept > 0) {
        throw new AppException('CONFLICT', {
          detail:
            'A size of this product has a stock record or is on a supplier’s record, so the product is kept.',
        });
      }
      await transaction.product.delete({ where: { id } });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'catalogue.product_deleted',
        targetType: 'product',
        targetId: id,
        requestId,
        data: { slug: row.slug },
      });
      return row.media.map((media) => media.storageKey);
    });
    // The files go once the rows are gone. A file left behind is unreachable: nothing
    // serves a file that has no row.
    await Promise.all(keys.map((key) => this.storage.remove(key)));
  }

  async transition(
    actor: Principal,
    id: string,
    body: ProductTransitionRequest,
    requestId: string,
  ): Promise<AdminProduct> {
    const rule = PRODUCT_TRANSITION_RULES[body.transition];
    await this.prisma.$transaction(async (transaction) => {
      const row = await this.load(transaction, id);
      if (!rule.from.includes(row.publicationState)) {
        throw new AppException('CONFLICT', {
          detail: `This product is "${PUBLICATION_STATE_LABELS[row.publicationState]}", so this step is not possible. Reload the page to see where it stands.`,
        });
      }
      if (body.transition === 'publish') {
        const blockers = publicationBlockers(toPublishable(row));
        if (blockers.length > 0) {
          throw new AppException('CONFLICT', {
            detail: `This product cannot be published yet. ${blockers
              .map((blocker) => blocker.message)
              .join(' ')}`,
          });
        }
      }
      const now = new Date();
      // The state is part of the condition, so two people pressing at once cannot both win.
      const changed = await transaction.product.updateMany({
        where: { id, publicationState: row.publicationState },
        data: {
          publicationState: rule.to,
          ...(body.transition === 'publish'
            ? {
                publishedAt: now,
                firstPublishedAt: row.firstPublishedAt ?? now,
                reviewedBy: actor.userId,
              }
            : {}),
        },
      });
      if (changed.count === 0) {
        throw new AppException('CONFLICT', {
          detail: 'Someone else changed this product at the same moment. Reload the page.',
        });
      }
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: TRANSITION_ACTIONS[body.transition],
        targetType: 'product',
        targetId: id,
        requestId,
        data: {
          from: row.publicationState,
          to: rule.to,
          ...(body.note === undefined || body.note === '' ? {} : { note: body.note }),
        },
      });
    });
    return this.get(id);
  }

  // --- Variants and prices ----------------------------------------------------------------

  private checkedVariantAttributes(
    row: ProductRow,
    attributes: Readonly<Record<string, unknown>>,
  ): AttributeValues {
    const checked = checkAttributeValues(definitionsOf(row.category), attributes);
    if (checked.problems.length > 0) {
      throw fieldProblems(
        checked.problems.map((problem) => ({
          path: `attributes.${problem.code}`,
          code: 'INVALID',
          message: problem.message,
        })),
      );
    }
    return checked.values;
  }

  private static skuTaken = (): AppException =>
    fieldProblem('sku', 'ALREADY_USED', 'Another item already has this code');

  async addVariant(
    actor: Principal,
    productId: string,
    body: VariantCreate,
    requestId: string,
  ): Promise<AdminProduct> {
    const sellerId = await this.sellerId();
    try {
      await this.prisma.$transaction(async (transaction) => {
        const product = await this.load(transaction, productId);
        const attributes = this.checkedVariantAttributes(product, body.attributes);
        if ((await transaction.variant.count({ where: { canonicalSku: body.sku } })) > 0) {
          throw ProductAdminService.skuTaken();
        }
        const variant = await transaction.variant.create({
          data: {
            productId,
            canonicalSku: body.sku,
            name: body.name ?? null,
            attributes,
            packUnit: body.packUnit,
            packQuantity: body.packQuantity,
            sortOrder: body.sortOrder,
            shippingWeightG: body.shippingWeightG ?? null,
            shippingLengthMm: body.shippingLengthMm ?? null,
            offers: {
              create: {
                sellerId,
                sellerSku: body.sku,
                unitPriceMinor: BigInt(body.priceMinor),
                minQty: body.minQuantity,
                qtyStep: body.quantityStep,
                saleMode: body.saleMode,
              },
            },
          },
          select: { id: true },
        });
        await this.touch(transaction, productId);
        await this.audit.record(transaction, {
          actorId: actor.userId,
          action: 'catalogue.variant_created',
          targetType: 'product',
          targetId: productId,
          requestId,
          data: {
            variantId: variant.id,
            sku: body.sku,
            ...demoMark(product.isDemo),
            priceMinor: body.priceMinor,
          },
        });
        await this.assertStillPublishable(transaction, productId);
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw ProductAdminService.skuTaken();
      throw error;
    }
    return this.get(productId);
  }

  async updateVariant(
    actor: Principal,
    variantId: string,
    body: VariantUpdate,
    requestId: string,
  ): Promise<AdminProduct> {
    const sellerId = await this.sellerId();
    let productId = '';
    try {
      await this.prisma.$transaction(async (transaction) => {
        const variant = await transaction.variant.findUnique({
          where: { id: variantId },
          include: { offers: { where: { sellerId }, include: { tiers: true } } },
        });
        if (variant === null) throw NO_VARIANT;
        productId = variant.productId;
        const product = await this.load(transaction, productId);
        const attributes = this.checkedVariantAttributes(product, body.attributes);

        if (body.sku !== variant.canonicalSku) {
          if (product.firstPublishedAt !== null) {
            throw fieldProblem(
              'sku',
              'FIXED',
              'The code cannot be changed once the product has been in the store',
            );
          }
          if ((await transaction.variant.count({ where: { canonicalSku: body.sku } })) > 0) {
            throw ProductAdminService.skuTaken();
          }
        }
        const offer = variant.offers[0];
        const dearest = Math.max(0, ...(offer?.tiers ?? []).map((t) => Number(t.tierPriceMinor)));
        if (dearest > 0 && body.priceMinor <= dearest) {
          throw fieldProblem(
            'priceMinor',
            'BELOW_TIER',
            'The price must stay above its quantity prices. Change or remove those first',
          );
        }

        await transaction.variant.update({
          where: { id: variantId },
          data: {
            canonicalSku: body.sku,
            name: body.name ?? null,
            attributes,
            packUnit: body.packUnit,
            packQuantity: body.packQuantity,
            status: body.status,
            sortOrder: body.sortOrder,
            shippingWeightG: body.shippingWeightG ?? null,
            shippingLengthMm: body.shippingLengthMm ?? null,
          },
        });
        const terms = {
          sellerSku: body.sku,
          unitPriceMinor: BigInt(body.priceMinor),
          minQty: body.minQuantity,
          qtyStep: body.quantityStep,
          saleMode: body.saleMode,
        };
        if (offer === undefined) {
          await transaction.offer.create({ data: { sellerId, variantId, ...terms } });
        } else {
          await transaction.offer.update({ where: { id: offer.id }, data: terms });
        }
        await this.touch(transaction, productId);
        await this.audit.record(transaction, {
          actorId: actor.userId,
          action: 'catalogue.variant_updated',
          targetType: 'product',
          targetId: productId,
          requestId,
          data: {
            variantId,
            sku: body.sku,
            status: body.status,
            priceFrom: Number(offer?.unitPriceMinor ?? 0),
            priceTo: body.priceMinor,
          },
        });
        await this.assertStillPublishable(transaction, productId);
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw ProductAdminService.skuTaken();
      throw error;
    }
    return this.get(productId);
  }

  async addPriceTier(
    actor: Principal,
    variantId: string,
    body: PriceTierCreate,
    requestId: string,
  ): Promise<AdminProduct> {
    const sellerId = await this.sellerId();
    let productId = '';
    const overlap = (): AppException =>
      fieldProblem(
        'minQuantity',
        'OVERLAP',
        'These quantities overlap a quantity price this item already has for the same buyers',
      );
    try {
      await this.prisma.$transaction(async (transaction) => {
        const variant = await transaction.variant.findUnique({
          where: { id: variantId },
          include: { offers: { where: { sellerId }, include: { tiers: true } } },
        });
        if (variant === null) throw NO_VARIANT;
        productId = variant.productId;
        const offer = variant.offers[0];
        if (offer === undefined) {
          throw new AppException('CONFLICT', { detail: 'Give this item a price first.' });
        }
        if (body.priceMinor >= Number(offer.unitPriceMinor)) {
          throw fieldProblem(
            'priceMinor',
            'NOT_LOWER',
            'A quantity price must be lower than the price of one pack',
          );
        }
        const same = offer.tiers.filter((tier) => tier.audience === body.audience);
        if (same.length >= MAX_TIERS) {
          throw new AppException('CONFLICT', {
            detail: `An item can have at most ${MAX_TIERS} quantity prices for the same buyers.`,
          });
        }
        const last = body.maxQuantity ?? Number.POSITIVE_INFINITY;
        const clashes = same.some(
          (tier) =>
            body.minQuantity <= (tier.maxQty ?? Number.POSITIVE_INFINITY) && tier.minQty <= last,
        );
        if (clashes) throw overlap();

        const tier = await transaction.priceTier.create({
          data: {
            offerId: offer.id,
            audience: body.audience,
            minQty: body.minQuantity,
            maxQty: body.maxQuantity ?? null,
            tierPriceMinor: BigInt(body.priceMinor),
          },
          select: { id: true },
        });
        await this.touch(transaction, productId);
        await this.audit.record(transaction, {
          actorId: actor.userId,
          action: 'catalogue.price_tier_added',
          targetType: 'product',
          targetId: productId,
          requestId,
          data: {
            variantId,
            tierId: tier.id,
            audience: body.audience,
            minQuantity: body.minQuantity,
            maxQuantity: body.maxQuantity ?? null,
            priceMinor: body.priceMinor,
          },
        });
      });
    } catch (error) {
      if (brokeRule(error, 'price_tiers_no_overlap_excl')) throw overlap();
      throw error;
    }
    return this.get(productId);
  }

  async removePriceTier(
    actor: Principal,
    tierId: string,
    requestId: string,
  ): Promise<AdminProduct> {
    const productId = await this.prisma.$transaction(async (transaction) => {
      const tier = await transaction.priceTier.findUnique({
        where: { id: tierId },
        include: { offer: { select: { variant: { select: { id: true, productId: true } } } } },
      });
      if (tier === null) {
        throw new AppException('NOT_FOUND', { detail: 'There is no such quantity price.' });
      }
      const { variant } = tier.offer;
      await transaction.priceTier.delete({ where: { id: tierId } });
      await this.touch(transaction, variant.productId);
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'catalogue.price_tier_removed',
        targetType: 'product',
        targetId: variant.productId,
        requestId,
        data: { variantId: variant.id, tierId, audience: tier.audience, minQuantity: tier.minQty },
      });
      return variant.productId;
    });
    return this.get(productId);
  }
}
