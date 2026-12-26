import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  COLLECTION_MAX_PRODUCTS,
  adminCollectionDetailSchema,
  adminCollectionListSchema,
  brandListResponseSchema,
  brandPageSchema,
  collectionListResponseSchema,
  collectionPageSchema,
  compareResponseSchema,
  productDetailSchema,
  type AdminBrand,
  type AdminCategory,
  type AdminCollectionDetail,
  type AdminProduct,
  type BrandPage,
  type CollectionPage,
  type CompareResponse,
} from '@app/contracts';
import { DEMO_COLLECTIONS, demoCollectionsSeeder } from '../src/modules/catalogue/index.js';
import { runSeeders } from '../src/platform/database/index.js';
import {
  hideTestCategories,
  makeCategory,
  makeDraft,
  ok,
  productBody,
  seedCatalogue,
  tag,
  transition,
} from './setup/catalogue.js';
import { TestBrowser, expectProblem, signedIn } from './setup/client.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

// More ways into the catalogue (Phase 11): brand pages, collections and the comparison.
//
// What these tests are about: each of them shows only what the public may see, whatever
// staff put into it; a collection is hidden until an administrator shows it; the back office
// keeps to its roles and writes down what was changed; and the comparison says "Not
// specified" where a product gives no value, and nothing about stock.

const NO_ID = '0198c5a0-0000-7000-8000-00000000dead';

interface ProductOptions {
  title?: string;
  brandId?: string;
  demo?: boolean;
  publish?: boolean;
  priceMinor?: number;
  attributes?: Record<string, unknown>;
  /** One size for each entry, with these specifications of its own. */
  sizes?: Record<string, unknown>[];
}

