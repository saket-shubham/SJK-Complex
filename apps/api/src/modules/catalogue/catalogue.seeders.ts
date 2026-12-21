import type { Prisma, Seeder } from '../../platform/database/index.js';
import { checkAttributeValues, type AttributeDefinition } from './attributes.js';
import { definitionsOf, toDefinition } from './catalogue.rows.js';
import { DEMO_BRANDS, DEMO_PRODUCTS, demoParcelSize, type DemoVariant } from './demo-catalogue.js';
import { LAUNCH_CATEGORIES } from './launch-catalogue.js';
import { LAUNCH_SYNONYMS } from './launch-synonyms.js';

/**
 * The launch categories and the specifications each asks for.
 *
 * Adds what is missing and changes nothing that exists: once a category is in the database,
 * what staff have made of it (its wording, whether it is hidden, its specifications) stays.
 */
export const launchCategoriesSeeder: Seeder = {
  name: 'launch categories',
  kind: 'reference',
  async run({ prisma }) {
    for (const [index, launch] of LAUNCH_CATEGORIES.entries()) {
      await prisma.$transaction(async (transaction) => {
        const existing = await transaction.category.findUnique({
          where: { slug: launch.slug },
          select: { id: true },
        });
        if (existing !== null) return;

        const category = await transaction.category.create({
          data: {
            slug: launch.slug,
            name: launch.name,
            navLabel: launch.navLabel,
            description: launch.description,
            includes: [...launch.includes],
            segments: [...launch.segments],
            sortOrder: (index + 1) * 10,
          },
          select: { id: true },
        });
        await transaction.categoryAttribute.createMany({
          data: launch.attributes.map((attribute, position) => ({
            categoryId: category.id,
            code: attribute.code,
            label: attribute.label,
            dataType: attribute.dataType,
            unit: attribute.unit ?? null,
            isRequired: attribute.required ?? false,
            isFilterable: attribute.filterable ?? false,
            allowedValues: [...(attribute.allowedValues ?? [])],
            sortOrder: (position + 1) * 10,
          })),
        });
        await transaction.auditEvent.create({
          data: {
            actorId: null,
            action: 'catalogue.category_created',
            targetType: 'category',
            targetId: category.id,
            data: { slug: launch.slug, via: 'reference seed' },
          },
        });
      });
    }
  },
};

type SeedPrisma = Parameters<Seeder['run']>[0]['prisma'];

/** Demo products are listed in the order of this file; this is the first one's timestamp. */
const DEMO_EPOCH = Date.UTC(2026, 0, 1);

function checked(
  definitions: readonly AttributeDefinition[],
  values: Readonly<Record<string, unknown>>,
  what: string,
) {
  const result = checkAttributeValues(definitions, values);
  if (result.problems.length > 0) {
    const reasons = result.problems.map((problem) => problem.message).join('; ');
    throw new Error(`Demo catalogue: ${what} has specifications that do not fit: ${reasons}.`);
  }
  return result.values;
}

/** Stores one sample size with the store's offer for it. */
async function createDemoVariant(
  transaction: Prisma.TransactionClient,
  target: { productId: string; sellerId: string; position: number },
  variant: DemoVariant,
  definitions: readonly AttributeDefinition[],
): Promise<void> {
  const row = await transaction.variant.create({
    data: {
      productId: target.productId,
      canonicalSku: variant.sku,
      name: variant.name ?? null,
      attributes: checked(definitions, variant.attributes ?? {}, variant.sku),
      packUnit: variant.packUnit,
      packQuantity: variant.packQuantity,
      status: variant.unavailable === true ? 'unavailable' : 'active',
      sortOrder: (target.position + 1) * 10,
    },
    select: { id: true },
  });
  await transaction.offer.create({
    data: {
      sellerId: target.sellerId,
      variantId: row.id,
      sellerSku: variant.sku,
      unitPriceMinor: BigInt(variant.priceMinor),
      tiers: {
        create: (variant.tiers ?? []).map((tier) => ({
          audience: tier.audience,
          minQty: tier.minQty,
          maxQty: tier.maxQty ?? null,
          tierPriceMinor: BigInt(tier.priceMinor),
        })),
      },
    },
  });
}

/**
 * The synonyms the search starts with. Adds the groups that are missing and changes none
 * that exist.
 */
export const searchSynonymsSeeder: Seeder = {
  name: 'search synonyms',
  kind: 'reference',
  async run({ prisma, log }) {
    const added = await prisma.searchSynonym.createMany({
      data: LAUNCH_SYNONYMS.map((terms) => ({ key: terms[0], terms: [...terms] })),
      skipDuplicates: true,
    });
    if (added.count > 0) log(`Search synonyms: ${String(added.count)} groups added.`);
  },
};

/**
 * The sample catalogue: made-up brands and products, published, each marked as demo.
 *
 * A product whose address already exists is left as it is, so running the seed again never
 * undoes what someone changed while trying the staff screens. The one thing added to such a
 * product is a sample size whose code is nowhere in the database: that is how a size this
 * file gained later reaches a database that was seeded before.
 */
