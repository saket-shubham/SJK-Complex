import { expect, test, type APIRequestContext } from '@playwright/test';
import { BUILT_PATHS, PLANNED_ROUTES, tabTitle } from '../apps/web/app/site/route-table.js';
import { apiSend } from './accounts.js';
import { DEMO, DEMO_PASSWORD } from './settings.js';
import { isPhone, PRODUCT, SITE_NAME, unfoundedClaimsIn } from './support.js';

// Phase 2 gate: every link leads somewhere, every page that is not built says so, and no
// page claims what the store does not know. These read the pages as a crawler would, over
// plain HTTP, so they do not depend on the width of a window and run once.

test.beforeEach(() => {
  test.skip(isPhone(), 'Does not depend on the width; runs in the desktop project.');
});

/** An address for a planned route, with something put in place of each parameter. */
function exampleAddress(pattern: string): string {
  return `/${pattern.replace(/:[a-z]+/gi, 'example-1')}`;
}

/** The addresses a page links to on this site, without fragments. */
function internalLinks(html: string): string[] {
  const links = new Set<string>();
  for (const match of html.matchAll(/<a\b[^>]*\shref="([^"]*)"/g)) {
    const href = (match[1] ?? '').replaceAll('&amp;', '&');
    if (href.startsWith('/') && !href.startsWith('//')) links.add(href.split('#')[0] ?? href);
  }
  return [...links];
}

/** Every `href` of an `<a>`, exactly as written. */
function allHrefs(html: string): string[] {
  return [...html.matchAll(/<a\b[^>]*\shref="([^"]*)"/g)].map((match) => match[1] ?? '');
}

/** Elements that start a new line of their own, as a paragraph or a heading does. */
const BLOCK_TAG =
  /<\/?(address|article|aside|blockquote|br|button|caption|dd|details|dialog|div|dl|dt|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|li|main|nav|ol|p|pre|section|summary|table|tbody|td|tfoot|th|thead|tr|ul)\b[^>]*>/gi;

/**
 * What a visitor can read: the body without scripts, styles and tags. Each block is a line of
 * its own, as it is on the screen, so that a label above a heading ("Phase 10", then
 * "Customers") does not read as one phrase. Text inside one block stays together.
 */
