import type { ProductDetail, ProductSummary } from '@app/contracts';
import { useMatches } from 'react-router';
import { isIndexed, siteOf } from '~/lib/seo';
import {
  breadcrumbData,
  productData,
  productListData,
  structuredDataText,
  type DataCrumb,
  type StructuredDataObject,
} from '~/lib/structured-data';

// Structured data on a page: a block of JSON for search engines that shows nothing.
//
// It is there only on a page that may be indexed, by the same two switches as the page's
// robots tag: the site's and the page's own.

/**
 * One block. The JSON is the element's text, in which every `<` is written as `\u003c`. A
 * browser does not run a script element of this type, so the Content Security Policy has
 * nothing to allow for it and it needs no nonce.
 */
export function StructuredData({ data }: { data: StructuredDataObject | null }) {
  if (data === null) return null;
  return <script type="application/ld+json">{structuredDataText(data)}</script>;
}

/** The site's settings when this page may be indexed, and nothing otherwise. */
function useIndexedSite(indexable: boolean) {
  const site = siteOf(useMatches());
  return site !== undefined && isIndexed(site, indexable) ? site : undefined;
}

/** A real product, with the price of the size on show. Nothing for a sample product. */
export function ProductStructuredData({
  product,
  sku,
  trail,
}: {
  product: ProductDetail;
  /** The product code of the size the page shows. */
  sku: string;
  trail: readonly DataCrumb[];
}) {
  const site = useIndexedSite(!product.demo);
  if (site === undefined) return null;
  return (
    <>
      <StructuredData data={productData(site, product, sku)} />
      <StructuredData data={breadcrumbData(site, trail, `/p/${product.slug}`)} />
    </>
  );
}

interface PageStructuredDataProps {
  /** What the page passes to `pageMeta` as `indexable`. */
  indexable: boolean;
  /** The page's own address, as its canonical link has it. */
  path: string;
  /** What the page's header is given. */
  trail: readonly DataCrumb[];
  /** The products the page lists, for a page that is a list of its own. */
  list?: { name: string; products: readonly ProductSummary[] };
}

/** The path to a category, brand or collection and, where asked for, what it lists. */
export function PageStructuredData({ indexable, path, trail, list }: PageStructuredDataProps) {
  const site = useIndexedSite(indexable);
  if (site === undefined) return null;
  return (
    <>
      <StructuredData data={breadcrumbData(site, trail, path)} />
      {list !== undefined ? (
        <StructuredData data={productListData(site, list.name, list.products)} />
      ) : null}
    </>
  );
}