describe('brands, collections and comparison', () => {
  let testApp: TestApp;
  let admin: TestBrowser;
  let adminId: string;
  let staff: TestBrowser;
  let staffId: string;
  let category: AdminCategory;
  const visitor = (): TestBrowser => new TestBrowser(testApp.url);

  /** A product of the test's own: complete, with one size or more, published unless told not to. */
  const makeProduct = async (
    categoryId: string,
    options: ProductOptions = {},
  ): Promise<AdminProduct> => {
    const draft = await makeDraft(admin, categoryId, {
      ...(options.title === undefined ? {} : { title: options.title }),
      ...(options.brandId === undefined ? {} : { brandId: options.brandId }),
      ...(options.demo === true ? { demo: true } : {}),
    });
    await ok(
      await admin.patch(`/admin/catalogue/products/${draft.id}`, {
        ...productBody(draft),
        description: 'Made up for an integration test of brands and collections.',
        attributes: options.attributes ?? { material: 'Steel' },
      }),
    );
    let product = draft;
    for (const [index, attributes] of (options.sizes ?? [{}]).entries()) {
      product = await ok<AdminProduct>(
        await admin.post(`/admin/catalogue/products/${draft.id}/variants`, {
          sku: `${options.demo === true ? 'DEMO-' : ''}T${tag()}-${String(index + 1)}`,
          name: `Size ${String(index + 1)}`,
          packQuantity: 2,
          packUnit: 'piece',
          priceMinor: (options.priceMinor ?? 18_000) + index * 1_000,
          attributes,
          sortOrder: index,
        }),
      );
    }
    if (options.publish === false) return product;
    await ok(await transition(admin, draft.id, 'submit'));
    return ok<AdminProduct>(await transition(admin, draft.id, 'publish'));
  };
  const skuOf = (product: AdminProduct): string => product.variants[0]?.sku ?? '';
  const makeBrand = async (): Promise<AdminBrand> =>
    ok<AdminBrand>(await admin.post('/admin/brands', { name: `Test brand ${tag()}` }));

  const makeCollection = async (
    by: TestBrowser = staff,
    more: Record<string, unknown> = {},
  ): Promise<AdminCollectionDetail> => {
    const response = await by.post('/admin/collections', {
      title: `Test job ${tag()}`,
      summary: 'A collection made by an integration test.',
      sortOrder: 900,
      ...more,
    });
    const text = await response.text();
    expect(response.status, text).toBe(201);
    return adminCollectionDetailSchema.parse(JSON.parse(text));
  };
  const detail = async (response: Response): Promise<AdminCollectionDetail> =>
    adminCollectionDetailSchema.parse(await ok(response));
  const addProduct = async (id: string, product: AdminProduct): Promise<AdminCollectionDetail> =>
    detail(await staff.post(`/admin/collections/${id}/products`, { sku: skuOf(product) }));
  const show = async (id: string): Promise<AdminCollectionDetail> =>
    detail(
      await admin.post(`/admin/collections/${id}/visibility`, {
        status: 'shown',
        reason: 'Integration test',
      }),
    );
  const auditOf = async (targetId: string) =>
    (
      await testApp.prisma.auditEvent.findMany({
        where: { targetId },
        orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
      })
    ).map((entry) => [entry.action, entry.actorId]);

  beforeAll(async () => {
    testApp = await createTestApp();
    const made = await signedIn(testApp, { roles: ['admin'] });
    admin = made.browser;
    adminId = made.user.id;
    const catalogueStaff = await signedIn(testApp, { roles: ['staff_catalogue'] });
    staff = catalogueStaff.browser;
    staffId = catalogueStaff.user.id;
    category = await makeCategory(admin);
  });

  afterAll(async () => {
    // A collection cannot be deleted: what the tests made is hidden.
    await testApp.prisma.collection.updateMany({
      where: { title: { startsWith: 'Test job ' } },
      data: { status: 'hidden' },
    });
    await hideTestCategories(testApp);
    await testApp.close();
  });

  describe('brands', () => {
    it('lists a brand the store uses once the public can see a product of it', async () => {
      const used = await makeBrand();
      const unused = await makeBrand();
      const retired = await makeBrand();
      const one = await makeProduct(category.id, { brandId: used.id });
      await makeProduct(category.id, { brandId: used.id });
      await makeProduct(category.id, { brandId: used.id, publish: false });
      await makeProduct(category.id, { brandId: unused.id, publish: false });
      const old = await makeProduct(category.id, { brandId: retired.id });
      await ok(
        await admin.patch(`/admin/brands/${retired.id}`, {
          name: retired.name,
          status: 'inactive',
        }),
      );

      const list = brandListResponseSchema.parse(await ok(await visitor().get('/brands')));
      const slugs = list.items.map((brand) => brand.slug);
      expect(slugs).toContain(used.slug);
      expect(slugs).not.toContain(unused.slug);
      expect(slugs).not.toContain(retired.slug);
      // The draft does not count.
      expect(list.items.find((brand) => brand.slug === used.slug)).toEqual({
        slug: used.slug,
        name: used.name,
        productCount: 2,
        demo: false,
      });
      const names = list.items.map((brand) => brand.name);
      expect(names).toEqual([...names].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));

      for (const slug of [unused.slug, retired.slug, 'no-such-brand-anywhere']) {
        const problem = await expectProblem(
          await visitor().get(`/brands/${slug}`),
          404,
          'NOT_FOUND',
        );
        expect(problem.detail).toBe('There is no brand at this address.');
      }

      // A product page links its brand only where the brand has a page.
      const withPage = productDetailSchema.parse(
        await ok(await visitor().get(`/products/${one.slug}`)),
      );
      expect(withPage).toMatchObject({
        brand: { slug: used.slug, name: used.name },
        brandPage: true,
      });
      const without = productDetailSchema.parse(
        await ok(await visitor().get(`/products/${old.slug}`)),
      );
      expect(without).toMatchObject({
        brand: { slug: retired.slug, name: retired.name },
        brandPage: false,
      });
      expect(Object.keys(without.brand ?? {}).sort()).toEqual(['name', 'slug']);
    });

    it('shows a brand’s products as a category list is shown: paged, sorted and narrowed', async () => {
      const brand = await makeBrand();
      const other = await makeCategory(admin, { attributes: false });
      await ok(
        await admin.post(`/admin/categories/${other.id}/attributes`, {
          code: 'finish',
          label: 'Finish',
          dataType: 'text',
          filterable: true,
          sortOrder: 10,
        }),
      );
      const id = tag();
      const steel = await makeProduct(category.id, {
        brandId: brand.id,
        title: `Brand test C ${id}`,
        priceMinor: 30_000,
      });
      const satin = await makeProduct(other.id, {
        brandId: brand.id,
        title: `Brand test A ${id}`,
        priceMinor: 10_000,
        attributes: { finish: 'Satin' },
      });
      const polished = await makeProduct(other.id, {
        brandId: brand.id,
        title: `Brand test B ${id}`,
        priceMinor: 20_000,
        attributes: { finish: 'Polished' },
      });
      // Another brand's product in the same category is never in the list.
      await makeProduct(other.id, { attributes: { finish: 'Satin' } });
      const page = async (query = ''): Promise<BrandPage> =>
        brandPageSchema.parse(await ok(await visitor().get(`/brands/${brand.slug}${query}`)));
      const slugsOf = (answer: BrandPage): string[] =>
        answer.products.items.map((item) => item.slug);

      const all = await page();
      expect(all.brand).toEqual({
        slug: brand.slug,
        name: brand.name,
        productCount: 3,
        demo: false,
      });
      // No order asked for: the order in which the products were added.
      expect(slugsOf(all)).toEqual([steel.slug, satin.slug, polished.slug]);
      expect(all.products).toMatchObject({ page: 1, pageSize: 24, total: 3 });
      expect(all.products.items[0]).toMatchObject({
        title: steel.title,
        brand: { slug: brand.slug },
        price: { amountMinor: 30_000, currency: 'INR' },
      });
      expect(all.filters.total).toBe(3);
      expect(all.filters.priceRange).toEqual({
        min: { amountMinor: 10_000, currency: 'INR' },
        max: { amountMinor: 30_000, currency: 'INR' },
      });
      // The categories the brand's products are in; no brand to choose, there is only one.
      expect(all.filters.facets.map((facet) => facet.kind)).toEqual(['category']);
      expect(all.filters.facets[0]?.values.map((value) => [value.value, value.count])).toEqual(
        [
          [category.slug, 1],
          [other.slug, 2],
        ].sort((a, b) => {
          const nameOf = (slug: unknown) => (slug === category.slug ? category.name : other.name);
          // The store orders names with their numbers read as numbers ("9a" before "68a").
          return nameOf(a[0]).localeCompare(nameOf(b[0]), 'en', { numeric: true });
        }),
      );

      expect(slugsOf(await page('?sort=name'))).toEqual([satin.slug, polished.slug, steel.slug]);
      expect(slugsOf(await page('?sort=price_desc'))).toEqual([
        steel.slug,
        polished.slug,
        satin.slug,
      ]);
      const second = await page('?sort=price_asc&pageSize=2&page=2');
      expect(slugsOf(second)).toEqual([steel.slug]);
      expect(second.products).toMatchObject({ page: 2, pageSize: 2, total: 3 });

      // A category chosen: its products, and its own specifications to narrow by.
      const inOther = await page(`?category=${other.slug}`);
      expect(slugsOf(inOther)).toEqual([satin.slug, polished.slug]);
      const finish = inOther.filters.facets.find((facet) => facet.code === 'finish');
      expect(finish?.values.map((value) => [value.value, value.count])).toEqual([
        ['Polished', 1],
        ['Satin', 1],
      ]);
      expect(slugsOf(await page(`?category=${other.slug}&attr=finish:Satin`))).toEqual([
        satin.slug,
      ]);
      expect(slugsOf(await page('?priceMin=15000&priceMax=25000'))).toEqual([polished.slug]);
      // A category with none of the brand's products is an empty list, not an error.
      const elsewhere = await page('?category=no-such-category');
      expect(elsewhere.products).toMatchObject({ items: [], total: 0 });
      await expectProblem(
        await visitor().get(`/brands/${brand.slug}?sort=popular`),
        422,
        'VALIDATION_FAILED',
      );
    });

    it('marks a brand that only sample products carry as sample data', async () => {
      const brand = await makeBrand();
      await makeProduct(category.id, { brandId: brand.id, demo: true });
      const card = async () =>
        brandPageSchema.parse(await ok(await visitor().get(`/brands/${brand.slug}`))).brand;
      expect(await card()).toMatchObject({ productCount: 1, demo: true });
      await makeProduct(category.id, { brandId: brand.id });
      expect(await card()).toMatchObject({ productCount: 2, demo: false });
    });

    it('keeps its slug whatever becomes of its name', async () => {
      const brand = await makeBrand();
      const renamed = await ok<AdminBrand>(
        await admin.patch(`/admin/brands/${brand.id}`, {
          name: `${brand.name} renamed`,
          status: 'active',
          slug: 'another-address',
        }),
      );
      expect(renamed).toMatchObject({ slug: brand.slug, name: `${brand.name} renamed` });
      await expect(
        testApp.prisma.brand.update({
          where: { id: brand.id },
          data: { slug: `moved-${brand.slug}` },
        }),
      ).rejects.toThrow(/never changes|COL01/);
      const row = await testApp.prisma.brand.findUniqueOrThrow({ where: { id: brand.id } });
      expect(row.slug).toBe(brand.slug);
    });
  });

  describe('collections in the back office', () => {
    it('makes a collection hidden, at an address made from its title that never changes', async () => {
      const id = tag();
      const made = await makeCollection(staff, { title: `Test job ${id}`, status: 'shown' });
      expect(made).toMatchObject({
        slug: `test-job-${id.toLowerCase()}`,
        title: `Test job ${id}`,
        status: 'hidden',
        demo: false,
        sortOrder: 900,
        productCount: 0,
        publicCount: 0,
        products: [],
        maxProducts: COLLECTION_MAX_PRODUCTS,
      });
      // The same title again gets an address of its own.
      const twin = await makeCollection(staff, { title: `Test job ${id}` });
      expect(twin.slug).toBe(`test-job-${id.toLowerCase()}-2`);
      const taken = await expectProblem(
        await staff.post('/admin/collections', {
          title: `Test job ${tag()}`,
          summary: 'A collection made by an integration test.',
          sortOrder: 900,
          slug: made.slug,
        }),
        422,
        'VALIDATION_FAILED',
      );
      expect(taken.errors).toEqual([
        {
          path: 'slug',
          code: 'ALREADY_USED',
          message: 'Another collection already has this address.',
        },
      ]);

      const edited = await detail(
        await staff.patch(`/admin/collections/${made.id}`, {
          title: `Test job ${id} again`,
          summary: 'The wording was changed by an integration test.',
          sortOrder: 901,
          slug: 'somewhere-else',
          status: 'shown',
        }),
      );
      expect(edited).toMatchObject({
        slug: made.slug,
        title: `Test job ${id} again`,
        summary: 'The wording was changed by an integration test.',
        sortOrder: 901,
        status: 'hidden',
      });
      await expect(
        testApp.prisma.collection.update({ where: { id: made.id }, data: { slug: 'moved-away' } }),
      ).rejects.toThrow(/never changes|COL01/);

      expect(await auditOf(made.id)).toEqual([
        ['catalogue.collection_created', staffId],
        ['catalogue.collection_updated', staffId],
      ]);
      const list = adminCollectionListSchema.parse(await ok(await staff.get('/admin/collections')));
      expect(list.items.find((entry) => entry.id === made.id)).toMatchObject({
        status: 'hidden',
        productCount: 0,
      });
      await expectProblem(await staff.get(`/admin/collections/${NO_ID}`), 404, 'NOT_FOUND');
    });

    it('takes products by code, keeps the order staff give, and marks what the public cannot see', async () => {
      const first = await makeProduct(category.id);
      const draft = await makeProduct(category.id, { publish: false });
      const second = await makeProduct(category.id, { demo: true });
      const made = await makeCollection();

      await addProduct(made.id, first);
      await addProduct(made.id, draft);
      let current = await addProduct(made.id, second);
      expect(current.products).toEqual([
        {
          productId: first.id,
          slug: first.slug,
          title: first.title,
          sku: skuOf(first),
          demo: false,
          isPublic: true,
        },
        {
          productId: draft.id,
          slug: draft.slug,
          title: draft.title,
          sku: skuOf(draft),
          demo: false,
          isPublic: false,
        },
        {
          productId: second.id,
          slug: second.slug,
          title: second.title,
          sku: skuOf(second),
          demo: true,
          isPublic: true,
        },
      ]);
      expect(current).toMatchObject({ productCount: 3, publicCount: 2 });

      const twice = await expectProblem(
        await staff.post(`/admin/collections/${made.id}/products`, { sku: skuOf(first) }),
        422,
        'VALIDATION_FAILED',
      );
      expect(twice.errors).toEqual([
        { path: 'sku', code: 'ALREADY_IN', message: 'This product is already in the collection.' },
      ]);
      const unknown = await expectProblem(
        await staff.post(`/admin/collections/${made.id}/products`, { sku: 'NO-SUCH-CODE-1' }),
        422,
        'VALIDATION_FAILED',
      );
      expect(unknown.errors).toEqual([
        { path: 'sku', code: 'NOT_FOUND', message: 'There is no product with this code.' },
      ]);

      const order = (productIds: string[]): Promise<Response> =>
        staff.put(`/admin/collections/${made.id}/order`, { productIds });
      current = await detail(await order([second.id, first.id, draft.id]));
      expect(current.products.map((product) => product.productId)).toEqual([
        second.id,
        first.id,
        draft.id,
      ]);
      for (const wrong of [
        [second.id, first.id],
        [second.id, first.id, first.id],
        [second.id, first.id, NO_ID],
      ]) {
        const problem = await expectProblem(await order(wrong), 409, 'CONFLICT');
        expect(problem.detail).toBe(
          'The products of this collection have changed. Reload the page and try again.',
        );
      }

      current = await detail(
        await staff.delete(`/admin/collections/${made.id}/products/${draft.id}`),
      );
      expect(current.products.map((product) => product.productId)).toEqual([second.id, first.id]);
      await expectProblem(
        await staff.delete(`/admin/collections/${made.id}/products/${draft.id}`),
        404,
        'NOT_FOUND',
      );
      // A product added now goes to the end.
      current = await addProduct(made.id, draft);
      expect(current.products.map((product) => product.productId)).toEqual([
        second.id,
        first.id,
        draft.id,
      ]);

      expect((await auditOf(made.id)).map(([action]) => action)).toEqual([
        'catalogue.collection_created',
        'catalogue.collection_product_added',
        'catalogue.collection_product_added',
        'catalogue.collection_product_added',
        'catalogue.collection_reordered',
        'catalogue.collection_product_removed',
        'catalogue.collection_product_added',
      ]);
      // An entry that names a sample product's code says that it is one.
      const entries = await testApp.prisma.auditEvent.findMany({
        where: { targetId: made.id, action: 'catalogue.collection_product_added' },
        orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
      });
      expect(entries[2]?.data).toEqual({
        slug: made.slug,
        product: second.slug,
        sku: skuOf(second),
        demoProduct: true,
      });
      expect(entries[0]?.data).toEqual({ slug: made.slug, product: first.slug, sku: skuOf(first) });
    });

    it('holds a limited number of products', async () => {
      const made = await makeCollection();
      const extra = await makeProduct(category.id, { publish: false });
      const id = tag().toLowerCase();
      await testApp.prisma.product.createMany({
        data: Array.from({ length: COLLECTION_MAX_PRODUCTS }, (_, index) => ({
          categoryId: category.id,
          slug: `test-filler-${id}-${String(index)}`,
          title: `Filler ${id} ${String(index)}`,
        })),
      });
      const fillers = await testApp.prisma.product.findMany({
        where: { slug: { startsWith: `test-filler-${id}-` } },
        select: { id: true },
      });
      await testApp.prisma.collectionItem.createMany({
        data: fillers.map((product, index) => ({
          collectionId: made.id,
          productId: product.id,
          sortOrder: index,
        })),
      });
      const problem = await expectProblem(
        await staff.post(`/admin/collections/${made.id}/products`, { sku: skuOf(extra) }),
        409,
        'CONFLICT',
      );
      expect(problem.detail).toBe(
        'A collection holds at most 60 products. Remove one to add another.',
      );
      await testApp.prisma.product.deleteMany({
        where: { id: { in: fillers.map((product) => product.id) } },
      });
      // Deleting a draft takes it out of the collection.
      expect((await detail(await staff.get(`/admin/collections/${made.id}`))).productCount).toBe(0);
    });

    it('is shown and hidden by an administrator only, with a reason that is kept', async () => {
      const made = await makeCollection();
      const path = `/admin/collections/${made.id}/visibility`;
      await expectProblem(
        await staff.post(path, { status: 'shown', reason: 'Integration test' }),
        403,
        'FORBIDDEN',
      );
      await expectProblem(await admin.post(path, { status: 'shown' }), 422, 'VALIDATION_FAILED');
      await expectProblem(
        await admin.post(path, { status: 'visible', reason: 'Integration test' }),
        422,
        'VALIDATION_FAILED',
      );
      const hiddenAlready = await expectProblem(
        await admin.post(path, { status: 'hidden', reason: 'Integration test' }),
        409,
        'CONFLICT',
      );
      expect(hiddenAlready.detail).toBe('This collection is already hidden.');

      const shown = await detail(
        await admin.post(path, { status: 'shown', reason: 'Checked by the owner' }),
      );
      expect(shown.status).toBe('shown');
      const shownAlready = await expectProblem(
        await admin.post(path, { status: 'shown', reason: 'Integration test' }),
        409,
        'CONFLICT',
      );
      expect(shownAlready.detail).toBe('This collection is already shown.');
      const hidden = await detail(
        await admin.post(path, { status: 'hidden', reason: 'Taken down again' }),
      );
      expect(hidden.status).toBe('hidden');

      const entries = await testApp.prisma.auditEvent.findMany({
        where: { targetId: made.id, action: 'catalogue.collection_visibility_changed' },
        orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
      });
      expect(entries.map((entry) => [entry.actorId, entry.targetType, entry.data])).toEqual([
        [
          adminId,
          'collection',
          { slug: made.slug, from: 'hidden', to: 'shown', reason: 'Checked by the owner' },
        ],
        [
          adminId,
          'collection',
          { slug: made.slug, from: 'shown', to: 'hidden', reason: 'Taken down again' },
        ],
      ]);
    });

    it('is closed to other staff, to customers and to visitors', async () => {
      const made = await makeCollection();
      const product = await makeProduct(category.id);
      const { browser: orders } = await signedIn(testApp, { roles: ['staff_orders'] });
      const { browser: customer } = await signedIn(testApp);
      const body = {
        title: 'Not allowed',
        summary: 'Nobody but catalogue staff makes one.',
        sortOrder: 1,
      };
      const attempts = (browser: TestBrowser): Promise<Response>[] => [
        browser.get('/admin/collections'),
        browser.get(`/admin/collections/${made.id}`),
        browser.post('/admin/collections', body),
        browser.patch(`/admin/collections/${made.id}`, body),
        browser.post(`/admin/collections/${made.id}/products`, { sku: skuOf(product) }),
        browser.delete(`/admin/collections/${made.id}/products/${product.id}`),
        browser.put(`/admin/collections/${made.id}/order`, { productIds: [product.id] }),
        browser.post(`/admin/collections/${made.id}/visibility`, {
          status: 'shown',
          reason: 'No right to',
        }),
      ];
      for (const attempt of [...attempts(orders), ...attempts(customer)]) {
        await expectProblem(await attempt, 403, 'FORBIDDEN');
      }
      for (const attempt of attempts(visitor())) {
        await expectProblem(await attempt, 401, 'UNAUTHENTICATED');
      }
      expect(await auditOf(made.id)).toEqual([['catalogue.collection_created', staffId]]);
      // An administrator may do what catalogue staff may.
      await detail(
        await admin.post(`/admin/collections/${made.id}/products`, { sku: skuOf(product) }),
      );
    });
  });

  describe('collections in the store', () => {
    const pageOf = async (slug: string, query = ''): Promise<CollectionPage> =>
      collectionPageSchema.parse(await ok(await visitor().get(`/collections/${slug}${query}`)));
    const listed = async (): Promise<string[]> =>
      collectionListResponseSchema
        .parse(await ok(await visitor().get('/collections')))
        .items.map((item) => item.slug);

    it('shows nothing of a collection until an administrator shows it, and nothing once it is hidden', async () => {
      const product = await makeProduct(category.id);
      const made = await makeCollection();
      await addProduct(made.id, product);
      const gone = async (): Promise<void> => {
        expect(await listed()).not.toContain(made.slug);
        const problem = await expectProblem(
          await visitor().get(`/collections/${made.slug}`),
          404,
          'NOT_FOUND',
        );
        expect(problem.detail).toBe('There is no collection at this address.');
      };

      await gone();
      await show(made.id);
      expect(await listed()).toContain(made.slug);
      expect((await pageOf(made.slug)).collection).toEqual({
        slug: made.slug,
        title: made.title,
        summary: made.summary,
        productCount: 1,
        demo: false,
      });
      await ok(
        await admin.post(`/admin/collections/${made.id}/visibility`, {
          status: 'hidden',
          reason: 'Integration test',
        }),
      );
      await gone();
      await expectProblem(await visitor().get('/collections/no-such-collection'), 404, 'NOT_FOUND');
    });

    it('shows only the products the public may see, in the order staff gave them', async () => {
      const id = tag();
      const first = await makeProduct(category.id, {
        title: `Collection test B ${id}`,
        priceMinor: 20_000,
      });
      const draft = await makeProduct(category.id, {
        title: `Collection test D ${id}`,
        publish: false,
      });
      const second = await makeProduct(category.id, {
        title: `Collection test A ${id}`,
        priceMinor: 30_000,
      });
      const third = await makeProduct(category.id, {
        title: `Collection test C ${id}`,
        priceMinor: 10_000,
      });
      const made = await makeCollection();
      for (const product of [first, draft, second, third]) await addProduct(made.id, product);
      await detail(
        await staff.put(`/admin/collections/${made.id}/order`, {
          productIds: [third.id, draft.id, first.id, second.id],
        }),
      );
      await show(made.id);
      const slugsOf = (answer: CollectionPage): string[] =>
        answer.products.items.map((item) => item.slug);

      const response = await visitor().get(`/collections/${made.slug}`);
      const text = await response.text();
      const page = collectionPageSchema.parse(JSON.parse(text));
      expect(slugsOf(page)).toEqual([third.slug, first.slug, second.slug]);
      expect(page.products).toMatchObject({ page: 1, pageSize: 24, total: 3 });
      expect(page.collection.productCount).toBe(3);
      expect(page.chosenBy).toBe('store_staff');
      expect(page.products.items[0]).toMatchObject({
        title: third.title,
        sku: skuOf(third),
        price: { amountMinor: 10_000, currency: 'INR' },
      });
      // Nothing of the draft, and no word that claims more than "staff chose these".
      expect(text).not.toContain(draft.slug);
      expect(text).not.toContain(draft.title);
      expect(text).not.toMatch(/recommended|popular|best|rating|review/i);

      expect(slugsOf(await pageOf(made.slug, '?sort=name'))).toEqual([
        second.slug,
        first.slug,
        third.slug,
      ]);
      expect(slugsOf(await pageOf(made.slug, '?sort=price_desc'))).toEqual([
        second.slug,
        first.slug,
        third.slug,
      ]);
      const later = await pageOf(made.slug, '?pageSize=2&page=2');
      expect(slugsOf(later)).toEqual([second.slug]);
      expect(later.products).toMatchObject({ page: 2, pageSize: 2, total: 3 });

      // A product taken out of the store leaves the collection's page at once.
      await ok(await transition(admin, third.id, 'unpublish', 'Integration test'));
      expect(slugsOf(await pageOf(made.slug))).toEqual([first.slug, second.slug]);
      // And comes into it when the draft is published.
      await ok(await transition(admin, draft.id, 'submit'));
      await ok(await transition(admin, draft.id, 'publish'));
      expect(slugsOf(await pageOf(made.slug))).toEqual([draft.slug, first.slug, second.slug]);
    });

    it('does not list a shown collection that has nothing the public may see', async () => {
      const draft = await makeProduct(category.id, { publish: false });
      const made = await makeCollection();
      await addProduct(made.id, draft);
      const shown = await show(made.id);
      expect(shown).toMatchObject({ status: 'shown', productCount: 1, publicCount: 0 });
      expect(await listed()).not.toContain(made.slug);
      await expectProblem(await visitor().get(`/collections/${made.slug}`), 404, 'NOT_FOUND');
    });

    it('marks sample collections, and collections of sample products only, as sample data', async () => {
      const sample = await makeProduct(category.id, { demo: true });
      const real = await makeProduct(category.id);
      const flagged = await makeCollection(staff, { demo: true });
      await addProduct(flagged.id, real);
      await show(flagged.id);
      expect((await pageOf(flagged.slug)).collection.demo).toBe(true);

      const plain = await makeCollection();
      expect(plain.demo).toBe(false);
      await addProduct(plain.id, sample);
      await show(plain.id);
      expect((await pageOf(plain.slug)).collection.demo).toBe(true);
      expect((await pageOf(plain.slug)).products.items[0]?.demo).toBe(true);
      await addProduct(plain.id, real);
      expect((await pageOf(plain.slug)).collection.demo).toBe(false);
    });

    it('seeds the sample collections over the sample catalogue, once, and overwrites nothing', async () => {
      await seedCatalogue(testApp);
      const seed = (): Promise<string[]> =>
        runSeeders([demoCollectionsSeeder], {
          prisma: testApp.prisma,
          config: testApp.config,
          log: () => undefined,
        });
      await seed();
      const slugs = DEMO_COLLECTIONS.map((collection) => collection.slug);
      expect(slugs).toHaveLength(3);
      const rows = await testApp.prisma.collection.findMany({ where: { slug: { in: slugs } } });
      expect(rows).toHaveLength(3);
      expect(rows.every((row) => row.isDemo && row.status === 'shown')).toBe(true);

      const cards = collectionListResponseSchema.parse(
        await ok(await visitor().get('/collections')),
      );
      for (const demo of DEMO_COLLECTIONS) {
        const card = cards.items.find((item) => item.slug === demo.slug);
        expect(card, demo.slug).toMatchObject({ title: demo.title, demo: true });
        const page = await pageOf(demo.slug, '?pageSize=100');
        // Every product is a sample product of the demo catalogue, in the order written down.
        expect(page.products.items.every((item) => item.demo)).toBe(true);
        const shown = page.products.items.map((item) => item.slug);
        expect(shown).toEqual(demo.products.filter((slug) => shown.includes(slug)));
        expect(shown.length).toBeGreaterThan(0);
      }

      // What staff made of a seeded collection stays: a second run changes nothing.
      const [target] = rows;
      if (target === undefined) throw new Error('No sample collection');
      const original = target.summary;
      await testApp.prisma.collection.update({
        where: { id: target.id },
        data: { summary: 'Reworded by a member of staff.' },
      });
      const before = await testApp.prisma.collectionItem.count();
      await seed();
      const after = await testApp.prisma.collection.findUniqueOrThrow({ where: { id: target.id } });
      expect(after.summary).toBe('Reworded by a member of staff.');
      expect(await testApp.prisma.collectionItem.count()).toBe(before);
      expect(await testApp.prisma.collection.count({ where: { slug: { in: slugs } } })).toBe(3);
      await testApp.prisma.collection.update({
        where: { id: target.id },
        data: { summary: original },
      });
    });
  });

  describe('comparison', () => {
    const compare = async (slugs: readonly string[]): Promise<CompareResponse> =>
      compareResponseSchema.parse(
        await ok(await visitor().get(`/compare?${slugs.map((slug) => `slug=${slug}`).join('&')}`)),
      );

    it('sets products of different categories side by side, with "Not specified" where one has no value', async () => {
      // The other category asks for the material too, for a finish, and for a length under
      // another name.
      const other = await makeCategory(admin, { attributes: false });
      for (const attribute of [
        {
          code: 'material',
          label: 'Material',
          dataType: 'option',
          allowedValues: ['Steel', 'Brass'],
          sortOrder: 10,
        },
        { code: 'finish', label: 'Finish', dataType: 'text', sortOrder: 15 },
        {
          code: 'length_mm',
          label: 'Overall length',
          dataType: 'number',
          unit: 'mm',
          sortOrder: 30,
        },
        { code: 'soft_close', label: 'Soft close', dataType: 'boolean', sortOrder: 40 },
      ]) {
        await ok(await admin.post(`/admin/categories/${other.id}/attributes`, attribute));
      }
      const bolt = await makeProduct(category.id, {
        attributes: { material: 'Steel' },
        sizes: [{ length_mm: 40 }, { length_mm: 60 }, { length_mm: 40 }],
      });
      const hinge = await makeProduct(other.id, {
        attributes: { material: 'Brass', length_mm: 100, soft_close: true },
      });

      const response = await visitor().get(`/compare?slug=${bolt.slug}&slug=${hinge.slug}`);
      const text = await response.text();
      const answer = compareResponseSchema.parse(JSON.parse(text));
      expect(answer.products.map((product) => product.slug)).toEqual([bolt.slug, hinge.slug]);
      expect(answer.products[0]).toMatchObject({
        title: bolt.title,
        sku: skuOf(bolt),
        variantCount: 3,
        price: { amountMinor: 18_000, currency: 'INR' },
      });
      expect(answer.dropped).toEqual([]);
      expect(answer.rows).toEqual([
        {
          code: 'material',
          label: 'Material',
          unit: null,
          cells: [
            { values: ['Steel'], text: 'Steel' },
            { values: ['Brass'], text: 'Brass' },
          ],
        },
        {
          code: 'finish',
          label: 'Finish',
          unit: null,
          cells: [
            { values: [], text: 'Not specified' },
            { values: [], text: 'Not specified' },
          ],
        },
        {
          code: 'length_mm',
          label: 'Length',
          unit: 'mm',
          cells: [
            { values: ['40', '60'], text: '40, 60' },
            { values: [], text: 'Not specified' },
          ],
        },
        {
          code: 'length_mm',
          label: 'Overall length',
          unit: 'mm',
          cells: [
            { values: [], text: 'Not specified' },
            { values: ['100'], text: '100' },
          ],
        },
        {
          code: 'soft_close',
          label: 'Soft close',
          unit: null,
          cells: [
            { values: [], text: 'Not specified' },
            { values: ['Yes'], text: 'Yes' },
          ],
        },
      ]);
      // Nothing about stock, and nothing that ranks one above the other.
      expect(text).not.toMatch(
        /availability|in_stock|out_of_stock|onHand|reserved|rating|recommended/i,
      );

      // The other way round: the same rows in the same order, the cells changed over.
      const turned = await compare([hinge.slug, bolt.slug]);
      expect(turned.products.map((product) => product.slug)).toEqual([hinge.slug, bolt.slug]);
      expect(turned.rows.map((row) => [row.code, row.label])).toEqual(
        answer.rows.map((row) => [row.code, row.label]),
      );
      expect(turned.rows.map((row) => row.cells.map((cell) => cell.text))).toEqual(
        answer.rows.map((row) => row.cells.map((cell) => cell.text).reverse()),
      );
    });

    it('leaves out what the public may not see and what is over the limit, and says which', async () => {
      const shown = await Promise.all(Array.from({ length: 5 }, () => makeProduct(category.id)));
      const draft = await makeProduct(category.id, { publish: false });
      const slugs = shown.map((product) => product.slug);
      const asked = [
        slugs[0],
        draft.slug,
        'no-such-product-anywhere',
        slugs[0],
        slugs[1],
        slugs[2],
        slugs[3],
        slugs[4],
      ] as string[];

      const response = await visitor().get(
        `/compare?${asked.map((slug) => `slug=${slug}`).join('&')}`,
      );
      const text = await response.text();
      const answer = compareResponseSchema.parse(JSON.parse(text));
      expect(answer.products.map((product) => product.slug)).toEqual(slugs.slice(0, 4));
      expect(answer.dropped).toEqual([
        { slug: draft.slug, reason: 'not_found' },
        { slug: 'no-such-product-anywhere', reason: 'not_found' },
        { slug: slugs[4], reason: 'over_limit' },
      ]);
      expect(answer.rows.every((row) => row.cells.length === 4)).toBe(true);
      expect(text).not.toContain(draft.title);

      expect(await compare([])).toEqual({ products: [], rows: [], dropped: [] });
      expect(await compare([draft.slug])).toEqual({
        products: [],
        rows: [],
        dropped: [{ slug: draft.slug, reason: 'not_found' }],
      });
      await expectProblem(
        await visitor().get('/compare?slug=Not%20A%20Slug'),
        422,
        'VALIDATION_FAILED',
      );
    });
  });
});
