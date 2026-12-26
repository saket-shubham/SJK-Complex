import type { ProductDetail } from '@app/contracts';
import type { SiteSettings } from '~/server-context';

// Descriptions of a page for search engines, in the vocabulary of schema.org.
//
// They repeat what the page already says and add nothing: no rating, no review, no stock, no
// delivery time and no promise that something can be had. A sample product is never
// described, and a page that may not be indexed carries none of this (see
// components/catalogue/structured-data.tsx).

const CONTEXT = 'https://schema.org';

type JsonValue = string | number | JsonValue[] | { [key: string]: JsonValue };
export type StructuredDataObject = Record<string, JsonValue>;

/**
 * The text of a data block. Every `<` is written as `\u003c`, which JSON reads as the same
 * character: no name or description can then end the script element or open a comment in it.
 */
export function structuredDataText(data: StructuredDataObject): string {
  return JSON.stringify(data).replaceAll('<', '\\u003c');
}

const absolute = (site: SiteSettings, path: string): string => `${site.origin}${path}`;

/** Paise as the decimal text schema.org asks for: 24050 is "240.50". */
function decimalAmount(amountMinor: number): string {
  const digits = String(amountMinor).padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

/**
 * A product, with the code and price of the size the page shows. `sku` is that size: one on
 * sale, or one that is shown as unavailable. The price is left out where the page shows none:
 * for an unavailable size and for one sold on quotation only.
 *
 * `null` for a sample product. A stand-in picture is left out: it is not the store's to
 * publish (ADR 0028).
 */
export function productData(
  site: SiteSettings,
  product: ProductDetail,
  sku: string,
): StructuredDataObject | null {
  if (product.demo) return null;
  const url = absolute(site, `/p/${product.slug}`);
  const pictures = product.images.filter((image) => image.standIn !== true);
  const size = product.variants.find((variant) => variant.sku === sku);
  return {
    '@context': CONTEXT,
    '@type': 'Product',
    name: product.title,
    url,
    sku,
    ...(product.description !== '' ? { description: product.description } : {}),
    ...(product.brand !== null ? { brand: { '@type': 'Brand', name: product.brand.name } } : {}),
    ...(pictures.length > 0 ? { image: pictures.map((image) => absolute(site, image.url)) } : {}),
    ...(size !== undefined && size.saleMode === 'buy'
      ? {
          offers: {
            '@type': 'Offer',
            url,
            price: decimalAmount(size.price.amountMinor),
            priceCurrency: size.price.currency,
          },
        }
      : {}),
  };
}

/** One step of the path to a page: the crumbs a page's header shows. */
export interface DataCrumb {
  label: string;
  to?: string;
}

/**
 * The path from the home page to a page, as its breadcrumb shows it. `trail` is what the
 * page's header is given; its last entry is the page itself, whose address is `path`.
 */
export function breadcrumbData(
  site: SiteSettings,
  trail: readonly DataCrumb[],
  path: string,
): StructuredDataObject {
  const steps = [{ label: 'Home', to: '/' }, ...trail];
  return {
    '@context': CONTEXT,
    '@type': 'BreadcrumbList',
    itemListElement: steps.map((step, index) => {
      const to = index === steps.length - 1 ? path : step.to;
      return {
        '@type': 'ListItem',
        position: index + 1,
        name: step.label,
        ...(to !== undefined ? { item: absolute(site, to) } : {}),
      };
    }),
  };
}

/**
 * The products a page lists, in the order it lists them. Sample products are left out, and a
 * page that lists nothing else has no list: `null`.
 */
export function productListData(
  site: SiteSettings,
  name: string,
  products: readonly { slug: string; title: string; demo: boolean }[],
): StructuredDataObject | null {
  const real = products.filter((product) => !product.demo);
  if (real.length === 0) return null;
  return {
    '@context': CONTEXT,
    '@type': 'ItemList',
    name,
    itemListElement: real.map((product, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: product.title,
      url: absolute(site, `/p/${product.slug}`),
    })),
  };
}
