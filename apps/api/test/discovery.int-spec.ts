import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  deliveryCheckResponseSchema,
  listingFiltersSchema,
  productDetailSchema,
  productPageSchema,
  relatedProductsSchema,
  searchResponseSchema,
  suggestResponseSchema,
  type AdminBrand,
  type AdminCategory,
  type AdminProduct,
  type ListingFilters,
  type ProductSummary,
} from '@app/contracts';
import {
  DEMO_DELIVERY_METHODS,
  DEMO_PAUSED_PINCODE,
  DEMO_PINCODES,
} from '../src/modules/delivery/index.js';
import {
  hideTestCategories,
  ok,
  productBody,
  seedCatalogue,
  setAvailability,
  tag,
  transition,
  variantBody,
} from './setup/catalogue.js';
import { TestBrowser, expectProblem, signedIn } from './setup/client.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

// Search, filters, sorting, product detail and the delivery check: the tests of the Phase 5
// gate, over HTTP, exactly as the web server calls the API.
//
// The database is shared and keeps what other tests published. So this file makes two
// categories of its own, with different specifications, and products whose names hold a
// word nobody else has; every search below is for that word or for a sample product.

/** Eight letters no other test has used: the hexadecimal digits of a tag, read as letters. */
const letters = (): string =>
  [...tag().toLowerCase()].map((digit) => 'ghjkmnpqrstvwxyz'[parseInt(digit, 16)]).join('');

interface VariantSpec {
  sku: string;
  priceMinor: number;
  attributes?: Record<string, unknown>;
  saleMode?: 'buy' | 'quote_only';
  name?: string;
}

