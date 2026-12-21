import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  importJobSchema,
  productPageSchema,
  type AdminCategory,
  type AdminProduct,
  type AdminProductPage,
  type ImportJob,
  type ImportJobPage,
  type ImportRejectedReport,
} from '@app/contracts';
import { parseCsv } from '../src/modules/catalogue/csv.js';
import {
  hideTestCategories,
  makeCategory,
  makeComplete,
  ok,
  seedCatalogue,
  tag,
} from './setup/catalogue.js';
import { TestBrowser, expectProblem, signedIn, type TestUser } from './setup/client.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

// Importing products from a CSV file: checked first, imported second, never half done.

const HEADING =
  'product_title,category,brand,description,sku,variant_name,pack_quantity,pack_unit,price,attr:material,attr:length_mm';

describe('catalogue import', () => {
  let testApp: TestApp;
  let staff: TestBrowser;
  let staffUser: TestUser;
  let category: AdminCategory;

  beforeAll(async () => {
    testApp = await createTestApp();
    await hideTestCategories(testApp);
    await seedCatalogue(testApp);
    ({ browser: staff, user: staffUser } = await signedIn(testApp, { roles: ['staff_catalogue'] }));
    const { browser: admin } = await signedIn(testApp, { roles: ['admin'] });
    category = await makeCategory(admin);
  });

  afterAll(async () => {
    await hideTestCategories(testApp);
    await testApp.close();
  });

  const upload = (lines: readonly string[], fileName = 'new-products.csv'): Promise<Response> =>
    staff.post('/admin/imports', { fileName, content: [HEADING, ...lines].join('\r\n') });

  /** A row for this file's category. `rest` is everything after the description. */
  const row = (title: string, rest: string, description = 'Made up for an import test.'): string =>
    `${title},${category.slug},,${description},${rest}`;

  const productsTitled = async (text: string): Promise<AdminProductPage> =>
    ok<AdminProductPage>(
      await staff.get(`/admin/catalogue/products?q=${encodeURIComponent(text)}&pageSize=100`),
    );

  it('checks a file without changing the catalogue, then imports the rows that passed as drafts', async () => {
    const id = tag();
    const before = await testApp.prisma.product.count();
    const response = await upload([
      row(`Import washer ${id}`, `W${id}-M6,M6,100,piece,70,brass,6`),
      row(`Import washer ${id}`, `W${id}-M8,M8,100,piece,90.50,brass,8`),
      row(`Import nut ${id}`, `N${id}-M8,,50,piece,130,steel,`),
      // Rejected: no such material, and a pack of nothing.
      row(`Import bolt ${id}`, `B${id}-M8,,0,piece,240,gold,`),
    ]);
    const preview = importJobSchema.parse(await ok<ImportJob>(response));

    expect(preview).toMatchObject({
      fileName: 'new-products.csv',
      status: 'previewed',
      rowCount: 4,
      validCount: 3,
      rejectedCount: 1,
      createdCount: 0,
      productCount: 2,
      uploadedBy: 'Test Person',
      committedAt: null,
    });
    expect(preview.rows.items.map((item) => [item.rowNumber, item.outcome, item.sku])).toEqual([
      [2, 'valid', `W${id}-M6`],
      [3, 'valid', `W${id}-M8`],
      [4, 'valid', `N${id}-M8`],
      [5, 'rejected', `B${id}-M8`],
    ]);
    expect(preview.rows.items[3]?.errors).toEqual([
      'pack_quantity must be a whole number from 1 to 100000.',
      'Material must be one of: Steel, Brass.',
    ]);
    // Nothing has been created yet.
    expect(await testApp.prisma.product.count()).toBe(before);
    expect((await productsTitled(`Import washer ${id}`)).total).toBe(0);

    const committed = await ok<ImportJob>(await staff.post(`/admin/imports/${preview.id}/commit`));
    expect(committed).toMatchObject({
      status: 'committed',
      createdCount: 2,
      validCount: 3,
      rejectedCount: 1,
      productCount: 2,
    });
    expect(committed.committedAt).not.toBeNull();
    expect(committed.rows.items.map((item) => item.outcome)).toEqual([
      'created',
      'created',
      'created',
      'rejected',
    ]);

    const washers = await productsTitled(`Import washer ${id}`);
    expect(washers.items).toHaveLength(1);
    const [summary] = washers.items;
    expect(summary).toMatchObject({ state: 'draft', variantCount: 2, demo: false });
    const washer = await ok<AdminProduct>(
      await staff.get(`/admin/catalogue/products/${summary?.id ?? ''}`),
    );
    expect(washer).toMatchObject({
      title: `Import washer ${id}`,
      slug: `import-washer-${id.toLowerCase()}`,
      description: 'Made up for an import test.',
      state: 'draft',
      everPublished: false,
      category: { id: category.id },
      // What every row of the product has in common is the product's; the rest is the variant's.
      attributes: { material: 'Brass' },
    });
    expect(
      washer.variants.map((variant) => [
        variant.sku,
        variant.name,
        variant.pack.quantity,
        variant.priceMinor,
        variant.attributes,
      ]),
    ).toEqual([
      [`W${id}-M6`, 'M6', 100, 7_000, { length_mm: 6 }],
      [`W${id}-M8`, 'M8', 100, 9_050, { length_mm: 8 }],
    ]);
    // The rejected product was not created at all.
    expect((await productsTitled(`Import bolt ${id}`)).total).toBe(0);

    // An import never publishes: the public sees nothing of it.
    const publicList = productPageSchema.parse(
      await (
        await fetch(`${testApp.url}/api/v1/products?category=${category.slug}&pageSize=100`)
      ).json(),
    );
    expect(publicList.items.some((item) => item.title.startsWith('Import '))).toBe(false);
    expect((await fetch(`${testApp.url}/api/v1/products/${washer.slug}`)).status).toBe(404);

    // Who did what is on record, for the file and for each product it made.
    const fileTrail = await testApp.prisma.auditEvent.findMany({
      where: { targetId: preview.id },
      orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
    });
    expect(fileTrail.map((entry) => [entry.action, entry.actorId])).toEqual([
      ['catalogue.import_previewed', staffUser.id],
      ['catalogue.import_committed', staffUser.id],
    ]);
    expect(fileTrail[0]?.data).toMatchObject({ rows: 4, valid: 3, rejected: 1 });
    const productTrail = await testApp.prisma.auditEvent.findMany({
      where: { targetId: washer.id },
    });
    expect(productTrail.map((entry) => entry.action)).toEqual(['catalogue.product_created']);
    expect(productTrail[0]?.data).toMatchObject({ importId: preview.id });

    // The same file cannot be imported twice.
    const again = await expectProblem(
      await staff.post(`/admin/imports/${preview.id}/commit`),
      409,
      'CONFLICT',
    );
    expect(again.detail).toBe('This file has already been imported.');
    expect((await productsTitled(`Import washer ${id}`)).total).toBe(1);

    // Uploaded again, every row is now a duplicate.
    const second = await ok<ImportJob>(
      await upload([row(`Import washer ${id}`, `W${id}-M6,M6,100,piece,70,brass,6`)]),
    );
    expect(second).toMatchObject({ validCount: 0, rejectedCount: 1, productCount: 0 });
    expect(second.rows.items[0]?.errors).toEqual([
      `sku W${id}-M6 is already in the catalogue.`,
      'A product with this title already exists in this category. Add variants to it in the back office.',
    ]);
    const nothing = await expectProblem(
      await staff.post(`/admin/imports/${second.id}/commit`),
      409,
      'CONFLICT',
    );
    expect(nothing.detail).toContain('nothing to import');
  });

  it('gives the rejected rows back as a file that says why, safe to open in a spreadsheet', async () => {
    const id = tag();
    const preview = await ok<ImportJob>(
      await upload(
        [
          row(`Import hook ${id}`, `H${id}-1,,1,piece,45,steel,`),
          row(`=cmd|' /C calc'!A0`, `H${id}-2,,1,box,45,steel,`, '"Has a comma, and ""quotes"""'),
          row(`Import hook ${id}`, `H${id}-1,,1,piece,45,steel,`),
        ],
        'hooks.csv',
      ),
    );
    expect(preview).toMatchObject({ rowCount: 3, validCount: 0, rejectedCount: 3 });

    const report = await ok<ImportRejectedReport>(
      await staff.get(`/admin/imports/${preview.id}/rejected`),
    );
    expect(report).toMatchObject({ fileName: 'hooks-rejected.csv', rowCount: 3 });
    const parsed = parseCsv(report.content);
    if (!parsed.ok) throw new Error(parsed.message);
    const [heading, ...rows] = parsed.rows;
    expect(heading).toEqual([...HEADING.split(','), 'row', 'errors']);
    expect(rows.map((cells) => cells.at(-2))).toEqual(['2', '3', '4']);
    // The first row went down with the row that repeated its code.
    expect(rows[0]?.at(-1)).toBe(
      'Row 4 of the same product was rejected. A product is imported whole.',
    );
    expect(rows[1]?.at(-1)).toBe('pack_unit must be one of: piece, pair, set, metre.');
    expect(rows[2]?.at(-1)).toContain(`sku H${id}-1 is also on row 2. A code can be used once.`);
    // A value that a spreadsheet would run as a formula is disarmed, and the rest is as sent.
    expect(rows[1]?.[0]).toBe(`'=cmd|' /C calc'!A0`);
    expect(rows[1]?.[3]).toBe('Has a comma, and "quotes"');

    // Only the rejected rows, when asked for.
    const onlyRejected = await ok<ImportJob>(
      await staff.get(`/admin/imports/${preview.id}?outcome=rejected&pageSize=2`),
    );
    expect(onlyRejected.rows).toMatchObject({ page: 1, pageSize: 2, total: 3 });
    expect(onlyRejected.rows.items).toHaveLength(2);
  });

  it('imports nothing when the catalogue changed after the check', async () => {
    const id = tag();
    const preview = await ok<ImportJob>(
      await upload([
        row(`Import rail ${id}`, `R${id}-600,600 mm,1,piece,780,steel,600`),
        row(`Import stay ${id}`, `S${id}-200,,1,piece,160,steel,200`),
      ]),
    );
    expect(preview).toMatchObject({ validCount: 2, productCount: 2 });

    // Meanwhile someone adds an item with one of the file's codes.
    const other = await makeComplete(staff, category.id);
    const [variant] = other.variants;
    if (variant === undefined) throw new Error('a variant expected');
    await testApp.prisma.variant.update({
      where: { id: variant.id },
      data: { canonicalSku: `S${id}-200` },
    });

    const refused = await expectProblem(
      await staff.post(`/admin/imports/${preview.id}/commit`),
      409,
      'CONFLICT',
    );
    expect(refused.detail).toContain('The catalogue has changed since this file was checked');
    // Not even the row that was still fine.
    expect((await productsTitled(`Import rail ${id}`)).total).toBe(0);
    const after = await ok<ImportJob>(await staff.get(`/admin/imports/${preview.id}`));
    expect(after).toMatchObject({ status: 'previewed', createdCount: 0 });
  });

  it.each([
    [
      'a file with a column it does not know',
      'product_title,category,sku,pack_quantity,pack_unit,price,colour\nA hook,x,HK-1,1,piece,45,red',
    ],
    [
      'a file with a column twice',
      'product_title,category,sku,sku,pack_quantity,pack_unit,price\nA hook,x,HK-1,HK-2,1,piece,45',
    ],
    ['a file with a required column missing', 'product_title,category,sku\nA hook,x,HK-1'],
    ['a file with no rows', HEADING],
    ['a file with a quotation mark left open', `${HEADING}\n"A hook,x,,,HK-1,,1,piece,45,,`],
    ['a file that is not text', `${HEADING}\nA hook\u0000,x,,,HK-1,,1,piece,45,,`],
  ])('refuses %s whole, and keeps no record of it', async (_name, content) => {
    const before = await testApp.prisma.importJob.count();
    const response = await staff.post('/admin/imports', { fileName: 'broken.csv', content });
    const problem = await expectProblem(response, 422, 'VALIDATION_FAILED');

    expect(problem.errors?.map((error) => [error.path, error.code])).toEqual([
      ['file', 'UNREADABLE'],
    ]);
    expect(await testApp.prisma.importJob.count()).toBe(before);
  });

  it.each([
    ['a file that is not called .csv', { fileName: 'products.xlsx' }, 'fileName'],
    ['a file name with a path in it', { fileName: '..\\..\\products.csv' }, 'fileName'],
    ['an empty file', { content: '' }, 'content'],
    ['a file over the size limit', { content: `${HEADING}\n${'x'.repeat(1_000_001)}` }, 'content'],
  ])('refuses %s', async (_name, change, path) => {
    const response = await staff.post('/admin/imports', {
      fileName: 'products.csv',
      content: `${HEADING}\n`,
      ...change,
    });
    const problem = await expectProblem(response, 422, 'VALIDATION_FAILED');
    expect(problem.errors?.map((error) => error.path)).toEqual([path]);
  });

  it('refuses a file with more rows than one import may hold', async () => {
    const id = tag();
    const lines = Array.from({ length: 501 }, (_, index) =>
      row(`Import pin ${id} ${index}`, `P${id}-${index},,1,piece,5,steel,`),
    );
    const problem = await expectProblem(await upload(lines), 422, 'VALIDATION_FAILED');
    expect(problem.errors?.[0]?.message).toBe(
      'The file has 501 rows of products. One file may hold 500: split it.',
    );
  });

  it('refuses rows for a restricted category and for goods the store does not sell', async () => {
    const { browser: admin } = await signedIn(testApp, { roles: ['admin'] });
    const restricted = await makeCategory(admin, { shown: false });
    await ok(
      await admin.post(`/admin/categories/${restricted.id}/availability`, {
        status: 'hidden',
        restricted: true,
        reason: 'Integration test',
      }),
    );
    const id = tag();
    const preview = await ok<ImportJob>(
      await staff.post('/admin/imports', {
        fileName: 'restricted.csv',
        content: [
          HEADING,
          `Import item ${id},${restricted.slug},,,X${id}-1,,1,piece,45,steel,`,
          `Import saw ${id},power-tools,,,X${id}-2,,1,piece,45,,`,
        ].join('\n'),
      }),
    );
    expect(preview).toMatchObject({ validCount: 0, rejectedCount: 2 });
    expect(preview.rows.items.map((item) => item.errors[0])).toEqual([
      `category "${restricted.slug}" is restricted: nothing in it may be sold.`,
      'category "power-tools" does not exist. Use the category\'s address name.',
    ]);
  });

  it('lists the files that were uploaded, newest first', async () => {
    const id = tag();
    await ok(
      await upload([row(`Import clip ${id}`, `C${id}-1,,1,piece,45,steel,`)], `clips-${id}.csv`),
    );
    const list = await ok<ImportJobPage>(await staff.get('/admin/imports?pageSize=5'));

    expect(list).toMatchObject({ page: 1, pageSize: 5 });
    expect(list.items[0]).toMatchObject({
      fileName: `clips-${id}.csv`,
      status: 'previewed',
      rowCount: 1,
      validCount: 1,
    });
    expect(list.total).toBeGreaterThanOrEqual(1);
    await expectProblem(
      await staff.get('/admin/imports/0193e7a0-0000-7000-8000-00000000dead'),
      404,
      'NOT_FOUND',
    );
  });

  it('is closed to everyone but catalogue staff and administrators', async () => {
    const preview = await ok<ImportJob>(
      await upload([row(`Import peg ${tag()}`, `G${tag()}-1,,1,piece,45,steel,`)]),
    );
    const { browser: sales } = await signedIn(testApp, { roles: ['staff_sales'] });
    const { browser: customer } = await signedIn(testApp);
    const body = { fileName: 'products.csv', content: `${HEADING}\nA,b,,,C-1,,1,piece,1,,` };

    for (const browser of [sales, customer]) {
      await expectProblem(await browser.post('/admin/imports', body), 403, 'FORBIDDEN');
      await expectProblem(await browser.get(`/admin/imports/${preview.id}`), 403, 'FORBIDDEN');
      await expectProblem(
        await browser.post(`/admin/imports/${preview.id}/commit`),
        403,
        'FORBIDDEN',
      );
      await expectProblem(
        await browser.get(`/admin/imports/${preview.id}/rejected`),
        403,
        'FORBIDDEN',
      );
    }
    await expectProblem(
      await new TestBrowser(testApp.url).post('/admin/imports', body),
      401,
      'UNAUTHENTICATED',
    );
    const after = await ok<ImportJob>(await staff.get(`/admin/imports/${preview.id}`));
    expect(after.status).toBe('previewed');
  });
});
