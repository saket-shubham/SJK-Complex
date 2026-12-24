import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  searchResponseSchema,
  type AdminBrand,
  type AdminCategory,
  type AdminProduct,
  type SearchResponse,
} from '@app/contracts';
import {
  hideTestCategories,
  makeCategory,
  makeDraft,
  ok,
  productBody,
  tag,
  transition,
} from './setup/catalogue.js';
import { TestBrowser, signedIn } from './setup/client.js';
import { createTestApp, type TestApp } from './setup/test-app.js';

// Search relevance (Phase 11, ADR 0024): one fixed set of searches over one fixed shelf of
// products, each with the order a buyer would expect. The figures at the end of this file
// are the measure the phase was asked for: they were taken with this file before the
// ranking was changed and after.
//
// Every product on the shelf is named with words made up for the run, so nothing else in
// the database can be found by these searches and the order is the ranking's own.

interface Shelf {
  /** Older first: the order in which the products were added, which breaks a tie. */
  strike: AdminProduct;
  heavy: AdminProduct;
  brass: AdminProduct;
  brass75: AdminProduct;
  pull: AdminProduct;
  soft: AdminProduct;
  stop: AdminProduct;
  cover: AdminProduct;
  wheel: AdminProduct;
}

interface Judged {
  /** What the search is a case of. */
  kind: string;
  typed: string;
  /** Every product the search should find, best first. */
  expected: (keyof Shelf)[];
  /** The corrected spelling the answer should offer, where the typed one finds nothing. */
  corrected?: string;
}

