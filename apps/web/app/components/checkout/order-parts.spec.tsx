import type { BasketDeliveryOption } from '@app/contracts';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { readableText } from '~/test/readable-text';
import {
  BasketMethods,
  LineIdentity,
  methodLine,
  OrderLines,
  packsText,
  Totals,
  unitPriceText,
  type LineFacts,
} from './order-parts';

const inr = (rupees: number) => ({
  amountMinor: Math.round(rupees * 100),
  currency: 'INR' as const,
});

const LINE: LineFacts = {
  sku: 'DEMO-FF-5001',
  title: 'Hex bolt M8 × 40 mm',
  variantName: 'M8 × 40 mm',
  pack: { quantity: 10, unit: 'piece' },
  demo: true,
  quantity: 3,
  unitPrice: inr(180),
  lineTotal: inr(540),
};
const REAL: LineFacts = { ...LINE, sku: 'HNG-100-SS', demo: false, variantName: null };

const METHOD: BasketDeliveryOption = {
  code: 'PARCEL',
  name: 'Parcel carrier',
  demo: false,
  fits: 'yes',
  charges: [
    { fromOrderValue: inr(0), charge: inr(80) },
    { fromOrderValue: inr(2000), charge: inr(0) },
  ],
  charge: inr(80),
  selectable: true,
};

describe('packsText', () => {
  it('counts packs in words', () => {
    expect(packsText(1)).toBe('1 pack');
    expect(packsText(12)).toBe('12 packs');
  });
});

describe('unitPriceText', () => {
  it('says what the price buys, and that a sample price is one', () => {
    expect(unitPriceText(LINE)).toBe('₹180 per pack of 10, demo price');
    expect(unitPriceText(REAL)).toBe('₹180 per pack of 10');
  });

  it('states no price for a size that is no longer sold', () => {
    expect(unitPriceText({ ...LINE, unitPrice: null, lineTotal: null })).toBeNull();
  });
});

describe('LineIdentity', () => {
  it('shows the name, the size, the pack and the code', () => {
    const { container } = render(<LineIdentity line={LINE} />);
    const text = readableText(container).replace(/\u00a0/g, ' ');
    expect(text).toContain('Hex bolt M8 × 40 mm');
    expect(text).toContain('M8 × 40 mm · Pack of 10');
    expect(text).toContain('Product code DEMO-FF-5001');
  });

  it('says "Demo product" in words beside a sample product’s code, and not beside a real one', () => {
    const { unmount } = render(<LineIdentity line={LINE} />);
    expect(screen.getByText('Demo product')).toBeInTheDocument();
    unmount();

    render(<LineIdentity line={REAL} />);
    expect(screen.queryByText('Demo product')).toBeNull();
  });
});

describe('OrderLines', () => {
  it('shows each line with its quantity, the price of one pack and the amount the server gave', () => {
    render(<OrderLines lines={[LINE, REAL]} />);
    const rows = within(screen.getByTestId('order-lines')).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(readableText(rows[0] as HTMLElement)).toContain(
      '3 packs at ₹180 per pack of 10, demo price',
    );
    expect(within(rows[0] as HTMLElement).getByTestId('line-total')).toHaveTextContent('₹540');
  });

  it('shows the amount it was given, never one worked out from the quantity and the price', () => {
    // A line whose amount is not quantity times price: the page shows the server's figure.
    render(<OrderLines lines={[{ ...LINE, lineTotal: inr(500) }]} />);
    expect(screen.getByTestId('line-total')).toHaveTextContent('₹500');
  });

  it('says "No price" for a line that has none', () => {
    render(<OrderLines lines={[{ ...LINE, unitPrice: null, lineTotal: null }]} />);
    expect(screen.getByTestId('line-total')).toHaveTextContent('No price');
  });
});

describe('Totals', () => {
  it('shows the goods, the delivery charge with its method, and the total', () => {
    render(
      <Totals subtotal={inr(540)} delivery={inr(80)} total={inr(620)} method="Parcel carrier" />,
    );
    expect(screen.getByTestId('subtotal')).toHaveTextContent('₹540');
    expect(screen.getByText('Delivery (Parcel carrier)')).toBeInTheDocument();
    expect(screen.getByTestId('delivery-charge')).toHaveTextContent('₹80');
    expect(screen.getByTestId('order-total')).toHaveTextContent('₹620');
  });

  it('says "Not known yet" for the charge and the total until a method is chosen', () => {
    render(<Totals subtotal={inr(540)} delivery={null} total={null} />);
    expect(screen.getByTestId('delivery-charge')).toHaveTextContent('Not known yet');
    expect(screen.getByTestId('order-total')).toHaveTextContent('Not known yet');
  });

  it('calls a charge of zero "No charge", never "free"', () => {
    const { container } = render(
      <Totals subtotal={inr(2500)} delivery={inr(0)} total={inr(2500)} />,
    );
    expect(screen.getByTestId('delivery-charge')).toHaveTextContent('No charge');
    expect(readableText(container)).not.toMatch(/\bfree\b/i);
  });

  it('says that tax is not shown and that this is not a tax invoice', () => {
    const { container } = render(
      <Totals subtotal={inr(540)} delivery={inr(80)} total={inr(620)} />,
    );
    const text = readableText(container);
    expect(text).toContain('Tax Not shown');
    expect(text).toContain('This summary is not a tax invoice.');
    expect(text).not.toMatch(/GST|inclusive|incl\./i);
  });
});

describe('methodLine', () => {
  it('says the charge for an order of this value', () => {
    expect(methodLine(METHOD)).toBe('₹80 for an order of this value.');
    expect(methodLine({ ...METHOD, charge: inr(0) })).toBe(
      'No delivery charge for an order of this value.',
    );
  });

  it('says why the order cannot go by a method', () => {
    expect(methodLine({ ...METHOD, fits: 'too_heavy', selectable: false })).toBe(
      'This order is heavier than this method takes.',
    );
    expect(methodLine({ ...METHOD, fits: 'too_long', selectable: false })).toBe(
      'An item in this order is longer than this method takes.',
    );
    expect(methodLine({ ...METHOD, fits: 'unknown', selectable: false })).toMatch(
      /cannot tell whether the order fits/,
    );
    expect(methodLine({ ...METHOD, charge: null, selectable: false })).toBe(
      'No charge is set for an order of this value.',
    );
  });
});

describe('BasketMethods', () => {
  it('lists each method with its charge, or says that it cannot be used and why', () => {
    render(
      <BasketMethods
        methods={[
          { ...METHOD, demo: true },
          { ...METHOD, code: 'GOODS', name: 'Goods carrier', fits: 'too_heavy', selectable: false },
        ]}
      />,
    );
    const rows = within(screen.getByTestId('basket-methods')).getAllByRole('listitem');
    expect(rows.map((row) => row.dataset.selectable)).toEqual(['yes', 'no']);
    expect(readableText(rows[0] as HTMLElement)).toBe(
      'Parcel carrier Demo ₹80 for an order of this value.',
    );
    expect(readableText(rows[1] as HTMLElement)).toBe(
      'Goods carrier Cannot be used: This order is heavier than this method takes.',
    );
  });

  it('states no delivery time and never says "free"', () => {
    const { container } = render(<BasketMethods methods={[{ ...METHOD, charge: inr(0) }]} />);
    const text = readableText(container);
    expect(text).not.toMatch(/\bfree\b/i);
    expect(text).not.toMatch(/\bdays?\b|\bhours?\b|\bby (mon|tue|wed|thu|fri|sat|sun)/i);
  });
});
