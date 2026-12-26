import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  categoryListResponseSchema,
  categorySchema,
  problemDetailsSchema,
  productDetailSchema,
  productPageSchema,
  searchResponseSchema,
  type ProblemDetails,
  type ProductSummary,
} from '@app/contracts';
import {
  DEMO_PRODUCTS,
  LAUNCH_SLUGS,
  hideTestCategories,
  seedCatalogue,
} from './setup/catalogue.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

// The public catalogue endpoints, called over HTTP exactly as the web server calls them,
// reading the catalogue from the database.
//
// The database is shared and keeps what other tests published, so these tests look at the
// sample products (which say `demo: true`) and never count on them being the only ones.

describe('catalogue endpoints', () => {
  let testApp: TestApp;

  beforeAll(async () => {
    testApp = await createTestApp();
    await hideTestCategories(testApp);
    await seedCatalogue(testApp);
  });
  afterAll(async () => {
    await testApp.close();
  });

  const call = (path: string): Promise<Response> => fetch(`${testApp.url}/api/v1${path}`);

  async function problemFrom(response: Response): Promise<ProblemDetails> {
    expect(response.headers.get('content-type')).toBe('application/problem+json; charset=utf-8');
    return problemDetailsSchema.parse(await response.json());
  }

  const demoSkus = (items: readonly ProductSummary[]): string[] =>
    items.filter((product) => product.demo).map((product) => product.sku);

  describe('seeding', () => {
    it('leaves the same catalogue when it runs again', async () => {
      const count = async () => ({
        categories: await testApp.prisma.category.count({
          where: { slug: { in: [...LAUNCH_SLUGS] } },
        }),
        attributes: await testApp.prisma.categoryAttribute.count({
          where: { category: { slug: { in: [...LAUNCH_SLUGS] } } },
        }),
        products: await testApp.prisma.product.count({ where: { isDemo: true } }),
        variants: await testApp.prisma.variant.count({
          where: { canonicalSku: { startsWith: 'DEMO-' } },
        }),
        brands: await testApp.prisma.brand.count({ where: { slug: { endsWith: '-demo' } } }),
      });
      const before = await count();
      await seedCatalogue(testApp);

      expect(await count()).toEqual(before);
      expect(before).toMatchObject({ categories: 8, brands: 3 });
      expect(before.products).toBeGreaterThanOrEqual(DEMO_PRODUCTS.length);
      expect(before.variants).toBeGreaterThanOrEqual(74);
    });

    it('does not undo what staff changed since', async () => {
      const slug = 'thread-seal-tape-12mm';
      const original = await testApp.prisma.product.findUniqueOrThrow({ where: { slug } });
      await testApp.prisma.product.update({ where: { slug }, data: { title: 'Changed by staff' } });
      try {
        await seedCatalogue(testApp);
        const after = await testApp.prisma.product.findUniqueOrThrow({ where: { slug } });
        expect(after.title).toBe('Changed by staff');
      } finally {
        await testApp.prisma.product.update({ where: { slug }, data: { title: original.title } });
      }
    });

    it('gives every offer to the one seller record, which is the store itself', async () => {
      const sellers = await testApp.prisma.seller.findMany();
      expect(sellers.map((seller) => seller.type)).toEqual(['platform']);
      const elsewhere = await testApp.prisma.offer.count({
        where: { sellerId: { not: sellers[0]?.id ?? '' } },
      });
      expect(elsewhere).toBe(0);
    });
  });

  describe('GET /categories', () => {
    it('lists the launch categories first, in their order, in the shared shape', async () => {
      const response = await call('/categories');
      const body = categoryListResponseSchema.parse(await response.json());

      expect(response.status).toBe(200);
      expect(body.items.slice(0, 8).map((category) => category.slug)).toEqual([...LAUNCH_SLUGS]);
      expect(body.items[0]).toMatchObject({
        slug: 'door-window-fittings',
        name: 'Door and window fittings',
        parentSlug: null,
      });
    });
  });

  describe('GET /categories/:slug', () => {
    it('returns one category', async () => {
      const response = await call('/categories/fasteners-fixings');

      expect(response.status).toBe(200);
      expect(categorySchema.parse(await response.json()).name).toBe('Fasteners and fixings');
    });

    it('answers 404 for a category that does not exist', async () => {
      const response = await call('/categories/power-tools');
      const problem = await problemFrom(response);

      expect(response.status).toBe(404);
      expect(problem.code).toBe('NOT_FOUND');
      expect(problem.detail).toBe('There is no category at this address.');
    });

    it('answers 422 for something that cannot be a category address', async () => {
      const response = await call('/categories/Power%20Tools');
      const problem = await problemFrom(response);

      expect(response.status).toBe(422);
      expect(problem.code).toBe('VALIDATION_FAILED');
      expect(problem.errors?.map((error) => error.path)).toEqual(['slug']);
    });
  });

  describe('GET /products', () => {
    it('returns the first page with the total count, oldest first', async () => {
      const response = await call('/products');
      const page = productPageSchema.parse(await response.json());

      expect(response.status).toBe(200);
      expect(page).toMatchObject({ page: 1, pageSize: 24 });
      expect(page.total).toBeGreaterThanOrEqual(DEMO_PRODUCTS.length);
      expect(page.items).toHaveLength(24);
      // The sample products come first, in the order of their file.
      expect(page.items.map((product) => product.slug)).toEqual(
        DEMO_PRODUCTS.slice(0, 24).map((product) => product.slug),
      );
    });

    it('filters by category, by the home page selection, and pages the result', async () => {
      const inCategory = productPageSchema.parse(
        await (await call('/products?category=plumbing-fittings')).json(),
      );
      expect(demoSkus(inCategory.items)).toEqual([
        'DEMO-PF-4001',
        'DEMO-PF-4002',
        'DEMO-PF-4003-15',
        'DEMO-PF-4004-15',
        'DEMO-PF-4005',
      ]);

      const featured = productPageSchema.parse(
        await (await call('/products?featured=true')).json(),
      );
      expect(demoSkus(featured.items)).toHaveLength(8);

      const secondPage = productPageSchema.parse(
        await (await call('/products?page=2&pageSize=5')).json(),
      );
      expect(secondPage).toMatchObject({ page: 2, pageSize: 5 });
      expect(secondPage.items.map((product) => product.slug)).toEqual(
        DEMO_PRODUCTS.slice(5, 10).map((product) => product.slug),
      );
    });

    it('gives an empty list for a category that does not exist', async () => {
      const page = productPageSchema.parse(
        await (await call('/products?category=power-tools')).json(),
      );
      expect(page).toMatchObject({ items: [], total: 0 });
    });

    it('shows the first variant on a card and says how many there are', async () => {
      const page = productPageSchema.parse(
        await (await call('/products?category=fasteners-fixings')).json(),
      );
      const bolt = page.items.find((product) => product.slug === 'hex-bolt-m8-40mm-zinc');
      expect(bolt).toEqual({
        slug: 'hex-bolt-m8-40mm-zinc',
        title: 'Hex bolt M8 × 40 mm, zinc plated',
        sku: 'DEMO-FF-5001',
        category: { slug: 'fasteners-fixings', name: 'Fasteners and fixings' },
        brand: { slug: 'northfield-demo', name: 'Northfield (demo brand)' },
        variantCount: 2,
        pack: { quantity: 50, unit: 'piece' },
        price: { amountMinor: 24_000, currency: 'INR' },
        saleMode: 'buy',
        demo: true,
      });
    });

    it('marks every sample product as sample data and says nothing about stock, ratings or delivery', async () => {
      const raw = (await (await call('/products?pageSize=100')).json()) as {
        items: Record<string, unknown>[];
      };
      // The samples are found by their own addresses, and not by counting every `DEMO-` code:
      // the test database is shared, and a browser test that failed half-way may have left a
      // sample product of its own in the store.
      const slugs = new Set(DEMO_PRODUCTS.map((product) => product.slug));
      const samples = raw.items.filter((product) => slugs.has(String(product.slug)));
      const demoCodes = raw.items.filter((product) => String(product.sku).startsWith('DEMO-'));

      expect(samples).toHaveLength(DEMO_PRODUCTS.length);
      expect(samples.every((product) => String(product.sku).startsWith('DEMO-'))).toBe(true);
      expect(demoCodes.every((product) => product.demo === true)).toBe(true);
      for (const product of raw.items) {
        // Exactly the fields of the contract: nothing like `inStock`, `rating` or `deliveryDays`
        // can appear before the system that would make it true exists.
        // `image` is there only for a product that has a picture.
        expect(
          Object.keys(product)
            .filter((key) => key !== 'image')
            .sort(),
        ).toEqual(
          [
            'brand',
            'category',
            'demo',
            'pack',
            'price',
            'saleMode',
            'sku',
            'slug',
            'title',
            'variantCount',
          ].sort(),
        );
      }
    });

    it.each([
      ['a page size above the maximum', '/products?pageSize=101', 'pageSize'],
      ['a page that is not a number', '/products?page=two', 'page'],
      ['an unknown featured value', '/products?featured=yes', 'featured'],
      ['a category that is not a slug', '/products?category=Plumbing%20Fittings', 'category'],
    ])('answers 422 for %s', async (_name, path, field) => {
      const response = await call(path);
      const problem = await problemFrom(response);

      expect(response.status).toBe(422);
      expect(problem.errors?.map((error) => error.path)).toEqual([field]);
    });
  });

  describe('GET /products/:slug', () => {
    it('returns the product with its description, specifications and variants', async () => {
      const response = await call('/products/hex-bolt-m8-40mm-zinc');
      const product = productDetailSchema.parse(await response.json());

      expect(response.status).toBe(200);
      expect(product).toMatchObject({
        sku: 'DEMO-FF-5001',
        pack: { quantity: 50, unit: 'piece' },
        price: { amountMinor: 24_000, currency: 'INR' },
        demo: true,
        brand: { name: 'Northfield (demo brand)' },
        variantCount: 2,
        images: [],
      });
      expect(product.description).toContain('hexagon head bolt');
      expect(product.specifications).toEqual([
        { code: 'material', label: 'Material', value: 'Mild steel', unit: null },
        { code: 'finish', label: 'Finish', value: 'Zinc plated', unit: null },
        { code: 'thread_size', label: 'Thread size', value: 'M8', unit: null },
        { code: 'length_mm', label: 'Length', value: '40', unit: 'mm' },
      ]);
      expect(product.variants.map((variant) => [variant.sku, variant.name])).toEqual([
        ['DEMO-FF-5001', 'Pack of 50'],
        ['DEMO-FF-5001-P200', 'Pack of 200'],
      ]);
      expect(product.variants[0]).toMatchObject({
        saleMode: 'buy',
        minQuantity: 1,
        quantityStep: 1,
        priceTiers: [
          { minQuantity: 4, maxQuantity: 9, price: { amountMinor: 22_500, currency: 'INR' } },
          { minQuantity: 10, maxQuantity: null, price: { amountMinor: 21_000, currency: 'INR' } },
        ],
      });
    });

    it('shows what differs between variants on each variant', async () => {
      const product = productDetailSchema.parse(
        await (await call('/products/casement-window-stay')).json(),
      );
      expect(
        product.variants.map((variant) => [variant.name, variant.specifications[0]?.value]),
      ).toEqual([
        ['200 mm', '200'],
        ['250 mm', '250'],
        ['300 mm', '300'],
      ]);
    });

    it('never sends a price that is for verified businesses only', async () => {
      // The bolt has a business price of 195.00 from 20 packs. Buying as a business is
      // built in Phase 9; until then that price reaches nobody.
      const stored = await testApp.prisma.priceTier.count({
        where: { audience: 'business', offer: { sellerSku: 'DEMO-FF-5001' } },
      });
      expect(stored).toBe(1);

      const text = await (await call('/products/hex-bolt-m8-40mm-zinc')).text();
      expect(text).not.toContain('19500');
      expect(text).not.toContain('audience');
      expect(text).not.toContain('business');
    });

    it('answers 404 for a product that does not exist', async () => {
      const response = await call('/products/no-such-product');

      expect(response.status).toBe(404);
      expect((await problemFrom(response)).code).toBe('NOT_FOUND');
    });
  });

  describe('GET /search', () => {
    it('finds categories and products by name', async () => {
      const response = await call('/search?q=hinge');
      const result = searchResponseSchema.parse(await response.json());

      expect(response.status).toBe(200);
      expect(result.query).toBe('hinge');
      expect(result.categories.map((category) => category.slug)).toEqual([
        'door-window-fittings',
        'cabinet-furniture-hardware',
      ]);
      expect(demoSkus(result.products.items)).toEqual(['DEMO-DW-1001', 'DEMO-CF-2001']);
    });

    it('needs every word to match, whatever the case', async () => {
      const result = searchResponseSchema.parse(
        await (await call('/search?q=HINGE%20stainless')).json(),
      );
      expect(demoSkus(result.products.items)).toEqual(['DEMO-DW-1001']);
      expect(result.categories).toEqual([]);
    });

    it('finds a product by the code of any of its variants, with or without the hyphens', async () => {
      const byCode = searchResponseSchema.parse(
        await (await call('/search?q=DEMO-CF-2003-450')).json(),
      );
      expect(byCode.products.items.map((product) => product.slug)).toEqual([
        'ball-bearing-drawer-slide',
      ]);
      const spaced = searchResponseSchema.parse(
        await (await call('/search?q=demo%20ko%203001')).json(),
      );
      expect(spaced.products.items.map((product) => product.slug)).toEqual([
        'cutlery-tray-450mm-drawer',
      ]);
    });

    it('finds products through the name of their category and of their brand', async () => {
      const byCategory = searchResponseSchema.parse(
        await (await call('/search?q=plumbing')).json(),
      );
      expect(byCategory.categories.map((category) => category.slug)).toEqual(['plumbing-fittings']);
      expect(demoSkus(byCategory.products.items)).toHaveLength(5);

      const byBrand = searchResponseSchema.parse(await (await call('/search?q=kestrel')).json());
      expect(demoSkus(byBrand.products.items)).toContain('DEMO-BA-6001');
    });

    it('does not match the middle of a word', async () => {
      // "less" must not find "stainless".
      const result = searchResponseSchema.parse(await (await call('/search?q=less')).json());
      expect(result.products.total).toBe(0);
    });

    it('returns an empty result for a word that is not in the catalogue', async () => {
      const result = searchResponseSchema.parse(await (await call('/search?q=chainsaw')).json());

      expect(result.categories).toEqual([]);
      expect(result.products).toMatchObject({ items: [], total: 0 });
    });

    it('finds nothing for a search with no letters or digits, rather than everything', async () => {
      const result = searchResponseSchema.parse(await (await call('/search?q=---')).json());
      expect(result.categories).toEqual([]);
      expect(result.products.total).toBe(0);
    });

    it('treats search text as text, whatever it contains', async () => {
      const hostile = encodeURIComponent(`'; DROP TABLE products; -- <script>alert(1)</script> %_`);
      const response = await call(`/search?q=${hostile}`);
      const result = searchResponseSchema.parse(await response.json());

      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('application/json');
      expect(result.products.total).toBe(0);
      expect(await testApp.prisma.product.count()).toBeGreaterThan(0);
    });

    it.each([
      ['no search text', '/search'],
      ['blank search text', '/search?q=%20%20'],
      ['search text over 100 characters', `/search?q=${'a'.repeat(101)}`],
    ])('answers 422 for %s', async (_name, path) => {
      const response = await call(path);
      const problem = await problemFrom(response);

      expect(response.status).toBe(422);
      expect(problem.errors?.map((error) => error.path)).toEqual(['q']);
    });
  });

  describe('GET /media/:key', () => {
    it('answers 404 for a picture that does not exist and 422 for anything that is not a file name', async () => {
      expect((await call('/media/0193e7a0-0000-7000-8000-00000000abcd.png')).status).toBe(404);
      for (const path of [
        '/media/..%2F..%2Fpackage.json',
        '/media/picture.svg',
        '/media/a.png.exe',
      ]) {
        const response = await call(path);
        expect([404, 422], path).toContain(response.status);
        expect(response.headers.get('content-type'), path).toContain('application/problem+json');
      }
    });
  });

  describe('after a restart', () => {
    it('is read from the database by an application started afterwards', async () => {
      const before = productDetailSchema.parse(
        await (await call('/products/towel-rail-600mm-stainless')).json(),
      );
      await testApp.close();
      testApp = await createTestApp();

      const after = productDetailSchema.parse(
        await (await call('/products/towel-rail-600mm-stainless')).json(),
      );
      expect(after).toEqual(before);
      const categories = categoryListResponseSchema.parse(await (await call('/categories')).json());
      expect(categories.items.slice(0, 8).map((category) => category.slug)).toEqual([
        ...LAUNCH_SLUGS,
      ]);
    });
  });

  describe('API reference', () => {
    it('documents every catalogue endpoint with its parameters', async () => {
      const document = (await (await call('/docs-json')).json()) as {
        paths: Record<
          string,
          { get?: { tags?: string[]; parameters?: { name: string; in: string }[] } }
        >;
      };
      const parametersOf = (path: string): string[] =>
        (document.paths[path]?.get?.parameters ?? []).map((p) => `${p.in}:${p.name}`).sort();

      for (const path of [
        '/api/v1/categories',
        '/api/v1/categories/{slug}',
        '/api/v1/products',
        '/api/v1/products/{slug}',
        '/api/v1/media/{key}',
        '/api/v1/search',
      ]) {
        expect(document.paths[path]?.get?.tags, path).toEqual(['Catalogue']);
      }
      expect(parametersOf('/api/v1/categories/{slug}')).toEqual(['path:slug']);
      // The filters and orders of Phase 5 are checked in discovery.int-spec.ts.
      expect(parametersOf('/api/v1/products')).toEqual([
        'query:attr',
        'query:brand',
        'query:category',
        'query:featured',
        'query:page',
        'query:pageSize',
        'query:priceMax',
        'query:priceMin',
        'query:sort',
      ]);
      expect(parametersOf('/api/v1/search')).toEqual(
        expect.arrayContaining(['query:page', 'query:pageSize', 'query:q']),
      );
    });
  });
});
