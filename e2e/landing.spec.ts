import { expect, test, type Page } from '@playwright/test';
import {
  CHAPTERS,
  expectChapterAtRest,
  expectProgress,
  scrollToPlace,
  settled,
  storyNumbers,
  storyReady,
} from './story.js';
import {
  HOME_HEADING,
  horizontalOverflow,
  isPhone,
  openPage,
  watchForProblems,
} from './support.js';

// Phase 15: the cabinet story of the home page.
//
// The cabinet is moved by a script that sets single style properties (`element.style.transform`
// and the like), on a site whose Content-Security-Policy says `style-src 'self'`. The first
// tests prove on the production build that this is allowed and that nothing else is used; the
// others that the story can be read, used and left at every point, and that the header stays.

/** The directives of a Content-Security-Policy, by name. */
function directivesOf(policy: string): Map<string, string> {
  const directives = new Map<string, string>();
  for (const part of policy.split(';')) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (name !== undefined && name !== '') directives.set(name, values.join(' '));
  }
  return directives;
}

/**
 * The stylesheets a page links for every visitor, read from the HTML as the server sent it.
 * The one inside `<noscript>` is for browsers without scripts only and is left out.
 */
function stylesheetsIn(html: string): string[] {
  const forEveryone = html.replace(/<noscript>[\s\S]*?<\/noscript>/g, '');
  const links = forEveryone.match(/<link\b[^>]*>/g) ?? [];
  return links
    .filter((link) => /\srel="stylesheet"/.test(link))
    .map((link) => /\shref="([^"]*)"/.exec(link)?.[1] ?? '');
}

/** The page's window, with the notes these tests keep on it. */
type MarkedWindow = Window & {
  kpsRefusals?: string[];
  kpsStyleText?: string[];
  kpsSameDocument?: boolean;
};

/**
 * One refusal that has nothing to do with the story or with styles, and that a page meets
 * once while it loads, wherever the validation library (zod) is loaded: today that is every
 * page of the site, /help as much as this one. The library tries once whether it may make
 * code out of text (`Function('')`), `script-src` allows no such thing, the browser refuses,
 * and the library catches that and checks forms the plain way. The browser tells the page
 * about it and writes nothing on the console, so `watchForProblems` has never seen it.
 */
const LIBRARY_TRIES_CODE_FROM_TEXT = 'script-src eval enforce';

/**
 * Notes every refusal by the Content-Security-Policy from the page's first moment, as the
 * browser reports it to the page itself. It is a second witness beside the console, which
 * `watchForProblems` reads. Call it before opening the page; the answer reads the notes.
 *
 * The answer leaves out the library's one try (see above), and only one: a second refusal of
 * that kind is reported like any other, and so is every refusal of a style.
 */
async function watchPolicy(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const refusals: string[] = [];
    (window as MarkedWindow).kpsRefusals = refusals;
    document.addEventListener('securitypolicyviolation', (event) => {
      refusals.push(`${event.effectiveDirective} ${event.blockedURI} ${event.disposition}`);
    });
  });
  return async () => {
    const noted = await page.evaluate(
      () => (window as MarkedWindow).kpsRefusals ?? ['not watching'],
    );
    const librarys = noted.indexOf(LIBRARY_TRIES_CODE_FROM_TEXT);
    return noted.filter((_, place) => place !== librarys);
  };
}

/**
 * Notes every style that a script of the page writes as text, from the page's first moment.
 * Call it before opening the page; the answer reads the notes.
 *
 * The browser refuses a `style` attribute set as text and a `<style>` element, and says so
 * (`watchPolicy`). It does not refuse the other ways of writing style text: Chromium takes
 * `cssText`, `element.style = '...'`, a rule put into a style sheet and a sheet filled by
 * script under `style-src 'self'`, without a word. This project allows none of them
 * (apps/web/app/components/landing/style-writer.ts says why), and nothing but a watcher of
 * the test's own can tell a script that uses one from a script that sets single properties.
 * So each way in is wrapped here, in the page's own world, and noted before it is passed on.
 * The control test below shows that the notes are taken.
 */
