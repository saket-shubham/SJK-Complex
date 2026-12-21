import { STOCK_STATE_LABELS, type StockItem, type StockState } from '@app/contracts';
import { Link } from 'react-router';
import { StatusPill, type Tone } from '~/components/status-pill';
import { TEXT_LINK } from '~/components/ui/button';
import { Badge } from '~/components/ui/feedback';
import { keepUnitsTogether } from '~/lib/format';

const STATE_TONES: Record<StockState, Tone> = {
  in_stock: 'success',
  low: 'warning',
  out: 'danger',
};

/** How a stock record stands, as a label that does not rely on colour. */
export function StockStatePill({ state }: { state: StockState }) {
  return <StatusPill tone={STATE_TONES[state]}>{STOCK_STATE_LABELS[state]}</StatusPill>;
}

export interface FilterLink {
  to: string;
  label: string;
  current: boolean;
}

interface FilterLinksProps {
  /** Says what the links choose between, for screen readers: "Filter by state". */
  label: string;
  items: readonly FilterLink[];
}

/**
 * A row of links that choose one view of a list, or one page of a group of pages. They are
 * links, so the choice is in the address and works without scripts; the one that is open
 * says so to a screen reader.
 */
export function FilterLinks({ label, items }: FilterLinksProps) {
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap gap-2">
        {items.map((item) => (
          <li key={item.to}>
            <Link
              to={item.to}
              aria-current={item.current ? 'page' : undefined}
              className={`inline-flex min-h-11 items-center rounded-sm border px-3 font-semibold hover:bg-sunken ${
                item.current ? 'border-ink bg-sunken' : 'border-border-strong bg-surface'
              }`}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The pages of the inventory section. */
export function inventoryPages(current: 'stock' | 'untracked' | 'warehouses'): FilterLink[] {
  return [
    { to: '/admin/inventory', label: 'Stock records', current: current === 'stock' },
    {
      to: '/admin/inventory/untracked',
      label: 'Sizes without stock',
      current: current === 'untracked',
    },
    { to: '/admin/inventory/warehouses', label: 'Warehouses', current: current === 'warehouses' },
  ];
}

/** The pages of the delivery section. */
export function deliveryPages(current: 'pincodes' | 'methods'): FilterLink[] {
  return [
    { to: '/admin/delivery', label: 'PIN codes', current: current === 'pincodes' },
    {
      to: '/admin/delivery/methods',
      label: 'Methods and charges',
      current: current === 'methods',
    },
  ];
}

/** "M8 × 40 mm" after the title when the size has a name of its own. */
export function itemTitle(item: StockItem): string {
  return keepUnitsTogether(
    item.variantName === null ? item.productTitle : `${item.productTitle}, ${item.variantName}`,
  );
}

interface StockItemNameProps {
  item: StockItem;
  /** Where the name leads. The product's own staff page when left out. */
  to?: string;
}

/**
 * A size as a table names it: its title as a link, and "Demo product" in words for a sample
 * product, because its code is shown beside it.
 */
export function StockItemName({ item, to }: StockItemNameProps) {
  return (
    <>
      <Link to={to ?? `/admin/catalogue/${item.productId}`} className={TEXT_LINK}>
        {itemTitle(item)}
      </Link>
      {item.demo ? (
        <span className="ml-2">
          <Badge tone="demo">Demo product</Badge>
        </span>
      ) : null}
    </>
  );
}

/** A product code, in the type that tells a zero from a letter O. */
export function Sku({ children }: { children: string }) {
  return <span className="font-mono wrap-anywhere">{children}</span>;
}
