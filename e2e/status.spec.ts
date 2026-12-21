import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  expectNoAccessibilityViolations,
  focusRingOf,
  horizontalOverflow,
  openPage,
  SITE_NAME,
  watchForProblems,
} from './support.js';

// The system status page: the web server, the API and the database, seen from a browser.
// It was Phase 1's start page and moved to /status when the store's home page was built.

const READINESS_REQUEST = '**/api/v1/health/ready';

function serviceChecks(page: Page): Locator {
  return page.getByRole('region', { name: 'Service checks' });
}

/** The state shown next to a service name. */
function stateOf(page: Page, service: string): Locator {
  return serviceChecks(page)
    .locator('div', { has: page.getByText(service, { exact: true }) })
    .getByRole('definition');
}

async function expectAllRunning(page: Page): Promise<void> {
  await expect(serviceChecks(page).getByRole('status')).toContainText('All services are running.');
  await expect(stateOf(page, 'Web server')).toHaveText('Running');
  await expect(stateOf(page, 'API')).toHaveText('Running');
  await expect(stateOf(page, 'Database')).toHaveText('Connected');
  await expect(stateOf(page, 'Database structure')).toHaveText('Up to date');
}

test.describe('system status page', () => {
  test('arrives from the server already filled in with live data', async ({ request }) => {
    // A plain HTTP request, with no browser and no JavaScript.
    const response = await request.get('/status');
    const html = await response.text();

    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('text/html; charset=utf-8');
    expect(html).toContain('>System status</h1>');
    expect(html).toContain('All services are running.');
    for (const state of ['Running', 'Connected', 'Up to date']) {
      expect(html).toContain(`</svg>${state}</span>`);
    }
    expect(html).toContain(`<title>System status | ${SITE_NAME}</title>`);
    expect(html).toContain('<meta name="robots" content="noindex, nofollow"/>');
  });

  test('shows every service as running, inside the store frame', async ({ page }) => {
    await openPage(page, '/status');

    await expect(page).toHaveTitle(`System status | ${SITE_NAME}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('System status');
    await expectAllRunning(page);
    await expect(page.getByRole('banner')).toContainText('Demo');
    await expect(page.getByRole('contentinfo')).toContainText(
      'Payments are simulated: no money moves and nothing is delivered.',
    );
  });

  test('is reached from the footer of every page', async ({ page }) => {
    await openPage(page, '/');
    await page.getByRole('contentinfo').getByRole('link', { name: 'System status' }).click();
    await expect(page).toHaveURL(/\/status$/);
    await expectAllRunning(page);
  });

  test('"Check again" asks the API through the web server and shows the new result', async ({
    page,
  }) => {
    const problems = watchForProblems(page);

    await openPage(page, '/status');
    const checkedAt = serviceChecks(page).locator('time');
    const firstCheck = await checkedAt.getAttribute('datetime');

    const apiResponse = page.waitForResponse(READINESS_REQUEST);
    await page.getByRole('button', { name: 'Check again' }).click();
    const response = await apiResponse;

    // The browser asked its own origin; the web server passed the request to the API.
    expect(new URL(response.url()).origin).toBe(new URL(page.url()).origin);
    expect(response.status()).toBe(200);
    expect(response.headers()['x-request-id']).toBeTruthy();
    await expect(checkedAt).not.toHaveAttribute('datetime', firstCheck ?? '');
    await expectAllRunning(page);
    // Still the same document: the page was updated in place, not reloaded.
    expect(new URL(page.url()).search).toBe('');

    // Nothing was blocked by the Content Security Policy and nothing failed while hydrating.
    expect(problems).toEqual([]);
  });

  test('shows that a check is in progress', async ({ page }) => {
    await openPage(page, '/status');
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(READINESS_REQUEST, async (route) => {
      await held;
      await route.continue();
    });

    await page.getByRole('button', { name: 'Check again' }).click();

    await expect(page.getByRole('button', { name: 'Checking…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await expect(serviceChecks(page).getByRole('status')).toHaveAttribute('aria-busy', 'true');
    // The previous result stays on screen while the new one is on its way.
    await expect(stateOf(page, 'Database')).toHaveText('Connected');

    release();
    await expect(page.getByRole('button', { name: 'Check again' })).toBeVisible();
    await expect(serviceChecks(page).getByRole('status')).toHaveAttribute('aria-busy', 'false');
  });

  test('says so when the API cannot be reached, and recovers', async ({ page }) => {
    await openPage(page, '/status');
    await page.route(READINESS_REQUEST, (route) => route.abort('connectionrefused'));

    await page.getByRole('button', { name: 'Check again' }).click();

    await expect(serviceChecks(page).getByRole('status')).toContainText(
      'The web server could not reach the API.',
    );
    await expect(stateOf(page, 'Web server')).toHaveText('Running');
    await expect(stateOf(page, 'API')).toHaveText('Not reachable');
    await expect(stateOf(page, 'Database')).toHaveText('Not checked');
    await expect(stateOf(page, 'Database structure')).toHaveText('Not checked');
    await expectNoAccessibilityViolations(page);

    await page.unroute(READINESS_REQUEST);
    await page.getByRole('button', { name: 'Check again' }).click();
    await expectAllRunning(page);
  });

  test('shows which part is not ready when the API reports a problem', async ({ page }) => {
    await openPage(page, '/status');
    await page.route(READINESS_REQUEST, (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'not_ready',
          checks: { database: 'up', migrations: 'pending' },
          timestamp: new Date().toISOString(),
        }),
      }),
    );

    await page.getByRole('button', { name: 'Check again' }).click();

    await expect(stateOf(page, 'Database')).toHaveText('Connected');
    await expect(stateOf(page, 'Database structure')).toHaveText('Updates pending');
    await expect(serviceChecks(page).getByRole('status')).toContainText(
      'updates to its structure have not been applied',
    );
    await expectNoAccessibilityViolations(page);
  });

  test('can be used with the keyboard alone', async ({ page }) => {
    await openPage(page, '/status');

    // Straight to the page's one action, without tabbing through the header.
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();

    // The breadcrumb's "Home" comes first inside the main region, then the button.
    await page.keyboard.press('Tab');
    await expect(
      page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link'),
    ).toBeFocused();
    await page.keyboard.press('Tab');
    const button = page.getByRole('button', { name: 'Check again' });
    await expect(button).toBeFocused();
    expect(await focusRingOf(page)).toBe('solid 2px');

    const apiResponse = page.waitForResponse(READINESS_REQUEST);
    await page.keyboard.press('Enter');
    await apiResponse;
    await expectAllRunning(page);
    await expect(button).toBeFocused();
  });

  test('fits the screen without sideways scrolling, with a finger-sized button', async ({
    page,
  }) => {
    await openPage(page, '/status');

    const button = await page.getByRole('button', { name: 'Check again' }).boundingBox();

    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    expect(button?.height).toBeGreaterThanOrEqual(44);
    expect(button?.width).toBeGreaterThanOrEqual(44);
  });
});

test.describe('system status page without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('still shows the status, and "Check again" reloads it', async ({ page }) => {
    await page.goto('/status');
    await expectAllRunning(page);
    const checkedAt = serviceChecks(page).locator('time');
    const firstCheck = await checkedAt.getAttribute('datetime');

    await page.getByRole('button', { name: 'Check again' }).click();
    await page.waitForURL('**/status?');

    await expectAllRunning(page);
    await expect(checkedAt).not.toHaveAttribute('datetime', firstCheck ?? '');
  });
});
