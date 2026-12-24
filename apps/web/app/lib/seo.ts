import type { MetaDescriptor } from 'react-router';
import type { SiteSettings } from '~/server-context';
import { SITE_DESCRIPTION, SITE_NAME } from './site';

/** The picture shown when a page is shared. An original drawing, 1200 by 630 pixels. */
export const SHARE_IMAGE = { path: '/share-image.png', width: 1200, height: 630 } as const;

const NO_INDEX = 'noindex, nofollow';

export interface PageMeta {
  /** The page's own title, without the site name. Leave out on the home page. */
  title?: string;
  description?: string;
  /**
   * The page's canonical address, starting with a slash and without a query string. Leave it
   * out on pages that have no single address worth pointing search engines to.
   */
  path?: string;
  /**
   * Whether this page may be indexed once the site allows indexing at all. A page that is a
   * draft, a placeholder, a search result or private stays false.
   */
  indexable?: boolean;
}

/**
 * Whether a page may be indexed: the site's switch (SEARCH_INDEXING) and the page's own must
 * both be on. The robots tag and the structured data of a page both follow this.
 */
export function isIndexed(site: SiteSettings | undefined, indexable: boolean): boolean {
  return site?.indexing === true && indexable;
}

/**
 * The head tags of a page: title, description, what search engines may do, the canonical
 * address and the share preview.
 *
 * Two switches must both be on for a page to be indexed: the site's (SEARCH_INDEXING, off for
 * every demonstration build) and the page's own `indexable`.
 */
export function pageMeta(site: SiteSettings | undefined, page: PageMeta): MetaDescriptor[] {
  const title = page.title === undefined ? SITE_NAME : `${page.title} | ${SITE_NAME}`;
  const description = page.description ?? SITE_DESCRIPTION;
  const indexed = isIndexed(site, page.indexable === true);

  const tags: MetaDescriptor[] = [
    { title },
    { name: 'description', content: description },
    { name: 'robots', content: indexed ? 'index, follow' : NO_INDEX },
    { property: 'og:site_name', content: SITE_NAME },
    { property: 'og:type', content: 'website' },
    { property: 'og:locale', content: 'en_IN' },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { name: 'twitter:card', content: 'summary_large_image' },
  ];

  // Absolute addresses need the site's public origin. Without it they are left out, which is
  // better than pointing somewhere wrong.
  if (site !== undefined) {
    tags.push(
      { property: 'og:image', content: `${site.origin}${SHARE_IMAGE.path}` },
      { property: 'og:image:width', content: String(SHARE_IMAGE.width) },
      { property: 'og:image:height', content: String(SHARE_IMAGE.height) },
      {
        property: 'og:image:alt',
        content: `${SITE_NAME}: a drawing of a door hinge with its dimensions`,
      },
    );
    if (page.path !== undefined) {
      const url = `${site.origin}${page.path}`;
      tags.push(
        { tagName: 'link', rel: 'canonical', href: url },
        { property: 'og:url', content: url },
      );
    }
  }

  return tags;
}

/** What `meta` functions receive as `matches`, reduced to the part read here. */
type MatchLike = { id: string; loaderData?: unknown } | undefined;

function isSiteSettings(value: unknown): value is SiteSettings {
  if (typeof value !== 'object' || value === null) return false;
  const { origin, indexing } = value as Record<string, unknown>;
  return typeof origin === 'string' && typeof indexing === 'boolean';
}

/**
 * The site settings the root loader returned, read from a `meta` function's `matches`.
 * Undefined when the root loader's data is not there, as on some error pages.
 */
export function siteOf(matches: readonly MatchLike[]): SiteSettings | undefined {
  const root = matches.find((match) => match?.id === 'root');
  if (typeof root?.loaderData !== 'object' || root.loaderData === null) return undefined;
  const { site } = root.loaderData as { site?: unknown };
  return isSiteSettings(site) ? site : undefined;
}
