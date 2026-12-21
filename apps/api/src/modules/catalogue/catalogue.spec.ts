import { describe, expect, it } from 'vitest';
import { SEGMENT_CODES, attributeCodeSchema, skuSchema, slugSchema } from '@app/contracts';
import { checkAttributeValues, type AttributeDefinition } from './attributes.js';
import { DEMO_BRANDS, DEMO_PRODUCTS } from './demo-catalogue.js';
import { LAUNCH_CATEGORIES, type LaunchCategory } from './launch-catalogue.js';
import { publicationBlockers } from './publication.js';

const unique = (values: readonly string[]): number => new Set(values).size;

function definitionsOf(category: LaunchCategory): AttributeDefinition[] {
  return category.attributes.map((attribute, index) => ({
    code: attribute.code,
    label: attribute.label,
    dataType: attribute.dataType,
    unit: attribute.unit ?? null,
    required: attribute.required ?? false,
    allowedValues: attribute.allowedValues ?? [],
    sortOrder: index,
  }));
}

describe('launch categories', () => {
  it('are exactly the eight approved ones', () => {
    // docs/PROJECT_PLAN.md, section 4. A ninth category needs the owner's approval first.
    expect(LAUNCH_CATEGORIES.map((category) => category.name)).toEqual([
      'Door and window fittings',
      'Cabinet and furniture hardware',
      'Kitchen organisers',
      'Plumbing fittings',
      'Fasteners and fixings',
      'Bathroom accessories',
      'Storage and shelving',
      'Office maintenance',
    ]);
  });

  it('have addresses, wording and segments the contract accepts', () => {
    expect(unique(LAUNCH_CATEGORIES.map((c) => c.slug))).toBe(LAUNCH_CATEGORIES.length);
    for (const category of LAUNCH_CATEGORIES) {
      expect(slugSchema.safeParse(category.slug).success, category.slug).toBe(true);
      expect(category.navLabel.length, category.slug).toBeLessThanOrEqual(24);
      expect(category.description.length, category.slug).toBeLessThanOrEqual(240);
      expect(category.includes.length, category.slug).toBeGreaterThan(0);
      for (const item of category.includes) expect(item.length).toBeLessThanOrEqual(40);
      for (const segment of category.segments) expect(SEGMENT_CODES).toContain(segment);
    }
    for (const segment of SEGMENT_CODES) {
      const tagged = LAUNCH_CATEGORIES.filter((category) => category.segments.includes(segment));
      expect(tagged.length, segment).toBeGreaterThan(0);
    }
  });

  it('each ask for specifications the database will accept, one of them required', () => {
    for (const category of LAUNCH_CATEGORIES) {
      const codes = category.attributes.map((attribute) => attribute.code);
      expect(unique(codes), category.slug).toBe(codes.length);
      expect(
        category.attributes.some((attribute) => attribute.required),
        category.slug,
      ).toBe(true);
      for (const attribute of category.attributes) {
        const where = `${category.slug}.${attribute.code}`;
        expect(attributeCodeSchema.safeParse(attribute.code).success, where).toBe(true);
        // The same two rules the table has as CHECK constraints.
        expect((attribute.allowedValues?.length ?? 0) > 0, where).toBe(
          attribute.dataType === 'option',
        );
        if (attribute.unit !== undefined) expect(attribute.dataType, where).toBe('number');
      }
    }
  });
});