describe('search relevance', () => {
  let testApp: TestApp;
  let admin: TestBrowser;
  let category: AdminCategory;
  let shelf: Shelf;
  let cases: Judged[];
  let synonymId: string;
  const id = tag();
  // Eight letters of the run's own: a word with a digit in it is never spell-checked.
  const w = [...id].map((digit) => 'abcdefghijklmnop'[Number.parseInt(digit, 16)]).join('');
  const noun = `${w}latch`;
  const finish = `${w}satin`;
  const brandWord = `${w}works`;
  const castor = `${w}castor`;
  const caster = `${w}caster`;
  const code = (ending: string): string => `Q${id}-${ending}`;

  const search = async (typed: string): Promise<SearchResponse> =>
    searchResponseSchema.parse(
      await ok(
        await new TestBrowser(testApp.url).get(
          `/search?q=${encodeURIComponent(typed)}&pageSize=100`,
        ),
      ),
    );

  const makeProduct = async (
    title: string,
    codes: [ending: string, name: string][],
    more: { brandId?: string; attributes?: Record<string, unknown>; publish?: boolean } = {},
  ): Promise<AdminProduct> => {
    const draft = await makeDraft(admin, category.id, {
      title,
      ...(more.brandId === undefined ? {} : { brandId: more.brandId }),
    });
    await ok(
      await admin.patch(`/admin/catalogue/products/${draft.id}`, {
        ...productBody(draft),
        description: 'Made up for the search relevance test.',
        attributes: { material: 'Steel', ...more.attributes },
      }),
    );
    let product = draft;
    for (const [index, [ending, name]] of codes.entries()) {
      product = await ok<AdminProduct>(
        await admin.post(`/admin/catalogue/products/${draft.id}/variants`, {
          sku: code(ending),
          name,
          packQuantity: 1,
          packUnit: 'piece',
          priceMinor: 12_000,
          attributes: {},
          sortOrder: index,
        }),
      );
    }
    if (more.publish === false) return product;
    await ok(await transition(admin, draft.id, 'submit'));
    return ok<AdminProduct>(await transition(admin, draft.id, 'publish'));
  };

  beforeAll(async () => {
    testApp = await createTestApp();
    admin = (await signedIn(testApp, { roles: ['admin'] })).browser;
    category = await makeCategory(admin);
    for (const attribute of [
      { code: 'finish', label: 'Finish', dataType: 'text', sortOrder: 30 },
      { code: 'fits', label: 'Fits', dataType: 'text', sortOrder: 40 },
    ]) {
      await ok(await admin.post(`/admin/categories/${category.id}/attributes`, attribute));
    }
    const brand = await ok<AdminBrand>(await admin.post('/admin/brands', { name: brandWord }));
    const synonym = await testApp.prisma.searchSynonym.create({
      data: { key: caster, terms: [castor, caster] },
    });
    synonymId = synonym.id;

    // One after another: the order of adding is the order a tie is shown in.
    const strike = await makeProduct(`${noun} strike plate with brass trim`, [
      ['1000', 'One size'],
    ]);
    const heavy = await makeProduct(`Heavy ${noun}`, [['100', '75 mm']], {
      attributes: { material: 'Brass', finish },
    });
    const brass = await makeProduct(`Brass ${noun}`, [
      ['10', '50 mm'],
      ['3B', '75 mm'],
    ]);
    const brass75 = await makeProduct(`Brass ${noun} 75 mm`, [['75A', 'One size']]);
    const pull = await makeProduct(`Cabinet pull ${w}`, [['P5', 'One size']], {
      attributes: { fits: `${brandWord} ${noun} series` },
    });
    const soft = await makeProduct(`Soft ${noun}`, [['P6', 'One size']], { brandId: brand.id });
    const stop = await makeProduct(`Door stop ${w}`, [['P7', 'One size']], { brandId: brand.id });
    const cover = await makeProduct(`Cover plate ${finish}`, [['P8', 'One size']]);
    const wheel = await makeProduct(`Twin wheel ${castor}`, [['P9', 'One size']]);
    // A draft with a code of its own: never found, however exactly its code is typed.
    await makeProduct(`Unfinished ${noun}`, [['77', 'One size']], { publish: false });
    shelf = { strike, heavy, brass, brass75, pull, soft, stop, cover, wheel };

    cases = [
      { kind: 'product code, exact', typed: code('100'), expected: ['heavy', 'strike'] },
      {
        kind: 'product code, lower case with spaces',
        typed: `q${id.toLowerCase()} 100`,
        expected: ['heavy', 'strike'],
      },
      {
        kind: 'product code without punctuation',
        typed: `q${id.toLowerCase()}100`,
        expected: ['heavy', 'strike'],
      },
      {
        kind: 'beginning of a product code without punctuation',
        typed: `Q${id}10`,
        expected: ['brass', 'strike', 'heavy'],
      },
      {
        kind: 'title words in the order of the title',
        typed: `brass ${noun}`,
        expected: ['brass', 'brass75', 'strike', 'heavy'],
      },
      {
        kind: 'title words, plural',
        typed: `brass ${noun}es`,
        expected: ['brass', 'brass75', 'strike', 'heavy'],
      },
      {
        kind: 'title words and a size',
        typed: `brass ${noun} 75`,
        expected: ['brass75', 'brass', 'heavy'],
      },
      { kind: 'brand name', typed: brandWord, expected: ['soft', 'stop', 'pull'] },
      {
        kind: 'brand name and a title word',
        typed: `${brandWord} ${noun}`,
        expected: ['soft', 'pull'],
      },
      { kind: 'specification value', typed: finish, expected: ['cover', 'heavy'] },
      {
        kind: 'title word and a specification value',
        typed: `${noun} ${finish}`,
        expected: ['heavy'],
      },
      { kind: 'synonym', typed: caster, expected: ['wheel'] },
      { kind: 'synonym in a phrase', typed: `twin wheel ${caster}`, expected: ['wheel'] },
      {
        kind: 'misspelling',
        typed: `soft ${w}lacth`,
        expected: ['soft'],
        corrected: `soft ${noun}`,
      },
    ];
  });

  afterAll(async () => {
    await testApp.prisma.searchSynonym.delete({ where: { id: synonymId } });
    await hideTestCategories(testApp);
    await testApp.close();
  });

  it('never finds a draft, however exactly its code is typed', async () => {
    for (const typed of [code('77'), `q${id.toLowerCase()}77`, `unfinished ${noun}`]) {
      expect((await search(typed)).products.total, typed).toBe(0);
    }
  });

  it('puts the product a buyer means first, for every search of the fixed set', async () => {
    const titleOf = new Map(
      (Object.entries(shelf) as [string, AdminProduct][]).map(([name, product]) => [
        product.slug,
        name,
      ]),
    );
    const lines: string[] = [];
    let firstRight = 0;
    let orderRight = 0;
    let reciprocal = 0;
    for (const judged of cases) {
      const answer = await search(judged.typed);
      const got = answer.products.items.map((item) => titleOf.get(item.slug) ?? item.slug);
      const first = judged.expected[0] as string;
      const rank = got.indexOf(first) + 1;
      const inOrder =
        JSON.stringify(got) === JSON.stringify(judged.expected) &&
        (answer.correctedQuery ?? undefined) === judged.corrected;
      if (rank === 1) firstRight += 1;
      if (inOrder) orderRight += 1;
      reciprocal += rank === 0 ? 0 : 1 / rank;
      lines.push(
        `${inOrder ? 'right' : 'WRONG'}  ${judged.kind}: expected ${judged.expected.join(', ')}; got ${got.join(', ') || 'nothing'}`,
      );
    }
    const figures = {
      searches: cases.length,
      firstRight,
      orderRight,
      meanReciprocalRank: Math.round((reciprocal / cases.length) * 100) / 100,
    };
    // With the ranking of Phase 5, before the change, this file measured:
    //   searches 14, firstRight 8, orderRight 7, meanReciprocalRank 0.71
    // (nothing found for a code without punctuation; the older product first wherever two
    // titles held the words; a brand named in a specification above the brand's own products).
    expect(figures, `\n${lines.join('\n')}\n`).toEqual({
      searches: 14,
      firstRight: 14,
      orderRight: 14,
      meanReciprocalRank: 1,
    });
  });
});
