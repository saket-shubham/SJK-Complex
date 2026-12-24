import {
  deliveryRefusalText,
  type BasketDeliveryOption,
  type Money,
  type Pack,
} from '@app/contracts';
import type { ReactNode } from 'react';
import { Badge } from '~/components/ui/feedback';
import { formatMoney, formatPack, formatPerPack, keepUnitsTogether } from '~/lib/format';

// The parts the cart, the checkout and a placed order share: a line of goods, the amounts
// and the delivery methods. They draw what the server sent and work nothing out themselves:
// no price is multiplied and no total is added up in the browser.

/** What a line shows, whether it is in a cart, at checkout or in a placed order. */
export interface LineFacts {
  sku: string;
  title: string;
  variantName: string | null;
  pack: Pack;
  demo: boolean;
  quantity: number;
  /** `null` for a size that is no longer sold: the store states no price for it. */
  unitPrice: Money | null;
  lineTotal: Money | null;
  /** The line is charged at a price kept for verified businesses. */
  businessPrice?: boolean;
}

/** "3 packs" or "1 pack". */
export function packsText(quantity: number): string {
  return `${quantity} ${quantity === 1 ? 'pack' : 'packs'}`;
}

/**
 * The name, size and code of what a line is for. A sample product says so in words, here
 * as everywhere its code is shown.
 */
export function LineIdentity({ line, title }: { line: LineFacts; title?: ReactNode }) {
  const pack = formatPack(line.pack);
  // A size that is told from the others by its pack alone is named after the pack: once is enough.
  const size = line.variantName !== null && line.variantName !== pack ? line.variantName : null;
  return (
    <div className="min-w-0">
      <p className="font-semibold wrap-anywhere">{title ?? keepUnitsTogether(line.title)}</p>
      <p className="text-ink-muted">
        {size !== null ? `${keepUnitsTogether(size)} · ` : ''}
        {pack}
      </p>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className="text-ink-muted">Product code</span>
        <span className="font-mono wrap-anywhere">{line.sku}</span>
        {line.demo ? <Badge tone="demo">Demo product</Badge> : null}
        {line.businessPrice === true ? <Badge>Business price</Badge> : null}
      </p>
    </div>
  );
}

/** "₹180.00 per pack of 2, demo price". */
export function unitPriceText(line: LineFacts): string | null {
  if (line.unitPrice === null) return null;
  return `${formatMoney(line.unitPrice)} ${formatPerPack(line.pack)}${line.demo ? ', demo price' : ''}`;
}

/**
 * The goods of an order that is being confirmed or has been placed: one row for each line,
 * with the quantity, the price of one pack and the line's amount as the server gave them.
 */
export function OrderLines({ lines }: { lines: readonly LineFacts[] }) {
  return (
    <ul className="divide-y divide-border" data-testid="order-lines">
      {lines.map((line) => (
        <li
          key={line.sku}
          className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 py-3"
        >
          <LineIdentity line={line} />
          <div className="text-right max-sm:w-full max-sm:text-left">
            <p>
              {packsText(line.quantity)}
              {line.unitPrice !== null ? ` at ${unitPriceText(line) ?? ''}` : ''}
            </p>
            <p className="font-semibold" data-testid="line-total">
              {line.lineTotal === null ? 'No price' : formatMoney(line.lineTotal)}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

interface TotalsProps {
  subtotal: Money;
  /** `null`: not known yet, because no delivery method is chosen. */
  delivery: Money | null;
  /** `null` while the delivery charge is. */
  total: Money | null;
  /** The name of the delivery method, when one is chosen. */
  method?: string | undefined;
}

/**
 * The amounts of an order, as the server added them up. Tax has a row that says it is not
 * shown: the store has no approved tax treatment, and leaving the row out would let the
 * total be read as including tax.
 */
export function Totals({ subtotal, delivery, total, method }: TotalsProps) {
  const row = 'flex items-baseline justify-between gap-4 py-2';
  return (
    <div>
      <dl className="divide-y divide-border" data-testid="totals">
        <div className={row}>
          <dt>Goods</dt>
          <dd className="font-semibold" data-testid="subtotal">
            {formatMoney(subtotal)}
          </dd>
        </div>
        <div className={row}>
          <dt>Delivery{method !== undefined ? ` (${method})` : ''}</dt>
          <dd className="font-semibold" data-testid="delivery-charge">
            {delivery === null ? (
              <span className="font-normal text-ink-muted">Not known yet</span>
            ) : delivery.amountMinor === 0 ? (
              'No charge'
            ) : (
              formatMoney(delivery)
            )}
          </dd>
        </div>
        <div className={row}>
          <dt>Tax</dt>
          <dd className="text-ink-muted">Not shown</dd>
        </div>
        <div className={`${row} text-lg`}>
          <dt className="font-semibold">Total</dt>
          <dd className="font-heading text-2xl font-semibold" data-testid="order-total">
            {total === null ? (
              <span className="font-sans text-base font-normal text-ink-muted">Not known yet</span>
            ) : (
              formatMoney(total)
            )}
          </dd>
        </div>
      </dl>
      <p className="mt-2 max-w-prose text-sm text-ink-muted">
        Tax is not worked out or shown: the store has not set up its tax treatment yet. This summary
        is not a tax invoice.
      </p>
    </div>
  );
}

/** What a method costs for this basket, or why the basket cannot go by it. */
export function methodLine(method: BasketDeliveryOption): string {
  const refusal = deliveryRefusalText(method);
  if (refusal !== null) return refusal;
  if (method.charge === null) return 'No charge is set for an order of this value.';
  return method.charge.amountMinor === 0
    ? 'No delivery charge for an order of this value.'
    : `${formatMoney(method.charge)} for an order of this value.`;
}

/**
 * The delivery methods for a whole basket, each with its charge or the reason the basket
 * cannot go by it. It states no delivery time, because the store has none to state.
 */
export function BasketMethods({ methods }: { methods: readonly BasketDeliveryOption[] }) {
  return (
    <ul className="mt-3 space-y-3" data-testid="basket-methods">
      {methods.map((method) => (
        <li
          key={method.code}
          className="rounded-sm border border-border bg-surface p-3"
          data-selectable={method.selectable ? 'yes' : 'no'}
        >
          <p className="font-semibold">
            {method.name}
            {method.demo ? (
              <span className="ml-2">
                <Badge tone="demo">Demo</Badge>
              </span>
            ) : null}
          </p>
          <p className={method.selectable ? 'mt-1' : 'mt-1 text-ink-muted'}>
            {method.selectable ? methodLine(method) : `Cannot be used: ${methodLine(method)}`}
          </p>
        </li>
      ))}
    </ul>
  );
}
