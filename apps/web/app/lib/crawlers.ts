import type { SiteSettings } from '~/server-context';

// What the site tells search engines outside its pages: robots.txt and sitemap.xml.

/**
 * Parts of the site that are never for search engines, even when the store is open: private
 * pages, pages that only make sense mid-purchase, and pages with no content of their own.
 */
export const NEVER_CRAWLED = [
  '/account',
  '/admin',
  '/api/',
  '/cart',
  '/checkout',
  '/order-confirmation',
  '/sandbox',
  '/login',
  '/logout',
  '/register',
  '/verify-email',
  '/forgot-password',
  '/reset-password',
  '/search',
  '/compare',
  '/status',
  '/design-system',
] as const;

/**
 * The text of robots.txt. While indexing is off (every demonstration build) it turns every
 * crawler away from everything.
 */
export function robotsTxt(site: SiteSettings): string {
  if (!site.indexing) {
    return [
      '# This is a demonstration build. It is not to be crawled or indexed.',
      'User-agent: *',
      'Disallow: /',
      '',
    ].join('\n');
  }
  return [
    'User-agent: *',
    ...NEVER_CRAWLED.map((path) => `Disallow: ${path}`),
    '',
    `Sitemap: ${site.origin}/sitemap.xml`,
    '',
  ].join('\n');
}

/**
 * The addresses of brands or collections that belong in the sitemap: the real ones, and the
 * page that lists them once it has a real one to list. Those pages use the same rule for
 * `indexable`; sample data is never offered to search engines.
 */
export function browsePaths(
  root: '/brands' | '/collections',
  entries: readonly { slug: string; demo: boolean }[],
): string[] {
  const real = entries.filter((entry) => !entry.demo);
  return real.length === 0 ? [] : [root, ...real.map((entry) => `${root}/${entry.slug}`)];
}

/** The five characters that must not appear as themselves in XML text. */
function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/**
 * The text of sitemap.xml for these paths. Each path starts with a slash. Only pages that
 * search engines may index belong in the list.
 */
export function sitemapXml(site: SiteSettings, paths: readonly string[]): string {
  const urls = paths.map((path) => `  <url><loc>${escapeXml(`${site.origin}${path}`)}</loc></url>`);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
}
