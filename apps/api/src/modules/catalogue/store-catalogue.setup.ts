import type { Prisma, Seeder } from '../../platform/database/index.js';
import { checkAttributeValues, type AttributeDefinition } from './attributes.js';
import { definitionsOf } from './catalogue.rows.js';
import type { LaunchCategory } from './launch-catalogue.js';
import { publicationBlockers } from './publication.js';
import {
  PLYWOOD_CATEGORY,
  STORE_BRANDS,
  STORE_PRODUCTS,
  storeSku,
  type StoreProduct,
} from './store-catalogue.js';

type StorePrisma = Parameters<Seeder['run']>[0]['prisma'];

const VIA = 'store catalogue command';

function checked(
  definitions: readonly AttributeDefinition[],
  values: Readonly<Record<string, unknown>>,
  what: string,
) {
  const result = checkAttributeValues(definitions, values);
  if (result.problems.length > 0) {
    const reasons = result.problems.map((problem) => problem.message).join('; ');
    throw new Error(`Store catalogue: ${what} has specifications that do not fit: ${reasons}.`);
  }
  return result.values;
}

async function record(
  transaction: Prisma.TransactionClient,
  action: string,
  targetType: string,
  targetId: string,
  data: Record<string, string>,
): Promise<void> {
  await transaction.auditEvent.create({
    data: { actorId: null, action, targetType, targetId, data: { ...data, via: VIA } },
  });
}

async function addCategory(prisma: StorePrisma, category: LaunchCategory): Promise<boolean> {
  return prisma.$transaction(async (transaction) => {
    const existing = await transaction.category.findUnique({
      where: { slug: category.slug },
      select: { id: true },
    });
    if (existing !== null) return false;
    const { id } = await transaction.category.create({
      data: {
        slug: category.slug,
        name: category.name,
        navLabel: category.navLabel,
        description: category.description,
        includes: [...category.includes],
        segments: [...category.segments],
        // Before the launch categories, which start at 10: the store is named after its plywood.
        sortOrder: 5,
        attributes: {
          create: category.attributes.map((attribute, position) => ({
            code: attribute.code,
            label: attribute.label,
            dataType: attribute.dataType,
            unit: attribute.unit ?? null,
            isRequired: attribute.required ?? false,
            isFilterable: attribute.filterable ?? false,
            allowedValues: [...(attribute.allowedValues ?? [])],
            sortOrder: (position + 1) * 10,
          })),
        },
      },
      select: { id: true },
    });
    await record(transaction, 'catalogue.category_created', 'category', id, {
      slug: category.slug,
      reason: 'Asked for by the owner on 25 December 2026',
    });
    return true;
  });
}

/** Creates one product, published and on quotation only. False when its address is taken. */
async function addProduct(
  prisma: StorePrisma,
  sellerId: string,
  product: StoreProduct,
  createdAt: Date,
): Promise<boolean> {
  const taken = await prisma.product.findUnique({
    where: { slug: product.slug },
    select: { id: true },
  });
  if (taken !== null) return false;

  const category = await prisma.category.findUniqueOrThrow({
    where: { slug: product.categorySlug },
    include: { attributes: true, parent: { include: { attributes: true } } },
  });
  const brand =
    product.brandSlug === undefined
      ? null
      : await prisma.brand.findUniqueOrThrow({
          where: { slug: product.brandSlug },
          select: { id: true, status: true },
        });
  const definitions = definitionsOf(category);
  const attributes = checked(definitions, product.attributes, product.slug);
  const variants = product.variants.map((variant, position) => {
    const sku = storeSku(product, position);
    return { ...variant, sku, attributes: checked(definitions, variant.attributes ?? {}, sku) };
  });

  // The check every product passes before staff may publish it.
  const blockers = publicationBlockers({
    description: product.description,
    attributes,
    category: {
      status: category.status,
      restricted: category.isRestricted,
      parent:
        category.parent === null
          ? null
          : { status: category.parent.status, restricted: category.parent.isRestricted },
    },
    brand,
    definitions,
    variants: variants.map((variant) => ({
      sku: variant.sku,
      status: 'active',
      attributes: variant.attributes,
      offer: { status: 'active', saleMode: 'quote_only', priceMinor: 0 },
    })),
  });
  if (blockers.length > 0) {
    const reasons = blockers.map((blocker) => blocker.message).join(' ');
    throw new Error(`Store catalogue: ${product.slug} cannot be published. ${reasons}`);
  }

  const now = new Date();
  await prisma.$transaction(async (transaction) => {
    const { id } = await transaction.product.create({
      data: {
        categoryId: category.id,
        brandId: brand?.id ?? null,
        slug: product.slug,
        title: product.title,
        description: product.description,
        attributes,
        publicationState: 'published',
        isDemo: false,
        isFeatured: product.featured,
        publishedAt: now,
        firstPublishedAt: now,
        createdAt,
      },
      select: { id: true },
    });
    for (const [position, variant] of variants.entries()) {
      const row = await transaction.variant.create({
        data: {
          productId: id,
          canonicalSku: variant.sku,
          name: variant.name ?? null,
          attributes: variant.attributes,
          packUnit: product.packUnit,
          packQuantity: product.packQuantity,
          status: 'active',
          sortOrder: (position + 1) * 10,
        },
        select: { id: true },
      });
      await transaction.offer.create({
        data: {
          sellerId,
          variantId: row.id,
          sellerSku: variant.sku,
          saleMode: 'quote_only',
          unitPriceMinor: 0n,
        },
      });
    }
    await record(transaction, 'catalogue.product_published', 'product', id, {
      slug: product.slug,
    });
  });
  return true;
}

