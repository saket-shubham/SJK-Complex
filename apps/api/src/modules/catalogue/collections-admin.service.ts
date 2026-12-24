import { Injectable } from '@nestjs/common';
import {
  COLLECTION_MAX_PRODUCTS,
  demoMark,
  type AdminCollection,
  type AdminCollectionDetail,
  type CollectionCreate,
  type CollectionOrder,
  type CollectionProductAdd,
  type CollectionUpdate,
  type CollectionVisibility,
} from '@app/contracts';
import { PrismaService, type Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import type { Principal } from '../../platform/http/access.js';
import { AuditService } from '../audit/index.js';
import { COLLECTION_ITEM_ORDER } from './browse.service.js';
import { fieldProblem, isUniqueViolation } from './catalogue.errors.js';
import { PUBLIC_PRODUCT } from './catalogue.rows.js';
import { firstFreeSlug, slugify } from './slugs.js';

// Collections in the back office: sets of products that staff put together for a kind of job.
//
// Staff choose which products are in a collection and in what order. Whether the public sees
// a product is never decided here: the public routes read a collection through
// PUBLIC_PRODUCT, so a draft that staff put into a collection stays out of sight until it is
// published. A collection is hidden until an administrator shows it, and is never deleted.

type Db = Prisma.TransactionClient;

const NO_COLLECTION = new AppException('NOT_FOUND', { detail: 'There is no such collection.' });

const COLLECTION_ORDER = [
  { sortOrder: 'asc' },
  { title: 'asc' },
  { id: 'asc' },
] satisfies Prisma.CollectionOrderByWithRelationInput[];

const WITH_PRODUCTS = {
  items: {
    orderBy: COLLECTION_ITEM_ORDER,
    select: {
      product: {
        select: {
          id: true,
          slug: true,
          title: true,
          isDemo: true,
          variants: {
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
            take: 1,
            select: { canonicalSku: true },
          },
        },
      },
    },
  },
} satisfies Prisma.CollectionInclude;
type DetailRow = Prisma.CollectionGetPayload<{ include: typeof WITH_PRODUCTS }>;
type CollectionRow = Prisma.CollectionGetPayload<object>;

function toAdminCollection(
  row: CollectionRow,
  productCount: number,
  publicCount: number,
): AdminCollection {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    status: row.status,
    demo: row.isDemo,
    sortOrder: row.sortOrder,
    productCount,
    publicCount,
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class CollectionsAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Every collection, shown or hidden, in the order the public would see them. */
  async list(): Promise<AdminCollection[]> {
    const [rows, visible] = await Promise.all([
      this.prisma.collection.findMany({
        orderBy: COLLECTION_ORDER,
        include: { _count: { select: { items: true } } },
      }),
      this.prisma.collectionItem.groupBy({
        by: ['collectionId'],
        where: { product: PUBLIC_PRODUCT },
        _count: { _all: true },
      }),
    ]);
    const publicCounts = new Map(visible.map((group) => [group.collectionId, group._count._all]));
    return rows.map((row) =>
      toAdminCollection(row, row._count.items, publicCounts.get(row.id) ?? 0),
    );
  }

  async get(id: string): Promise<AdminCollectionDetail> {
    const row = await this.prisma.collection.findUnique({ where: { id }, include: WITH_PRODUCTS });
    if (row === null) throw NO_COLLECTION;
    return this.toDetail(row);
  }

  /** Makes a collection. It starts hidden, with no products. */
  async create(
    actor: Principal,
    body: CollectionCreate,
    requestId: string,
  ): Promise<AdminCollectionDetail> {
    const base = body.slug ?? slugify(body.title);
    if (base === '') {
      throw fieldProblem('title', 'INVALID', 'The title needs at least one letter or digit');
    }
    const taken = new AppException('VALIDATION_FAILED', {
      errors: [
        {
          path: 'slug',
          code: 'ALREADY_USED',
          message: 'Another collection already has this address.',
        },
      ],
    });
    try {
      const id = await this.prisma.$transaction(async (transaction) => {
        const used = await transaction.collection.findMany({
          where: { slug: { startsWith: base } },
          select: { slug: true },
        });
        const slugs = new Set(used.map((row) => row.slug));
        if (body.slug !== undefined && slugs.has(body.slug)) throw taken;
        // A slug made from the title takes the first free form of it: two collections may
        // have the same title, and never the same address.
        const slug = body.slug ?? firstFreeSlug(base, slugs);
        const row = await transaction.collection.create({
          data: {
            slug,
            title: body.title,
            summary: body.summary,
            sortOrder: body.sortOrder,
            isDemo: body.demo ?? false,
            // Not shown until an administrator says so: it has no products yet.
            status: 'hidden',
            createdBy: actor.userId,
          },
          select: { id: true },
        });
        await this.audit.record(transaction, {
          actorId: actor.userId,
          action: 'catalogue.collection_created',
          targetType: 'collection',
          targetId: row.id,
          requestId,
          data: { slug, title: body.title, ...(body.demo === true ? { demo: true } : {}) },
        });
        return row.id;
      });
      return await this.get(id);
    } catch (error) {
      if (isUniqueViolation(error)) throw taken;
      throw error;
    }
  }

  /** Changes the wording and the place in the list. The slug and the status stay. */
  async update(
    actor: Principal,
    id: string,
    body: CollectionUpdate,
    requestId: string,
  ): Promise<AdminCollectionDetail> {
    await this.prisma.$transaction(async (transaction) => {
      const before = await this.locked(transaction, id);
      await transaction.collection.update({
        where: { id },
        data: { title: body.title, summary: body.summary, sortOrder: body.sortOrder },
      });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'catalogue.collection_updated',
        targetType: 'collection',
        targetId: id,
        requestId,
        data: {
          slug: before.slug,
          from: { title: before.title, sortOrder: before.sortOrder },
          to: { title: body.title, sortOrder: body.sortOrder },
          summaryChanged: before.summary !== body.summary,
        },
      });
    });
    return this.get(id);
  }

  /** Puts a product at the end of a collection, by the code of any of its sizes. */
  async addProduct(
    actor: Principal,
    id: string,
    body: CollectionProductAdd,
    requestId: string,
  ): Promise<AdminCollectionDetail> {
    await this.prisma.$transaction(async (transaction) => {
      const collection = await this.locked(transaction, id);
      const variant = await transaction.variant.findUnique({
        where: { canonicalSku: body.sku },
        select: { product: { select: { id: true, slug: true, isDemo: true } } },
      });
      if (variant === null) {
        throw fieldProblem('sku', 'NOT_FOUND', 'There is no product with this code.');
      }
      const { product } = variant;
      const items = await transaction.collectionItem.findMany({
        where: { collectionId: id },
        select: { productId: true, sortOrder: true },
      });
      if (items.some((item) => item.productId === product.id)) {
        throw fieldProblem('sku', 'ALREADY_IN', 'This product is already in the collection.');
      }
      if (items.length >= COLLECTION_MAX_PRODUCTS) {
        throw new AppException('CONFLICT', {
          detail: `A collection holds at most ${COLLECTION_MAX_PRODUCTS} products. Remove one to add another.`,
        });
      }
      await transaction.collectionItem.create({
        data: {
          collectionId: id,
          productId: product.id,
          sortOrder: items.reduce((most, item) => Math.max(most, item.sortOrder + 1), 0),
          addedBy: actor.userId,
        },
      });
      await this.touch(transaction, id);
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'catalogue.collection_product_added',
        targetType: 'collection',
        targetId: id,
        requestId,
        data: {
          slug: collection.slug,
          product: product.slug,
          sku: body.sku,
          ...demoMark(product.isDemo),
        },
      });
    });
    return this.get(id);
  }

  async removeProduct(
    actor: Principal,
    id: string,
    productId: string,
    requestId: string,
  ): Promise<AdminCollectionDetail> {
    await this.prisma.$transaction(async (transaction) => {
      const collection = await this.locked(transaction, id);
      const item = await transaction.collectionItem.findUnique({
        where: { collectionId_productId: { collectionId: id, productId } },
        select: { id: true, product: { select: { slug: true, isDemo: true } } },
      });
      if (item === null) {
        throw new AppException('NOT_FOUND', { detail: 'This product is not in the collection.' });
      }
      await transaction.collectionItem.delete({ where: { id: item.id } });
      await this.touch(transaction, id);
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'catalogue.collection_product_removed',
        targetType: 'collection',
        targetId: id,
        requestId,
        data: {
          slug: collection.slug,
          product: item.product.slug,
          ...demoMark(item.product.isDemo),
        },
      });
    });
    return this.get(id);
  }

  /** Puts the products in the order given, which must name every one of them once. */
  async reorder(
    actor: Principal,
    id: string,
    body: CollectionOrder,
    requestId: string,
  ): Promise<AdminCollectionDetail> {
    await this.prisma.$transaction(async (transaction) => {
      const collection = await this.locked(transaction, id);
      const items = await transaction.collectionItem.findMany({
        where: { collectionId: id },
        select: { id: true, productId: true },
      });
      const itemOf = new Map(items.map((item) => [item.productId, item.id]));
      const named = new Set(body.productIds);
      const same =
        named.size === body.productIds.length &&
        named.size === items.length &&
        body.productIds.every((productId) => itemOf.has(productId));
      if (!same) {
        throw new AppException('CONFLICT', {
          detail: 'The products of this collection have changed. Reload the page and try again.',
        });
      }
      for (const [index, productId] of body.productIds.entries()) {
        await transaction.collectionItem.update({
          where: { id: itemOf.get(productId) ?? '' },
          data: { sortOrder: index },
        });
      }
      await this.touch(transaction, id);
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'catalogue.collection_reordered',
        targetType: 'collection',
        targetId: id,
        requestId,
        data: { slug: collection.slug, products: items.length },
      });
    });
    return this.get(id);
  }

  /** Shows or hides a collection. Administrators only; the reason is kept. */
  async setVisibility(
    actor: Principal,
    id: string,
    body: CollectionVisibility,
    requestId: string,
  ): Promise<AdminCollectionDetail> {
    await this.prisma.$transaction(async (transaction) => {
      const before = await this.locked(transaction, id);
      if (before.status === body.status) {
        throw new AppException('CONFLICT', {
          detail: `This collection is already ${body.status}.`,
        });
      }
      await transaction.collection.update({ where: { id }, data: { status: body.status } });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'catalogue.collection_visibility_changed',
        targetType: 'collection',
        targetId: id,
        requestId,
        data: { slug: before.slug, from: before.status, to: body.status, reason: body.reason },
      });
    });
    return this.get(id);
  }

  /** The collection, with its row locked so that two changes to it run one after the other. */
  private async locked(transaction: Db, id: string): Promise<CollectionRow> {
    await transaction.$queryRaw`SELECT 1 FROM "collections" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const row = await transaction.collection.findUnique({ where: { id } });
    if (row === null) throw NO_COLLECTION;
    return row;
  }

  /** A change to a collection's products is a change to the collection. */
  private async touch(transaction: Db, id: string): Promise<void> {
    await transaction.collection.update({ where: { id }, data: { updatedAt: new Date() } });
  }

  private async toDetail(row: DetailRow): Promise<AdminCollectionDetail> {
    const ids = row.items.map((item) => item.product.id);
    const visible =
      ids.length === 0
        ? []
        : await this.prisma.product.findMany({
            where: { AND: [PUBLIC_PRODUCT, { id: { in: ids } }] },
            select: { id: true },
          });
    const isPublic = new Set(visible.map((product) => product.id));
    return {
      ...toAdminCollection(row, ids.length, isPublic.size),
      products: row.items.map(({ product }) => ({
        productId: product.id,
        slug: product.slug,
        title: product.title,
        sku: product.variants[0]?.canonicalSku ?? null,
        demo: product.isDemo,
        isPublic: isPublic.has(product.id),
      })),
      maxProducts: COLLECTION_MAX_PRODUCTS,
    };
  }
}
