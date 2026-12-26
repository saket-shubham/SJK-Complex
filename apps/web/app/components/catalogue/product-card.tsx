import type { ProductSummary } from '@app/contracts';
import { Link } from 'react-router';
import { LINK_CARD, STRETCHED_LINK } from '~/components/ui/card';
import { Badge } from '~/components/ui/feedback';
import { carryComparison } from '~/lib/compare';
import { formatMoney, formatPack, formatPerPack, keepUnitsTogether } from '~/lib/format';
import { CompareLink } from './compare';
import { ProductPicture, SamplePictureBadge } from './product-picture';

interface ProductCardProps {
  product: ProductSummary;
  /** The heading level that fits the page's outline where the card is used. */
  heading?: 'h2' | 'h3';
  /** The comparison under way, which the card's link carries to the product's page. */
  comparison?: readonly string[] | undefined;
  /** The picture loads at once: for a card on the screen when the page opens. */
  eager?: boolean;
}

/**
 * One product in a list.
 *
 * It shows only what the API sent: name, brand, code, pack and price. Where a product comes
 * in several sizes or packs, these are the first one's, and the card says how many there
 * are. There is no stock line, rating or delivery promise, because none of those exists yet,
 * and a demo product is labelled as one. The picture is the product's photograph, or the
 * category's drawing where it has none; one that is not the store's own is labelled.
 */
export function ProductCard({
  product,
  heading: Heading = 'h3',
  comparison = [],
  eager = false,
}: ProductCardProps) {
  return (
    <article className={`${LINK_CARD} h-full`}>
      <div className="rounded-t-lg bg-sunken p-2 sm:p-3">
        {/* The labels have a line of their own: they must not sit on the picture. */}
        <p className="mb-2 flex min-h-6 flex-wrap gap-1">
          {product.demo ? <Badge tone="demo">Demo</Badge> : null}
          <SamplePictureBadge image={product.image} />
        </p>
        <ProductPicture product={product} eager={eager} />
      </div>
      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <p className="text-xs text-ink-muted">{product.category.name}</p>
        {/* Headings are balanced across their lines by default. A product name reads better
            filled line by line: balancing tends to part a size from its unit. A run of sizes
            that is kept together ("900 × 300 × 1500 mm") can be wider than a card on a
            phone: there it breaks, and does not stick out of the card. */}
        <Heading className="mt-1 font-sans text-base leading-snug font-semibold text-wrap wrap-anywhere">
          <Link to={carryComparison(`/p/${product.slug}`, comparison)} className={STRETCHED_LINK}>
            {keepUnitsTogether(product.title)}
          </Link>
        </Heading>
        {product.brand !== null ? (
          <p className="mt-1 text-xs text-ink-muted">{product.brand.name}</p>
        ) : null}
        <p className="mt-1 font-mono text-xs text-ink-muted">Code {product.sku}</p>
        <div className="mt-auto pt-3">
          <p className="text-sm text-ink-muted">{formatPack(product.pack)}</p>
          {product.saleMode === 'quote_only' ? (
            <p className="font-heading text-xl leading-tight font-semibold">Price on quotation</p>
          ) : (
            <>
              <p className="font-heading text-2xl leading-tight font-semibold">
                {formatMoney(product.price)}
              </p>
              <p className="text-sm text-ink-muted">
                {formatPerPack(product.pack)}
                {product.demo ? ', demo price' : ''}
              </p>
            </>
          )}
          {product.variantCount > 1 ? (
            <p className="mt-1 text-sm text-ink-muted">One of {product.variantCount} options</p>
          ) : null}
        </div>
      </div>
    </article>
  );
}

/**
 * Products as a grid: two to a row on a phone, three on a tablet, four on a wide screen.
 * Given the comparison under way (an empty list when there is none), each product has a
 * "Compare" link under its card. `leading` marks the page's main list: the pictures of its
 * first row load at once, all others when they are scrolled to.
 */
export function ProductGrid({
  products,
  heading,
  comparison,
  leading = false,
}: {
  products: readonly ProductSummary[];
  heading?: 'h2' | 'h3';
  comparison?: readonly string[];
  leading?: boolean;
}) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
      {products.map((product, index) => (
        <li
          key={product.slug}
          className={comparison === undefined ? undefined : 'grid grid-rows-[1fr_auto]'}
        >
          <ProductCard
            product={product}
            heading={heading}
            comparison={comparison}
            eager={leading && index < 4}
          />
          {comparison !== undefined ? (
            <CompareLink product={product} comparison={comparison} />
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** Grey shapes of a product grid, shown while results are on their way. */
export function ProductGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div
      aria-hidden="true"
      className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4"
    >
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="rounded-lg border border-border bg-surface">
          <div className="aspect-4/3 animate-pulse rounded-t-lg bg-sunken" />
          <div className="space-y-2 p-3 sm:p-4">
            <div className="h-3 w-1/2 animate-pulse rounded-sm bg-sunken" />
            <div className="h-4 w-full animate-pulse rounded-sm bg-sunken" />
            <div className="h-4 w-2/3 animate-pulse rounded-sm bg-sunken" />
            <div className="h-7 w-1/3 animate-pulse rounded-sm bg-sunken" />
          </div>
        </div>
      ))}
    </div>
  );
}
