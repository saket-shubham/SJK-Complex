import { Injectable } from '@nestjs/common';
import type {
  AdminBrand,
  AdminBrandList,
  AdminBrandListQuery,
  AdminCategory,
  AdminCategoryListQuery,
  BrandCreate,
  BrandUpdate,
  CategoryAttribute,
  CategoryAttributeCreate,
  CategoryAttributeUpdate,
  CategoryAvailability,
  CategoryCreate,
  CategoryUpdate,
  SegmentCode,
} from '@app/contracts';
import { PrismaService, Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import type { Principal } from '../../platform/http/access.js';
import { AuditService } from '../audit/index.js';
import { fieldProblem, isUniqueViolation } from './catalogue.errors.js';
import { firstFreeSlug, slugify } from './slugs.js';

const CATEGORY_INCLUDE = {
  parent: { include: { attributes: true } },
  attributes: true,
  _count: { select: { products: true } },
} satisfies Prisma.CategoryInclude;
type CategoryRow = Prisma.CategoryGetPayload<{ include: typeof CATEGORY_INCLUDE }>;
type AttributeRow = Prisma.CategoryAttributeGetPayload<object>;

function toAttribute(row: AttributeRow): CategoryAttribute {
  return {
    id: row.id,
    code: row.code,
    label: row.label,
    dataType: row.dataType,
    unit: row.unit,
    required: row.isRequired,
    filterable: row.isFilterable,
    allowedValues: row.allowedValues,
    sortOrder: row.sortOrder,
  };
}

const inOrder = (a: AttributeRow, b: AttributeRow): number =>
  a.sortOrder - b.sortOrder || a.label.localeCompare(b.label);

function toAdminCategory(row: CategoryRow): AdminCategory {
  const own = new Set(row.attributes.map((attribute) => attribute.code));
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    navLabel: row.navLabel,
    description: row.description,
    includes: row.includes,
    segments: row.segments as SegmentCode[],
    parent: row.parent === null ? null : { id: row.parent.id, name: row.parent.name },
    status: row.status,
    restricted: row.isRestricted,
    sortOrder: row.sortOrder,
    productCount: row._count.products,
    attributes: [...row.attributes].sort(inOrder).map(toAttribute),
    inheritedAttributes: (row.parent?.attributes ?? [])
      .filter((attribute) => !own.has(attribute.code))
      .sort(inOrder)
      .map(toAttribute),
  };
}

const NO_CATEGORY = new AppException('NOT_FOUND', { detail: 'There is no such category.' });
const NO_ATTRIBUTE = new AppException('NOT_FOUND', { detail: 'There is no such specification.' });
const NO_BRAND = new AppException('NOT_FOUND', { detail: 'There is no such brand.' });

/**
 * Categories, the specifications they ask for, and brands, as staff manage them.
 *
 * Which goods the store sells is a business decision, so adding a category and changing
 * whether one is shown or restricted are for administrators and take a reason. Catalogue
 * staff keep the wording and the specifications. Every change is written to the audit log
 * in the same transaction.
 */