/** Takes the sample products out of the store and hides the sample collections. */
async function withdrawSamples(
  prisma: StorePrisma,
): Promise<{ products: number; collections: number }> {
  return prisma.$transaction(async (transaction) => {
    const products = await transaction.product.findMany({
      where: { isDemo: true, publicationState: 'published' },
      select: { id: true, slug: true },
    });
    for (const { id, slug } of products) {
      await transaction.product.update({
        where: { id },
        data: { publicationState: 'unpublished' },
      });
      await record(transaction, 'catalogue.product_unpublished', 'product', id, { slug });
    }
    const collections = await transaction.collection.findMany({
      where: { isDemo: true, status: 'shown' },
      select: { id: true, slug: true },
    });
    for (const { id, slug } of collections) {
      await transaction.collection.update({ where: { id }, data: { status: 'hidden' } });
      await record(transaction, 'catalogue.collection_visibility_changed', 'collection', id, {
        slug,
        status: 'hidden',
      });
    }
    return { products: products.length, collections: collections.length };
  });
}

/** The first product's timestamp. Lists keep the order of store-catalogue.ts by it. */
const EPOCH = Date.UTC(2026, 11, 25);

/**
 * Puts the store's own products into the database and takes the sample ones out of the store.
 *
 * It adds what is missing and changes nothing that staff have edited: a product whose address
 * exists stays as it is, prices included, and so does the category. It can be run again. The
 * sample products are not deleted, because a published product never is; they are unpublished.
 */
export async function setUpStoreCatalogue(
  prisma: StorePrisma,
  log: (message: string) => void,
): Promise<void> {
  const seller = await prisma.seller.findFirstOrThrow({
    where: { type: 'platform' },
    select: { id: true },
  });
  if (await addCategory(prisma, PLYWOOD_CATEGORY)) log(`Category added: ${PLYWOOD_CATEGORY.name}.`);
  for (const brand of STORE_BRANDS) {
    const existing = await prisma.brand.findUnique({ where: { slug: brand.slug } });
    if (existing !== null) continue;
    await prisma.$transaction(async (transaction) => {
      const { id } = await transaction.brand.create({ data: brand, select: { id: true } });
      await record(transaction, 'catalogue.brand_created', 'brand', id, { slug: brand.slug });
    });
    log(`Brand added: ${brand.name}.`);
  }
  let added = 0;
  for (const [index, product] of STORE_PRODUCTS.entries()) {
    const createdAt = new Date(EPOCH + index * 60_000);
    if (await addProduct(prisma, seller.id, product, createdAt)) added += 1;
  }
  log(`Products added: ${String(added)} of ${String(STORE_PRODUCTS.length)}.`);

  const withdrawn = await withdrawSamples(prisma);
  log(
    `Sample products taken out of the store: ${String(withdrawn.products)}. Sample collections hidden: ${String(withdrawn.collections)}.`,
  );
}
