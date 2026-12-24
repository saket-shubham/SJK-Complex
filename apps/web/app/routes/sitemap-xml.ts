import { getBrands } from '~/lib/brands.server';
import { getAllCategories } from '~/lib/catalogue.server';
import { getCollections } from '~/lib/collections.server';
import { browsePaths, sitemapXml } from '~/lib/crawlers';
import { serverContext } from '~/server-context';
import { SEGMENTS } from '~/site/navigation';
import { POLICIES } from '~/site/policies';
import type { Route } from './+types/sitemap-xml';

/**
 * /sitemap.xml: the pages a search engine may index, which are the ones whose own tags say
 * `indexable`. Draft policies, sample brands and collections, demo products, search results
 * and planned pages are left out.
 *
 * It is served even while indexing is switched off. robots.txt then keeps crawlers away, and
 * the list is there to be checked before the switch is turned on.
 */
export async function loader({ context }: Route.LoaderArgs) {
  const server = context.get(serverContext);
  const [categories, brands, collections] = await Promise.all([
    getAllCategories(server),
    getBrands(server),
    getCollections(server),
  ]);

  // A sitemap without one of its lists would tell search engines that those pages are gone.
  if (categories.status !== 'ok' || brands.status !== 'ok' || collections.status !== 'ok') {
    return new Response('The sitemap is temporarily unavailable.\n', {
      status: 503,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'Retry-After': '120',
      },
    });
  }

  const paths = [
    '/',
    '/categories',
    ...categories.data.map((category) => `/c/${category.slug}`),
    ...SEGMENTS.map((segment) => segment.to),
    ...browsePaths('/brands', brands.data),
    ...browsePaths('/collections', collections.data),
    '/business',
    '/help',
    '/contact',
    ...POLICIES.filter((policy) => policy.approved).map((policy) => `/policy/${policy.slug}`),
  ];

  return new Response(sitemapXml(server.site, paths), {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
