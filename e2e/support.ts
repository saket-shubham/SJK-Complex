import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page, type Response } from '@playwright/test';

// Helpers shared by the browser tests.

/** The accessibility rules checked on every page: WCAG 2.0, 2.1 and 2.2, levels A and AA. */
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** The name of the site as it ends every page title. */
export const SITE_NAME = 'KP (demo)';

/** The eight launch categories, as the store shows them; `navLabel` where there is little room. */
export const CATEGORIES = [
  { slug: 'door-window-fittings', name: 'Door and window fittings', navLabel: 'Door & window' },
  {
    slug: 'cabinet-furniture-hardware',
    name: 'Cabinet and furniture hardware',
    navLabel: 'Cabinet & furniture',
  },
  { slug: 'kitchen-organisers', name: 'Kitchen organisers', navLabel: 'Kitchen' },
  { slug: 'plumbing-fittings', name: 'Plumbing fittings', navLabel: 'Plumbing' },
  { slug: 'fasteners-fixings', name: 'Fasteners and fixings', navLabel: 'Fasteners' },
  { slug: 'bathroom-accessories', name: 'Bathroom accessories', navLabel: 'Bathroom' },
  { slug: 'storage-shelving', name: 'Storage and shelving', navLabel: 'Storage' },
  { slug: 'office-maintenance', name: 'Office maintenance', navLabel: 'Office' },
] as const;

/** One demo product, used wherever a test needs "a product". */
export const PRODUCT = {
  slug: 'hex-bolt-m8-40mm-zinc',
  sku: 'DEMO-FF-5001',
  category: 'fasteners-fixings',
} as const;

/** Opens a page and waits until its scripts have made it interactive. */
export async function openPage(page: Page, path: string): Promise<Response | null> {
  const response = await page.goto(path);
  await page.locator('html[data-hydrated="true"]').waitFor();
  return response;
}

/**
 * Fails the test if the page has an accessibility problem that can be detected by rule. A test
 * that leaves a rule out checks what the rule is about itself, and says why.
 */
export async function expectNoAccessibilityViolations(
  page: Page,
  leftOut: readonly string[] = [],
): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(WCAG_TAGS)
    .disableRules([...leftOut])
    .analyze();
  // Reduced to what identifies the problem, so a failure is readable.
  const violations = results.violations.map((violation) => ({
    rule: violation.id,
    help: violation.help,
    where: violation.nodes.map((node) => node.target.join(' ')),
  }));
  expect(violations).toEqual([]);
}

/**
 * Collects what would otherwise go unnoticed: errors on the console (which is where a
 * blocked script or style is reported), uncaught exceptions and failed requests.
 * Call it before opening the page, and check the list at the end of the test.
 */
export function watchForProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(`console: ${message.text()}`);
  });
  page.on('pageerror', (error) => problems.push(`exception: ${error.message}`));
  page.on('requestfailed', (request) => {
    const reason = request.failure()?.errorText ?? '';
    // React Router asks in the background which routes lie behind the links on a page. When
    // the visitor moves on before the answer arrives, the browser cancels the question.
    // Nothing failed: the next page asks again for itself.
    // The same goes for the data of a page: after a form is saved the router reads the page's
    // data again in the background, and drops that request when the visitor follows a link
    // before it is answered. A request the server failed to answer has another reason, or
    // an error status, which the console reports.
    const path = new URL(request.url()).pathname;
    const cancelledByMovingOn =
      reason === 'net::ERR_ABORTED' && (path === '/__manifest' || path.endsWith('.data'));
    if (!cancelledByMovingOn) problems.push(`request failed: ${request.url()} ${reason}`);
  });
  return problems;
}

/** Saves a picture of the whole page under test-results/screenshots/<project>/<name>.png. */
export async function screenshot(page: Page, name: string): Promise<void> {
  const project = test.info().project.name;
  await page.screenshot({
    path: `test-results/screenshots/${project}/${name}.png`,
    fullPage: true,
  });
}

