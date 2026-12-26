import type { ProductSummary } from '@app/contracts';
import { Link } from 'react-router';
import { STRETCHED_LINK } from '~/components/ui/card';
import { formatMoney, formatPack, keepUnitsTogether } from '~/lib/format';
import {
  DEMO_PRICE_NOTE,
  DEMO_WORD,
  packPicture,
  QUOTATION_NOTE,
  storyPlaceOf,
} from '~/lib/landing';
import { SAMPLE_PICTURE } from '~/lib/pictures';
import type { PackSymbol as SymbolName } from '~/site/landing-story';
import { PackSymbol } from './pack-symbols';

/** The drawing, or a plain box for a category that has none. */
export function SymbolOrBox({ symbol }: { symbol: SymbolName | null }) {
  if (symbol !== null) return <PackSymbol name={symbol} />;
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100">
      <path d="M14 26h72v56H14z M14 42h72" fill="none" stroke="currentColor" strokeWidth="6" />
    </svg>
  );
}

/** From how many pieces on each size of drawing is used (shop.css has the sizes). */
const RANGES = [
  [31, 'kps-pack-c31'],
  [21, 'kps-pack-c21'],
  [13, 'kps-pack-c13'],
  [7, 'kps-pack-c7'],
  [5, 'kps-pack-c5'],
  [3, 'kps-pack-c3'],
  [2, 'kps-pack-c2'],
] as const;

/** The class that lays out so many pieces inside the picture. */
export function packLayout(pieces: number): string {
  return RANGES.find(([from]) => pieces >= from)?.[1] ?? 'kps-pack-c1';
}

/**
 * One product on the pegboard: the pieces of one pack, drawn one by one where the product has
 * a drawing of its own. Orange stands for a fitting of the cabinet above. A product with a
 * photograph shows that instead.
 */
export function PackTile({ product }: { product: ProductSummary }) {
  const { symbol, pieces } = packPicture(product);
  const place = storyPlaceOf(product.slug);
  const quoted = product.saleMode === 'quote_only';
  const drawn = pieces ?? 1;
  return (
    <article className="kps-tile">
      {product.image !== undefined ? (
        <img
          src={product.image.url}
          alt=""
          width={product.image.width}
          height={product.image.height}
          loading="lazy"
          decoding="async"
          className="kps-tile-photo"
        />
      ) : (
        <div
          aria-hidden="true"
          className={`kps-pack kps-pegboard ${packLayout(drawn)} ${place === null ? '' : 'kps-pack-story'}`.trimEnd()}
        >
          {Array.from({ length: drawn }, (_, index) => (
            <SymbolOrBox key={index} symbol={symbol} />
          ))}
        </div>
      )}
      <div aria-hidden="true" className="kps-tile-ply" />
      {product.demo ? <p className="kps-tile-demo">{DEMO_WORD}</p> : null}
      {product.image?.standIn === true ? <p className="kps-tile-demo">{SAMPLE_PICTURE}</p> : null}
      <p className="kps-tile-pack">{formatPack(product.pack)}</p>
      <h3 className="kps-tile-title">
        <Link to={`/p/${product.slug}`} className={STRETCHED_LINK}>
          {keepUnitsTogether(product.title)}
        </Link>
      </h3>
      <p className="kps-tile-small">Code {product.sku}</p>
      <p className="kps-tile-price">
        {quoted ? (
          <strong className="kps-tile-quoted">{QUOTATION_NOTE}</strong>
        ) : (
          <>
            <strong>{formatMoney(product.price)}</strong>
            {product.demo ? <span className="kps-tile-small">, {DEMO_PRICE_NOTE}</span> : null}
          </>
        )}
      </p>
      {product.variantCount > 1 ? (
        <p className="kps-tile-small">One of {product.variantCount} options</p>
      ) : null}
      {place !== null ? (
        <p className="kps-tile-place">
          <Link to={place.to}>{place.text}</Link>
        </p>
      ) : null}
    </article>
  );
}
