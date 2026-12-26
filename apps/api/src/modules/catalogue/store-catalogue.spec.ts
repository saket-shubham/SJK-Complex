import { skuSchema, slugSchema } from '@app/contracts';
import { describe, expect, it } from 'vitest';
import { checkAttributeValues, type AttributeDefinition } from './attributes.js';
import { DEMO_PRODUCTS } from './demo-catalogue.js';
import { LAUNCH_CATEGORIES, type LaunchCategory } from './launch-catalogue.js';
import { publicationBlockers } from './publication.js';
import { PLYWOOD_CATEGORY, STORE_BRANDS, STORE_PRODUCTS, storeSku } from './store-catalogue.js';

const CATEGORIES = new Map<string, LaunchCategory>(
  [PLYWOOD_CATEGORY, ...LAUNCH_CATEGORIES].map((category) => [category.slug, category]),
);

function definitionsFor(slug: string): AttributeDefinition[] {
  const category = CATEGORIES.get(slug);
  if (category === undefined) throw new Error(`No category ${slug}`);
  return category.attributes.map((attribute, position) => ({
    code: attribute.code,
    label: attribute.label,
    dataType: attribute.dataType,
    unit: attribute.unit ?? null,
    required: attribute.required ?? false,
    filterable: attribute.filterable ?? false,
    allowedValues: [...(attribute.allowedValues ?? [])],
    sortOrder: position,
  }));
}

describe('the products the store opens with', () => {
  it('each have an address and codes of their own, none of them a sample one', () => {
    const slugs = STORE_PRODUCTS.map((product) => product.slug);
    const skus = STORE_PRODUCTS.flatMap((product) =>
      product.variants.map((_, position) => storeSku(product, position)),
    );
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(new Set(skus).size).toBe(skus.length);
    for (const slug of slugs) expect(slugSchema.safeParse(slug).success, slug).toBe(true);
    for (const sku of skus) {
      expect(skuSchema.safeParse(sku).success, sku).toBe(true);
      expect(sku).toMatch(/^KP-/);
    }
    const samples = new Set(DEMO_PRODUCTS.map((product) => product.slug));
    expect(slugs.filter((slug) => samples.has(slug))).toEqual([]);
  });

  it('fill every category', () => {
    const filled = new Set(STORE_PRODUCTS.map((product) => product.categorySlug));
    expect([...filled].sort()).toEqual([...CATEGORIES.keys()].sort());
  });

  it('name only brands of the list', () => {
    const brands = new Set<string>(STORE_BRANDS.map((brand) => brand.slug));
    for (const { brandSlug, slug } of STORE_PRODUCTS) {
      if (brandSlug !== undefined) expect(brands.has(brandSlug), slug).toBe(true);
    }
  });

  it.each(STORE_PRODUCTS.map((product) => [product.slug, product] as const))(
    '%s could be published, on quotation only',
    (_, product) => {
      const definitions = definitionsFor(product.categorySlug);
      expect(checkAttributeValues(definitions, product.attributes).problems).toEqual([]);
      for (const variant of product.variants) {
        expect(checkAttributeValues(definitions, variant.attributes ?? {}).problems).toEqual([]);
      }
      // With several sizes a buyer has to be able to tell them apart.
      if (product.variants.length > 1) {
        const names = product.variants.map((variant) => variant.name);
        expect(names).not.toContain(undefined);
        expect(new Set(names).size).toBe(names.length);
      }
      expect(
        publicationBlockers({
          description: product.description,
          attributes: product.attributes,
          category: { status: 'active', restricted: false, parent: null },
          brand: null,
          definitions,
          variants: product.variants.map((variant, position) => ({
            sku: storeSku(product, position),
            status: 'active',
            attributes: variant.attributes ?? {},
            offer: { status: 'active', saleMode: 'quote_only', priceMinor: 0 },
          })),
        }),
      ).toEqual([]);
    },
  );

  it('state no price, standard, warranty, stock or delivery time', () => {
    for (const { title, description, slug } of STORE_PRODUCTS) {
      expect(`${title} ${description}`, slug).not.toMatch(
        /₹|\bRs\b|\bIS[ :]?\d|\bISI\b|certif|warrant|guarantee|in stock|deliver|best|premium/i,
      );
    }
  });
});
