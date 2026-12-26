import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  categoryListResponseSchema,
  mediaUploadSchema,
  productDetailSchema,
  productPageSchema,
  searchResponseSchema,
  type AdminBrand,
  type AdminCategory,
  type AdminCategoryList,
  type AdminProduct,
  type AdminProductPage,
} from '@app/contracts';
import { MediaService } from '../src/modules/catalogue/media.service.js';
import {
  hideTestCategories,
  makeCategory,
  makeComplete,
  makeDraft,
  makePublished,
  ok,
  picture,
  pngBytes,
  productBody,
  seedCatalogue,
  setAvailability,
  tag,
  transition,
  variantBody,
} from './setup/catalogue.js';
import { TestBrowser, expectProblem, signedIn, type TestUser } from './setup/client.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

// The staff side of the catalogue, and what the public sees of it. These are the tests of
// the Phase 4 gate: nothing unfinished or unsupported is public, publishing works for the
// people allowed to do it, bad data is refused, and addresses and codes stay unique.

describe('catalogue management', () => {
  let testApp: TestApp;
  let staff: TestBrowser;
  let staffUser: TestUser;
  let admin: TestBrowser;
  let adminUser: TestUser;
  /** A category of this file's own, shown in the store. */
  let category: AdminCategory;

  beforeAll(async () => {
    testApp = await createTestApp();
    await hideTestCategories(testApp);
    await seedCatalogue(testApp);
    ({ browser: staff, user: staffUser } = await signedIn(testApp, { roles: ['staff_catalogue'] }));
    ({ browser: admin, user: adminUser } = await signedIn(testApp, { roles: ['admin'] }));
    category = await makeCategory(admin);
  });

  afterAll(async () => {
    await hideTestCategories(testApp);
    await testApp.close();
  });

  const call = (path: string): Promise<Response> => fetch(`${testApp.url}/api/v1${path}`);

  /** Everywhere the public could meet a product: is it there? */
  async function publicSightings(product: AdminProduct, categorySlug = category.slug) {
    const list = productPageSchema.parse(
      await (await call(`/products?category=${categorySlug}&pageSize=100`)).json(),
    );
    const all = productPageSchema.parse(await (await call('/products?pageSize=100&page=1')).json());
    const sku = product.variants[0]?.sku ?? 'NO-CODE';
    const search = searchResponseSchema.parse(await (await call(`/search?q=${sku}`)).json());
    return {
      page: (await call(`/products/${product.slug}`)).status,
      inCategoryList: list.items.some((item) => item.slug === product.slug),
      // Newest last: a product made by this test is on the last page of the full list.
      inFullList:
        all.total <= 100
          ? all.items.some((item) => item.slug === product.slug)
          : productPageSchema
              .parse(
                await (
                  await call(`/products?pageSize=100&page=${Math.ceil(all.total / 100)}`)
                ).json(),
              )
              .items.some((item) => item.slug === product.slug),
      inSearch: search.products.items.some((item) => item.slug === product.slug),
    };
  }
  const NOWHERE = { page: 404, inCategoryList: false, inFullList: false, inSearch: false };
  const EVERYWHERE = { page: 200, inCategoryList: true, inFullList: true, inSearch: true };

  const auditOf = async (targetId: string) =>
    (
      await testApp.prisma.auditEvent.findMany({
        where: { targetId },
        orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
      })
    ).map((entry) => [entry.action, entry.actorId]);

  describe('what the public sees', () => {
    it('shows a product only while it is published', async () => {
      const draft = await makeComplete(staff, category.id);
      expect(draft).toMatchObject({ state: 'draft', everPublished: false, blockers: [] });
      expect(await publicSightings(draft)).toEqual(NOWHERE);

      const inReview = await ok<AdminProduct>(await transition(staff, draft.id, 'submit'));
      expect(inReview.state).toBe('in_review');
      expect(await publicSightings(draft)).toEqual(NOWHERE);

      const published = await ok<AdminProduct>(await transition(staff, draft.id, 'publish'));
      expect(published).toMatchObject({ state: 'published', everPublished: true });
      expect(published.publishedAt).not.toBeNull();
      expect(await publicSightings(draft)).toEqual(EVERYWHERE);

      const unpublished = await ok<AdminProduct>(
        await transition(staff, draft.id, 'unpublish', 'Supplier stopped making it'),
      );
      expect(unpublished).toMatchObject({ state: 'unpublished', everPublished: true });
      expect(await publicSightings(draft)).toEqual(NOWHERE);

      // And back, without going through review again.
      await ok(await transition(admin, draft.id, 'publish'));
      expect(await publicSightings(draft)).toEqual(EVERYWHERE);
      await ok(await transition(admin, draft.id, 'unpublish', 'End of the test'));

      expect(await auditOf(draft.id)).toEqual([
        ['catalogue.product_created', staffUser.id],
        ['catalogue.product_updated', staffUser.id],
        ['catalogue.variant_created', staffUser.id],
        ['catalogue.product_submitted', staffUser.id],
        ['catalogue.product_published', staffUser.id],
        ['catalogue.product_unpublished', staffUser.id],
        ['catalogue.product_published', adminUser.id],
        ['catalogue.product_unpublished', adminUser.id],
      ]);
    });

    it('sends what staff entered, and only that', async () => {
      const product = await makePublished(staff, category.id);
      const shown = productDetailSchema.parse(
        await (await call(`/products/${product.slug}`)).json(),
      );
      expect(shown).toMatchObject({
        slug: product.slug,
        title: product.title,
        demo: false,
        brand: null,
        category: { slug: category.slug },
        description: 'A plain hinge made up for an integration test.',
        specifications: [{ code: 'material', label: 'Material', value: 'Steel', unit: null }],
        variantCount: 1,
        variants: [
          {
            sku: product.variants[0]?.sku,
            name: 'Pack of 2',
            pack: { quantity: 2, unit: 'piece' },
            price: { amountMinor: 18_000, currency: 'INR' },
            priceTiers: [],
          },
        ],
        images: [],
      });
      await ok(await transition(staff, product.id, 'unpublish', 'End of the test'));
    });

    it('hides everything in a category that is hidden or restricted, and shows it again after', async () => {
      const own = await makeCategory(admin);
      const product = await makePublished(staff, own.id);
      const listed = async (): Promise<boolean> =>
        categoryListResponseSchema
          .parse(await (await call('/categories')).json())
          .items.some((item) => item.slug === own.slug);

      expect(await publicSightings(product, own.slug)).toEqual(EVERYWHERE);
      expect(await listed()).toBe(true);

      for (const [status, restricted] of [
        ['hidden', false],
        ['active', true],
      ] as const) {
        await ok(await setAvailability(admin, own.id, status, restricted));
        expect(await publicSightings(product, own.slug), status).toEqual(NOWHERE);
        expect(await listed(), status).toBe(false);
        expect((await call(`/categories/${own.slug}`)).status, status).toBe(404);
        // Staff still see it, with the reason it is not public.
        const seen = await ok<AdminProduct>(
          await staff.get(`/admin/catalogue/products/${product.id}`),
        );
        expect(seen.state).toBe('published');
        expect(seen.blockers.map((blocker) => blocker.code)).toEqual([
          restricted ? 'CATEGORY_RESTRICTED' : 'CATEGORY_HIDDEN',
        ]);
      }

      await ok(await setAvailability(admin, own.id, 'active'));
      expect(await publicSightings(product, own.slug)).toEqual(EVERYWHERE);

      const entries = await auditOf(own.id);
      expect(
        entries.filter(([action]) => action === 'catalogue.category_availability_changed'),
      ).toHaveLength(4);
      await ok(await setAvailability(admin, own.id, 'hidden'));
    });

    it('hides the products of a subcategory when its parent is hidden, and lists them under the parent while shown', async () => {
      const parent = await makeCategory(admin);
      const child = await makeCategory(admin, { parentId: parent.id, attributes: false });
      const product = await makePublished(staff, child.id);

      // The parent's list includes what is filed under its subcategory.
      expect(await publicSightings(product, parent.slug)).toEqual(EVERYWHERE);
      const categories = categoryListResponseSchema.parse(await (await call('/categories')).json());
      expect(categories.items.find((item) => item.slug === child.slug)?.parentSlug).toBe(
        parent.slug,
      );

      await ok(await setAvailability(admin, parent.id, 'hidden'));
      expect(await publicSightings(product, child.slug)).toEqual(NOWHERE);
      expect((await call(`/categories/${child.slug}`)).status).toBe(404);
    });

    it('shows only the variants that are on sale', async () => {
      const product = await makePublished(staff, category.id);
      const second = await ok<AdminProduct>(
        await staff.post(`/admin/catalogue/products/${product.id}/variants`, {
          sku: `T${tag()}-B`,
          name: 'Pack of 10',
          packQuantity: 10,
          packUnit: 'piece',
          priceMinor: 80_000,
        }),
      );
      const [first, added] = second.variants;
      if (first === undefined || added === undefined) throw new Error('two variants expected');
      const skus = async (): Promise<string[]> =>
        productDetailSchema
          .parse(await (await call(`/products/${product.slug}`)).json())
          .variants.map((variant) => variant.sku);
      expect(await skus()).toEqual([first.sku, added.sku]);

      await ok(
        await staff.patch(`/admin/catalogue/variants/${first.id}`, {
          ...variantBody(first),
          status: 'inactive',
        }),
      );
      expect(await skus()).toEqual([added.sku]);
      // The card now shows the variant that is left.
      const search = searchResponseSchema.parse(
        await (await call(`/search?q=${added.sku}`)).json(),
      );
      expect(search.products.items[0]).toMatchObject({ sku: added.sku, variantCount: 1 });
      // A code that is not on sale finds nothing.
      const gone = searchResponseSchema.parse(await (await call(`/search?q=${first.sku}`)).json());
      expect(gone.products.total).toBe(0);

      // Taking the last one off sale would leave a published product with nothing to sell.
      const refused = await staff.patch(`/admin/catalogue/variants/${added.id}`, {
        ...variantBody(added),
        status: 'inactive',
      });
      const problem = await expectProblem(refused, 409, 'CONFLICT');
      expect(problem.detail).toContain('would leave it incomplete');
      expect(await skus()).toEqual([added.sku]);
      await ok(await transition(staff, product.id, 'unpublish', 'End of the test'));
    });

    it('shows quantity prices for everyone and keeps prices for businesses to itself', async () => {
      const product = await makePublished(staff, category.id);
      const [variant] = product.variants;
      if (variant === undefined) throw new Error('a variant expected');
      const tiers = `/admin/catalogue/variants/${variant.id}/price-tiers`;
      await ok(
        await staff.post(tiers, {
          audience: 'all',
          minQuantity: 5,
          maxQuantity: 9,
          priceMinor: 17_000,
        }),
      );
      await ok(await staff.post(tiers, { audience: 'all', minQuantity: 10, priceMinor: 16_000 }));
      const withAll = await ok<AdminProduct>(
        await staff.post(tiers, { audience: 'business', minQuantity: 5, priceMinor: 15_100 }),
      );
      expect(withAll.variants[0]?.priceTiers).toHaveLength(3);

      const text = await (await call(`/products/${product.slug}`)).text();
      expect(productDetailSchema.parse(JSON.parse(text)).variants[0]?.priceTiers).toEqual([
        { minQuantity: 5, maxQuantity: 9, price: { amountMinor: 17_000, currency: 'INR' } },
        { minQuantity: 10, maxQuantity: null, price: { amountMinor: 16_000, currency: 'INR' } },
      ]);
      expect(text).not.toContain('15100');
      await ok(await transition(staff, product.id, 'unpublish', 'End of the test'));
    });
  });

  describe('publishing', () => {
    it('is refused while something is missing, and says what', async () => {
      const draft = await makeDraft(staff, category.id);
      expect(draft.blockers.map((blocker) => blocker.code)).toEqual([
        'DESCRIPTION_MISSING',
        'NO_VARIANT',
      ]);
      // A draft may be sent for review as it is: the reviewer sees what is missing.
      await ok(await transition(staff, draft.id, 'submit'));

      const refused = await transition(staff, draft.id, 'publish');
      const problem = await expectProblem(refused, 409, 'CONFLICT');
      expect(problem.detail).toContain('It needs a description of at least 20 characters.');
      expect(problem.detail).toContain('It needs at least one variant that is on sale.');

      // With a variant but no material, which the category requires.
      const withVariant = await ok<AdminProduct>(
        await staff.post(`/admin/catalogue/products/${draft.id}/variants`, {
          sku: `T${tag()}-A`,
          packQuantity: 1,
          packUnit: 'piece',
          priceMinor: 9_000,
        }),
      );
      const sku = withVariant.variants[0]?.sku ?? '';
      expect(withVariant.blockers).toContainEqual({
        code: 'SPECIFICATION_MISSING',
        message: `${sku} has no value for "Material", which its category requires.`,
      });
      await expectProblem(await transition(staff, draft.id, 'publish'), 409, 'CONFLICT');
      expect(
        (await ok<AdminProduct>(await staff.get(`/admin/catalogue/products/${draft.id}`))).state,
      ).toBe('in_review');

      await ok(
        await staff.patch(`/admin/catalogue/products/${draft.id}`, {
          ...productBody(withVariant),
          description: 'Now it has a description that is long enough.',
          attributes: { material: 'Brass' },
        }),
      );
      const published = await ok<AdminProduct>(await transition(staff, draft.id, 'publish'));
      expect(published).toMatchObject({ state: 'published', blockers: [] });
      await ok(await transition(staff, draft.id, 'unpublish', 'End of the test'));
    });

    it('follows the steps in order and asks for a reason where one is needed', async () => {
      const draft = await makeComplete(staff, category.id);
      const step = (name: Parameters<typeof transition>[2], note?: string) =>
        transition(staff, draft.id, name, note);

      // Not from a draft: it has to be sent for review first.
      await expectProblem(await step('publish'), 409, 'CONFLICT');
      await expectProblem(await step('unpublish', 'Not public yet'), 409, 'CONFLICT');
      await ok(await step('submit'));
      await expectProblem(await step('submit'), 409, 'CONFLICT');

      // Sending back needs a reason.
      const noReason = await expectProblem(await step('send_back'), 422, 'VALIDATION_FAILED');
      expect(noReason.errors?.map((error) => error.path)).toEqual(['note']);
      const back = await ok<AdminProduct>(await step('send_back', 'The description needs sizes'));
      expect(back.state).toBe('draft');

      await ok(await step('submit'));
      await ok(await step('publish'));
      await expectProblem(await step('unpublish'), 422, 'VALIDATION_FAILED');
      await expectProblem(await step('unpublish', 'no'), 422, 'VALIDATION_FAILED');
      await ok(await step('unpublish', 'Recalled by the supplier'));

      const unknown = await staff.post(`/admin/catalogue/products/${draft.id}/transition`, {
        transition: 'approve',
      });
      await expectProblem(unknown, 422, 'VALIDATION_FAILED');

      const entry = await testApp.prisma.auditEvent.findFirstOrThrow({
        where: { targetId: draft.id, action: 'catalogue.product_sent_back' },
      });
      expect(entry.data).toMatchObject({ note: 'The description needs sizes' });
    });

    it('is open to catalogue staff and administrators, and to nobody else', async () => {
      const draft = await makeComplete(staff, category.id);
      await ok(await transition(staff, draft.id, 'submit'));
      const { browser: sales } = await signedIn(testApp, { roles: ['staff_sales'] });
      const { browser: customer } = await signedIn(testApp);
      const visitor = new TestBrowser(testApp.url);

      await expectProblem(await transition(sales, draft.id, 'publish'), 403, 'FORBIDDEN');
      await expectProblem(await transition(customer, draft.id, 'publish'), 403, 'FORBIDDEN');
      await expectProblem(await transition(visitor, draft.id, 'publish'), 401, 'UNAUTHENTICATED');
      await expectProblem(
        await sales.get(`/admin/catalogue/products/${draft.id}`),
        403,
        'FORBIDDEN',
      );
      await expectProblem(
        await customer.patch(`/admin/catalogue/products/${draft.id}`, productBody(draft)),
        403,
        'FORBIDDEN',
      );
      // A request that did not come from the site's own pages is refused too.
      await expectProblem(
        await staff.post(
          `/admin/catalogue/products/${draft.id}/transition`,
          { transition: 'publish' },
          { csrf: 'none' },
        ),
        403,
        'CSRF_FAILED',
      );
      expect(await publicSightings(draft)).toEqual(NOWHERE);

      await ok(await transition(admin, draft.id, 'publish'));
      expect(await publicSightings(draft)).toEqual(EVERYWHERE);
      await ok(await transition(staff, draft.id, 'unpublish', 'End of the test'));
    });

    it('refuses a change that would leave a published product incomplete', async () => {
      const product = await makePublished(staff, category.id);

      const noDescription = await staff.patch(`/admin/catalogue/products/${product.id}`, {
        ...productBody(product),
        description: '',
      });
      expect((await expectProblem(noDescription, 409, 'CONFLICT')).detail).toContain(
        'It needs a description',
      );
      const noMaterial = await staff.patch(`/admin/catalogue/products/${product.id}`, {
        ...productBody(product),
        attributes: {},
      });
      await expectProblem(noMaterial, 409, 'CONFLICT');

      // Nothing changed, and it is still public as it was.
      const after = await ok<AdminProduct>(
        await staff.get(`/admin/catalogue/products/${product.id}`),
      );
      expect(after).toMatchObject({
        description: product.description,
        attributes: { material: 'Steel' },
        state: 'published',
      });
      expect(await publicSightings(product)).toEqual(EVERYWHERE);

      // The same change is fine once it is out of the store.
      await ok(await transition(staff, product.id, 'unpublish', 'To be rewritten'));
      await ok(
        await staff.patch(`/admin/catalogue/products/${product.id}`, {
          ...productBody(product),
          description: '',
        }),
      );
    });

    it('cannot be done with a brand that is no longer in use', async () => {
      const brand = await ok<AdminBrand>(
        await staff.post('/admin/brands', { name: `Test brand ${tag()}` }),
      );
      const draft = await makeComplete(staff, category.id, { brandId: brand.id });
      await ok(
        await staff.patch(`/admin/brands/${brand.id}`, { name: brand.name, status: 'inactive' }),
      );
      await ok(await transition(staff, draft.id, 'submit'));

      const problem = await expectProblem(
        await transition(staff, draft.id, 'publish'),
        409,
        'CONFLICT',
      );
      expect(problem.detail).toContain('Its brand is marked as not in use.');
    });
  });

  describe('addresses and codes', () => {
    it('makes the address from the title and never changes it', async () => {
      const id = tag();
      const draft = await makeDraft(staff, category.id, {
        title: `Brass Tower Bolt × ${id}, 150 mm`,
      });
      expect(draft.slug).toBe(`brass-tower-bolt-${id.toLowerCase()}-150-mm`);

      const renamed = await ok<AdminProduct>(
        await staff.patch(`/admin/catalogue/products/${draft.id}`, {
          ...productBody(draft),
          title: `Something else entirely ${id}`,
          slug: 'a-new-address',
        }),
      );
      expect(renamed).toMatchObject({ slug: draft.slug, title: `Something else entirely ${id}` });
    });

    it('numbers the address of a second product with the same title, and refuses a chosen address that is taken', async () => {
      const title = `Test latch ${tag()}`;
      const first = await makeDraft(staff, category.id, { title });
      const second = await makeDraft(staff, category.id, { title });
      expect(second.slug).toBe(`${first.slug}-2`);

      const taken = await staff.post('/admin/catalogue/products', {
        title: 'Another latch',
        categoryId: category.id,
        slug: first.slug,
      });
      const problem = await expectProblem(taken, 422, 'VALIDATION_FAILED');
      expect(problem.errors).toEqual([
        {
          path: 'slug',
          code: 'ALREADY_USED',
          message: 'There is already a product at this address',
        },
      ]);
    });

    it('refuses a code that another item has, in any product', async () => {
      const first = await makeComplete(staff, category.id);
      const other = await makeDraft(staff, category.id);
      const sku = first.variants[0]?.sku ?? '';
      const variant = { sku, packQuantity: 1, packUnit: 'piece', priceMinor: 5_000 };

      for (const productId of [first.id, other.id]) {
        const problem = await expectProblem(
          await staff.post(`/admin/catalogue/products/${productId}/variants`, variant),
          422,
          'VALIDATION_FAILED',
        );
        expect(problem.errors).toEqual([
          { path: 'sku', code: 'ALREADY_USED', message: 'Another item already has this code' },
        ]);
      }
      // The database has the last word, whatever the application checked.
      const stored = await testApp.prisma.variant.findUniqueOrThrow({
        where: { canonicalSku: sku },
      });
      await expect(
        testApp.prisma.variant.create({
          data: { productId: other.id, canonicalSku: sku, packUnit: 'piece', packQuantity: 1 },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
      expect(stored.productId).toBe(first.id);
    });

    it('lets a code be corrected before the product is public and fixes it afterwards', async () => {
      const draft = await makeComplete(staff, category.id);
      const [variant] = draft.variants;
      if (variant === undefined) throw new Error('a variant expected');
      const corrected = `T${tag()}-C`;
      const changed = await ok<AdminProduct>(
        await staff.patch(`/admin/catalogue/variants/${variant.id}`, {
          ...variantBody(variant),
          sku: corrected,
        }),
      );
      expect(changed.variants[0]?.sku).toBe(corrected);

      await ok(await transition(staff, draft.id, 'submit'));
      await ok(await transition(staff, draft.id, 'publish'));
      await ok(await transition(staff, draft.id, 'unpublish', 'End of the test'));
      const refused = await staff.patch(`/admin/catalogue/variants/${variant.id}`, {
        ...variantBody(variant),
        sku: `T${tag()}-D`,
      });
      const problem = await expectProblem(refused, 422, 'VALIDATION_FAILED');
      expect(problem.errors?.[0]).toMatchObject({ path: 'sku', code: 'FIXED' });
    });

    it('deletes a draft that was never public and keeps a product that was', async () => {
      const draft = await makeComplete(staff, category.id);
      expect(await ok(await staff.delete(`/admin/catalogue/products/${draft.id}`))).toEqual({
        removed: true,
      });
      await expectProblem(
        await staff.get(`/admin/catalogue/products/${draft.id}`),
        404,
        'NOT_FOUND',
      );
      expect(await testApp.prisma.variant.count({ where: { productId: draft.id } })).toBe(0);
      expect((await auditOf(draft.id)).at(-1)).toEqual(['catalogue.product_deleted', staffUser.id]);

      const product = await makePublished(staff, category.id);
      await ok(await transition(staff, product.id, 'unpublish', 'End of the test'));
      const problem = await expectProblem(
        await staff.delete(`/admin/catalogue/products/${product.id}`),
        409,
        'CONFLICT',
      );
      expect(problem.detail).toContain('has been in the store');
    });
  });

  describe('what is refused', () => {
    it('refuses specifications that do not fit the category', async () => {
      const draft = await makeDraft(staff, category.id);
      const response = await staff.patch(`/admin/catalogue/products/${draft.id}`, {
        ...productBody(draft),
        attributes: { material: 'Gold', length_mm: 'long', colour: 'Red' },
      });
      const problem = await expectProblem(response, 422, 'VALIDATION_FAILED');
      expect(problem.errors).toEqual([
        {
          path: 'attributes.material',
          code: 'INVALID',
          message: 'Material must be one of: Steel, Brass',
        },
        {
          path: 'attributes.length_mm',
          code: 'INVALID',
          message: 'Length must be a number, written with digits only',
        },
        {
          path: 'attributes.colour',
          code: 'INVALID',
          message: '"colour" is not a specification of this category',
        },
      ]);

      // And what fits is stored in its proper form, whether typed as text or not.
      const stored = await ok<AdminProduct>(
        await staff.patch(`/admin/catalogue/products/${draft.id}`, {
          ...productBody(draft),
          attributes: { material: 'brass', length_mm: '40.5' },
        }),
      );
      expect(stored.attributes).toEqual({ material: 'Brass', length_mm: 40.5 });
    });

    it.each([
      ['a code with small letters', { sku: 'hinge-100' }, 'sku'],
      ['a code with a space', { sku: 'HNG 100' }, 'sku'],
      ['a code of two characters', { sku: 'H1' }, 'sku'],
      ['an empty pack', { packQuantity: 0 }, 'packQuantity'],
      ['half a piece', { packQuantity: 2.5 }, 'packQuantity'],
      ['an unknown unit', { packUnit: 'box' }, 'packUnit'],
      ['a negative price', { priceMinor: -1 }, 'priceMinor'],
      ['a price in rupees and paise', { priceMinor: 180.5 }, 'priceMinor'],
      ['no price on an item sold at its price', { priceMinor: 0 }, 'priceMinor'],
      ['a smallest order of nothing', { minQuantity: 0 }, 'minQuantity'],
      ['a step of nothing', { quantityStep: 0 }, 'quantityStep'],
      ['an unknown way of selling', { saleMode: 'auction' }, 'saleMode'],
      [
        'a specification the category does not have',
        { attributes: { colour: 'Red' } },
        'attributes.colour',
      ],
    ])('refuses a variant with %s', async (_name, change, path) => {
      const draft = await makeDraft(staff, category.id);
      const response = await staff.post(`/admin/catalogue/products/${draft.id}/variants`, {
        sku: `T${tag()}-A`,
        packQuantity: 1,
        packUnit: 'piece',
        priceMinor: 5_000,
        ...change,
      });
      const problem = await expectProblem(response, 422, 'VALIDATION_FAILED');
      expect(problem.errors?.map((error) => error.path)).toEqual([path]);
      expect(await testApp.prisma.variant.count({ where: { productId: draft.id } })).toBe(0);
    });

    it('accepts an item sold by quotation with no price', async () => {
      const draft = await makeDraft(staff, category.id);
      const product = await ok<AdminProduct>(
        await staff.post(`/admin/catalogue/products/${draft.id}/variants`, {
          sku: `T${tag()}-Q`,
          packQuantity: 1,
          packUnit: 'set',
          priceMinor: 0,
          saleMode: 'quote_only',
        }),
      );
      expect(product.variants[0]).toMatchObject({ saleMode: 'quote_only', priceMinor: 0 });
    });

    it('refuses quantity prices that overlap, start too low or are not lower', async () => {
      const draft = await makeComplete(staff, category.id);
      const [variant] = draft.variants;
      if (variant === undefined) throw new Error('a variant expected');
      const tiers = `/admin/catalogue/variants/${variant.id}/price-tiers`;
      const add = (tier: Record<string, unknown>) =>
        staff.post(tiers, { audience: 'all', ...tier });
      await ok(await add({ minQuantity: 5, maxQuantity: 9, priceMinor: 17_000 }));

      for (const [tier, path, code] of [
        [{ minQuantity: 9, maxQuantity: 12, priceMinor: 16_000 }, 'minQuantity', 'OVERLAP'],
        [{ minQuantity: 2, priceMinor: 16_000 }, 'minQuantity', 'OVERLAP'],
        [{ minQuantity: 10, priceMinor: 18_000 }, 'priceMinor', 'NOT_LOWER'],
        [{ minQuantity: 10, priceMinor: 25_000 }, 'priceMinor', 'NOT_LOWER'],
      ] as const) {
        const problem = await expectProblem(await add(tier), 422, 'VALIDATION_FAILED');
        expect(problem.errors?.[0], JSON.stringify(tier)).toMatchObject({ path, code });
      }
      for (const [tier, path] of [
        [{ minQuantity: 1, priceMinor: 16_000 }, 'minQuantity'],
        [{ minQuantity: 10, maxQuantity: 9, priceMinor: 16_000 }, 'maxQuantity'],
        [{ minQuantity: 10, priceMinor: 0 }, 'priceMinor'],
        [{ minQuantity: 10, priceMinor: 16_000, audience: 'friends' }, 'audience'],
      ] as const) {
        const problem = await expectProblem(await add(tier), 422, 'VALIDATION_FAILED');
        expect(
          problem.errors?.map((error) => error.path),
          JSON.stringify(tier),
        ).toEqual([path]);
      }
      // The same quantities for businesses are a band of their own, not an overlap.
      await ok(await add({ audience: 'business', minQuantity: 5, priceMinor: 15_000 }));

      // The price cannot be lowered to or below a quantity price.
      const lowered = await staff.patch(`/admin/catalogue/variants/${variant.id}`, {
        ...variantBody(variant),
        priceMinor: 17_000,
      });
      expect((await expectProblem(lowered, 422, 'VALIDATION_FAILED')).errors?.[0]).toMatchObject({
        path: 'priceMinor',
        code: 'BELOW_TIER',
      });

      const stored = await ok<AdminProduct>(
        await staff.get(`/admin/catalogue/products/${draft.id}`),
      );
      const [first] = stored.variants[0]?.priceTiers ?? [];
      expect(stored.variants[0]?.priceTiers).toHaveLength(2);
      const removed = await ok<AdminProduct>(
        await staff.delete(`/admin/catalogue/price-tiers/${first?.id ?? ''}`),
      );
      expect(removed.variants[0]?.priceTiers).toHaveLength(1);
    });

    it.each([
      ['a title of two characters', { title: 'ab' }, 'title'],
      ['a title with no letter or digit', { title: '— × —' }, 'title'],
      ['no category', { categoryId: undefined }, 'categoryId'],
      [
        'a category that does not exist',
        { categoryId: '0193e7a0-0000-7000-8000-00000000dead' },
        'categoryId',
      ],
      [
        'a brand that does not exist',
        { brandId: '0193e7a0-0000-7000-8000-00000000dead' },
        'brandId',
      ],
      ['an address that is not an address', { slug: 'Not A Slug' }, 'slug'],
      ['a description that is too long', { description: 'x'.repeat(2001) }, 'description'],
    ])('refuses a product with %s', async (_name, change, path) => {
      const response = await staff.post('/admin/catalogue/products', {
        title: `Test hinge ${tag()}`,
        categoryId: category.id,
        ...change,
      });
      const problem = await expectProblem(response, 422, 'VALIDATION_FAILED');
      expect(problem.errors?.map((error) => error.path)).toEqual([path]);
    });

    it('answers 404 for a product, variant or picture that does not exist', async () => {
      const none = '0193e7a0-0000-7000-8000-00000000dead';
      await expectProblem(await staff.get(`/admin/catalogue/products/${none}`), 404, 'NOT_FOUND');
      await expectProblem(await transition(staff, none, 'submit'), 404, 'NOT_FOUND');
      await expectProblem(
        await staff.post(`/admin/catalogue/variants/${none}/price-tiers`, {
          audience: 'all',
          minQuantity: 5,
          priceMinor: 100,
        }),
        404,
        'NOT_FOUND',
      );
      await expectProblem(
        await staff.post(`/admin/catalogue/media/${none}/approve`),
        404,
        'NOT_FOUND',
      );
      await expectProblem(
        await staff.get('/admin/catalogue/products/not-an-id'),
        422,
        'VALIDATION_FAILED',
      );
    });
  });

  describe('the staff list', () => {
    it('finds products by state, title and code, newest change first', async () => {
      const id = tag();
      const draft = await makeComplete(staff, category.id, { title: `Listed latch ${id}` });
      const published = await makePublished(staff, category.id, {
        title: `Listed latch ${id} two`,
      });
      const list = async (query: string): Promise<AdminProductPage> =>
        ok<AdminProductPage>(await staff.get(`/admin/catalogue/products?${query}`));

      const byTitle = await list(`q=listed%20latch%20${id}`);
      expect(byTitle.items.map((item) => item.id)).toEqual([published.id, draft.id]);
      expect(byTitle.items[1]).toMatchObject({
        state: 'draft',
        variantCount: 1,
        firstSku: draft.variants[0]?.sku,
        category: { id: category.id },
      });
      expect(
        (await list(`q=listed%20latch%20${id}&state=draft`)).items.map((item) => item.id),
      ).toEqual([draft.id]);
      expect(
        (await list(`q=${draft.variants[0]?.sku ?? ''}`)).items.map((item) => item.id),
      ).toEqual([draft.id]);
      const inCategory = await list(`categoryId=${category.id}&pageSize=1`);
      expect(inCategory).toMatchObject({ page: 1, pageSize: 1 });
      expect(inCategory.items).toHaveLength(1);
      expect(inCategory.total).toBeGreaterThanOrEqual(2);

      await expectProblem(
        await staff.get('/admin/catalogue/products?state=live'),
        422,
        'VALIDATION_FAILED',
      );
      await ok(await transition(staff, published.id, 'unpublish', 'End of the test'));
    });
  });

  describe('pictures', () => {
    const upload = (productId: string, body: Record<string, unknown>): Promise<Response> =>
      staff.post(`/admin/catalogue/products/${productId}/media`, body);

    it('are shown to the public only once approved, and only while the product is public', async () => {
      const product = await makeComplete(staff, category.id);
      const bytes = pngBytes(800, 600);
      const uploaded = await ok<AdminProduct>(await upload(product.id, picture(bytes)));
      const [media] = uploaded.media;
      if (media === undefined) throw new Error('a picture expected');
      expect(media).toMatchObject({
        fileName: 'hinge-front.png',
        contentType: 'image/png',
        byteSize: bytes.length,
        width: 800,
        height: 600,
        altText: 'A hinge seen from the front',
        source: 'Photographed in our own stockroom',
        licence: 'own_work',
        approved: false,
      });
      const row = await testApp.prisma.productMedia.findUniqueOrThrow({ where: { id: media.id } });
      // Stored under a name the server made, not the name it was uploaded with.
      expect(row.storageKey).toMatch(/^[0-9a-f-]{36}\.png$/);
      const open = (): Promise<Response> => call(`/media/${row.storageKey}`);
      const images = async (): Promise<unknown[]> =>
        productDetailSchema.parse(await (await call(`/products/${product.slug}`)).json()).images;

      // Staff can look at it before deciding; nobody else can.
      const preview = await staff.get(media.url.replace('/api/v1', ''));
      expect(preview.status).toBe(200);
      expect(preview.headers.get('content-type')).toBe('image/png');
      expect(preview.headers.get('x-content-type-options')).toBe('nosniff');
      expect(Buffer.from(await preview.arrayBuffer()).equals(bytes)).toBe(true);
      expect((await call(media.url.replace('/api/v1', ''))).status).toBe(401);

      // Draft, not approved.
      expect((await open()).status).toBe(404);
      // Published, not approved.
      await ok(await transition(staff, product.id, 'submit'));
      await ok(await transition(staff, product.id, 'publish'));
      expect((await open()).status).toBe(404);
      expect(await images()).toEqual([]);

      // Published and approved.
      const approved = await ok<AdminProduct>(
        await staff.post(`/admin/catalogue/media/${media.id}/approve`),
      );
      expect(approved.media[0]).toMatchObject({ approved: true });
      const shown = await open();
      expect(shown.status).toBe(200);
      expect(shown.headers.get('content-type')).toBe('image/png');
      expect(shown.headers.get('x-content-type-options')).toBe('nosniff');
      expect(Buffer.from(await shown.arrayBuffer()).equals(bytes)).toBe(true);
      expect(await images()).toEqual([
        {
          url: `/api/v1/media/${row.storageKey}`,
          alt: 'A hinge seen from the front',
          width: 800,
          height: 600,
        },
      ]);
      await expectProblem(
        await staff.post(`/admin/catalogue/media/${media.id}/approve`),
        409,
        'CONFLICT',
      );

      // Out of the store again: the picture goes with the product.
      await ok(await transition(staff, product.id, 'unpublish', 'End of the test'));
      expect((await open()).status).toBe(404);

      // Removed: the row and the file are gone.
      const removed = await ok<AdminProduct>(
        await staff.delete(`/admin/catalogue/media/${media.id}`),
      );
      expect(removed.media).toEqual([]);
      expect((await staff.get(media.url.replace('/api/v1', ''))).status).toBe(404);

      const actions = (await auditOf(product.id)).map(([action]) => action);
      expect(actions).toEqual(
        expect.arrayContaining([
          'catalogue.media_uploaded',
          'catalogue.media_approved',
          'catalogue.media_removed',
        ]),
      );
    });

    it('shows a stand-in as one, until the product has a picture of its own', async () => {
      const product = await makeComplete(staff, category.id);
      const add = async (bytes: Buffer, change: Record<string, unknown>): Promise<string> => {
        const { media } = await ok<AdminProduct>(await upload(product.id, picture(bytes, change)));
        const added = media.at(-1);
        if (added === undefined) throw new Error('a picture expected');
        await ok(await staff.post(`/admin/catalogue/media/${added.id}/approve`));
        const row = await testApp.prisma.productMedia.findUniqueOrThrow({
          where: { id: added.id },
        });
        return `/api/v1/media/${row.storageKey}`;
      };
      const sampleUrl = await add(pngBytes(400, 300), { licence: 'stand_in' });
      await ok(await transition(staff, product.id, 'submit'));
      await ok(await transition(staff, product.id, 'publish'));

      const card = async (base = testApp.url) =>
        productPageSchema
          .parse(
            await (
              await fetch(`${base}/api/v1/products?category=${category.slug}&pageSize=100`)
            ).json(),
          )
          .items.find((item) => item.slug === product.slug);
      const page = async (base = testApp.url) =>
        productDetailSchema.parse(
          await (await fetch(`${base}/api/v1/products/${product.slug}`)).json(),
        );
      const sample = {
        url: sampleUrl,
        alt: 'A hinge seen from the front',
        width: 400,
        height: 300,
        standIn: true,
      };
      expect((await card())?.image).toEqual(sample);
      expect(await page()).toMatchObject({ image: sample, images: [sample] });
      expect((await fetch(`${testApp.url}${sampleUrl}`)).status).toBe(200);

      // A deployed store on the same database: not sent, not served, not taken.
      const deployed = await createTestApp({
        env: {
          NODE_ENV: 'production',
          APP_ENV: 'staging',
          CORS_ALLOWED_ORIGINS: 'https://shop.test.example',
          PUBLIC_ORIGIN: 'https://shop.test.example',
          APP_SECRET: 'integration-test-only-secret-0123456789-abcdefgh',
          STAFF_MFA_REQUIRED: 'true',
          LOG_PRETTY: 'false',
          DEMO_USER_PASSWORD: '',
          PAYMENT_PROVIDER: 'none',
        },
      });
      try {
        const there = await card(deployed.url);
        expect(there?.slug).toBe(product.slug);
        expect(there).not.toHaveProperty('image');
        expect((await page(deployed.url)).images).toEqual([]);
        expect((await fetch(`${deployed.url}${sampleUrl}`)).status).toBe(404);
        const actor = {
          userId: staffUser.id,
          sessionId: '0198c5a0-0000-7000-8000-00000000dead',
          roles: ['staff_catalogue' as const],
          isStaff: true,
          mfaEnabled: true,
          mfaPending: false,
          mfaVerified: true,
        };
        await expect(
          deployed.app
            .get(MediaService)
            .upload(
              actor,
              product.id,
              mediaUploadSchema.parse(picture(pngBytes(401, 300), { licence: 'stand_in' })),
              'test',
            ),
        ).rejects.toMatchObject({ errors: [{ path: 'licence', code: 'NOT_ALLOWED_HERE' }] });
      } finally {
        await deployed.close();
      }

      // The store's own picture takes its place, although it was added later.
      const ownUrl = await add(pngBytes(500, 300), {});
      const own = { url: ownUrl, alt: 'A hinge seen from the front', width: 500, height: 300 };
      expect((await card())?.image).toEqual(own);
      expect((await page()).images).toEqual([own]);
      await ok(await transition(staff, product.id, 'unpublish', 'End of the test'));
    });

    it('accepts JPEG and WebP under their own endings', async () => {
      const product = await makeDraft(staff, category.id);
      const jpeg = Buffer.concat([
        Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
        Buffer.alloc(14),
        Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x90, 0x02, 0x58]),
        Buffer.alloc(14),
        Buffer.from(tag()),
      ]);
      const stored = await ok<AdminProduct>(
        await upload(product.id, picture(jpeg, { fileName: 'Hinge side view.JPEG' })),
      );
      expect(stored.media[0]).toMatchObject({ contentType: 'image/jpeg', width: 600, height: 400 });
    });

    it.each([
      [
        'a drawing that can carry scripts, named as a picture',
        () =>
          picture(
            Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
          ),
        'NOT_AN_IMAGE',
      ],
      [
        'a web page named as a picture',
        () => picture(Buffer.from('<!doctype html><html><body>hello</body></html>')),
        'NOT_AN_IMAGE',
      ],
      [
        'a program named as a picture',
        () => picture(Buffer.from('MZ' + '\u0000'.repeat(64))),
        'NOT_AN_IMAGE',
      ],
      [
        'a picture whose name says it is another kind',
        () => picture(pngBytes(), { fileName: 'hinge.jpg' }),
        'NAME_MISMATCH',
      ],
      ['a picture with a side over 4000 pixels', () => picture(pngBytes(4001, 300)), 'TOO_LARGE'],
      ['a picture with no size', () => picture(pngBytes(0, 0)), 'NOT_AN_IMAGE'],
    ])('refuses %s', async (_name, body, code) => {
      const product = await makeDraft(staff, category.id);
      const problem = await expectProblem(
        await upload(product.id, body()),
        422,
        'VALIDATION_FAILED',
      );
      expect(problem.errors?.map((error) => [error.path, error.code])).toEqual([['file', code]]);
      expect(await testApp.prisma.productMedia.count({ where: { productId: product.id } })).toBe(0);
    });

    it.each([
      ['a name with a path in it', { fileName: '../../etc/hinge.png' }, 'fileName'],
      ['a name with an ending that is not accepted', { fileName: 'hinge.svg' }, 'fileName'],
      ['a name with two endings', { fileName: 'hinge.png.exe' }, 'fileName'],
      ['no description of the picture', { altText: '' }, 'altText'],
      ['no source', { source: '' }, 'source'],
      ['no licence', { licence: undefined }, 'licence'],
      ['a licence that is not on the list', { licence: 'found_online' }, 'licence'],
      ['no file', { contentBase64: '' }, 'contentBase64'],
      ['a file that is not base64 text', { contentBase64: '<<<not base64>>>' }, 'contentBase64'],
      [
        'a file over 2 MB',
        {
          contentBase64: Buffer.concat([pngBytes(), Buffer.alloc(2 * 1024 * 1024)]).toString(
            'base64',
          ),
        },
        'contentBase64',
      ],
    ])('refuses an upload with %s', async (_name, change, path) => {
      const product = await makeDraft(staff, category.id);
      const problem = await expectProblem(
        await upload(product.id, picture(pngBytes(), change)),
        422,
        'VALIDATION_FAILED',
      );
      expect(problem.errors?.map((error) => error.path)).toEqual([path]);
      expect(await testApp.prisma.productMedia.count({ where: { productId: product.id } })).toBe(0);
    });

    it('answers 413 to a request far larger than any picture may be', async () => {
      const product = await makeDraft(staff, category.id);
      const response = await upload(product.id, picture(Buffer.alloc(5 * 1024 * 1024)));
      await expectProblem(response, 413, 'PAYLOAD_TOO_LARGE');
    });

    it('keeps the small limit for every other request', async () => {
      const product = await makeDraft(staff, category.id);
      const response = await staff.patch(`/admin/catalogue/products/${product.id}`, {
        ...productBody(product),
        padding: 'x'.repeat(200_000),
      });
      await expectProblem(response, 413, 'PAYLOAD_TOO_LARGE');
    });

    it('refuses the same picture twice on one product, and more than eight pictures', async () => {
      const product = await makeDraft(staff, category.id);
      const bytes = pngBytes();
      await ok(await upload(product.id, picture(bytes)));
      const again = await expectProblem(
        await upload(product.id, picture(bytes)),
        422,
        'VALIDATION_FAILED',
      );
      expect(again.errors?.map((error) => [error.path, error.code])).toEqual([
        ['file', 'DUPLICATE'],
      ]);

      for (let count = 1; count < 8; count += 1) await ok(await upload(product.id, picture()));
      const ninth = await expectProblem(await upload(product.id, picture()), 409, 'CONFLICT');
      expect(ninth.detail).toContain('at most 8 pictures');
      expect(await testApp.prisma.productMedia.count({ where: { productId: product.id } })).toBe(8);

      // Deleting the draft takes its pictures with it.
      const keys = await testApp.prisma.productMedia.findMany({
        where: { productId: product.id },
        select: { id: true },
      });
      await ok(await staff.delete(`/admin/catalogue/products/${product.id}`));
      expect(
        await testApp.prisma.productMedia.count({ where: { id: { in: keys.map((k) => k.id) } } }),
      ).toBe(0);
    });

    it('is closed to everyone but catalogue staff and administrators', async () => {
      const product = await makeDraft(staff, category.id);
      const { browser: sales } = await signedIn(testApp, { roles: ['staff_sales'] });
      await expectProblem(
        await sales.post(`/admin/catalogue/products/${product.id}/media`, picture()),
        403,
        'FORBIDDEN',
      );
      await expectProblem(
        await new TestBrowser(testApp.url).post(
          `/admin/catalogue/products/${product.id}/media`,
          picture(),
        ),
        401,
        'UNAUTHENTICATED',
      );
    });
  });

  describe('categories and brands', () => {
    const NEW_CATEGORY = {
      navLabel: 'Test',
      description: 'A category made by an integration test.',
      includes: ['Test items'],
      segments: ['home'],
      reason: 'Approved by the owner for the test',
    };

    it('lets only an administrator add a category, with a reason, and starts it hidden', async () => {
      const id = tag();
      const body = {
        ...NEW_CATEGORY,
        name: `Test locks ${id}`,
        slug: `test-locks-${id.toLowerCase()}`,
      };
      await expectProblem(await staff.post('/admin/categories', body), 403, 'FORBIDDEN');
      const noReason = await expectProblem(
        await admin.post('/admin/categories', { ...body, reason: '' }),
        422,
        'VALIDATION_FAILED',
      );
      expect(noReason.errors?.map((error) => error.path)).toEqual(['reason']);

      const created = await ok<AdminCategory>(await admin.post('/admin/categories', body));
      expect(created).toMatchObject({
        slug: body.slug,
        status: 'hidden',
        restricted: false,
        parent: null,
        productCount: 0,
        attributes: [],
      });
      expect((await call(`/categories/${body.slug}`)).status).toBe(404);
      const [entry] = await testApp.prisma.auditEvent.findMany({ where: { targetId: created.id } });
      expect(entry).toMatchObject({ action: 'catalogue.category_created', actorId: adminUser.id });
      expect(entry?.data).toMatchObject({ reason: 'Approved by the owner for the test' });

      // The address is taken now.
      const taken = await expectProblem(
        await admin.post('/admin/categories', body),
        422,
        'VALIDATION_FAILED',
      );
      expect(taken.errors?.[0]).toMatchObject({ path: 'slug', code: 'ALREADY_USED' });

      // Showing or restricting it is the administrator's decision as well.
      await expectProblem(await setAvailability(staff, created.id, 'active'), 403, 'FORBIDDEN');
      // Catalogue staff keep its wording.
      const reworded = await ok<AdminCategory>(
        await staff.patch(`/admin/categories/${created.id}`, {
          name: `Test locks and latches ${id}`,
          navLabel: 'Locks',
          description: 'Locks and latches made up by an integration test.',
          includes: ['Rim locks', 'Latches'],
          segments: ['home', 'office'],
          sortOrder: 120,
          slug: 'another-address',
          status: 'active',
          restricted: true,
        }),
      );
      expect(reworded).toMatchObject({
        name: `Test locks and latches ${id}`,
        slug: body.slug,
        status: 'hidden',
        restricted: false,
        sortOrder: 120,
      });
    });

    it('allows two levels and no more', async () => {
      const parent = await makeCategory(admin, { shown: false });
      const child = await makeCategory(admin, {
        shown: false,
        parentId: parent.id,
        attributes: false,
      });
      expect(child.parent).toEqual({ id: parent.id, name: parent.name });
      // What the parent asks for, its subcategory asks for too.
      expect(child.inheritedAttributes.map((attribute) => attribute.code)).toEqual([
        'material',
        'length_mm',
      ]);

      const id = tag();
      const deeper = await admin.post('/admin/categories', {
        ...NEW_CATEGORY,
        name: `Test deeper ${id}`,
        slug: `test-deeper-${id.toLowerCase()}`,
        parentId: child.id,
      });
      const problem = await expectProblem(deeper, 422, 'VALIDATION_FAILED');
      expect(problem.errors?.[0]).toMatchObject({ path: 'parentId', code: 'TOO_DEEP' });

      // The database refuses it as well, however the row arrives.
      await expect(
        testApp.prisma.category.create({
          data: {
            slug: `test-raw-${id.toLowerCase()}`,
            name: 'Raw',
            navLabel: 'Raw',
            description: 'Written straight into the table.',
            parentId: child.id,
            status: 'hidden',
          },
        }),
      ).rejects.toThrow(/CAT01/);
      await expect(
        testApp.prisma.category.update({ where: { id: parent.id }, data: { parentId: child.id } }),
      ).rejects.toThrow(/CAT01/);
    });

    it('checks a specification before adding it', async () => {
      const own = await makeCategory(admin, { shown: false });
      const add = (body: Record<string, unknown>) =>
        staff.post(`/admin/categories/${own.id}/attributes`, {
          label: 'Colour',
          dataType: 'text',
          ...body,
        });

      for (const [body, path] of [
        [{ code: 'Colour' }, 'code'],
        [{ code: 'colour', dataType: 'colour' }, 'dataType'],
        [{ code: 'colour', dataType: 'option' }, 'allowedValues'],
        [{ code: 'colour', dataType: 'text', allowedValues: ['Red'] }, 'allowedValues'],
        [{ code: 'colour', dataType: 'option', allowedValues: ['Red', 'red'] }, 'allowedValues'],
        [{ code: 'colour', dataType: 'text', unit: 'mm' }, 'unit'],
        // The category already has a specification with this code.
        [{ code: 'material' }, 'code'],
      ] as const) {
        const problem = await expectProblem(await add(body), 422, 'VALIDATION_FAILED');
        expect(
          problem.errors?.map((error) => error.path),
          JSON.stringify(body),
        ).toEqual([path]);
      }
      const child = await makeCategory(admin, {
        shown: false,
        parentId: own.id,
        attributes: false,
      });
      const inherited = await staff.post(`/admin/categories/${child.id}/attributes`, {
        code: 'material',
        label: 'Material again',
        dataType: 'text',
      });
      expect((await expectProblem(inherited, 422, 'VALIDATION_FAILED')).errors?.[0]).toMatchObject({
        path: 'code',
        code: 'ALREADY_USED',
      });

      const added = await ok<AdminCategory>(
        await add({ code: 'colour', filterable: true, sortOrder: 30 }),
      );
      expect(added.attributes.map((attribute) => attribute.code)).toEqual([
        'material',
        'length_mm',
        'colour',
      ]);
    });

    it('keeps a specification while products use it, and removes it once none does', async () => {
      const own = await makeCategory(admin, { shown: false });
      const material = own.attributes.find((attribute) => attribute.code === 'material');
      if (material === undefined) throw new Error('the material specification expected');
      const product = await makeComplete(staff, own.id);

      const refused = await staff.delete(`/admin/category-attributes/${material.id}`);
      const problem = await expectProblem(refused, 409, 'CONFLICT');
      expect(problem.detail).toContain('1 product(s) have a value for "Material"');

      // The list of values can grow; the product keeps its value.
      const widened = await ok<AdminCategory>(
        await staff.patch(`/admin/category-attributes/${material.id}`, {
          label: 'Material',
          required: false,
          filterable: true,
          allowedValues: ['Steel', 'Brass', 'Aluminium'],
          sortOrder: 10,
        }),
      );
      expect(widened.attributes[0]).toMatchObject({
        required: false,
        allowedValues: ['Steel', 'Brass', 'Aluminium'],
      });

      await ok(
        await staff.patch(`/admin/catalogue/products/${product.id}`, {
          ...productBody(product),
          attributes: {},
        }),
      );
      const removed = await ok<AdminCategory>(
        await staff.delete(`/admin/category-attributes/${material.id}`),
      );
      expect(removed.attributes.map((attribute) => attribute.code)).toEqual(['length_mm']);
    });

    it('blocks a product whose value no longer fits after the category changed', async () => {
      const own = await makeCategory(admin);
      const material = own.attributes.find((attribute) => attribute.code === 'material');
      if (material === undefined) throw new Error('the material specification expected');
      const draft = await makeComplete(staff, own.id);
      await ok(
        await staff.patch(`/admin/category-attributes/${material.id}`, {
          label: 'Material',
          required: true,
          filterable: false,
          allowedValues: ['Brass', 'Aluminium'],
          sortOrder: 10,
        }),
      );
      const seen = await ok<AdminProduct>(await staff.get(`/admin/catalogue/products/${draft.id}`));
      expect(seen.blockers.map((blocker) => blocker.code)).toContain('SPECIFICATION_INVALID');
      await ok(await transition(staff, draft.id, 'submit'));
      await expectProblem(await transition(staff, draft.id, 'publish'), 409, 'CONFLICT');
      await ok(await setAvailability(admin, own.id, 'hidden'));
    });

    it('lists categories for staff with their state and how many products each has', async () => {
      const list = await ok<AdminCategoryList>(await staff.get('/admin/categories'));
      const fasteners = list.items.find((item) => item.slug === 'fasteners-fixings');
      expect(fasteners).toMatchObject({ status: 'active', restricted: false, parent: null });
      expect(fasteners?.productCount).toBeGreaterThanOrEqual(5);
      expect(fasteners?.attributes.map((attribute) => attribute.code)).toEqual([
        'material',
        'finish',
        'thread_size',
        'length_mm',
      ]);
      // Hidden ones are listed for staff.
      expect(list.items.some((item) => item.status === 'hidden')).toBe(true);
    });

    it('keeps brand names and addresses unique, whatever the case', async () => {
      const id = tag();
      const brand = await ok<AdminBrand>(
        await staff.post('/admin/brands', { name: `Test Brand ${id}` }),
      );
      expect(brand).toMatchObject({
        slug: `test-brand-${id.toLowerCase()}`,
        status: 'active',
        productCount: 0,
      });

      const same = await expectProblem(
        await staff.post('/admin/brands', { name: `TEST BRAND ${id}` }),
        422,
        'VALIDATION_FAILED',
      );
      expect(same.errors?.[0]).toMatchObject({ path: 'name', code: 'ALREADY_USED' });
      await expect(
        testApp.prisma.brand.create({
          data: { slug: `test-raw-${id.toLowerCase()}`, name: `test brand ${id}` },
        }),
      ).rejects.toThrow();

      const renamed = await ok<AdminBrand>(
        await staff.patch(`/admin/brands/${brand.id}`, {
          name: `Test Brand ${id} Ltd`,
          status: 'active',
        }),
      );
      expect(renamed).toMatchObject({ name: `Test Brand ${id} Ltd`, slug: brand.slug });
      expect((await auditOf(brand.id)).map(([action]) => action)).toEqual([
        'catalogue.brand_created',
        'catalogue.brand_updated',
      ]);
    });
  });

  describe('rules the database keeps by itself', () => {
    const refuses = (statement: Promise<unknown>, rule: RegExp) =>
      expect(statement).rejects.toThrow(rule);

    it('has one seller, the store, and refuses any other', async () => {
      await refuses(
        testApp.prisma.seller.create({
          data: { type: 'independent', displayName: 'Another seller' },
        }),
        /sellers_platform_only_check/,
      );
      await refuses(
        testApp.prisma.seller.create({ data: { type: 'platform', displayName: 'A second store' } }),
        /sellers_one_platform_key|Unique constraint/,
      );
    });

    it('refuses codes, quantities and prices that make no sense', async () => {
      const draft = await makeComplete(staff, category.id);
      const [variant] = draft.variants;
      if (variant === undefined) throw new Error('a variant expected');
      const offer = await testApp.prisma.offer.findFirstOrThrow({
        where: { variantId: variant.id },
      });
      const { prisma } = testApp;

      await refuses(
        prisma.variant.update({ where: { id: variant.id }, data: { canonicalSku: 'lower-case' } }),
        /variants_canonical_sku_format_check/,
      );
      await refuses(
        prisma.variant.update({ where: { id: variant.id }, data: { packQuantity: 0 } }),
        /variants_pack_quantity_check/,
      );
      await refuses(
        prisma.offer.update({ where: { id: offer.id }, data: { unitPriceMinor: -1n } }),
        /offers_/,
      );
      await refuses(
        prisma.offer.update({ where: { id: offer.id }, data: { unitPriceMinor: 0n } }),
        /offers_buy_needs_price_check/,
      );
      await refuses(
        prisma.offer.update({ where: { id: offer.id }, data: { currency: 'USD' } }),
        /offers_/,
      );
      await refuses(
        prisma.offer.update({ where: { id: offer.id }, data: { minQty: 0 } }),
        /offers_/,
      );
      await refuses(
        prisma.priceTier.create({ data: { offerId: offer.id, minQty: 1, tierPriceMinor: 100n } }),
        /price_tiers_quantities_check/,
      );
      await prisma.priceTier.create({
        data: { offerId: offer.id, minQty: 5, maxQty: 9, tierPriceMinor: 100n },
      });
      await refuses(
        prisma.priceTier.create({ data: { offerId: offer.id, minQty: 9, tierPriceMinor: 90n } }),
        /price_tiers_no_overlap_excl/,
      );
      await refuses(
        prisma.product.update({ where: { id: draft.id }, data: { slug: 'Not A Slug' } }),
        /products_slug/,
      );
      await refuses(
        prisma.product.update({
          where: { id: draft.id },
          data: { publicationState: 'published', publishedAt: null },
        }),
        /products_published_at_check/,
      );
    });
  });
});