export const demoCatalogueSeeder: Seeder = {
  name: 'demo catalogue',
  kind: 'demo',
  async run({ prisma, log }) {
    const seller = await prisma.seller.findFirstOrThrow({
      where: { type: 'platform' },
      select: { id: true },
    });

    for (const brand of DEMO_BRANDS) {
      const existing = await prisma.brand.findUnique({ where: { slug: brand.slug } });
      if (existing === null) await prisma.brand.create({ data: brand });
    }

    let created = 0;
    let added = 0;
    for (const [index, demo] of DEMO_PRODUCTS.entries()) {
      const existing = await prisma.product.findUnique({
        where: { slug: demo.slug },
        select: { id: true },
      });
      if (existing !== null) {
        added += await addMissingVariants(prisma, existing.id, seller.id, demo, log);
        continue;
      }

      const category = await prisma.category.findUnique({
        where: { slug: demo.categorySlug },
        include: { attributes: true },
      });
      if (category === null) {
        log(`Category ${demo.categorySlug} does not exist: ${demo.slug} was not created.`);
        continue;
      }
      const brand =
        demo.brandSlug === undefined
          ? null
          : await prisma.brand.findUnique({
              where: { slug: demo.brandSlug },
              select: { id: true },
            });
      const definitions = category.attributes.map(toDefinition);
      // One minute apart, so that the public list keeps the order of the file.
      const createdAt = new Date(DEMO_EPOCH + index * 60_000);
      const now = new Date();

      await prisma.$transaction(async (transaction) => {
        const product = await transaction.product.create({
          data: {
            categoryId: category.id,
            brandId: brand?.id ?? null,
            slug: demo.slug,
            title: demo.title,
            description: demo.description,
            attributes: checked(definitions, demo.attributes, demo.slug),
            publicationState: 'published',
            isDemo: true,
            isFeatured: demo.featured ?? false,
            publishedAt: now,
            firstPublishedAt: now,
            createdAt,
          },
          select: { id: true },
        });
        for (const [position, variant] of demo.variants.entries()) {
          await createDemoVariant(
            transaction,
            { productId: product.id, sellerId: seller.id, position },
            variant,
            definitions,
          );
        }
        await transaction.auditEvent.create({
          data: {
            actorId: null,
            action: 'catalogue.product_published',
            targetType: 'product',
            targetId: product.id,
            data: { slug: demo.slug, via: 'demo seed' },
          },
        });
      });
      created += 1;
    }
    if (created > 0) log(`Demo catalogue: ${created} sample products created.`);
    if (added > 0) log(`Demo catalogue: ${String(added)} sample sizes added to existing products.`);
  },
};

/** Adds the sample sizes of a product that exist nowhere in the database. Returns how many. */
async function addMissingVariants(
  prisma: SeedPrisma,
  productId: string,
  sellerId: string,
  demo: (typeof DEMO_PRODUCTS)[number],
  log: (message: string) => void,
): Promise<number> {
  const known = await prisma.variant.findMany({
    where: { canonicalSku: { in: demo.variants.map((variant) => variant.sku) } },
    select: { canonicalSku: true },
  });
  const have = new Set(known.map((variant) => variant.canonicalSku));
  const missing = demo.variants.flatMap((variant, position) =>
    have.has(variant.sku) ? [] : [{ variant, position }],
  );
  if (missing.length === 0) return 0;

  const product = await prisma.product.findUniqueOrThrow({
    where: { id: productId },
    select: {
      category: { include: { attributes: true, parent: { include: { attributes: true } } } },
    },
  });
  const definitions = definitionsOf(product.category);
  try {
    await prisma.$transaction(async (transaction) => {
      for (const { variant, position } of missing) {
        await createDemoVariant(
          transaction,
          { productId, sellerId, position },
          variant,
          definitions,
        );
      }
    });
  } catch (error) {
    // Staff moved the product to a category its sample values no longer fit: leave it alone.
    log(
      `Demo catalogue: ${demo.slug} was left as it is (${error instanceof Error ? error.message : 'error'}).`,
    );
    return 0;
  }
  return missing.length;
}

/**
 * Made-up packed weights and lengths for the sample sizes, so that the delivery check has a
 * parcel to compare with a method's limits. Fills in only what is empty: a weight or length
 * that staff have entered stays.
 */
export const demoParcelSizesSeeder: Seeder = {
  name: 'demo parcel sizes',
  kind: 'demo',
  async run({ prisma, log }) {
    const variants = await prisma.variant.findMany({
      where: {
        product: { isDemo: true },
        canonicalSku: { startsWith: 'DEMO-' },
        OR: [{ shippingWeightG: null }, { shippingLengthMm: null }],
      },
      orderBy: { canonicalSku: 'asc' },
      select: { id: true, canonicalSku: true, shippingWeightG: true, shippingLengthMm: true },
    });
    let filled = 0;
    for (const variant of variants) {
      const size = demoParcelSize(variant.canonicalSku);
      if (size === null) continue;
      await prisma.variant.update({
        where: { id: variant.id },
        data: {
          shippingWeightG: variant.shippingWeightG ?? size.weightG,
          shippingLengthMm: variant.shippingLengthMm ?? size.lengthMm,
        },
      });
      filled += 1;
    }
    if (filled > 0) log(`Demo parcel sizes: ${String(filled)} sizes filled in.`);
  },
};