describe('discovery', () => {
  let testApp: TestApp;
  let staff: TestBrowser;
  let admin: TestBrowser;

  /** The word every product of this file has in its name. */
  const word = `zq${letters()}`;
  /** A word only the unpublished product has. */
  const draftWord = `zd${letters()}`;
  const code = tag();

  let brackets: AdminCategory;
  let valves: AdminCategory;
  let brand: AdminBrand;
  let angle: AdminProduct;
  let brace: AdminProduct;
  let plates: AdminProduct;
  let draft: AdminProduct;
  let ballValve: AdminProduct;

  const call = (path: string): Promise<Response> => fetch(`${testApp.url}/api/v1${path}`);
  const get = async <T>(path: string, schema: { parse: (value: unknown) => T }): Promise<T> => {
    const response = await call(path);
    const text = await response.text();
    expect(response.status, `${path}: ${text}`).toBe(200);
    return schema.parse(JSON.parse(text));
  };
  const titles = (items: readonly ProductSummary[]): string[] => items.map((item) => item.title);
  const demoSkus = (items: readonly ProductSummary[]): string[] =>
    items.filter((product) => product.demo).map((product) => product.sku);
  const counts = (filters: ListingFilters, facet: string): Record<string, number> =>
    Object.fromEntries(
      (filters.facets.find((entry) => entry.code === facet)?.values ?? []).map((value) => [
        value.value,
        value.count,
      ]),
    );
  const facetCodes = (filters: ListingFilters): string[] =>
    filters.facets.map((facet) => facet.code);

  async function makeCategory(
    name: string,
    attributes: Record<string, unknown>[],
  ): Promise<AdminCategory> {
    const id = tag();
    let category = await ok<AdminCategory>(
      await admin.post('/admin/categories', {
        name: `${name} ${id}`,
        navLabel: `Test ${id}`,
        description: 'A category made by an integration test.',
        includes: ['Test items'],
        segments: ['business'],
        slug: `test-${id.toLowerCase()}`,
        reason: 'Integration test category',
      }),
    );
    for (const attribute of attributes) {
      category = await ok<AdminCategory>(
        await admin.post(`/admin/categories/${category.id}/attributes`, attribute),
      );
    }
    return ok<AdminCategory>(await setAvailability(admin, category.id, 'active'));
  }

  async function makeProduct(
    category: AdminCategory,
    title: string,
    attributes: Record<string, unknown>,
    variants: VariantSpec[],
    more: { brandId?: string; publish?: boolean } = {},
  ): Promise<AdminProduct> {
    const created = await ok<AdminProduct>(
      await staff.post('/admin/catalogue/products', {
        title,
        categoryId: category.id,
        ...(more.brandId === undefined ? {} : { brandId: more.brandId }),
      }),
    );
    await ok(
      await staff.patch(`/admin/catalogue/products/${created.id}`, {
        ...productBody(created),
        description: 'Made up for an integration test of search and filters.',
        attributes,
      }),
    );
    let product = created;
    for (const [index, variant] of variants.entries()) {
      product = await ok<AdminProduct>(
        await staff.post(`/admin/catalogue/products/${created.id}/variants`, {
          sku: variant.sku,
          name: variant.name ?? `Option ${String(index + 1)}`,
          packQuantity: 1,
          packUnit: 'piece',
          priceMinor: variant.priceMinor,
          saleMode: variant.saleMode ?? 'buy',
          attributes: variant.attributes ?? {},
          sortOrder: (index + 1) * 10,
        }),
      );
    }
    if (more.publish === false) return product;
    await ok(await transition(staff, product.id, 'submit'));
    return ok<AdminProduct>(await transition(staff, product.id, 'publish'));
  }

  async function setVariantStatus(
    product: AdminProduct,
    sku: string,
    status: 'active' | 'inactive' | 'unavailable',
  ): Promise<Response> {
    const current = await ok<AdminProduct>(
      await staff.get(`/admin/catalogue/products/${product.id}`),
    );
    const variant = current.variants.find((entry) => entry.sku === sku);
    if (variant === undefined) throw new Error(`${sku} is not a size of ${product.slug}`);
    return staff.patch(`/admin/catalogue/variants/${variant.id}`, {
      ...variantBody(variant),
      status,
    });
  }

  beforeAll(async () => {
    testApp = await createTestApp();
    await hideTestCategories(testApp);
    await seedCatalogue(testApp);
    ({ browser: staff } = await signedIn(testApp, { roles: ['staff_catalogue'] }));
    ({ browser: admin } = await signedIn(testApp, { roles: ['admin'] }));

    brackets = await makeCategory(`${word} brackets`, [
      {
        code: 'material',
        label: 'Material',
        dataType: 'option',
        required: true,
        filterable: true,
        allowedValues: ['Steel', 'Brass'],
        sortOrder: 10,
      },
      {
        code: 'size_mm',
        label: 'Size',
        dataType: 'number',
        unit: 'mm',
        filterable: true,
        sortOrder: 20,
      },
      // Asked for, shown on the product page, and not something to filter by.
      { code: 'note', label: 'Note', dataType: 'text', sortOrder: 30 },
    ]);
    valves = await makeCategory(`${word} valves`, [
      {
        code: 'connection',
        label: 'Connection',
        dataType: 'option',
        filterable: true,
        allowedValues: ['Threaded', 'Push fit'],
        sortOrder: 10,
      },
      {
        code: 'lockable',
        label: 'Lockable',
        dataType: 'boolean',
        filterable: true,
        sortOrder: 20,
      },
    ]);
    brand = await ok<AdminBrand>(await staff.post('/admin/brands', { name: `Test brand ${code}` }));

    angle = await makeProduct(
      brackets,
      `${word} angle bracket`,
      { material: 'Steel' },
      [
        { sku: `T${code}-A100`, priceMinor: 18_000, attributes: { size_mm: 100 } },
        { sku: `T${code}-A150`, priceMinor: 20_000, attributes: { size_mm: 150 } },
        { sku: `T${code}-A200`, priceMinor: 24_000, attributes: { size_mm: 200 } },
        { sku: `T${code}-A250`, priceMinor: 28_000, attributes: { size_mm: 250 } },
      ],
      { brandId: brand.id },
    );
    await ok(await setVariantStatus(angle, `T${code}-A200`, 'unavailable'));
    await ok(await setVariantStatus(angle, `T${code}-A250`, 'inactive'));

    brace = await makeProduct(
      brackets,
      `${word} corner brace`,
      { material: 'Brass', note: 'Heavy duty' },
      [{ sku: `T${code}-B100`, priceMinor: 9_000, attributes: { size_mm: 100 } }],
    );
    plates = await makeProduct(
      brackets,
      `${word} mending plates`,
      { material: 'Steel' },
      [
        {
          sku: `T${code}-C150`,
          priceMinor: 0,
          saleMode: 'quote_only',
          attributes: { size_mm: 150 },
        },
      ],
      { brandId: brand.id },
    );
    draft = await makeProduct(
      brackets,
      `${word} ${draftWord} unfinished`,
      { material: 'Brass' },
      // "Q", because a search word may be the beginning of a longer one, and the random
      // tags in the names made here are hexadecimal: "D75" once began a category's tag.
      [{ sku: `T${code}-Q75`, priceMinor: 5_000, attributes: { size_mm: 75 } }],
      { publish: false },
    );
    ballValve = await makeProduct(
      valves,
      `${word} ball valve`,
      { connection: 'Threaded', lockable: true },
      [{ sku: `T${code}-V1`, priceMinor: 32_000 }],
    );
    await makeProduct(valves, `${word} gate valve`, { connection: 'Push fit', lockable: false }, [
      { sku: `T${code}-V2`, priceMinor: 45_000 },
    ]);
  });

  afterAll(async () => {
    await testApp.prisma.searchSynonym.deleteMany({ where: { key: { startsWith: word } } });
    await hideTestCategories(testApp);
    await testApp.close();
  });

  describe('filters', () => {
    it('are the specifications each category filters by, so two categories differ', async () => {
      const first = await get(`/categories/${brackets.slug}/filters`, listingFiltersSchema);
      // One brand only, so nothing to choose between: no brand facet. "Note" is not a filter.
      expect(facetCodes(first)).toEqual(['material', 'size_mm']);
      expect(first.facets[1]).toMatchObject({ kind: 'attribute', label: 'Size', unit: 'mm' });
      expect(first.total).toBe(3);

      const second = await get(`/categories/${valves.slug}/filters`, listingFiltersSchema);
      expect(facetCodes(second)).toEqual(['connection', 'lockable']);
      expect(counts(second, 'connection')).toEqual({ Threaded: 1, 'Push fit': 1 });
      expect(counts(second, 'lockable')).toEqual({ Yes: 1, No: 1 });
      expect(second.total).toBe(2);
    });

    it('count only what is on sale: no draft, no hidden size, no unavailable size', async () => {
      const filters = await get(`/categories/${brackets.slug}/filters`, listingFiltersSchema);
      expect(counts(filters, 'material')).toEqual({ Steel: 2, Brass: 1 });
      // 75 mm is the draft's, 200 mm is shown as unavailable, 250 mm is hidden.
      expect(counts(filters, 'size_mm')).toEqual({ '100': 2, '150': 2 });
      expect(filters.priceRange).toEqual({
        min: { amountMinor: 9_000, currency: 'INR' },
        max: { amountMinor: 18_000, currency: 'INR' },
      });
    });

    it('count each value with the other filters applied', async () => {
      const filters = await get(
        `/categories/${brackets.slug}/filters?attr=${encodeURIComponent('material:Steel')}`,
        listingFiltersSchema,
      );
      // Its own facet still offers brass, with what choosing it as well would add.
      expect(counts(filters, 'material')).toEqual({ Steel: 2, Brass: 1 });
      // The sizes are counted within steel only.
      expect(counts(filters, 'size_mm')).toEqual({ '100': 1, '150': 2 });
      expect(filters.total).toBe(2);
      expect(filters.facets[0]?.values.find((value) => value.value === 'Steel')?.selected).toBe(
        true,
      );

      // With brass chosen, one size is left: a facet with nothing to choose between is gone.
      const brass = await get(
        `/categories/${brackets.slug}/filters?attr=${encodeURIComponent('material:Brass')}`,
        listingFiltersSchema,
      );
      expect(facetCodes(brass)).toEqual(['material']);
      expect(brass.total).toBe(1);
    });

    it('narrow the list: values of one widen, different ones combine', async () => {
      const list = (query: string) =>
        get(`/products?category=${brackets.slug}&${query}`, productPageSchema);

      const size = await list('attr=size_mm:100');
      expect(titles(size.items)).toEqual([angle.title, brace.title]);

      const both = await list('attr=size_mm:100&attr=material:Steel');
      expect(titles(both.items)).toEqual([angle.title]);

      const either = await list('attr=material:Steel&attr=material:Brass&sort=name');
      expect(either.total).toBe(3);

      const branded = await list(`brand=${brand.slug}`);
      expect(titles(branded.items)).toEqual([angle.title, plates.title]);

      const none = await list('attr=size_mm:100&attr=material:Steel&priceMax=100');
      expect(none).toMatchObject({ items: [], total: 0 });
    });

    it('ignore a filter the category does not have', async () => {
      const list = await get(
        `/products?category=${brackets.slug}&attr=connection:Threaded`,
        productPageSchema,
      );
      expect(list.total).toBe(3);
    });

    it('filter by price, which an item sold by quotation is always outside', async () => {
      const from = await get(
        `/products?category=${brackets.slug}&priceMin=10000`,
        productPageSchema,
      );
      expect(titles(from.items)).toEqual([angle.title]);
      const upTo = await get(
        `/products?category=${brackets.slug}&priceMin=0&priceMax=10000`,
        productPageSchema,
      );
      expect(titles(upTo.items)).toEqual([brace.title]);
    });

    it('answer 404 for a category the public cannot see', async () => {
      await expectProblem(await call('/categories/no-such-category/filters'), 404, 'NOT_FOUND');
      const hidden = await ok<AdminCategory>(
        await admin.post('/admin/categories', {
          name: `Test hidden ${tag()}`,
          navLabel: 'Test hidden',
          description: 'A category made by an integration test.',
          includes: ['Test items'],
          segments: ['business'],
          slug: `test-${tag().toLowerCase()}`,
          reason: 'Integration test category',
        }),
      );
      await expectProblem(await call(`/categories/${hidden.slug}/filters`), 404, 'NOT_FOUND');
    });

    it.each([
      ['an order the store does not have', 'sort=popular'],
      ['a filter that is not code and value', 'attr=material'],
      ['a brand that is not an address', 'brand=Bad%20Brand'],
      ['a price below zero', 'priceMin=-5'],
      ['a price that is not a number', 'priceMax=cheap'],
    ])('refuse %s', async (_name, query) => {
      await expectProblem(await call(`/products?${query}`), 422, 'VALIDATION_FAILED');
      await expectProblem(await call(`/search?q=${word}&${query}`), 422, 'VALIDATION_FAILED');
    });
  });

  describe('sorting and pages', () => {
    const sorted = async (sort: string): Promise<string[]> =>
      titles(
        (await get(`/products?category=${brackets.slug}&sort=${sort}`, productPageSchema)).items,
      );

    it('orders by name, by price either way with unpriced items last, and newest first', async () => {
      expect(await sorted('name')).toEqual([angle.title, brace.title, plates.title]);
      expect(await sorted('price_asc')).toEqual([brace.title, angle.title, plates.title]);
      expect(await sorted('price_desc')).toEqual([angle.title, brace.title, plates.title]);
      expect(await sorted('newest')).toEqual([plates.title, brace.title, angle.title]);
    });

    it('keeps the order in which products were added when none is asked for', async () => {
      const list = await get(`/products?category=${brackets.slug}`, productPageSchema);
      expect(titles(list.items)).toEqual([angle.title, brace.title, plates.title]);
    });

    it('cuts pages from the sorted, filtered list', async () => {
      const page = (number: number) =>
        get(
          `/products?category=${brackets.slug}&sort=price_asc&pageSize=2&page=${String(number)}`,
          productPageSchema,
        );
      const first = await page(1);
      const second = await page(2);
      expect(first).toMatchObject({ page: 1, pageSize: 2, total: 3 });
      expect(titles(first.items)).toEqual([brace.title, angle.title]);
      expect(titles(second.items)).toEqual([plates.title]);
      expect((await page(3)).items).toEqual([]);
    });
  });

  describe('search', () => {
    const search = (query: string) => get(`/search?${query}`, searchResponseSchema);

    it('finds published products only, with the categories they are in to narrow by', async () => {
      const found = await search(`q=${word}`);
      expect(found.products.total).toBe(5);
      expect(titles(found.products.items)).not.toContain(draft.title);
      expect(found.correctedQuery).toBeNull();
      expect(counts(found.filters, 'category')).toEqual({
        [brackets.slug]: 3,
        [valves.slug]: 2,
      });
      // Specifications differ between categories, so none is offered until one is chosen.
      expect(found.filters.facets.filter((facet) => facet.kind === 'attribute')).toEqual([]);
      // Both categories have the word in their names.
      expect(found.categories.map((category) => category.slug).sort()).toEqual(
        [brackets.slug, valves.slug].sort(),
      );
    });

    it('offers the filters of a category once it is chosen, and applies them', async () => {
      const inBrackets = await search(`q=${word}&category=${brackets.slug}`);
      expect(inBrackets.products.total).toBe(3);
      expect(facetCodes(inBrackets.filters)).toEqual(['category', 'material', 'size_mm']);

      const brass = await search(`q=${word}&category=${brackets.slug}&attr=material:Brass`);
      expect(titles(brass.products.items)).toEqual([brace.title]);
      // The other category is still offered, with what choosing it would show.
      expect(counts(brass.filters, 'category')).toEqual({ [brackets.slug]: 3, [valves.slug]: 2 });

      const inValves = await search(`q=${word}&category=${valves.slug}`);
      expect(facetCodes(inValves.filters)).toEqual(['category', 'connection', 'lockable']);
    });

    it('sorts and pages its results', async () => {
      const dearest = await search(`q=${word}&sort=price_desc&pageSize=2`);
      expect(dearest.products.items.map((item) => item.price.amountMinor)).toEqual([
        45_000, 32_000,
      ]);
      const next = await search(`q=${word}&sort=price_desc&pageSize=2&page=2`);
      expect(titles(next.products.items)).toEqual([angle.title, brace.title]);
      const last = await search(`q=${word}&sort=price_desc&pageSize=2&page=3`);
      expect(titles(last.products.items)).toEqual([plates.title]);
    });

    it('needs every word, in any order', async () => {
      expect(titles((await search(`q=valve+${word}+ball`)).products.items)).toEqual([
        ballValve.title,
      ]);
      expect((await search(`q=${word}+hinge`)).products.total).toBe(0);
    });

    it('puts an exact product code first, typed with hyphens, spaces or in small letters', async () => {
      for (const typed of [`T${code}-A150`, `t${code.toLowerCase()} a150`, `T${code}_A150`]) {
        const found = await search(`q=${encodeURIComponent(typed)}`);
        expect(titles(found.products.items), typed).toEqual([angle.title]);
      }
      // The beginning of a code finds every product whose code starts that way.
      const prefix = await search(`q=T${code}`);
      expect(prefix.products.total).toBe(5);
    });

    it('finds a product by a specification value and by its brand', async () => {
      expect(titles((await search(`q=${word}+brass`)).products.items)).toEqual([brace.title]);
      expect(titles((await search(`q=${word}+150`)).products.items)).toEqual([
        angle.title,
        plates.title,
      ]);
      // A number is the whole number: 15 is not 150.
      expect((await search(`q=${word}+15`)).products.total).toBe(0);
      expect(
        titles((await search(`q=${word}+${code.toLowerCase()}+brand`)).products.items),
      ).toEqual([angle.title, plates.title]);
    });

    it('finds a size that is shown as unavailable, and never one that is hidden', async () => {
      expect(titles((await search(`q=T${code}-A200`)).products.items)).toEqual([angle.title]);
      expect((await search(`q=T${code}-A250`)).products.total).toBe(0);
      expect((await search(`q=${word}+250`)).products.total).toBe(0);
    });

    it('never finds a draft: not by name, code, or a word only it has', async () => {
      for (const typed of [draftWord, `T${code}-Q75`, `${word}+unfinished`, `${word}+75`]) {
        const found = await search(`q=${typed}`);
        expect(found.products.total, typed).toBe(0);
        expect(found.correctedQuery, typed).toBeNull();
      }
    });

    it('finds the singular for a plural, and the plural for a singular', async () => {
      expect(titles((await search(`q=${word}+braces`)).products.items)).toEqual([brace.title]);
      expect(titles((await search(`q=${word}+plate`)).products.items)).toEqual([plates.title]);
      // The category's name is among the words of its products.
      expect((await search(`q=${word}+brackets`)).products.total).toBe(3);
      expect(demoSkus((await search('q=hinges&pageSize=100')).products.items)).toEqual([
        'DEMO-DW-1001',
        'DEMO-CF-2001',
      ]);
    });

    it('finds by the synonyms the store starts with', async () => {
      const skusFor = async (typed: string): Promise<string[]> =>
        demoSkus((await search(`q=${encodeURIComponent(typed)}&pageSize=100`)).products.items);
      expect(await skusFor('caster')).toEqual(['DEMO-OM-8002']);
      expect(await skusFor('ss hinge')).toEqual(['DEMO-DW-1001']);
      expect(await skusFor('door latch')).toEqual(['DEMO-DW-1002']);
      expect(await skusFor('telescopic channels')).toEqual(['DEMO-CF-2003-300']);
      expect(await skusFor('towel rod')).toEqual(['DEMO-BA-6001']);
      // One word of a phrase is not the phrase.
      expect(await skusFor('rod')).toEqual([]);
    });

    it('reads a synonym from the table, and stops when it is switched off', async () => {
      const term = `${word}x`;
      // Unknown as it stands, the word is read as a misspelling of the one it resembles.
      expect(await search(`q=${term}`)).toMatchObject({
        correctedQuery: word,
        products: { total: 5 },
      });
      const row = await testApp.prisma.searchSynonym.create({
        data: { key: term, terms: [term, `${word} corner`] },
      });
      const known = await search(`q=${term}`);
      expect(titles(known.products.items)).toEqual([brace.title]);
      expect(known.correctedQuery).toBeNull();
      // A phrase is words next to each other, in order.
      expect(titles((await search(`q=${term}+brass`)).products.items)).toEqual([brace.title]);

      await testApp.prisma.searchSynonym.update({
        where: { id: row.id },
        data: { isActive: false },
      });
      expect((await search(`q=${term}`)).correctedQuery).toBe(word);
    });

    it('corrects a word that is nearly one of the catalogue, and says so', async () => {
      const typo = `${word.slice(0, -1)}a`;
      const found = await search(`q=${typo}+valve`);
      expect(found.query).toBe(`${typo} valve`);
      expect(found.correctedQuery).toBe(`${word} valve`);
      expect(found.products.total).toBe(2);

      const hinge = await search('q=hinje&pageSize=100');
      expect(hinge.correctedQuery).toBe('hinge');
      expect(demoSkus(hinge.products.items)).toEqual(['DEMO-DW-1001', 'DEMO-CF-2001']);
    });

    it('does not correct towards something else entirely', async () => {
      // One letter from "chair" is not what "chainsaw" is.
      for (const typed of ['chainsaw', 'less', 'xyzzyq', `${word}+qqqqqq`]) {
        const found = await search(`q=${typed}`);
        expect(found.correctedQuery, typed).toBeNull();
        expect(demoSkus(found.products.items), typed).toEqual([]);
        expect(found.products.total, typed).toBe(0);
      }
      // A size or a code is never "nearly right".
      expect((await search('q=DEMO-FF-5009')).correctedQuery).toBeNull();
    });

    it('finds nothing, not everything, for punctuation and for hostile text', async () => {
      for (const typed of ['---', "'; DROP TABLE products; --", '(((', ':* | !', '<->', '\\']) {
        const response = await call(`/search?q=${encodeURIComponent(typed)}`);
        expect(response.status, typed).toBe(200);
        const found = searchResponseSchema.parse(await response.json());
        expect(found.products.total, typed).toBe(0);
        expect(found.filters, typed).toEqual({ facets: [], priceRange: null, total: 0 });
      }
      expect(await testApp.prisma.product.count()).toBeGreaterThan(0);
    });
  });

  describe('suggestions', () => {
    it('are products and categories for the beginning of a word, published ones only', async () => {
      const found = await get(`/search/suggest?q=${word.slice(0, 7)}`, suggestResponseSchema);
      expect(found.products).toHaveLength(5);
      expect(found.products.map((product) => product.title)).not.toContain(draft.title);
      expect(found.products[0]).toEqual({
        slug: angle.slug,
        title: angle.title,
        sku: `T${code}-A100`,
        demo: false,
      });
      expect(found.categories.map((category) => category.slug).sort()).toEqual(
        [brackets.slug, valves.slug].sort(),
      );
    });

    it('label sample products, and are few', async () => {
      const found = await get('/search/suggest?q=de', suggestResponseSchema);
      expect(found.products.length).toBeLessThanOrEqual(6);
      expect(found.categories.length).toBeLessThanOrEqual(3);
      const hinge = await get('/search/suggest?q=butt+hin', suggestResponseSchema);
      expect(hinge.products).toContainEqual({
        slug: 'stainless-steel-butt-hinge-100mm',
        title: 'Stainless steel butt hinge, 100 mm',
        sku: 'DEMO-DW-1001',
        demo: true,
      });
    });

    it('do not correct spelling, and find nothing for a draft', async () => {
      expect((await get('/search/suggest?q=hinje', suggestResponseSchema)).products).toEqual([]);
      expect((await get(`/search/suggest?q=${draftWord}`, suggestResponseSchema)).products).toEqual(
        [],
      );
    });

    it.each(['', 'q=', 'q=a', 'q=%20a%20', `q=${'a'.repeat(101)}`])(
      'need two characters at least, and a hundred at most: %s',
      async (query) => {
        await expectProblem(await call(`/search/suggest?${query}`), 422, 'VALIDATION_FAILED');
      },
    );
  });

  describe('product detail', () => {
    it('lists the sizes on sale with their prices, and an unavailable size without one', async () => {
      const response = await call(`/products/${angle.slug}`);
      const text = await response.text();
      const detail = productDetailSchema.parse(JSON.parse(text));

      expect(detail.variants.map((variant) => variant.sku)).toEqual([
        `T${code}-A100`,
        `T${code}-A150`,
      ]);
      expect(detail.variantCount).toBe(2);
      expect(detail.variants.map((variant) => variant.price.amountMinor)).toEqual([18_000, 20_000]);
      expect(detail.variants[1]?.specifications).toEqual([
        { code: 'size_mm', label: 'Size', value: '150', unit: 'mm' },
      ]);

      const raw = JSON.parse(text) as { unavailableVariants: Record<string, unknown>[] };
      expect(raw.unavailableVariants).toEqual([
        {
          sku: `T${code}-A200`,
          name: 'Option 3',
          pack: { quantity: 1, unit: 'piece' },
          specifications: [{ code: 'size_mm', label: 'Size', value: '200', unit: 'mm' }],
        },
      ]);
      // Its stored price is nowhere in the answer, and the hidden size is not mentioned.
      expect(text).not.toContain('24000');
      expect(text).not.toContain(`T${code}-A250`);
      expect(text).not.toContain('28000');
    });

    it('names every specification its category asks for, valued or not', async () => {
      const detail = await get(`/products/${angle.slug}`, productDetailSchema);
      expect(detail.specificationFields).toEqual([
        { code: 'material', label: 'Material', unit: null },
        { code: 'size_mm', label: 'Size', unit: 'mm' },
        { code: 'note', label: 'Note', unit: null },
      ]);
      // "Note" has no value for this product: it is in the fields and in no list of values.
      expect(detail.specifications.map((line) => line.code)).toEqual(['material']);
      const withNote = await get(`/products/${brace.slug}`, productDetailSchema);
      expect(withNote.specifications.map((line) => line.code)).toEqual(['material', 'note']);
      expect(withNote.unavailableVariants).toEqual([]);
    });

    it('cannot have its last size on sale marked as unavailable while published', async () => {
      const problem = await expectProblem(
        await setVariantStatus(brace, `T${code}-B100`, 'unavailable'),
        409,
        'CONFLICT',
      );
      expect(problem.detail).toContain('would leave it incomplete');
      const detail = await get(`/products/${brace.slug}`, productDetailSchema);
      expect(detail.variants).toHaveLength(1);
    });

    it('takes a size out of sale and back, and the public answer follows', async () => {
      const skus = async () => {
        const detail = await get(`/products/${angle.slug}`, productDetailSchema);
        return {
          onSale: detail.variants.map((variant) => variant.sku),
          unavailable: detail.unavailableVariants.map((variant) => variant.sku),
        };
      };
      await ok(await setVariantStatus(angle, `T${code}-A150`, 'unavailable'));
      expect(await skus()).toEqual({
        onSale: [`T${code}-A100`],
        unavailable: [`T${code}-A150`, `T${code}-A200`],
      });
      // No longer on sale, so no longer something to filter by.
      const filters = await get(`/categories/${brackets.slug}/filters`, listingFiltersSchema);
      expect(counts(filters, 'size_mm')).toEqual({ '100': 2, '150': 1 });

      await ok(await setVariantStatus(angle, `T${code}-A150`, 'active'));
      expect(await skus()).toEqual({
        onSale: [`T${code}-A100`, `T${code}-A150`],
        unavailable: [`T${code}-A200`],
      });
    });
  });

  describe('related products', () => {
    const related = (slug: string) => get(`/products/${slug}/related`, relatedProductsSchema);

    it('are the other published products of the category, most alike first', async () => {
      const found = await related(angle.slug);
      expect(found.rule).toBe('same_category');
      expect(found.category).toEqual({ slug: brackets.slug, name: brackets.name });
      // The plates share steel and 150 mm with the bracket; the brace shares 100 mm only.
      expect(titles(found.items)).toEqual([plates.title, brace.title]);
    });

    it('never include the product itself, a draft or another category', async () => {
      for (const product of [angle, brace, plates]) {
        const found = await related(product.slug);
        expect(titles(found.items)).not.toContain(product.title);
        expect(titles(found.items)).not.toContain(draft.title);
        expect(found.items.every((item) => item.category.slug === brackets.slug)).toBe(true);
      }
      const valve = await related(ballValve.slug);
      expect(titles(valve.items)).toEqual([`${word} gate valve`]);
    });

    it('are at most four', async () => {
      const found = await related('hex-bolt-m8-40mm-zinc');
      expect(found.items.length).toBeLessThanOrEqual(4);
      expect(found.items.length).toBeGreaterThan(0);
      expect(found.items.every((item) => item.category.slug === 'fasteners-fixings')).toBe(true);
    });

    it('answer 404 for a product the public cannot see', async () => {
      await expectProblem(await call('/products/no-such-product/related'), 404, 'NOT_FOUND');
      await expectProblem(await call(`/products/${draft.slug}/related`), 404, 'NOT_FOUND');
      await expectProblem(await call('/products/Not%20A%20Slug/related'), 422, 'VALIDATION_FAILED');
    });
  });

  describe('the search rows', () => {
    const totalFor = async (typed: string): Promise<number> =>
      (await get(`/search?q=${typed}`, searchResponseSchema)).products.total;

    it('exist for every product, and only while it exists', async () => {
      const products = await testApp.prisma.product.count();
      expect(await testApp.prisma.productSearch.count()).toBe(products);

      const doomed = await makeProduct(
        brackets,
        `${word} doomed draft`,
        { material: 'Steel' },
        [{ sku: `T${code}-X1`, priceMinor: 1_000 }],
        { publish: false },
      );
      const row = await testApp.prisma.productSearch.findUnique({
        where: { productId: doomed.id },
      });
      expect(row?.codes).toEqual([`T${code}-X1`]);
      expect((await staff.delete(`/admin/catalogue/products/${doomed.id}`)).status).toBeLessThan(
        300,
      );
      expect(
        await testApp.prisma.productSearch.findUnique({ where: { productId: doomed.id } }),
      ).toBeNull();
    });

    it('follow a change of title', async () => {
      const renamed = `zr${letters()}`;
      const current = await ok<AdminProduct>(
        await staff.get(`/admin/catalogue/products/${plates.id}`),
      );
      await ok(
        await staff.patch(`/admin/catalogue/products/${plates.id}`, {
          ...productBody(current),
          title: `${word} ${renamed} plates`,
        }),
      );
      try {
        expect(await totalFor(renamed)).toBe(1);
        expect(await totalFor(`${word}+mending`)).toBe(0);
      } finally {
        await ok(
          await staff.patch(`/admin/catalogue/products/${plates.id}`, {
            ...productBody(current),
            title: plates.title,
          }),
        );
      }
      expect(await totalFor(`${word}+mending`)).toBe(1);
    });

    it('follow a change of the brand name and of the category name', async () => {
      const brandWord = `zb${letters()}`;
      await ok(
        await staff.patch(`/admin/brands/${brand.id}`, {
          name: `Test ${brandWord} brand`,
          status: 'active',
        }),
      );
      expect(await totalFor(brandWord)).toBe(2);

      const categoryWord = `zc${letters()}`;
      await testApp.prisma.category.update({
        where: { id: valves.id },
        data: { name: `${valves.name} ${categoryWord}` },
      });
      expect(await totalFor(categoryWord)).toBe(2);
    });
  });

  describe('what the public may see', () => {
    it('is decided again for every search result, whatever the search rows hold', async () => {
      // The search rows of a product stay when its category is hidden. The answers must not.
      await ok(await setAvailability(admin, valves.id, 'hidden'));
      try {
        expect(
          await testApp.prisma.productSearch.findUnique({ where: { productId: ballValve.id } }),
        ).not.toBeNull();

        const found = await get(`/search?q=${word}`, searchResponseSchema);
        expect(found.products.total).toBe(3);
        expect(counts(found.filters, 'category')).toEqual({});
        expect(found.categories.map((category) => category.slug)).toEqual([brackets.slug]);
        expect((await get(`/search?q=T${code}-V1`, searchResponseSchema)).products.total).toBe(0);

        const suggested = await get(`/search/suggest?q=${word}+valve`, suggestResponseSchema);
        expect(suggested).toMatchObject({ products: [], categories: [] });

        await expectProblem(await call(`/categories/${valves.slug}/filters`), 404, 'NOT_FOUND');
        await expectProblem(await call(`/products/${ballValve.slug}/related`), 404, 'NOT_FOUND');
        const list = await get(`/products?category=${valves.slug}&sort=name`, productPageSchema);
        expect(list).toMatchObject({ items: [], total: 0 });
      } finally {
        await ok(await setAvailability(admin, valves.id, 'active'));
      }
      expect((await get(`/search?q=${word}`, searchResponseSchema)).products.total).toBe(5);
    });

    it('never includes a price for businesses, in any of the new answers', async () => {
      // DEMO-FF-5004-M8 has a business price of 11000 paise and a public tier of 12000.
      for (const path of [
        '/products/hex-nut-zinc-plated',
        '/products/hex-nut-zinc-plated/related',
        '/search?q=DEMO-FF-5004-M8',
        '/search/suggest?q=hex+nut',
        '/products?category=fasteners-fixings&sort=price_asc&pageSize=100',
        '/categories/fasteners-fixings/filters',
      ]) {
        const text = await (await call(path)).text();
        expect(text, path).not.toContain('11000');
        expect(text, path).not.toContain('business');
      }
    });
  });

  describe('delivery check', () => {
    const check = (pincode: string) =>
      get(`/delivery/check?pincode=${pincode}`, deliveryCheckResponseSchema);

    it('says yes for a PIN code on the list, with the place and the demo marker', async () => {
      const [pincode] = DEMO_PINCODES.pincodes;
      const answer = await check(pincode);
      expect(answer).toMatchObject({
        pincode,
        serviceable: true,
        area: { city: 'Bengaluru', state: 'Karnataka' },
        demo: true,
      });
      // The sample methods are named with their own demo marker, and no size was asked about.
      expect(answer.methods.map((method) => [method.code, method.demo, method.fits])).toEqual(
        DEMO_DELIVERY_METHODS.map((method) => [method.code, true, null]),
      );
    });

    it('says which sample method a sample size fits, from its packed weight and length', async () => {
      const [pincode] = DEMO_PINCODES.pincodes;
      const fits = async (sku: string) =>
        (
          await get(`/delivery/check?pincode=${pincode}&sku=${sku}`, deliveryCheckResponseSchema)
        ).methods.map((method) => method.fits);

      // A rack too long for the parcel carrier, and a size nobody weighed.
      expect(await fits('DEMO-SS-7002')).toEqual(['too_long', 'yes']);
      expect(await fits('DEMO-OM-8005')).toEqual(['unknown', 'yes']);
      expect(await fits('DEMO-FF-5001')).toEqual(['yes', 'yes']);
    });

    it('says no for a PIN code that is not on the list, and for one that is switched off', async () => {
      expect(await check('110001')).toEqual({
        pincode: '110001',
        serviceable: false,
        area: null,
        demo: false,
        methods: [],
      });
      expect(await check(DEMO_PAUSED_PINCODE)).toMatchObject({ serviceable: false, area: null });
    });

    it('follows the list: a PIN code switched off stops being served', async () => {
      const pincode = '560076';
      await testApp.prisma.serviceablePincode.update({
        where: { pincode },
        data: { isActive: false },
      });
      try {
        expect((await check(pincode)).serviceable).toBe(false);
      } finally {
        await testApp.prisma.serviceablePincode.update({
          where: { pincode },
          data: { isActive: true },
        });
      }
      expect((await check(pincode)).serviceable).toBe(true);
    });

    it('promises no delivery time', async () => {
      const answer = (await (await call('/delivery/check?pincode=560001')).json()) as {
        methods: object[];
      };
      expect(Object.keys(answer).sort()).toEqual([
        'area',
        'demo',
        'methods',
        'pincode',
        'serviceable',
      ]);
      for (const method of answer.methods) {
        expect(Object.keys(method).sort()).toEqual(['charges', 'code', 'demo', 'fits', 'name']);
      }
    });

    it.each([
      '',
      'pincode=',
      'pincode=56001',
      'pincode=5600011',
      'pincode=060001',
      'pincode=56000A',
    ])('refuses what is not a PIN code: %s', async (query) => {
      await expectProblem(await call(`/delivery/check?${query}`), 422, 'VALIDATION_FAILED');
    });

    it('is refused by the database for anything but six digits', async () => {
      await expect(
        testApp.prisma.serviceablePincode.create({
          data: { pincode: '05600', city: 'Nowhere', state: 'Nowhere' },
        }),
      ).rejects.toThrow();
    });
  });

  describe('API reference', () => {
    it('documents the new endpoints with their parameters', async () => {
      const document = (await (await call('/docs-json')).json()) as {
        paths: Record<
          string,
          { get?: { tags?: string[]; parameters?: { name: string; in: string }[] } }
        >;
      };
      const parametersOf = (path: string): string[] =>
        (document.paths[path]?.get?.parameters ?? []).map((p) => `${p.in}:${p.name}`).sort();
      const filters = ['query:attr', 'query:brand', 'query:priceMax', 'query:priceMin'];

      expect(document.paths['/api/v1/categories/{slug}/filters']?.get?.tags).toEqual(['Catalogue']);
      expect(parametersOf('/api/v1/categories/{slug}/filters')).toEqual(
        ['path:slug', ...filters].sort(),
      );
      expect(parametersOf('/api/v1/products/{slug}/related')).toEqual(['path:slug']);
      expect(parametersOf('/api/v1/search/suggest')).toEqual(['query:q']);
      expect(parametersOf('/api/v1/search')).toEqual(
        [
          ...filters,
          'query:category',
          'query:page',
          'query:pageSize',
          'query:q',
          'query:sort',
        ].sort(),
      );
      expect(document.paths['/api/v1/delivery/check']?.get?.tags).toEqual(['Delivery']);
      expect(parametersOf('/api/v1/delivery/check')).toEqual([
        'query:pincode',
        'query:quantity',
        'query:sku',
      ]);
    });
  });
});