describe('demo catalogue', () => {
  const variants = DEMO_PRODUCTS.flatMap((product) => product.variants);

  it('is a small set across every launch category', () => {
    expect(DEMO_PRODUCTS).toHaveLength(40);
    expect(variants.length).toBeGreaterThanOrEqual(70);
    for (const category of LAUNCH_CATEGORIES) {
      const inCategory = DEMO_PRODUCTS.filter((p) => p.categorySlug === category.slug);
      expect(inCategory, category.slug).toHaveLength(5);
      // One per category on the home page.
      expect(
        inCategory.filter((p) => p.featured === true),
        category.slug,
      ).toHaveLength(1);
    }
  });

  it('keeps the addresses and codes the store has shown since Phase 2, in their order', () => {
    expect(DEMO_PRODUCTS.slice(0, 4).map((p) => [p.slug, p.variants[0]?.sku])).toEqual([
      ['stainless-steel-butt-hinge-100mm', 'DEMO-DW-1001'],
      ['tower-bolt-150mm-satin', 'DEMO-DW-1002'],
      ['soft-close-concealed-hinge-full-overlay', 'DEMO-CF-2001'],
      ['cabinet-bar-handle-160mm', 'DEMO-CF-2002'],
    ]);
    expect(DEMO_PRODUCTS[8]).toMatchObject({
      slug: 'hex-bolt-m8-40mm-zinc',
      variants: [{ sku: 'DEMO-FF-5001', packQuantity: 50, priceMinor: 24_000 }, {}],
    });
    expect(DEMO_PRODUCTS[15]?.slug).toBe('chair-castor-wheel-50mm');
  });

  it('has unique addresses and codes, and every code says it is a sample', () => {
    expect(unique(DEMO_PRODUCTS.map((p) => p.slug))).toBe(DEMO_PRODUCTS.length);
    expect(unique(variants.map((v) => v.sku))).toBe(variants.length);
    for (const product of DEMO_PRODUCTS) {
      expect(slugSchema.safeParse(product.slug).success, product.slug).toBe(true);
    }
    for (const variant of variants) {
      expect(skuSchema.safeParse(variant.sku).success, variant.sku).toBe(true);
      expect(variant.sku.startsWith('DEMO-'), variant.sku).toBe(true);
    }
  });

  it('uses only made-up brands that say so', () => {
    const slugs = DEMO_BRANDS.map((brand) => brand.slug);
    for (const brand of DEMO_BRANDS) expect(brand.name).toContain('(demo brand)');
    for (const product of DEMO_PRODUCTS) {
      if (product.brandSlug !== undefined) expect(slugs).toContain(product.brandSlug);
    }
  });

  it('names every variant of a product that has several', () => {
    for (const product of DEMO_PRODUCTS.filter((p) => p.variants.length > 1)) {
      const names = product.variants.map((v) => v.name ?? '');
      expect(
        names.every((name) => name !== ''),
        product.slug,
      ).toBe(true);
      expect(unique(names), product.slug).toBe(names.length);
    }
  });

  it('has quantity prices that the database will accept', () => {
    for (const variant of variants) {
      expect(variant.priceMinor, variant.sku).toBeGreaterThan(0);
      expect(variant.packQuantity, variant.sku).toBeGreaterThan(0);
      for (const audience of ['all', 'business'] as const) {
        const tiers = (variant.tiers ?? []).filter((tier) => tier.audience === audience);
        let previousEnd = 1;
        let previousPrice = variant.priceMinor;
        for (const tier of tiers) {
          // In order, from two packs up, not overlapping, each cheaper than the one before.
          expect(tier.minQty, variant.sku).toBeGreaterThan(previousEnd);
          expect(tier.priceMinor, variant.sku).toBeLessThan(previousPrice);
          expect(tier.priceMinor, variant.sku).toBeGreaterThan(0);
          previousEnd = tier.maxQty ?? Number.MAX_SAFE_INTEGER;
          previousPrice = tier.priceMinor;
        }
      }
    }
  });

  it('holds only products that pass the checks staff must pass to publish', () => {
    for (const product of DEMO_PRODUCTS) {
      const category = LAUNCH_CATEGORIES.find((c) => c.slug === product.categorySlug);
      expect(category, product.slug).toBeDefined();
      if (category === undefined) continue;
      const definitions = definitionsOf(category);

      expect(checkAttributeValues(definitions, product.attributes).problems, product.slug).toEqual(
        [],
      );
      const blockers = publicationBlockers({
        description: product.description,
        attributes: product.attributes,
        category: { status: 'active', restricted: false, parent: null },
        brand: product.brandSlug === undefined ? null : { status: 'active' },
        definitions,
        variants: product.variants.map((variant) => ({
          sku: variant.sku,
          status: 'active',
          attributes: variant.attributes ?? {},
          offer: { status: 'active', saleMode: 'buy', priceMinor: variant.priceMinor },
        })),
      });
      expect(blockers, product.slug).toEqual([]);
    }
  });
});