/** How far the page is wider than the window. Zero when nothing sticks out sideways. */
export function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

/** The home page's main heading. */
export const HOME_HEADING = 'The right fitting, in the quantity the job needs';

/** True in the projects that run at phone width, where the menu button replaces the category bar. */
export function isPhone(): boolean {
  return test.info().project.name.includes('360');
}

/** The focus ring every control shows when reached by keyboard: `solid 2px`. */
export function focusRingOf(page: Page): Promise<string> {
  return page.evaluate(() => {
    const element = document.activeElement;
    if (element === null) return 'nothing has focus';
    const style = getComputedStyle(element);
    return `${style.outlineStyle} ${style.outlineWidth}`;
  });
}

/**
 * Words that say whether something can be had now. Since Phase 6 the store knows that for a
 * size it keeps a stock record of, and a product page says it for the size that is chosen.
 * Nowhere else does a page of the store say it: not a card, a list or the home page.
 */
const STOCK_CLAIMS: readonly RegExp[] = [/\bin stock\b/i, /\bout of stock\b/i];

/**
 * Words that would claim something the store does not know or has not agreed: a stock
 * figure, ratings, reviews, sales, discounts, delivery times, guarantees and certifications.
 * Pages may talk about these as plans; what they may not do is assert one.
 */
export const UNFOUNDED_CLAIMS: readonly RegExp[] = [
  /\bonly \d+ left\b/i,
  /\b\d[\d,]* (packs? )?(in stock|available|left)\b/i,
  /\b\d+(\.\d+)? (out of|\/) ?5\b/i,
  /\b\d[\d,]* (reviews?|ratings?)\b/i,
  /★|⭐/,
  /\b\d[\d,]*\+? (sold|bought|orders placed|happy customers|customers)\b/i,
  /\bbest ?sellers?\b/i,
  /\btrusted by\b/i,
  /\b\d+ ?% off\b/i,
  /\bfree (delivery|shipping)\b/i,
  /\b(delivered|delivery|dispatch(ed)?|ships?) (in|within|by) \d/i,
  /\bsame[- ]day\b/i,
  /\bnext[- ]day\b/i,
  /\b\d+[- ](day|year) (returns?|warranty|guarantee|replacement)\b/i,
  /\bmoney[- ]back\b/i,
  /\b(ISI|BIS|ISO ?\d+)[- ]?(marked|certified|approved)?\b/,
  /\bcertified\b/i,
  // Not inside a reference: an order number is made of random letters and digits, and one
  // came out as "SO-J3AYW-GST3T".
  /(?<![\w-])GST(IN)? ?(no\.?|number)?:? ?\d/i,
  /\b(100% )?secure (payment|checkout)\b/i,
];

/**
 * The claims from UNFOUNDED_CLAIMS that this text makes, as readable snippets. Text is also
 * held to saying nothing about stock, unless it is of a product page, which states what the
 * store knows about the chosen size (`stockStated`). Even there no figure is ever shown.
 */
export function unfoundedClaimsIn(text: string, options: { stockStated?: boolean } = {}): string[] {
  const found: string[] = [];
  const patterns =
    options.stockStated === true ? UNFOUNDED_CLAIMS : [...STOCK_CLAIMS, ...UNFOUNDED_CLAIMS];
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match !== null) {
      const start = Math.max(0, match.index - 30);
      found.push(text.slice(start, match.index + match[0].length + 30).replace(/\s+/g, ' '));
    }
  }
  return found;
}

/** Opens "Products" in the header (from 1024 px) and answers with the list of categories. */
export async function openProducts(page: Page): Promise<Locator> {
  const list = page.getByRole('navigation', { name: 'Categories' });
  if (!(await list.isVisible())) {
    await page.getByRole('banner').locator('summary', { hasText: 'Products' }).click();
  }
  await expect(list).toBeVisible();
  return list;
}