@Injectable()
export class TaxonomyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // --- Categories -------------------------------------------------------------------------

  /** Every category: top-level ones in their order, each followed by its subcategories. */
  async listCategories(query: AdminCategoryListQuery = {}): Promise<AdminCategory[]> {
    const rows = await this.prisma.category.findMany({
      include: CATEGORY_INCLUDE,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    const ordered = rows
      .filter((row) => row.parentId === null)
      .flatMap((parent) => [parent, ...rows.filter((row) => row.parentId === parent.id)]);
    // The search and the status pick rows out of the same list, in the same order.
    const sought = query.q?.toLowerCase();
    return ordered
      .filter((row) => query.status === undefined || row.status === query.status)
      .filter(
        (row) =>
          sought === undefined ||
          row.name.toLowerCase().includes(sought) ||
          row.slug.includes(sought),
      )
      .map(toAdminCategory);
  }

  async getCategory(id: string): Promise<AdminCategory> {
    const row = await this.prisma.category.findUnique({ where: { id }, include: CATEGORY_INCLUDE });
    if (row === null) throw NO_CATEGORY;
    return toAdminCategory(row);
  }

  async createCategory(
    actor: Principal,
    body: CategoryCreate,
    requestId: string,
  ): Promise<AdminCategory> {
    const slug = body.slug ?? slugify(body.name);
    if (slug === '') {
      throw fieldProblem('name', 'INVALID', 'The name needs at least one letter or digit');
    }
    try {
      const id = await this.prisma.$transaction(async (transaction) => {
        if (body.parentId !== null && body.parentId !== undefined) {
          const parent = await transaction.category.findUnique({
            where: { id: body.parentId },
            select: { parentId: true },
          });
          if (parent === null) {
            throw fieldProblem('parentId', 'NOT_FOUND', 'That category does not exist');
          }
          if (parent.parentId !== null) {
            throw fieldProblem(
              'parentId',
              'TOO_DEEP',
              'A subcategory cannot have subcategories of its own',
            );
          }
        }
        if ((await transaction.category.count({ where: { slug } })) > 0) {
          throw fieldProblem(
            body.slug === undefined ? 'name' : 'slug',
            'ALREADY_USED',
            `There is already a category at the address "${slug}"`,
          );
        }
        const row = await transaction.category.create({
          data: {
            slug,
            name: body.name,
            navLabel: body.navLabel,
            description: body.description,
            includes: body.includes,
            segments: body.segments,
            sortOrder: body.sortOrder,
            parentId: body.parentId ?? null,
            // A new category is not shown until an administrator says so: it has no
            // specifications and no products yet.
            status: 'hidden',
          },
          select: { id: true },
        });
        await this.audit.record(transaction, {
          actorId: actor.userId,
          action: 'catalogue.category_created',
          targetType: 'category',
          targetId: row.id,
          requestId,
          data: { slug, parentId: body.parentId ?? null, reason: body.reason },
        });
        return row.id;
      });
      return await this.getCategory(id);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppException('CONFLICT', {
          detail: 'A category with this address was added at the same moment. Reload and check.',
        });
      }
      throw error;
    }
  }

  async updateCategory(
    actor: Principal,
    id: string,
    body: CategoryUpdate,
    requestId: string,
  ): Promise<AdminCategory> {
    await this.prisma.$transaction(async (transaction) => {
      const changed = await transaction.category.updateMany({
        where: { id },
        data: {
          name: body.name,
          navLabel: body.navLabel,
          description: body.description,
          includes: body.includes,
          segments: body.segments,
          sortOrder: body.sortOrder,
        },
      });
      if (changed.count === 0) throw NO_CATEGORY;
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'catalogue.category_updated',
        targetType: 'category',
        targetId: id,
        requestId,
      });
    });
    return this.getCategory(id);
  }

  async setAvailability(
    actor: Principal,
    id: string,
    body: CategoryAvailability,
    requestId: string,
  ): Promise<AdminCategory> {
    await this.prisma.$transaction(async (transaction) => {
      const before = await transaction.category.findUnique({
        where: { id },
        select: { status: true, isRestricted: true },
      });
      if (before === null) throw NO_CATEGORY;
      await transaction.category.update({
        where: { id },
        data: { status: body.status, isRestricted: body.restricted },
      });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'catalogue.category_availability_changed',
        targetType: 'category',
        targetId: id,
        requestId,
        data: {
          from: { status: before.status, restricted: before.isRestricted },
          to: { status: body.status, restricted: body.restricted },
          reason: body.reason,
        },
      });
    });
    return this.getCategory(id);
  }

  // --- Specifications ---------------------------------------------------------------------

  async addAttribute(
    actor: Principal,
    categoryId: string,
    body: CategoryAttributeCreate,
    requestId: string,
  ): Promise<AdminCategory> {
    try {
      await this.prisma.$transaction(async (transaction) => {
        const category = await transaction.category.findUnique({
          where: { id: categoryId },
          select: { parentId: true, children: { select: { id: true } } },
        });
        if (category === null) throw NO_CATEGORY;
        // One code means one thing along a branch of the tree: not on the category itself,
        // not on its parent, not on its subcategories.
        const branch = [
          categoryId,
          ...(category.parentId === null ? [] : [category.parentId]),
          ...category.children.map((child) => child.id),
        ];
        const clash = await transaction.categoryAttribute.count({
          where: { code: body.code, categoryId: { in: branch } },
        });
        if (clash > 0) {
          throw fieldProblem(
            'code',
            'ALREADY_USED',
            'This category, its parent or one of its subcategories already has a specification with this code',
          );
        }
        const row = await transaction.categoryAttribute.create({
          data: {
            categoryId,
            code: body.code,
            label: body.label,
            dataType: body.dataType,
            unit: body.unit ?? null,
            isRequired: body.required,
            isFilterable: body.filterable,
            allowedValues: body.allowedValues,
            sortOrder: body.sortOrder,
          },
          select: { id: true },
        });
        await this.audit.record(transaction, {
          actorId: actor.userId,
          action: 'catalogue.attribute_created',
          targetType: 'category',
          targetId: categoryId,
          requestId,
          data: { attributeId: row.id, code: body.code, dataType: body.dataType },
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw fieldProblem('code', 'ALREADY_USED', 'This category already has this code');
      }
      throw error;
    }
    return this.getCategory(categoryId);
  }

  async updateAttribute(
    actor: Principal,
    attributeId: string,
    body: CategoryAttributeUpdate,
    requestId: string,
  ): Promise<AdminCategory> {
    const categoryId = await this.prisma.$transaction(async (transaction) => {
      const row = await transaction.categoryAttribute.findUnique({ where: { id: attributeId } });
      if (row === null) throw NO_ATTRIBUTE;
      const isOption = row.dataType === 'option';
      if (isOption && body.allowedValues.length === 0) {
        throw fieldProblem('allowedValues', 'REQUIRED', 'Give at least one value to choose from');
      }
      if (!isOption && body.allowedValues.length > 0) {
        throw fieldProblem(
          'allowedValues',
          'INVALID',
          'Only "one of a list" has values to choose from',
        );
      }
      const spellings = new Set(body.allowedValues.map((value) => value.toLowerCase()));
      if (spellings.size !== body.allowedValues.length) {
        throw fieldProblem('allowedValues', 'DUPLICATE', 'The same value is listed twice');
      }
      if (body.unit !== null && body.unit !== undefined && row.dataType !== 'number') {
        throw fieldProblem('unit', 'INVALID', 'Only a number has a unit');
      }
      await transaction.categoryAttribute.update({
        where: { id: attributeId },
        data: {
          label: body.label,
          unit: body.unit ?? null,
          isRequired: body.required,
          isFilterable: body.filterable,
          allowedValues: body.allowedValues,
          sortOrder: body.sortOrder,
        },
      });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'catalogue.attribute_updated',
        targetType: 'category',
        targetId: row.categoryId,
        requestId,
        data: { attributeId, code: row.code, required: body.required },
      });
      return row.categoryId;
    });
    return this.getCategory(categoryId);
  }

  /**
   * Removes a specification, unless a product or variant still holds a value for it: those
   * values would be left meaning nothing.
   */
  async removeAttribute(
    actor: Principal,
    attributeId: string,
    requestId: string,
  ): Promise<AdminCategory> {
    const categoryId = await this.prisma.$transaction(async (transaction) => {
      const row = await transaction.categoryAttribute.findUnique({
        where: { id: attributeId },
        include: { category: { select: { children: { select: { id: true } } } } },
      });
      if (row === null) throw NO_ATTRIBUTE;
      const categories = [row.categoryId, ...row.category.children.map((child) => child.id)];
      const [used] = await transaction.$queryRaw<{ count: number }[]>(Prisma.sql`
        SELECT count(*)::int AS count
        FROM "products" p
        WHERE p."category_id" = ANY(${categories}::uuid[])
          AND (jsonb_exists(p."attributes", ${row.code})
               OR EXISTS (SELECT 1 FROM "variants" v
                          WHERE v."product_id" = p."id"
                            AND jsonb_exists(v."attributes", ${row.code})))`);
      if ((used?.count ?? 0) > 0) {
        throw new AppException('CONFLICT', {
          detail: `${used?.count ?? 0} product(s) have a value for "${row.label}". Clear those values first, or make the specification optional instead.`,
        });
      }
      await transaction.categoryAttribute.delete({ where: { id: attributeId } });
      await this.audit.record(transaction, {
        actorId: actor.userId,
        action: 'catalogue.attribute_removed',
        targetType: 'category',
        targetId: row.categoryId,
        requestId,
        data: { attributeId, code: row.code },
      });
      return row.categoryId;
    });
    return this.getCategory(categoryId);
  }

  // --- Brands -----------------------------------------------------------------------------

  /**
   * The brands, by name. With `page` it is one page of those that match and their number;
   * without, all that match, which is what a form that offers the brands needs.
   */
  async listBrands(query: AdminBrandListQuery = { pageSize: 25 }): Promise<AdminBrandList> {
    const where = {
      ...(query.status === undefined ? {} : { status: query.status }),
      ...(query.q === undefined
        ? {}
        : { name: { contains: query.q, mode: 'insensitive' as const } }),
    } satisfies Prisma.BrandWhereInput;
    const [rows, total] = await Promise.all([
      this.prisma.brand.findMany({
        where,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        include: { _count: { select: { products: true } } },
        ...(query.page === undefined
          ? {}
          : { skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      }),
      query.page === undefined ? null : this.prisma.brand.count({ where }),
    ]);
    const items: AdminBrand[] = rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      name: row.name,
      status: row.status,
      productCount: row._count.products,
    }));
    return query.page === undefined || total === null
      ? { items }
      : { items, page: query.page, pageSize: query.pageSize, total };
  }

  private async getBrand(id: string): Promise<AdminBrand> {
    const row = await this.prisma.brand.findUnique({
      where: { id },
      include: { _count: { select: { products: true } } },
    });
    if (row === null) throw NO_BRAND;
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      status: row.status,
      productCount: row._count.products,
    };
  }

  private async assertBrandNameFree(
    transaction: Prisma.TransactionClient,
    name: string,
    exceptId?: string,
  ): Promise<void> {
    const taken = await transaction.brand.count({
      where: {
        name: { equals: name, mode: 'insensitive' },
        ...(exceptId === undefined ? {} : { id: { not: exceptId } }),
      },
    });
    if (taken > 0)
      throw fieldProblem('name', 'ALREADY_USED', 'There is already a brand with this name');
  }

  async createBrand(actor: Principal, body: BrandCreate, requestId: string): Promise<AdminBrand> {
    const base = body.slug ?? slugify(body.name);
    if (base === '') {
      throw fieldProblem('name', 'INVALID', 'The name needs at least one letter or digit');
    }
    try {
      const id = await this.prisma.$transaction(async (transaction) => {
        await this.assertBrandNameFree(transaction, body.name);
        const taken = await transaction.brand.findMany({
          where: { slug: { startsWith: base } },
          select: { slug: true },
        });
        const slugs = new Set(taken.map((row) => row.slug));
        if (body.slug !== undefined && slugs.has(body.slug)) {
          throw fieldProblem('slug', 'ALREADY_USED', 'There is already a brand at this address');
        }
        const row = await transaction.brand.create({
          data: { name: body.name, slug: firstFreeSlug(base, slugs) },
          select: { id: true, slug: true },
        });
        await this.audit.record(transaction, {
          actorId: actor.userId,
          action: 'catalogue.brand_created',
          targetType: 'brand',
          targetId: row.id,
          requestId,
          data: { slug: row.slug },
        });
        return row.id;
      });
      return await this.getBrand(id);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw fieldProblem('name', 'ALREADY_USED', 'There is already a brand with this name');
      }
      throw error;
    }
  }

  async updateBrand(
    actor: Principal,
    id: string,
    body: BrandUpdate,
    requestId: string,
  ): Promise<AdminBrand> {
    try {
      await this.prisma.$transaction(async (transaction) => {
        const before = await transaction.brand.findUnique({
          where: { id },
          select: { status: true },
        });
        if (before === null) throw NO_BRAND;
        await this.assertBrandNameFree(transaction, body.name, id);
        await transaction.brand.update({
          where: { id },
          data: { name: body.name, status: body.status },
        });
        await this.audit.record(transaction, {
          actorId: actor.userId,
          action: 'catalogue.brand_updated',
          targetType: 'brand',
          targetId: id,
          requestId,
          data: { from: before.status, to: body.status },
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw fieldProblem('name', 'ALREADY_USED', 'There is already a brand with this name');
      }
      throw error;
    }
    return this.getBrand(id);
  }
}
