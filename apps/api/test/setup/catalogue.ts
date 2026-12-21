import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import type { AdminCategory, AdminProduct } from '@app/contracts';
import {
  demoCatalogueSeeder,
  demoParcelSizesSeeder,
  launchCategoriesSeeder,
  searchSynonymsSeeder,
} from '../../src/modules/catalogue/index.js';
import { demoDeliveryMethodsSeeder, demoPincodesSeeder } from '../../src/modules/delivery/index.js';
import { demoStockSeeder } from '../../src/modules/inventory/index.js';
import { LAUNCH_CATEGORIES } from '../../src/modules/catalogue/launch-catalogue.js';
import { runSeeders } from '../../src/platform/database/index.js';
import type { TestBrowser } from './client.js';
import type { TestApp } from './test-app.js';

// Helpers for the catalogue tests.
//
// The test database is shared with the browser tests and keeps its rows between runs, so a
// test never counts on being alone: it makes its own category, products and codes, each with
// a tag no other test has, and it leaves its categories hidden.

export { DEMO_PRODUCTS } from '../../src/modules/catalogue/demo-catalogue.js';

/** The addresses of the eight launch categories, in the order the store shows them. */
export const LAUNCH_SLUGS: readonly string[] = LAUNCH_CATEGORIES.map((category) => category.slug);

/** Eight characters no other test has used, in the capitals a product code needs. */
export const tag = (): string => randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();

/** The body of an answer that must be a 200, with the body shown if it is not. */
export async function ok<T>(response: Response): Promise<T> {
  const text = await response.text();
  expect(response.status, text).toBe(200);
  return JSON.parse(text) as T;
}

/**
 * Puts the launch categories, the search synonyms, the sample catalogue with its packed
 * sizes and stock, and the sample delivery area with its methods in place, as
 * `npm run db:seed` does.
 */
export async function seedCatalogue(testApp: TestApp): Promise<void> {
  await runSeeders(
    [
      launchCategoriesSeeder,
      searchSynonymsSeeder,
      demoCatalogueSeeder,
      demoParcelSizesSeeder,
      demoPincodesSeeder,
      demoDeliveryMethodsSeeder,
      demoStockSeeder,
    ],
    {
      prisma: testApp.prisma,
      config: testApp.config,
      log: () => undefined,
    },
  );
}

/** Hides every category a test made, this run's or an earlier one's that was cut short. */
export async function hideTestCategories(testApp: TestApp): Promise<void> {
  await testApp.prisma.category.updateMany({
    where: { slug: { startsWith: 'test-' } },
    data: { status: 'hidden' },
  });
}

export const setAvailability = (
  admin: TestBrowser,
  categoryId: string,
  status: 'active' | 'hidden',
  restricted = false,
): Promise<Response> =>
  admin.post(`/admin/categories/${categoryId}/availability`, {
    status,
    restricted,
    reason: 'Integration test',
  });

/**
 * A category of the test's own with two specifications: a required material (Steel or
 * Brass) and an optional length in millimetres. It is shown in the store unless `shown` is
 * false.
 */
export async function makeCategory(
  admin: TestBrowser,
  options: { shown?: boolean; parentId?: string; attributes?: boolean } = {},
): Promise<AdminCategory> {
  const id = tag();
  let category = await ok<AdminCategory>(
    await admin.post('/admin/categories', {
      name: `Test fittings ${id}`,
      navLabel: `Test ${id}`,
      description: 'A category made by an integration test.',
      includes: ['Test items'],
      segments: ['business'],
      slug: `test-${id.toLowerCase()}`,
      reason: 'Integration test category',
      ...(options.parentId === undefined ? {} : { parentId: options.parentId }),
    }),
  );
  if (options.attributes !== false) {
    await ok(
      await admin.post(`/admin/categories/${category.id}/attributes`, {
        code: 'material',
        label: 'Material',
        dataType: 'option',
        required: true,
        allowedValues: ['Steel', 'Brass'],
        sortOrder: 10,
      }),
    );
    category = await ok<AdminCategory>(
      await admin.post(`/admin/categories/${category.id}/attributes`, {
        code: 'length_mm',
        label: 'Length',
        dataType: 'number',
        unit: 'mm',
        sortOrder: 20,
      }),
    );
  }
  if (options.shown !== false) {
    category = await ok<AdminCategory>(await setAvailability(admin, category.id, 'active'));
  }
  return category;
}