function visibleText(html: string): string {
  const body = /<body[^>]*>([\s\S]*)<\/body>/.exec(html)?.[1] ?? html;
  return body
    .replace(/<script\b[\s\S]*?<\/script>/g, '\n')
    .replace(/<style\b[\s\S]*?<\/style>/g, '\n')
    .replace(/\s+/g, ' ')
    .replace(BLOCK_TAG, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replaceAll('&amp;', '&')
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replace(/ +/g, ' ')
    .replace(/ ?\n[ \n]*/g, '\n');
}

interface Crawled {
  status: number;
  html: string;
  from: string;
}

/** True for the account area and the back office, which only a signed-in person sees. */
function isPrivate(address: string): boolean {
  return /^\/(account|admin)(\/|\?|$)/.test(address);
}

/**
 * Pages of one record, and pages of a list after the second. What they hold depends on what
 * earlier tests left in the database, so the crawl leaves them to the tests of those pages.
 */
function isRecordPage(address: string): boolean {
  return (
    // Something a browser test beside this one made for itself (each is named "Zzq ..."). It
    // is in the store only while that test runs, so it can be gone between the list that
    // links to it and the visit.
    /^\/(p|brands|collections)\/zzq-/.test(address) ||
    /^\/admin\/businesses\/[0-9a-f-]{36}/.test(address) ||
    /^\/account\/addresses\/[0-9a-f-]{36}/.test(address) ||
    // One placed order: there are as many as buyers placed. The same for the pages a buyer
    // comes back to after paying, an order in the account or the back office, a return, and
    // one page of the payment simulator.
    /^\/checkout\/order\//.test(address) ||
    /^\/checkout\/payment-result/.test(address) ||
    /^\/order-confirmation\//.test(address) ||
    /^\/sandbox\/payment\//.test(address) ||
    /^\/account\/orders\/[0-9a-f-]{36}/.test(address) ||
    /^\/account\/returns\/new/.test(address) ||
    /^\/admin\/orders\/[0-9a-f-]{36}/.test(address) ||
    /^\/admin\/returns\/[0-9a-f-]{36}/.test(address) ||
    // One quotation, in the account (with its revisions) or in the back office (Phase 9).
    /^\/account\/quotes\/[0-9a-f-]{36}/.test(address) ||
    /^\/admin\/quotes\/[0-9a-f-]{36}/.test(address) ||
    // One customer, the lists narrowed to one customer, and the file of a report (Phase 10):
    // opening the file would write an entry in the audit log.
    /^\/admin\/customers\/[0-9a-f-]{36}/.test(address) ||
    /[?&](buyerId|targetId)=/.test(address) ||
    /^\/admin\/reports\/[a-z-]+\/file\.csv/.test(address) ||
    // A list of orders narrowed to one reference is that list again.
    /[?&]q=SO-/.test(address) ||
    // One product, size, import or category of the back office, and the form that changes
    // one brand or specification: there are as many as earlier tests made.
    /^\/admin\/catalogue\/(import\/)?[0-9a-f-]{36}/.test(address) ||
    /^\/admin\/categories\/[0-9a-f-]{36}/.test(address) ||
    // One stock record, supplier or delivery method, and the form that starts keeping stock
    // of one size: there are as many as there are records.
    /^\/admin\/inventory\/[0-9a-f-]{36}/.test(address) ||
    /^\/admin\/suppliers\/[0-9a-f-]{36}/.test(address) ||
    /^\/admin\/delivery\/methods\/[0-9a-f-]{36}/.test(address) ||
    // A purchase list, a collection in the back office, a comparison of some products, and a
    // page with a comparison under way, which is that page again (Phase 11).
    /^\/account\/purchase-lists\/[0-9a-f-]{36}/.test(address) ||
    /^\/admin\/collections\/[0-9a-f-]{36}/.test(address) ||
    /^\/compare\?/.test(address) ||
    /[?&]compare=/.test(address) ||
    // The sign-in page that comes back to one product: "Sign in to save this product".
    /^\/login\?next=%2Fp%2F/.test(address) ||
    /[?&]sku=/.test(address) ||
    /[?&]edit=/.test(address) ||
    /[?&]user=/.test(address) ||
    // A product page with a size, a picture or a PIN code chosen is that product again, once
    // for each size; discovery.spec.ts reads those.
    /[?&](variant|image|pin)=/.test(address) ||
    /[?&]page=(?!2(&|$))/.test(address)
  );
}

/**
 * Follows every internal link from the starting addresses until no new address turns up,
 * keeping to the addresses `wanted` accepts.
 */
async function crawl(
  request: APIRequestContext,
  start: readonly string[],
  wanted: (address: string) => boolean,
): Promise<Map<string, Crawled>> {
  const seen = new Map<string, Crawled>();
  const queue = start.map((address) => ({ address, from: '(start)' }));

  while (queue.length > 0) {
    const next = queue.shift();
    if (next === undefined || seen.has(next.address)) continue;
    if (!wanted(next.address) || isRecordPage(next.address)) continue;
    // A guard against a link that makes new addresses for ever.
    if (seen.size > 600) throw new Error('The crawl did not end: more than 600 addresses.');

    const response = await request.get(next.address);
    const type = response.headers()['content-type'] ?? '';
    const html = type.includes('text/html') ? await response.text() : '';
    seen.set(next.address, { status: response.status(), html, from: next.from });

    for (const link of internalLinks(html)) {
      if (!seen.has(link)) queue.push({ address: link, from: next.address });
    }
  }
  return seen;
}

test.describe('every link on the site', () => {
  test.describe.configure({ mode: 'serial' });
  let pages: Map<string, Crawled>;

  test.beforeAll(async ({ playwright, baseURL }) => {
    // The walk asks for every page of the site, some of them three times over. It is long by
    // nature, and longer while other tests keep the server busy, so it gets its own limit.
    test.setTimeout(180_000);

    const planned = PLANNED_ROUTES.map((route) => exampleAddress(route.path));

    // The store, as a visitor who is not signed in walks it.
    const visitor = await playwright.request.newContext({ baseURL });
    const store = await crawl(
      visitor,
      [
        '/',
        // Pages that are reached only by typing their address, or from an email.
        '/design-system',
        '/search?q=hinge',
        '/search?q=zzzz',
        '/search',
        `/p/${PRODUCT.slug}`,
        '/compare',
        '/verify-email',
        '/reset-password',
        ...planned,
      ],
      (address) => !isPrivate(address),
    );
    await visitor.dispose();

    // The account area and the back office, as the administrator walks them: the one
    // account that every one of those pages opens to.
    const administrator = await playwright.request.newContext({ baseURL });
    const signedIn = await apiSend(administrator, 'POST', '/auth/session', {
      email: DEMO.admin.email,
      password: DEMO_PASSWORD,
    });
    expect(signedIn.status()).toBe(200);
    const closed = await crawl(
      administrator,
      ['/account', '/admin', '/logout', ...planned],
      (address) => isPrivate(address) || address === '/logout',
    );
    await administrator.dispose();

    pages = new Map([...store, ...closed]);
  });

  test('leads to a page that exists', () => {
    const broken = [...pages]
      .filter(([, page]) => page.status >= 400)
      .map(([address, page]) => `${address} answered ${page.status} (linked from ${page.from})`);

    expect(broken).toEqual([]);
    // The crawl really did walk the site: the store, the account area and the back office.
    expect(pages.size).toBeGreaterThan(80);
    for (const address of [
      '/categories',
      '/c/office-maintenance',
      '/login',
      '/register',
      '/forgot-password',
      '/business/apply',
      '/account/orders',
      '/account/profile',
      '/admin/audit',
      '/admin/businesses?status=submitted',
      '/admin/inventory?state=low',
      '/admin/inventory/untracked',
      '/admin/inventory/warehouses',
      '/admin/suppliers?status=approved',
      '/admin/delivery?zone=demo-city',
      '/admin/delivery/methods',
      '/compare',
      '/brands/northfield-demo',
      '/collections/put-up-shelves-demo',
      '/account/wishlist',
      '/account/purchase-lists',
      '/admin/collections',
    ]) {
      expect(pages.has(address), address).toBe(true);
    }
  });

  test('is a real address: no empty link, no "#" and no script in place of one', () => {
    const bad: string[] = [];
    for (const [address, page] of pages) {
      for (const href of allHrefs(page.html)) {
        const internal = href.startsWith('/') && !href.startsWith('//');
        // Links inside one page ("#main", "/design-system#buttons") are addresses too.
        const sameSite = internal || /^#[\w-]+$/.test(href);
        if (!sameSite) bad.push(`${address}: href="${href}"`);
      }
      const withoutHref = page.html.match(/<a\b(?![^>]*\shref=)[^>]*>/g) ?? [];
      for (const anchor of withoutHref) bad.push(`${address}: ${anchor}`);
    }
    // Nothing leaves the site: a demonstration build has nowhere to send anyone.
    expect(bad).toEqual([]);
  });

  test('sits on a page with a title, a description and one main heading', () => {
    const problems: string[] = [];
    const titles = new Map<string, string>();

    for (const [address, page] of pages) {
      if (page.html === '') continue;
      const title = /<title>([^<]*)<\/title>/.exec(page.html)?.[1] ?? '';
      const description = /<meta name="description" content="([^"]*)"/.exec(page.html)?.[1] ?? '';
      const mainHeadings = page.html.match(/<h1\b/g)?.length ?? 0;

      if (!title.endsWith(SITE_NAME.replaceAll('&', '&amp;')))
        problems.push(`${address}: title "${title}"`);
      if (description.length < 30) problems.push(`${address}: description "${description}"`);
      if (mainHeadings !== 1) problems.push(`${address}: ${mainHeadings} main headings`);
      if (!page.html.includes('<html lang="en-IN">')) problems.push(`${address}: no language`);

      // Two addresses with one title are told apart by nothing in a tab or a history list.
      // Search pages share a title only with themselves, so they are left out.
      if (!address.startsWith('/search') && !address.includes('?')) {
        const other = titles.get(title);
        if (other !== undefined)
          problems.push(`${address} and ${other} share the title "${title}"`);
        titles.set(title, address);
      }
    }
    expect(problems).toEqual([]);
  });

  test('sits on a page that claims nothing about stock, ratings, sales or delivery times', () => {
    const claims: string[] = [];
    for (const [address, page] of pages) {
      // A product page says whether the chosen size is in stock, when the store knows. No
      // other page says anything of the kind, and no page shows a figure.
      const stockStated = /^\/p\//.test(address);
      for (const claim of unfoundedClaimsIn(visibleText(page.html), { stockStated })) {
        claims.push(`${address}: …${claim}…`);
      }
    }
    expect(claims).toEqual([]);
  });

  test('sits on a page that is kept from search engines, as the whole demonstration is', () => {
    const indexable = [...pages]
      .filter(([, page]) => page.html !== '')
      .filter(
        ([, page]) => !page.html.includes('<meta name="robots" content="noindex, nofollow"/>'),
      )
      .map(([address]) => address);

    expect(indexable).toEqual([]);
  });

  test('never shows a demo product without saying that it is one', () => {
    const unlabelled: string[] = [];
    for (const [address, page] of pages) {
      const text = visibleText(page.html);
      // A demo product is recognised by its code. Wherever one appears, so must the word.
      if (/DEMO-[A-Z]{2}-\d{4}/.test(text) && !/\bdemo (price|product)/i.test(text)) {
        unlabelled.push(address);
      }
    }
    expect(unlabelled).toEqual([]);
  });
});

