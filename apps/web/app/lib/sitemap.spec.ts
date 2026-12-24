// @vitest-environment node
import { RouterContextProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loader } from '~/routes/sitemap-xml';
import { serverContext } from '~/server-context';
import { testServer } from '~/test/server-context';
import { browsePaths } from './crawlers';

const brand = (slug: string, demo: boolean) => ({ slug, name: slug, productCount: 1, demo });
const collection = (slug: string, demo: boolean) => ({
  slug,
  title: slug,
  summary: 'What the products are for.',
  productCount: 1,
  demo,
});

function stubApi(answers: Record<string, unknown>) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const answer = answers[new URL(url).pathname.replace(/^\/api\/v1/, '')];
      return Promise.resolve(
        answer === undefined
          ? new Response('', { status: 500 })
          : new Response(JSON.stringify(answer), {
              headers: { 'Content-Type': 'application/json' },
            }),
      );
    }),
  );
}

async function sitemap(): Promise<Response> {
  const context = new RouterContextProvider();
  context.set(serverContext, testServer().server);
  return loader({ context } as unknown as Parameters<typeof loader>[0]);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('browsePaths', () => {
  it('lists real entries under the page that lists them', () => {
    expect(browsePaths('/brands', [brand('a', true), brand('b', false)])).toEqual([
      '/brands',
      '/brands/b',
    ]);
  });

  it('leaves the list page out as well while everything on it is a sample', () => {
    expect(browsePaths('/collections', [collection('a', true)])).toEqual([]);
  });
});

describe('/sitemap.xml', () => {
  it('has the real brands and collections and none of the samples', async () => {
    stubApi({
      '/categories': { items: [] },
      '/brands': { items: [brand('northgate', false), brand('sample-brand', true)] },
      '/collections': { items: [collection('fit-a-door', false), collection('sample-set', true)] },
    });
    const response = await sitemap();
    const xml = await response.text();
    expect(response.status).toBe(200);
    for (const path of [
      '/brands',
      '/brands/northgate',
      '/collections',
      '/collections/fit-a-door',
    ]) {
      expect(xml).toContain(`<loc>http://127.0.0.1:5173${path}</loc>`);
    }
    expect(xml).not.toContain('sample');
  });

  it('is unavailable, and not shorter, when one of its lists cannot be read', async () => {
    stubApi({ '/categories': { items: [] }, '/brands': { items: [] } });
    const response = await sitemap();
    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });
});