/** What `PATCH /admin/catalogue/products/:id` needs to leave a product as it is. */
export function productBody(product: AdminProduct): Record<string, unknown> {
  return {
    title: product.title,
    categoryId: product.category.id,
    brandId: product.brand?.id ?? null,
    description: product.description,
    demo: product.demo,
    featured: product.featured,
    attributes: product.attributes,
  };
}

/** What `PATCH /admin/catalogue/variants/:id` needs to leave a variant as it is. */
export function variantBody(variant: AdminProduct['variants'][number]): Record<string, unknown> {
  return {
    sku: variant.sku,
    name: variant.name,
    attributes: variant.attributes,
    packQuantity: variant.pack.quantity,
    packUnit: variant.pack.unit,
    priceMinor: variant.priceMinor,
    minQuantity: variant.minQuantity,
    quantityStep: variant.quantityStep,
    saleMode: variant.saleMode,
    sortOrder: variant.sortOrder,
    status: variant.status,
  };
}

/** A new draft with a title of its own and nothing else. */
export async function makeDraft(
  staff: TestBrowser,
  categoryId: string,
  more: Record<string, unknown> = {},
): Promise<AdminProduct> {
  return ok<AdminProduct>(
    await staff.post('/admin/catalogue/products', {
      title: `Test hinge ${tag()}`,
      categoryId,
      ...more,
    }),
  );
}

/** A draft with everything publishing asks for: a description, its material and a variant. */
export async function makeComplete(
  staff: TestBrowser,
  categoryId: string,
  more: Record<string, unknown> = {},
): Promise<AdminProduct> {
  const draft = await makeDraft(staff, categoryId, more);
  await ok(
    await staff.patch(`/admin/catalogue/products/${draft.id}`, {
      ...productBody(draft),
      description: 'A plain hinge made up for an integration test.',
      attributes: { material: 'Steel' },
    }),
  );
  return ok<AdminProduct>(
    await staff.post(`/admin/catalogue/products/${draft.id}/variants`, {
      sku: `T${tag()}-A`,
      name: 'Pack of 2',
      packQuantity: 2,
      packUnit: 'piece',
      priceMinor: 18_000,
    }),
  );
}

export const transition = (
  staff: TestBrowser,
  productId: string,
  step: 'submit' | 'send_back' | 'publish' | 'unpublish',
  note?: string,
): Promise<Response> =>
  staff.post(`/admin/catalogue/products/${productId}/transition`, {
    transition: step,
    ...(note === undefined ? {} : { note }),
  });

/** A complete product, submitted and published. */
export async function makePublished(
  staff: TestBrowser,
  categoryId: string,
  more: Record<string, unknown> = {},
): Promise<AdminProduct> {
  const product = await makeComplete(staff, categoryId, more);
  await ok(await transition(staff, product.id, 'submit'));
  return ok<AdminProduct>(await transition(staff, product.id, 'publish'));
}

/**
 * The bytes of a PNG file's heading, which is all the upload check reads, followed by
 * bytes that make this file unlike any other.
 */
export function pngBytes(width = 640, height = 480): Buffer {
  const heading = Buffer.alloc(33);
  heading.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  heading.write('IHDR', 12, 'ascii');
  heading.writeUInt32BE(width, 16);
  heading.writeUInt32BE(height, 20);
  return Buffer.concat([heading, Buffer.from(randomUUID())]);
}

/** The body of a picture upload. */
export function picture(
  bytes: Buffer = pngBytes(),
  more: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    fileName: 'hinge-front.png',
    contentBase64: bytes.toString('base64'),
    altText: 'A hinge seen from the front',
    source: 'Photographed in our own stockroom',
    licence: 'own_work',
    ...more,
  };
}
