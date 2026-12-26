import { expect, test } from '@playwright/test';
import {
  CATEGORIES,
  HOME_HEADING,
  openPage,
  PRODUCT,
  SITE_NAME,
  unfoundedClaimsIn,
  watchForProblems,
} from './support.js';

// Phase 2: the home page and the interim catalogue pages show real content from the API,
// say plainly what is a demo and what is not built, and lead somewhere from every link.

const SEGMENT_PAGES = [
  { code: 'home', label: 'For home', title: 'Hardware for your home' },
  { code: 'office', label: 'For offices', title: 'Supplies for offices and facilities' },
  { code: 'business', label: 'For business', title: 'Hardware for contractors and businesses' },
] as const;

interface ApiProduct {
  slug: string;
  title: string;
  sku: string;
  demo: boolean;
  category: { slug: string; name: string };
}

test.describe('home page', () => {
  test('arrives from the server with its content, before any script runs', async ({ request }) => {
    const response = await request.get('/');
    const html = await response.text();

    expect(response.status()).toBe(200);
    expect(html).toContain(`<title>${SITE_NAME}</title>`);
    expect(html).toContain(HOME_HEADING);
    for (const category of CATEGORIES) {
      expect(html, category.name).toContain(`href="/c/${category.slug}"`);
      expect(html, category.name).toContain(category.name);
    }
    expect(html).toContain(`href="/p/${PRODUCT.slug}"`);
    expect(html).toContain('demo price');
  });

  test('has one clear promise and one main action', async ({ page }) => {
    await openPage(page, '/');
    const main = page.getByRole('main');

    await expect(page).toHaveTitle(SITE_NAME);
    await expect(main.getByRole('heading', { level: 1 })).toHaveText(HOME_HEADING);
    await expect(main.getByText('Every price is for a stated pack')).toBeVisible();

    await main.getByRole('link', { name: 'Browse categories' }).click();
    await expect(page).toHaveURL(/\/categories$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('All categories');
  });

  test('is laid out in sections with headings in a sensible order', async ({ page }) => {
    await openPage(page, '/');

    await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText([
      // The chapters of the cabinet story (Phase 15)
      'Hinges first',
      'Slides, handles, a tray',
      'Water in, towels up',
      'Fifty means fifty',
      'What are you fitting out?',
      // The shopping sections
      'Eight categories, one store',
      // Collections put together by staff (Phase 11)
      'Shop by job',
      'See what is in the pack',
      'Buying for a project? Send one list.',
      'Before you order',
    ]);
  });

  test('offers the three kinds of buyer a way in', async ({ page }) => {
    await openPage(page, '/');
    const section = page.getByRole('region', { name: 'What are you fitting out?' });

    await expect(section.getByRole('link')).toHaveText(
      SEGMENT_PAGES.map((segment) => segment.title),
    );

    for (const segment of SEGMENT_PAGES) {
      await openPage(page, '/');
      await page
        .getByRole('region', { name: 'What are you fitting out?' })
        .getByRole('link', { name: segment.title })
        .click();
      await expect(page).toHaveURL(new RegExp(`/solutions/${segment.code}$`));
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(segment.title);
    }
  });

  test('shows every category, each leading to its own page', async ({ page }) => {
    await openPage(page, '/');
    const section = page.getByRole('region', { name: 'Eight categories, one store' });

    await expect(section.getByRole('listitem').getByRole('link')).toHaveText(
      CATEGORIES.map((category) => category.navLabel),
    );

    await section.getByRole('link', { name: 'Fasteners' }).click();
    await expect(page).toHaveURL(/\/c\/fasteners-fixings$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fasteners and fixings');
  });

  test('shows sample products, every one labelled as a demo', async ({ page }) => {
    await openPage(page, '/');
    const section = page.getByRole('region', { name: 'See what is in the pack' });
    const cards = section.getByRole('article');

    await expect(section).toContainText('Their names, codes and prices are made up');
    await expect(section).toContainText('none of them is delivered');
    expect(await cards.count()).toBeGreaterThanOrEqual(4);
    for (const card of await cards.all()) {
      await expect(card.getByText('Demo', { exact: true })).toBeVisible();
      await expect(card).toContainText('demo price');
      await expect(card).toContainText(/₹[\d,]+/);
      await expect(card).toContainText(/Code DEMO-/);
    }
    // Nothing on a card pretends to be a way of buying.
    await expect(section.getByRole('button')).toHaveCount(0);
  });

  test('offers buyers of quantity a quotation, and says what it costs to ask', async ({ page }) => {
    await openPage(page, '/');
    const band = page.getByRole('region', { name: 'Buying for a project? Send one list.' });

    await expect(band).toContainText('nothing is charged until you accept a quotation');
    await band.getByRole('link', { name: 'Request a bulk quote' }).click();

    await expect(page).toHaveURL(/\/bulk-quote$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Request a bulk quote');
    // A visitor is told to sign in first; the form itself is tested in quotes.spec.ts.
    await expect(page.getByRole('main')).toContainText('Sign in to ask for a quotation');
    await expect(page.getByRole('main')).not.toContainText('This page is not built yet');
  });

  test('links to help, contact, delivery and returns information', async ({ page }) => {
    await openPage(page, '/');
    const section = page.getByRole('region', { name: 'Before you order' });

    const links = await section
      .getByRole('link')
      .evaluateAll((anchors) => anchors.map((anchor) => anchor.getAttribute('href')));
    expect(links).toEqual(['/policy/delivery', '/policy/returns', '/help', '/contact']);
  });

  test('makes no claim about stock, ratings, sales, discounts or delivery times', async ({
    page,
  }) => {
    await openPage(page, '/');
    expect(unfoundedClaimsIn(await page.locator('body').innerText())).toEqual([]);
  });

  test('loads without errors and without anything blocked', async ({ page }) => {
    const problems = watchForProblems(page);
    await openPage(page, '/');
    await page.evaluate(() => document.fonts.ready);
    expect(problems).toEqual([]);
  });
});

test.describe('categories', () => {
  test('lists all eight in the order of the store', async ({ page }) => {
    await openPage(page, '/categories');
    const main = page.getByRole('main');

    await expect(page).toHaveTitle(`All categories | ${SITE_NAME}`);
    await expect(main.getByRole('heading', { level: 2 })).toHaveText(
      CATEGORIES.map((category) => category.name),
    );
    await main.getByRole('link', { name: 'Kitchen organisers' }).click();
    await expect(page).toHaveURL(/\/c\/kitchen-organisers$/);
  });

  test('each has a page that says what it covers and shows its demo products', async ({
    request,
  }) => {
    for (const category of CATEGORIES) {
      const response = await request.get(`/c/${category.slug}`);
      const html = await response.text();

      expect(response.status(), category.slug).toBe(200);
      expect(html, category.slug).toContain(`<title>${category.name} | ${SITE_NAME}</title>`);
      expect(html, category.slug).toContain('What this category covers');
      expect(html, category.slug).toContain('demo price');
    }
  });

  test('a category page shows its place, its contents and the ways to narrow them', async ({
    page,
  }) => {
    await openPage(page, `/c/${PRODUCT.category}`);
    const main = page.getByRole('main');

    await expect(main.getByRole('heading', { level: 1 })).toHaveText('Fasteners and fixings');
    await expect(
      main.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('listitem'),
    ).toHaveText(['Home', 'Categories', 'Fasteners and fixings']);

    const covers = main.getByRole('complementary', { name: 'What this category covers' });
    expect(await covers.getByRole('listitem').count()).toBeGreaterThan(2);

    const products = main.getByRole('region', { name: 'Products', exact: true });
    expect(await products.getByRole('article').count()).toBeGreaterThanOrEqual(5);
    await expect(products.getByRole('article').first()).toContainText('Demo');
    // Filters and sorting are built (Phase 5; discovery.spec.ts tests them), so the page no
    // longer says they are to come.
    await expect(main).not.toContainText(/not built yet|planned for Phase 5/);
    await expect(products.getByRole('combobox', { name: 'Order' })).toBeVisible();
    await expect(products.getByTestId('listing-summary')).toHaveText(/^\d+ products$/);

    const others = main.getByRole('region', { name: 'Other categories' }).getByRole('link');
    await expect(others).toHaveCount(CATEGORIES.length - 1);
    await others.first().click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(CATEGORIES[0].name);
  });
});

test.describe('buyer type pages', () => {
  for (const segment of SEGMENT_PAGES) {
    test(`"${segment.label}" shows the categories that matter to that buyer`, async ({ page }) => {
      await openPage(page, `/solutions/${segment.code}`);
      const main = page.getByRole('main');

      await expect(page).toHaveTitle(`${segment.title} | ${SITE_NAME}`);
      await expect(main.getByRole('heading', { level: 1 })).toHaveText(segment.title);

      const categories = main
        .getByRole('region', { name: 'Categories to start with' })
        .getByRole('listitem');
      const shown = await categories.count();
      expect(shown).toBeGreaterThan(0);
      expect(shown).toBeLessThanOrEqual(CATEGORIES.length);

      // The other two kinds of buyer are one step away.
      const others = main.getByRole('region', { name: 'Buying for something else?' });
      await expect(others.getByRole('link')).toHaveText(
        SEGMENT_PAGES.filter((other) => other.code !== segment.code).map((other) => other.title),
      );
    });
  }

  test('the business page also points to quotations and business accounts', async ({ page }) => {
    await openPage(page, '/solutions/business');
    const section = page.getByRole('region', { name: 'Buying in quantity' });

    await expect(section).toContainText('Ask for one quotation for a whole list');
    await expect(section.getByRole('link')).toHaveText([
      'Request a bulk quote',
      'Business purchasing',
    ]);
  });
});

test.describe('product page', () => {
  test('shows what is known about the product and says what is missing', async ({ page }) => {
    await openPage(page, `/p/${PRODUCT.slug}`);
    const main = page.getByRole('main');

    await expect(page).toHaveTitle(`Hex bolt M8 × 40 mm, zinc plated | ${SITE_NAME}`);
    await expect(main.getByRole('heading', { level: 1 })).toHaveText(
      /Hex bolt M8.×.40.mm, zinc plated/,
    );
    await expect(main.getByText('Demo product')).toBeVisible();
    await expect(
      main.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('listitem'),
    ).toHaveText([
      'Home',
      'Categories',
      'Fasteners and fixings',
      'Hex bolt M8 × 40 mm, zinc plated',
    ]);

    // As the price of the page, and beside the size it belongs to.
    await expect(main.getByText('₹240').first()).toBeVisible();
    await expect(main.getByText('per pack of 50, demo price').first()).toBeVisible();
    await expect(main.getByText('Pack of 50', { exact: true }).first()).toBeVisible();
    await expect(main.getByText(PRODUCT.sku, { exact: true }).first()).toBeVisible();
    await expect(main.getByText('A drawing for the category, not a photograph')).toBeVisible();

    // It can be put into a cart: the form is there, and says that nothing is paid for.
    const order = main.getByTestId('add-to-cart');
    await expect(order.getByRole('button', { name: /^Add to cart/ })).toBeVisible();
    await expect(order).toContainText('No payment is taken');
  });

  test('has one way to order, the cart form, and makes no claim about stock or delivery', async ({
    page,
  }) => {
    await openPage(page, `/p/${PRODUCT.slug}`);
    const main = page.getByRole('main');

    // Two forms: one asks whether a PIN code is delivered to, the other takes a number of
    // packs for the cart. Nothing else on the page is a control, and nothing buys or pays.
    await expect(main.getByRole('button')).toHaveCount(2);
    await expect(main.getByRole('button', { name: 'Check' })).toBeVisible();
    await expect(main.getByRole('button', { name: /^Add to cart/ })).toBeVisible();
    await expect(main.getByRole('textbox')).toHaveCount(1);
    await expect(main.getByRole('textbox', { name: 'PIN code' })).toBeVisible();
    await expect(main.getByRole('spinbutton')).toHaveCount(1);
    await expect(main.getByRole('spinbutton', { name: 'Packs' })).toBeVisible();
    await expect(main.getByRole('link', { name: /add to cart|buy now/i })).toHaveCount(0);
    await expect(main.getByRole('button', { name: /buy now|pay/i })).toHaveCount(0);
    // It says whether the size is in stock, which the store knows, and no figure.
    expect(unfoundedClaimsIn(await main.innerText(), { stockStated: true })).toEqual([]);
  });

  test('leads back to its category', async ({ page }) => {
    await openPage(page, `/p/${PRODUCT.slug}`);

    await page
      .getByRole('main')
      .getByRole('link', { name: 'More in Fasteners and fixings' })
      .click();

    await expect(page).toHaveURL(/\/c\/fasteners-fixings$/);
    await expect(page.getByRole('main').getByRole('link', { name: /Hex bolt M8/ })).toBeVisible();
  });

  test('exists for every product of the demo catalogue, each labelled as a demo', async ({
    request,
  }) => {
    const list = await request.get('/api/v1/products?pageSize=100');
    const { items, total } = (await list.json()) as { items: ApiProduct[]; total: number };

    expect(items.length).toBe(total);
    expect(items.length).toBeGreaterThanOrEqual(CATEGORIES.length);
    for (const product of items) {
      expect(product.demo, product.slug).toBe(true);
      expect(product.sku, product.slug).toMatch(/^DEMO-/);

      const response = await request.get(`/p/${product.slug}`);
      const html = await response.text();
      expect(response.status(), product.slug).toBe(200);
      expect(html, product.slug).toContain('Demo product');
      expect(html, product.slug).toContain(product.sku);
      // Each has the place where it is put into a cart, or told why it cannot be.
      expect(html, product.slug).toContain('data-testid="add-to-cart"');
    }
  });

  test('every demo product belongs to one of the eight categories', async ({ request }) => {
    const list = await request.get('/api/v1/products?pageSize=100');
    const { items } = (await list.json()) as { items: ApiProduct[] };
    const known = new Set<string>(CATEGORIES.map((category) => category.slug));

    for (const product of items) expect(known.has(product.category.slug), product.slug).toBe(true);
    // And no category is empty.
    for (const category of CATEGORIES) {
      expect(
        items.some((product) => product.category.slug === category.slug),
        category.slug,
      ).toBe(true);
    }
  });
});

test.describe('help, contact and policies', () => {
  test('the help page answers from what is true today and links onward', async ({ page }) => {
    await openPage(page, '/help');
    const main = page.getByRole('main');

    await expect(main.getByRole('heading', { level: 1 })).toHaveText('Help');
    expect(await main.getByRole('heading', { level: 2 }).count()).toBeGreaterThanOrEqual(5);
    await expect(main).toContainText(
      'paid for through a payment simulator, which moves no money. Nothing is delivered.',
    );

    await main.getByRole('link', { name: 'browse the categories' }).click();
    await expect(page).toHaveURL(/\/categories$/);
  });

  test('the contact page invents no phone number, email address or opening hours', async ({
    page,
  }) => {
    await openPage(page, '/contact');
    const main = page.getByRole('main');
    const text = await main.innerText();

    await expect(main).toContainText('Contact details are not published yet');
    expect(text).not.toMatch(/\+?\d[\d\s-]{8,}\d/); // nothing shaped like a phone number
    expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/); // nothing shaped like an email address
    expect(text).not.toMatch(/\b\d{1,2}(:\d{2})? ?(am|pm)\b/i); // no opening hours
    await expect(main.locator('a[href^="mailto:"], a[href^="tel:"]')).toHaveCount(0);
    await expect(main.getByRole('textbox')).toHaveCount(0);
  });

  for (const policy of [
    { slug: 'delivery', title: 'Delivery information' },
    { slug: 'returns', title: 'Returns and refunds' },
    { slug: 'privacy', title: 'Privacy' },
    { slug: 'terms', title: 'Terms of use' },
  ]) {
    test(`the ${policy.slug} policy is shown as a draft that states no terms`, async ({ page }) => {
      await openPage(page, `/policy/${policy.slug}`);
      const main = page.getByRole('main');

      await expect(page).toHaveTitle(`${policy.title} | ${SITE_NAME}`);
      await expect(main.getByRole('heading', { level: 1 })).toHaveText(policy.title);
      await expect(main.getByText('Draft', { exact: true })).toBeVisible();
      await expect(main).toContainText('Draft, not yet approved');
      await expect(main).toContainText('It is not a commitment, and it states no terms.');
      // A draft is not offered to search engines.
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
        'content',
        'noindex, nofollow',
      );
      // No period, charge or time is promised anywhere in it.
      const text = await main.innerText();
      expect(text).not.toMatch(/\b\d+ (working |business )?(days?|hours?|weeks?)\b/i);
      expect(text).not.toMatch(/₹ ?\d/);
      expect(unfoundedClaimsIn(text)).toEqual([]);

      await expect(
        main.getByRole('region', { name: 'Other policies' }).getByRole('link'),
      ).toHaveCount(3);
    });
  }
});
