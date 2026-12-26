import { COMPARE_MAX_PRODUCTS, type CompareRow, type ProductSummary } from '@app/contracts';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { TEXT_LINK } from '~/components/ui/button';
import { Badge } from '~/components/ui/feedback';
import {
  carryComparison,
  compareChoice,
  compareHref,
  withoutProduct,
  type CompareChoice,
} from '~/lib/compare';
import { formatMoney, formatPack, formatPerPack, keepUnitsTogether } from '~/lib/format';
import { ProductPicture, SamplePictureBadge } from './product-picture';

const CHOICE_TEXT: Record<CompareChoice['state'], string> = {
  add: 'Compare',
  in: 'In your comparison',
  full: 'Comparison is full',
};

interface CompareLinkProps {
  product: Pick<ProductSummary, 'slug' | 'sku'>;
  /** The comparison under way, as `readComparison` read it from the address. */
  comparison: readonly string[];
}

/**
 * Opens the comparison with this product added to it. It is a link: the comparison lives in
 * the address and nothing is stored. The product's code is read out after the words, so that
 * the links of a list can be told apart.
 */
export function CompareLink({ product, comparison }: CompareLinkProps) {
  const { state, to } = compareChoice(comparison, product.slug);
  return (
    <Link to={to} className={`${TEXT_LINK} inline-flex min-h-11 min-w-11 items-center text-sm`}>
      {CHOICE_TEXT[state]}
      <span className="sr-only">: {product.sku}</span>
    </Link>
  );
}

/** Says on a list or a product page that a comparison is under way, with the way back to it. */
export function ComparisonUnderWay({ comparison }: { comparison: readonly string[] }) {
  if (comparison.length === 0) return null;
  const count = comparison.length;
  return (
    <p
      className="rounded-lg border border-border bg-sunken px-4 py-2"
      data-testid="comparison-under-way"
    >
      You are comparing {count} {count === 1 ? 'product' : 'products'}.{' '}
      {count < COMPARE_MAX_PRODUCTS
        ? 'Use a product’s “Compare” link to add it. '
        : 'No more fit side by side. '}
      <Link
        to={compareHref(comparison)}
        className={`${TEXT_LINK} inline-flex min-h-11 items-center`}
      >
        Back to the comparison
      </Link>
    </p>
  );
}

const LABEL_CELL =
  'sticky left-0 z-10 w-32 border-r border-border bg-surface px-3 py-3 align-top font-semibold sm:w-44 sm:px-4';
const CELL = 'px-3 py-3 align-top sm:px-4';

function price(product: ProductSummary) {
  if (product.saleMode === 'quote_only') return 'Price on quotation';
  return (
    <>
      <span className="font-heading text-xl font-semibold">{formatMoney(product.price)}</span>{' '}
      <span className="text-sm text-ink-muted">
        {formatPerPack(product.pack)}
        {product.demo ? ', demo price' : ''}
      </span>
    </>
  );
}

interface CompareTableProps {
  products: readonly ProductSummary[];
  rows: readonly CompareRow[];
}

/**
 * Products side by side: a column for each, and a row for each specification.
 *
 * On a narrow screen the table scrolls sideways inside its own frame, which can be reached
 * and scrolled from the keyboard, and the page stays still. The names of the rows stay at the
 * left edge meanwhile, so a value never loses its name.
 *
 * Prices and packs are those of the products' cards, and a specification is the text the
 * server sent. Nothing is ranked and nothing about stock is said.
 */
export function CompareTable({ products, rows }: CompareTableProps) {
  const slugs = products.map((product) => product.slug);
  const facts: readonly { label: string; cell: (product: ProductSummary) => ReactNode }[] = [
    { label: 'Price', cell: price },
    {
      label: 'Pack',
      cell: (product) => (
        <>
          {formatPack(product.pack)}
          {product.variantCount > 1 ? (
            <span className="block text-sm text-ink-muted">
              One of {product.variantCount} options
            </span>
          ) : null}
        </>
      ),
    },
    {
      label: 'Product code',
      cell: (product) => <span className="font-mono text-sm wrap-anywhere">{product.sku}</span>,
    },
    { label: 'Category', cell: (product) => product.category.name },
    {
      label: 'Brand',
      cell: (product) =>
        product.brand?.name ?? <span className="text-ink-muted">Not specified</span>,
    },
  ];

  return (
    <div
      role="region"
      aria-label="Products side by side"
      tabIndex={0}
      className="relative overflow-x-auto rounded-lg border border-border bg-surface"
      data-testid="comparison"
    >
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">
          The products you chose, with the price and the specifications of each
        </caption>
        <thead>
          <tr>
            <th scope="col" className={LABEL_CELL}>
              Product
            </th>
            {products.map((product) => (
              <th key={product.slug} scope="col" className={`${CELL} font-normal`}>
                <div className="min-w-36 sm:min-w-44">
                  <div className="rounded-sm bg-sunken p-3">
                    <ProductPicture product={product} eager />
                  </div>
                  {product.demo || product.image?.standIn === true ? (
                    <p className="mt-2 flex flex-wrap gap-1">
                      {product.demo ? <Badge tone="demo">Demo product</Badge> : null}
                      <SamplePictureBadge image={product.image} />
                    </p>
                  ) : null}
                  <Link
                    to={carryComparison(`/p/${product.slug}`, slugs)}
                    className={`${TEXT_LINK} mt-1 inline-flex min-h-11 items-center wrap-anywhere`}
                  >
                    {keepUnitsTogether(product.title)}
                  </Link>
                  <Link
                    to={compareHref(withoutProduct(slugs, product.slug))}
                    className={`${TEXT_LINK} flex min-h-11 w-fit min-w-11 items-center text-sm`}
                  >
                    Remove<span className="sr-only">: {product.sku}</span>
                  </Link>
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {facts.map((fact) => (
            <tr key={fact.label} className="border-t border-border">
              <th scope="row" className={LABEL_CELL}>
                {fact.label}
              </th>
              {products.map((product) => (
                <td key={product.slug} className={CELL}>
                  {fact.cell(product)}
                </td>
              ))}
            </tr>
          ))}
          {rows.map((row) => (
            <tr
              // The API sends two rows for one code when the label or the unit differ.
              key={JSON.stringify([row.code, row.label, row.unit])}
              className="border-t border-border"
            >
              <th scope="row" className={`${LABEL_CELL} wrap-anywhere`}>
                {row.label}
                {row.unit !== null ? (
                  <span className="font-normal text-ink-muted"> ({row.unit})</span>
                ) : null}
              </th>
              {row.cells.map((cell, index) => (
                <td
                  key={products[index]?.slug ?? index}
                  className={`${CELL} wrap-anywhere ${cell.values.length === 0 ? 'text-ink-muted' : ''}`}
                >
                  {cell.text}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