async function watchStyleText(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const written: string[] = [];
    (window as MarkedWindow).kpsStyleText = written;

    /** Notes every use of a property's setter. */
    const noteSetter = (owner: object, property: string, note: string): void => {
      const described = Object.getOwnPropertyDescriptor(owner, property);
      const original: unknown = described === undefined ? undefined : Reflect.get(described, 'set');
      if (described === undefined || typeof original !== 'function') {
        written.push(`cannot watch ${note}`);
        return;
      }
      Object.defineProperty(owner, property, {
        ...described,
        set(this: unknown, value: unknown) {
          written.push(note);
          (original as (this: unknown, value: unknown) => void).call(this, value);
        },
      });
    };
    /** Notes every call of a method, or every call that `when` picks by its arguments. */
    const noteCall = (
      owner: object,
      method: string,
      note: string,
      when: (given: unknown[]) => boolean = () => true,
    ): void => {
      const described = Object.getOwnPropertyDescriptor(owner, method);
      const original: unknown = described?.value;
      if (described === undefined || typeof original !== 'function') {
        written.push(`cannot watch ${note}`);
        return;
      }
      Object.defineProperty(owner, method, {
        ...described,
        value(this: unknown, ...given: unknown[]): unknown {
          if (when(given)) written.push(note);
          return (original as (...given: unknown[]) => unknown).apply(this, given);
        },
      });
    };
    const isStyle = (name: unknown): boolean =>
      typeof name === 'string' && name.toLowerCase() === 'style';

    noteSetter(CSSStyleDeclaration.prototype, 'cssText', 'cssText');
    // `element.style = '...'` is `cssText` by another door.
    noteSetter(HTMLElement.prototype, 'style', 'style as text');
    noteSetter(SVGElement.prototype, 'style', 'style as text');
    noteCall(CSSStyleSheet.prototype, 'insertRule', 'insertRule');
    noteCall(CSSGroupingRule.prototype, 'insertRule', 'insertRule');
    noteCall(CSSStyleSheet.prototype, 'addRule', 'addRule');
    noteCall(CSSStyleSheet.prototype, 'replaceSync', 'replaceSync');
    noteCall(CSSStyleSheet.prototype, 'replace', 'replace');
    // The browser refuses this one itself; noted all the same, as a second witness.
    noteCall(Element.prototype, 'setAttribute', 'setAttribute style', ([name]) => isStyle(name));
    noteCall(Element.prototype, 'setAttributeNS', 'setAttribute style', ([, name]) =>
      isStyle(name),
    );
  });
  return () =>
    page.evaluate(() => (window as MarkedWindow).kpsStyleText ?? ['not watching style text']);
}

/** How many elements of the story carry something that a script has set as a style. */
function styledParts(page: Page): Promise<number> {
  return page.evaluate(() => document.querySelectorAll('.kps [style]:not([style=""])').length);
}

/** The cameras of the scene as the script has set them: which way the cabinet is seen. */
function cameras(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.kps [data-cam]')].map(
      (camera) => camera.style.transform,
    ),
  );
}

/**
 * The colours the browser painted, as red, green and blue, down one column of device pixels:
 * `height` CSS pixels from `top` at `x`, in the window. The picture is taken by the browser
 * and read back in the page (the policy allows a `data:` image).
 */
async function paintedColumn(
  page: Page,
  x: number,
  top: number,
  height: number,
): Promise<[number, number, number][]> {
  const picture = await page.screenshot({ clip: { x, y: top, width: 2, height } });
  return page.evaluate(
    async (source) => {
      const image = new Image();
      image.src = source;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const drawing = canvas.getContext('2d');
      if (drawing === null) throw new Error('No drawing surface');
      drawing.drawImage(image, 0, 0);
      const rows: [number, number, number][] = [];
      for (let row = 0; row < canvas.height; row += 1) {
        const [red = 0, green = 0, blue = 0] = drawing.getImageData(0, row, 1, 1).data;
        rows.push([red, green, blue]);
      }
      return rows;
    },
    `data:image/png;base64,${picture.toString('base64')}`,
  );
}

