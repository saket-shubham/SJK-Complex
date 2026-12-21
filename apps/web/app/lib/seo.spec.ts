// @vitest-environment node
import type { MetaDescriptor } from 'react-router';
import { describe, expect, it } from 'vitest';
import { pageMeta, SHARE_IMAGE, siteOf } from './seo';
import { SITE_DESCRIPTION, SITE_NAME } from './site';

const OPEN = { origin: 'https://shop.example', indexing: true };
const DEMO = { origin: 'http://127.0.0.1:5173', indexing: false };

/** The tags as a plain lookup: `title`, `name:robots`, `property:og:url`, `link:canonical`. */
function tagsOf(descriptors: MetaDescriptor[]): Record<string, string> {
  const tags: Record<string, string> = {};
  for (const descriptor of descriptors) {
    const tag = descriptor as Record<string, string>;
    if (tag.title !== undefined) tags.title = tag.title;
    else if (tag.tagName === 'link' && tag.rel !== undefined)
      tags[`link:${tag.rel}`] = tag.href ?? '';
    else if (tag.name !== undefined) tags[`name:${tag.name}`] = tag.content ?? '';
    else if (tag.property !== undefined) tags[`property:${tag.property}`] = tag.content ?? '';
  }
  return tags;
}

describe('pageMeta', () => {
  it('names the page and the site in the title, and the site alone on the home page', () => {
    expect(tagsOf(pageMeta(OPEN, { title: 'Help' })).title).toBe(`Help | ${SITE_NAME}`);
    expect(tagsOf(pageMeta(OPEN, {})).title).toBe(SITE_NAME);
  });

  it('always says in the title that the site is a demo', () => {
    expect(tagsOf(pageMeta(OPEN, { title: 'Help' })).title).toContain('(demo)');
  });

  it("uses the page's description, or the site's when the page has none", () => {
    expect(tagsOf(pageMeta(OPEN, { description: 'About hinges.' }))['name:description']).toBe(
      'About hinges.',
    );
    expect(tagsOf(pageMeta(OPEN, {}))['name:description']).toBe(SITE_DESCRIPTION);
  });

  describe('what search engines are told', () => {
    it('allows indexing only when both the site and the page allow it', () => {
      const robots = (site: typeof OPEN | undefined, indexable: boolean | undefined) =>
        tagsOf(pageMeta(site, indexable === undefined ? {} : { indexable }))['name:robots'];

      expect(robots(OPEN, true)).toBe('index, follow');
      expect(robots(OPEN, false)).toBe('noindex, nofollow');
      expect(robots(OPEN, undefined)).toBe('noindex, nofollow');
      expect(robots(DEMO, true)).toBe('noindex, nofollow');
      expect(robots(undefined, true)).toBe('noindex, nofollow');
    });
  });

  describe('addresses', () => {
    it("builds the canonical address and the share address from the site's origin", () => {
      const tags = tagsOf(pageMeta(OPEN, { path: '/c/fasteners-fixings', indexable: true }));
      expect(tags['link:canonical']).toBe('https://shop.example/c/fasteners-fixings');
      expect(tags['property:og:url']).toBe('https://shop.example/c/fasteners-fixings');
    });

    it('gives the home page its origin with a slash', () => {
      expect(tagsOf(pageMeta(OPEN, { path: '/' }))['link:canonical']).toBe('https://shop.example/');
    });

    it('leaves the canonical address out when the page has no single address', () => {
      const tags = tagsOf(pageMeta(OPEN, { title: 'Search' }));
      expect(tags['link:canonical']).toBeUndefined();
      expect(tags['property:og:url']).toBeUndefined();
    });

    it('leaves every absolute address out when the site settings are not known', () => {
      const tags = tagsOf(pageMeta(undefined, { path: '/help' }));
      expect(tags['link:canonical']).toBeUndefined();
      expect(tags['property:og:image']).toBeUndefined();
      // The rest of the preview is still there.
      expect(tags['property:og:title']).toBe(SITE_NAME);
    });
  });

  it('describes the share preview: title, description, and the picture with its size', () => {
    const tags = tagsOf(pageMeta(DEMO, { title: 'Help', description: 'Answers.' }));
    expect(tags).toMatchObject({
      'property:og:site_name': SITE_NAME,
      'property:og:type': 'website',
      'property:og:locale': 'en_IN',
      'property:og:title': `Help | ${SITE_NAME}`,
      'property:og:description': 'Answers.',
      'property:og:image': `http://127.0.0.1:5173${SHARE_IMAGE.path}`,
      'property:og:image:width': '1200',
      'property:og:image:height': '630',
      'name:twitter:card': 'summary_large_image',
    });
    expect(tags['property:og:image:alt']).toMatch(/drawing/);
  });
});

describe('siteOf', () => {
  it("reads the site settings from the root route's data", () => {
    const matches = [
      { id: 'root', loaderData: { site: OPEN, categories: { status: 'ok', data: [] } } },
      { id: 'routes/help', loaderData: undefined },
    ];
    expect(siteOf(matches)).toEqual(OPEN);
  });

  it('is undefined when the root data is missing or is not what it should be', () => {
    expect(siteOf([])).toBeUndefined();
    expect(siteOf([undefined])).toBeUndefined();
    expect(siteOf([{ id: 'root' }])).toBeUndefined();
    expect(siteOf([{ id: 'root', loaderData: null }])).toBeUndefined();
    expect(
      siteOf([{ id: 'root', loaderData: { site: { origin: 5, indexing: 'yes' } } }]),
    ).toBeUndefined();
    expect(siteOf([{ id: 'routes/help', loaderData: { site: OPEN } }])).toBeUndefined();
  });
});