test.describe('pages that are planned but not built', () => {
  test('are every one of them labelled, with the phase that builds them', async ({ request }) => {
    // The list got shorter with every phase that built some of it. Since Phase 11 it is
    // empty: every address the site answers is a page that works. The rule stays for an
    // address that is announced before it is built.
    // Planned pages of the account area and the back office are closed like the built ones,
    // so they are read as the administrator.
    const signedIn = await apiSend(request, 'POST', '/auth/session', {
      email: DEMO.admin.email,
      password: DEMO_PASSWORD,
    });
    expect(signedIn.status()).toBe(200);

    for (const route of PLANNED_ROUTES) {
      const address = exampleAddress(route.path);
      const response = await request.get(address);
      const html = await response.text();
      const text = visibleText(html);

      expect(response.status(), address).toBe(200);
      expect(html, address).toContain(`<title>${tabTitle(route)} | ${SITE_NAME}</title>`);
      expect(html, address).toContain(`>${route.title}</h1>`);
      expect(html, address).toContain('<meta name="robots" content="noindex, nofollow"/>');
      expect(text, address).toContain('Planned');
      expect(text, address).toContain(`Phase ${route.phase}`);
      expect(text, address).toContain('This page is not built yet');
      expect(text, address).toContain('Nothing can be entered or submitted here');
      // It does not pretend to work: no form, no field, no button of its own. The one form
      // around it is the frame's: "Sign out", beside the account menu.
      const main = /<main\b[\s\S]*<\/main>/.exec(html)?.[0] ?? '';
      const own = main.replace(/<form\b[^>]*action="\/logout"[\s\S]*?<\/form>/g, '');
      expect(own, address).not.toMatch(/<form\b|<input\b|<select\b|<textarea\b|<button\b/);
    }
  });

  test('no longer include what Phases 9, 10 and 11 built, which was the last of them', () => {
    const paths: readonly string[] = PLANNED_ROUTES.map((route) => route.path);
    for (const path of [
      // Phase 9
      'business',
      'bulk-quote',
      'account/quotes',
      'account/quotes/:id',
      'account/quotes/:id/revisions/:revisionNo',
      'admin/quotes',
      'admin/quotes/:id',
      // Phase 10
      'admin',
      'admin/customers',
      'admin/customers/:id',
      'admin/reports',
      // Phase 11
      'compare',
      'brands',
      'brands/:slug',
      'collections',
      'collections/:slug',
      'account/wishlist',
      'account/purchase-lists',
      'account/purchase-lists/:id',
      'admin/collections',
      'admin/collections/:id',
    ]) {
      expect(paths, path).not.toContain(path);
      expect(BUILT_PATHS, path).toContain(path);
    }
    expect(paths).toEqual([]);
  });

  test('no longer include what Phase 8 built', () => {
    const paths: readonly string[] = PLANNED_ROUTES.map((route) => route.path);
    for (const path of [
      'sandbox/payment/:ref',
      'checkout/payment-result',
      'order-confirmation/:id',
      'account/orders',
      'account/orders/:id',
      'account/orders/:id/summary',
      'account/returns',
      'account/returns/new',
      'admin/orders',
      'admin/orders/:id',
      'admin/shipments',
      'admin/returns',
      'admin/returns/:id',
    ]) {
      expect(paths, path).not.toContain(path);
      expect(BUILT_PATHS, path).toContain(path);
    }
  });

  test('no longer include what Phase 7 built', () => {
    const paths: readonly string[] = PLANNED_ROUTES.map((route) => route.path);
    for (const path of ['cart', 'checkout', 'checkout/order/:id']) {
      expect(paths, path).not.toContain(path);
      expect(BUILT_PATHS, path).toContain(path);
    }
  });

  test('no longer include what Phase 3 built', () => {
    const paths: readonly string[] = PLANNED_ROUTES.map((route) => route.path);
    for (const path of [
      'login',
      'register',
      'forgot-password',
      'reset-password',
      'verify-email',
      'business/apply',
      'account',
      'account/profile',
      'account/addresses',
      'account/business',
      'admin/businesses',
      'admin/settings',
      'admin/audit',
    ]) {
      expect(paths, path).not.toContain(path);
      expect(BUILT_PATHS, path).toContain(path);
    }
  });
});