test.describe('the technique the cabinet story stands on', () => {
  test('the story runs from end to end by single style properties, and nothing is refused', async ({
    page,
    request,
  }) => {
    test.slow();
    const problems = watchForProblems(page);
    const refusals = await watchPolicy(page);
    const styleText = await watchStyleText(page);
    const response = await openPage(page, '/');

    await test.step('the page was sent with the policy that refuses inline styles', () => {
      // If this server did not send the production policy, nothing below would prove anything.
      const headers = response?.headers() ?? {};
      const policy = directivesOf(headers['content-security-policy'] ?? '');
      expect(policy.get('style-src')).toBe("'self'");
      expect(policy.get('default-src')).toBe("'self'");
      // No directive of its own for attributes or for <style> elements, which would loosen it.
      expect(policy.has('style-src-attr')).toBe(false);
      expect(policy.has('style-src-elem')).toBe(false);
      expect(headers['content-security-policy']).not.toContain('unsafe-inline');
      expect(headers['content-security-policy-report-only']).toBeUndefined();
    });

    const html = (await response?.text()) ?? '';
    await test.step('the HTML the server sent has the cabinet, and no style of its own', () => {
      expect(html).toContain('kps-scene-layer');
      expect(html).not.toMatch(/<[a-z][^>]*\sstyle\s*=/i);
      expect(html).not.toMatch(/<style[\s>]/i);
    });

    await test.step('the story has stylesheets of its own, which another page does not link', async () => {
      const linked = stylesheetsIn(html);
      const elsewhere = stylesheetsIn(await (await request.get('/categories')).text());
      const own = linked.filter((href) => !elsewhere.includes(href));
      expect(elsewhere).toHaveLength(1);
      expect(own.length).toBeGreaterThanOrEqual(1);
      const textOf = async (href: string) => {
        expect(href).toMatch(/^\/assets\/[\w.-]+\.css$/);
        const file = await request.get(href);
        expect(file.status(), href).toBe(200);
        return file.text();
      };
      expect((await Promise.all(own.map(textOf))).join('\n')).toContain('.kps-scene-layer');
      expect((await Promise.all(elsewhere.map(textOf))).join('\n')).not.toContain('.kps-scene');
    });

    const { rests } = await storyReady(page);
    await test.step('the cabinet follows the scroll through every chapter, and back', async () => {
      const step = (page.viewportSize()?.height ?? 740) / 3;
      const end = rests.at(-1) ?? 0;
      const seen: number[] = [];
      const poses = new Set<string>();
      for (let top = 0; top < end + step; top += step) {
        await scrollToPlace(page, top);
        seen.push((await storyNumbers(page))?.p ?? Number.NaN);
        poses.add((await cameras(page)).join(' | '));
      }
      expect(seen[0]).toBe(0);
      expect(seen.at(-1)).toBe(CHAPTERS.length - 1);
      expect([...seen].sort((a, b) => a - b)).toEqual(seen);
      // The view turns on the way: at least one of its own for every chapter.
      expect(poses.size).toBeGreaterThanOrEqual(CHAPTERS.length);
      expect(await styledParts(page)).toBeGreaterThan(20);

      await page.evaluate(() =>
        window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }),
      );
      await settled(page);
      await scrollToPlace(page, 0);
      await expectProgress(page, 0);
    });

    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    // Two witnesses: what the browser told the page, and what it wrote on the console.
    expect(await refusals()).toEqual([]);
    expect(problems).toEqual([]);
    // And a third, for what the browser lets through: all of it was written as single
    // properties, none as style text (`cssText`, a rule, a sheet filled by script).
    expect(await styleText()).toEqual([]);
  });

  test('the words reach up under the cabinet, so nothing behind shows between the two', async ({
    page,
  }) => {
    // Found with three device pixels to one: where the pinned scene and the words only
    // touched, a strip one pixel high of the ground was painted between them. This reads the
    // painted pixels, because the boxes' own numbers said "touching" all along.
    test.skip(!isPhone(), 'In the wide layout the words stand beside the cabinet, not under it.');
    const problems = watchForProblems(page);
    await openPage(page, '/');
    const { rests } = await storyReady(page);

    // The ground behind gets a colour that nothing else here has, and the words a black one.
    await page.evaluate(() => {
      const paint = (selector: string, colour: string) => {
        const element = document.querySelector<HTMLElement>(selector);
        if (element === null) throw new Error(`Nothing matches ${selector}`);
        element.style.backgroundColor = colour;
      };
      paint('.kps', 'rgb(255, 0, 255)');
      paint('.kps-flow', 'rgb(0, 0, 0)');
    });

    /** The painted rows around the scene's lower edge in which the ground behind shows. */
    const groundShowing = async (top: number): Promise<string[]> => {
      await scrollToPlace(page, top);
      const edge = await page
        .locator('.kps-scene-layer')
        .evaluate((scene) => scene.getBoundingClientRect().bottom);
      const rows = await paintedColumn(page, 8, Math.floor(edge) - 8, 16);
      return rows
        .filter(([red, green, blue]) => red - green > 20 && blue - green > 20)
        .map((row) => `rgb(${row.join(', ')})`);
    };

    const doors = rests[1] ?? 0;
    for (const top of [0, doors / 2, doors, doors + 100]) {
      for (const nudge of [0, 0.5]) {
        expect(await groundShowing(top + nudge), `scrolled to ${top + nudge}`).toEqual([]);
      }
    }

    // The check does see a strip where there is one: the words moved one pixel off the scene,
    // looked at before anything is pinned.
    await page.evaluate(() => {
      const flow = document.querySelector<HTMLElement>('.kps-flow');
      if (flow === null) throw new Error('No column of words');
      flow.style.marginTop = '1px';
    });
    expect(await groundShowing(0)).not.toEqual([]);
    expect(problems).toEqual([]);
  });

  test('control: the same page refuses a style written as text, and both watchers notice', async ({
    page,
  }) => {
    // Without this the first test could pass for the wrong reason: because the policy was
    // not in force where the script runs, or because a refusal goes unnoticed.
    const problems = watchForProblems(page);
    const refusals = await watchPolicy(page);
    const styleText = await watchStyleText(page);
    await openPage(page, '/');
    await storyReady(page);
    expect(await refusals()).toEqual([]);
    expect(problems).toEqual([]);
    expect(await styleText()).toEqual([]);

    // A `style` attribute set as text, from the page's own script context.
    const attribute = await page.evaluate(() => {
      const words = document.querySelector<HTMLElement>('.kps-text');
      if (words === null) throw new Error('No words');
      words.setAttribute('style', 'opacity: 0.5');
      return { opacity: getComputedStyle(words).opacity, taken: words.style.length };
    });
    expect(attribute).toEqual({ opacity: '1', taken: 0 });
    await expect.poll(refusals).toEqual(['style-src-attr inline enforce']);
    expect(await styleText()).toEqual(['setAttribute style']);

    // The same change as one property of `element.style`, on the same element: accepted.
    const property = await page.evaluate(() => {
      const words = document.querySelector<HTMLElement>('.kps-text');
      if (words === null) throw new Error('No words');
      words.style.opacity = '0.5';
      return getComputedStyle(words).opacity;
    });
    expect(property).toBe('0.5');

    // A `<style>` element is refused as well.
    const element = await page.evaluate(() => {
      const rail = document.querySelector('.kps-rail');
      if (rail === null) throw new Error('No rail');
      const rules = document.createElement('style');
      rules.textContent = '.kps-rail { order: 7 }';
      document.head.append(rules);
      return getComputedStyle(rail).order;
    });
    expect(element).toBe('1');
    await expect
      .poll(refusals)
      .toEqual(['style-src-attr inline enforce', 'style-src-elem inline enforce']);

    // The console said so both times, which is what `watchForProblems` listens to. The
    // accepted change in between left nothing.
    await expect.poll(() => problems.length).toBe(2);
    for (const problem of problems) {
      expect(problem).toMatch(/^console: .*Content Security Policy/s);
      expect(problem).toContain("style-src 'self'");
    }
  });

  test('control: the browser takes style text of other kinds without a word, and the test notices', async ({
    page,
  }) => {
    // The policy does not stop `cssText` or a rule put into a style sheet: the browser applies
    // both and reports nothing. This project does not allow them, and `watchStyleText` tells.
    const problems = watchForProblems(page);
    const refusals = await watchPolicy(page);
    const styleText = await watchStyleText(page);
    await openPage(page, '/');
    await storyReady(page);
    expect(await styleText()).toEqual([]);

    const taken = await page.evaluate(() => {
      const words = document.querySelector<HTMLElement>('.kps-text');
      const rail = document.querySelector('.kps-rail');
      if (words === null || rail === null) throw new Error('No words, or no rail');
      words.style.cssText = 'opacity: 0.5';
      const story = [...document.styleSheets].find((sheet) =>
        [...sheet.cssRules].some(
          (rule) => rule instanceof CSSStyleRule && rule.selectorText === '.kps-rail',
        ),
      );
      if (story === undefined) throw new Error('No stylesheet of the story');
      story.insertRule('.kps-rail { order: 9 }', story.cssRules.length);
      return { opacity: getComputedStyle(words).opacity, order: getComputedStyle(rail).order };
    });
    expect(taken).toEqual({ opacity: '0.5', order: '9' });
    expect(await styleText()).toEqual(['cssText', 'insertRule']);

    // `element.style = '...'` is `cssText` by another door, and is noted at both.
    await page.evaluate(() => {
      const words = document.querySelector('.kps-text');
      if (words === null) throw new Error('No words');
      // The types say that `style` cannot be assigned to. The browser forwards it.
      (words as unknown as { style: string }).style = 'opacity: 0.25';
    });
    expect(await styleText()).toEqual(['cssText', 'insertRule', 'style as text', 'cssText']);
    expect(await refusals()).toEqual([]);
    expect(problems).toEqual([]);
  });

  test('the rail is early in the document, laid out last and pinned by the stylesheet', async ({
    page,
  }) => {
    await openPage(page, '/');
    const { rests } = await storyReady(page);
    const rail = page.locator('.kps-rail');
    const place = await rail.evaluate((element) => {
      const { order, position, bottom } = getComputedStyle(element);
      const column = element.parentElement;
      const child = column === null ? -1 : [...column.children].indexOf(element) + 1;
      return { child, order, position, bottom };
    });
    expect(place).toEqual({ child: 2, order: '1', position: 'sticky', bottom: '0px' });

    // Its bottom edge is the window's, from the first screen to the last chapter.
    const height = page.viewportSize()?.height ?? 0;
    const bottom = () => rail.evaluate((element) => element.getBoundingClientRect().bottom);
    for (const top of [0, rests[1] ?? 0, ((rests[2] ?? 0) + (rests[3] ?? 0)) / 2, rests[5] ?? 0]) {
      await scrollToPlace(page, top);
      expect(Math.abs((await bottom()) - height), `scrolled to ${top}`).toBeLessThan(1);
    }
    // It leaves with the story and does not follow the visitor into the shop.
    await page
      .locator('#help')
      .evaluate((help) => help.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await settled(page);
    expect(await bottom()).toBeLessThan(0);
  });

  test('in a window too low for a picture, words and a bar at once, nothing is pinned', async ({
    page,
  }) => {
    // A phone on its side: `(max-height: 29.9375rem)`, which is 479 px and lower.
    const problems = watchForProblems(page);
    await openPage(page, '/');
    await storyReady(page);
    const width = page.viewportSize()?.width ?? 0;
    const pinned = () =>
      page.evaluate(() =>
        ['.store-band', '.kps-scene-layer', '.kps-rail'].filter((selector) => {
          const element = document.querySelector(selector);
          return element !== null && getComputedStyle(element).position === 'sticky';
        }),
      );

    await page.setViewportSize({ width, height: 480 });
    expect(await pinned()).toEqual(['.store-band', '.kps-scene-layer', '.kps-rail']);

    await page.setViewportSize({ width, height: 479 });
    expect(await pinned()).toEqual([]);
    // The page is then as the server sent it: the script takes back all it wrote.
    await expect(page.locator('.kps')).not.toHaveAttribute('data-story');
    await expect.poll(() => styledParts(page)).toBe(0);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
    expect(problems).toEqual([]);
  });

  test('the story comes with the page when it is reached without a full load', async ({ page }) => {
    const problems = watchForProblems(page);
    await openPage(page, '/');
    await storyReady(page);
    const linked = () =>
      page
        .locator('link[rel="stylesheet"]')
        .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    const withStory = await linked();
    await page.evaluate(() => {
      (window as MarkedWindow).kpsSameDocument = true;
    });

    await page.getByRole('contentinfo').getByRole('link', { name: 'Help', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Help' })).toBeVisible();
    await expect.poll(linked).toHaveLength(1);

    await page.goBack();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(HOME_HEADING);
    expect(await page.evaluate(() => (window as MarkedWindow).kpsSameDocument === true)).toBe(true);
    await expect.poll(linked).toEqual(withStory);
    const { rests } = await storyReady(page);
    await scrollToPlace(page, rests[1] ?? 0);
    await expectProgress(page, 1);
    expect(problems).toEqual([]);
  });
});

test.describe('the cabinet story', () => {
  /** The link of the rail that leads to a chapter. */
  const markOf = (page: Page, chapter: number) =>
    page
      .getByRole('navigation', { name: 'Chapters' })
      .getByRole('link', { name: CHAPTERS[chapter]?.mark ?? 'no such chapter', exact: true });

  test('shows both buttons of the opening before anything is scrolled', async ({ page }) => {
    await openPage(page, '/');
    await storyReady(page);
    const railTop = await page
      .locator('.kps-rail')
      .evaluate((rail) => rail.getBoundingClientRect().top);
    for (const name of ['Browse categories', 'Request a bulk quote']) {
      const button = page.locator('#start').getByRole('link', { name });
      await expect(button).toBeInViewport({ ratio: 1 });
      const bottom = await button.evaluate((link) => link.getBoundingClientRect().bottom);
      expect(bottom, `${name} stands above the rail`).toBeLessThanOrEqual(railTop + 1);
    }
  });

  test('each chapter can be read and used where it rests', async ({ page }) => {
    test.setTimeout(120_000);
    await openPage(page, '/');
    const { rests } = await storyReady(page);
    for (const [k, rest] of rests.entries()) {
      await test.step(`chapter ${k}`, async () => {
        await scrollToPlace(page, rest);
        await expectChapterAtRest(page, k);
      });
    }
  });

  test('its controls lead from chapter to chapter, also when pressed quickly', async ({ page }) => {
    const problems = watchForProblems(page);
    await openPage(page, '/');
    await storyReady(page);

    const rail = page.getByRole('navigation', { name: 'Chapters' });
    const next = rail.getByRole('button', { name: 'Next chapter' });
    const back = rail.getByRole('button', { name: 'Back one chapter' });
    // A phone names the chapter between the two buttons; a wide screen marks its link.
    const expectNamed = (k: number) =>
      isPhone()
        ? expect(page.locator('.kps-now-name')).toHaveText(CHAPTERS[k]?.mark ?? '')
        : expect(markOf(page, k)).toHaveAttribute('aria-current', 'step');
    await next.dblclick();
    await expectProgress(page, 2);
    await back.click();
    await expectProgress(page, 1);
    for (const k of [2, 3, 4, 5]) {
      await next.click();
      await expectProgress(page, k);
      await expectNamed(k);
    }
    await rail.getByRole('button', { name: /^Shop/ }).click();
    await expect(page.locator('#categories').getByRole('heading', { level: 2 })).toBeFocused();
    await settled(page);
    if (isPhone()) await back.click();
    else await markOf(page, 4).click();
    await expectProgress(page, 4);
    await expectNamed(4);
    // One mark at a time says where the visitor is.
    await expect(page.locator('.kps-mark[aria-current]')).toHaveCount(1);
    expect(problems).toEqual([]);
  });

  test('lights up the fittings for what is being fitted out', async ({ page }) => {
    await openPage(page, '/');
    const { rests } = await storyReady(page);
    await scrollToPlace(page, rests[5] ?? 0);
    await expectProgress(page, 5);

    const room = page.getByRole('region', { name: 'What are you fitting out?' });
    const choices = room.getByRole('group', { name: 'Light up the fittings for' });
    const note = room.locator('[aria-live="polite"]');
    const scene = page.locator('.kps-scene');
    const greyed = () =>
      scene.evaluate((element) =>
        ['tray', 'rail'].filter((group) => element.getAttribute(`data-tone-${group}`) === 'steel'),
      );
    for (const { name, says, grey } of [
      { name: 'An office', says: 'Upkeep supplies for offices', grey: ['tray'] },
      { name: 'A project', says: 'Pack quantities for projects', grey: ['tray', 'rail'] },
      { name: 'A home', says: 'Fittings, fixings and storage', grey: [] },
      { name: 'Everything', says: 'Six kinds of fitting in one cabinet', grey: [] },
    ]) {
      await choices.getByRole('button', { name, exact: true }).click();
      await expect(choices.locator('[aria-pressed="true"]')).toHaveText([name]);
      await expect(note).toContainText(says);
      await expect.poll(greyed, { message: name }).toEqual(grey);
    }
  });

  test('is shown step by step to people who ask for less motion', async ({ page }) => {
    const problems = watchForProblems(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openPage(page, '/');
    const { rests } = await storyReady(page);
    await expect(page.locator('.kps')).toHaveAttribute('data-story', 'steps');
    await expect(page.getByText('On this device the cabinet is shown step by step.')).toBeVisible();

    // Between two chapters the picture changes once, and is never on its way.
    const from = rests[1] ?? 0;
    const to = rests[2] ?? 0;
    for (let step = 0; step <= 10; step += 1) {
      await scrollToPlace(page, from + ((to - from) * step) / 10);
      expect([1, 2]).toContain((await storyNumbers(page))?.p);
    }

    // A jump is instant: there two frames after the press. The scrolling ended in chapter 2.
    const lead = isPhone() ? page.getByRole('button', { name: 'Next chapter' }) : markOf(page, 3);
    const jumped = await lead.evaluate(async (control) => {
      (control as HTMLElement).click();
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      await frame();
      const first = window.scrollY;
      await frame();
      await frame();
      return { first, later: window.scrollY };
    });
    expect(jumped.first).toBe(jumped.later);
    await expectProgress(page, 3);

    // A choice pressed from another chapter brings its own chapter, where the press shows.
    await page
      .locator('.kps-choice', { hasText: 'An office' })
      .evaluate((choice) => (choice as HTMLElement).click());
    await expectProgress(page, 5);
    expect(problems).toEqual([]);
  });

  test('opens at the chapter an address names', async ({ page }) => {
    await openPage(page, '/#bolts');
    await storyReady(page);
    await expectProgress(page, 4);
    await expect(page.getByRole('heading', { name: 'Fifty means fifty' })).toBeInViewport();
    const cold = await cameras(page);

    // The same picture as for somebody who scrolled there.
    await openPage(page, '/categories');
    await openPage(page, '/');
    const { rests } = await storyReady(page);
    await scrollToPlace(page, rests[2] ?? 0);
    await scrollToPlace(page, rests[4] ?? 0);
    await expectProgress(page, 4);
    expect(await cameras(page)).toEqual(cold);
  });
});

test.describe('the header of the home page', () => {
  /** Where the band is, what it is meant to cover and what else of the header can be seen. */
  const headerOf = (page: Page) =>
    page.evaluate(() => {
      const band = document.querySelector('.store-band');
      if (band === null) throw new Error('No band');
      const { top, bottom, height } = band.getBoundingClientRect();
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
      const said = getComputedStyle(document.body).getPropertyValue('--kps-head').trim();
      const others = [...document.querySelectorAll('.store-header > :not(.store-band, dialog)')];
      return {
        top,
        bottom,
        height,
        // Not stated on a page that pins nothing.
        said: Number.parseFloat(said) * (said.endsWith('rem') ? rem : 1),
        othersGone: others.every((part) => part.getBoundingClientRect().bottom <= 0),
      };
    });

  test('keeps its band in the window, with search and menu working above the story', async ({
    page,
  }) => {
    const problems = watchForProblems(page);
    await openPage(page, '/');
    const { rests } = await storyReady(page);
    await scrollToPlace(page, rests[2] ?? 0);

    const header = await headerOf(page);
    expect(header.top).toBe(0);
    expect(header.othersGone).toBe(true);
    // The one place that states the height states the real one.
    expect(Math.abs(header.height - header.said)).toBeLessThan(0.5);
    const band = page.locator('.store-band');
    await expect(band.getByRole('link', { name: 'Cart' })).toBeInViewport({ ratio: 1 });

    const box = band.getByRole('combobox').locator('visible=true');
    await box.fill('hinge');
    const option = band.getByRole('listbox').getByRole('option').first();
    await expect(option).toBeVisible();
    expect(
      await option.evaluate((element) => {
        const { left, top, width, height } = element.getBoundingClientRect();
        const there = document.elementFromPoint(left + width / 2, top + height / 2);
        return there !== null && element.contains(there);
      }),
      'nothing of the story covers a suggestion',
    ).toBe(true);
    await box.press('Escape');

    if (isPhone()) {
      await band.getByRole('button', { name: 'Menu' }).click();
      const menu = page.getByRole('dialog', { name: 'Menu' });
      // A click that something else would catch fails.
      await menu.getByRole('link', { name: 'All categories' }).click();
      await expect(page).toHaveURL(/\/categories$/);
    }
    expect(problems).toEqual([]);
  });

  test('scrolls away on every other page, as before', async ({ page }) => {
    await openPage(page, '/categories');
    await scrollToPlace(page, 600);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
    const { bottom } = await headerOf(page);
    expect(bottom).toBeLessThan(0);
    await expect(page.locator('.store-band')).toHaveCSS('position', 'static');
  });
});

// The colours and the typeface of the home page (Phase 15): the document of that page, and of
// no other, carries the class `palette-peacock`, which gives the tokens of the theme other
// values. The header is the same component on every page, so its band shows which palette a
// page is drawn in.

/** What tells the two palettes apart, as the browser worked it out. */
interface Look {
  /** Whether `<body>` carries the palette's class. */
  palette: boolean;
  ground: string;
  /** The band of the header, and the hole of the brand mark on it. */
  band: string;
  hole: string;
  /** The search button on the band: its ground and its mark. */
  searchButton: string;
  searchMark: string;
}

const PEACOCK: Look = {
  palette: true,
  ground: 'rgb(234, 241, 240)',
  band: 'rgb(0, 70, 78)',
  hole: 'rgb(0, 70, 78)',
  searchButton: 'rgb(6, 40, 45)',
  searchMark: 'rgb(255, 255, 255)',
};

const STORE: Look = {
  palette: false,
  ground: 'rgb(250, 248, 245)',
  band: 'rgb(20, 33, 61)',
  hole: 'rgb(20, 33, 61)',
  searchButton: 'rgb(241, 237, 230)',
  searchMark: 'rgb(20, 33, 61)',
};

function lookOf(page: Page): Promise<Look> {
  return page.evaluate(() => {
    /** A style of the first element matching the selector that is laid out. */
    const styleOf = (selector: string, property: 'backgroundColor' | 'color' | 'fill'): string => {
      const shown = [...document.querySelectorAll(selector)].find(
        (element) => element.getClientRects().length > 0,
      );
      return shown === undefined
        ? `nothing shown matches ${selector}`
        : getComputedStyle(shown)[property];
    };
    // The header has two search forms, one for wide windows and one for narrow ones.
    const searchButton = "header .on-inverse form[role='search'] button[type='submit']";
    return {
      palette: document.body.classList.contains('palette-peacock'),
      ground: getComputedStyle(document.body).backgroundColor,
      band: styleOf('header .on-inverse', 'backgroundColor'),
      hole: styleOf('header .on-inverse a svg circle', 'fill'),
      searchButton: styleOf(searchButton, 'backgroundColor'),
      searchMark: styleOf(searchButton, 'color'),
    };
  });
}

test.describe('the palette of the home page', () => {
  test('is on the home page as the server sends it, and on no other page', async ({ page }) => {
    const problems = watchForProblems(page);

    const home = await openPage(page, '/');
    // In the HTML already: nothing is recoloured when the scripts start.
    expect(await home?.text()).toMatch(/<body class="[^"]*\bpalette-peacock\b[^"]*"/);
    expect(await lookOf(page)).toEqual(PEACOCK);

    for (const path of ['/categories', '/help', '/cart', '/login']) {
      const other = await openPage(page, path);
      const html = (await other?.text()) ?? '';
      expect(html, path).toMatch(/<body class="[^"]*"/);
      expect(html, path).not.toContain('palette-peacock');
      expect(await lookOf(page), path).toEqual(STORE);
    }

    expect(problems).toEqual([]);
  });

  test('comes and goes with the home page when the visitor moves without a full load', async ({
    page,
  }) => {
    const problems = watchForProblems(page);
    const sameDocument = () =>
      page.evaluate(() => (window as MarkedWindow).kpsSameDocument === true);

    await openPage(page, '/categories');
    expect(await lookOf(page)).toEqual(STORE);
    await page.evaluate(() => {
      (window as MarkedWindow).kpsSameDocument = true;
    });

    // Onto the home page by the store's name in the header: the class arrives with the page.
    await page.getByRole('banner').getByRole('link', { name: 'KP', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(HOME_HEADING);
    await expect.poll(() => lookOf(page)).toEqual(PEACOCK);

    // Off it again by a link of the footer: the class leaves, and the band is the navy.
    await page.getByRole('contentinfo').getByRole('link', { name: 'Help', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Help' })).toBeVisible();
    await expect.poll(() => lookOf(page)).toEqual(STORE);

    // And back through the browser's history.
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(HOME_HEADING);
    await expect.poll(() => lookOf(page)).toEqual(PEACOCK);

    // All of it in the one document that was loaded first.
    expect(await sameDocument()).toBe(true);
    expect(problems).toEqual([]);
  });

  test('turns the search button of the header white under the pointer', async ({ page }) => {
    // A phone has no pointer that rests on a button.
    test.skip(isPhone(), 'needs a pointer that can rest on a control');
    await openPage(page, '/');
    const button = page.getByRole('banner').getByRole('button', { name: 'Search' });
    await expect(button).toHaveCSS('background-color', PEACOCK.searchButton);
    await expect(button).toHaveCSS('color', PEACOCK.searchMark);

    await button.hover();
    await expect(button).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await expect(button).toHaveCSS('color', PEACOCK.searchButton);
  });
});
