import { NOT_SPECIFIED_TEXT, type ProductSummary, type ProductVariant } from '@app/contracts';
import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';
import { KEEP_INTENTS } from '~/lib/saved-forms';
import type { ProductSaves } from '~/lib/saved.server';
import { readableText } from '~/test/readable-text';
import { CompareLink, CompareTable, ComparisonUnderWay } from './compare';
import { ProductGrid } from './product-card';
import { KeepForLater } from './save-controls';

const inRouter = (element: ReactNode) => {
  const Stub = createRoutesStub([{ path: '/', Component: () => element }]);
  return render(<Stub />);
};

const BOLT: ProductSummary = {
  slug: 'bolt',
  title: 'Hex bolt',
  sku: 'DEMO-1',
  category: { slug: 'fasteners-fixings', name: 'Fasteners' },
  brand: null,
  variantCount: 3,
  pack: { quantity: 10, unit: 'piece' },
  price: { amountMinor: 18_000, currency: 'INR' },
  saleMode: 'buy',
  demo: true,
};
const HINGE: ProductSummary = {
  ...BOLT,
  slug: 'hinge',
  title: 'Butt hinge',
  sku: 'HNG-1',
  variantCount: 1,
  saleMode: 'quote_only',
  price: { amountMinor: 0, currency: 'INR' },
  demo: false,
};

describe('CompareLink', () => {
  it('adds the product, says when it is in already, and says when no more fit', () => {
    inRouter(
      <>
        <CompareLink product={BOLT} comparison={['hinge']} />
        <CompareLink product={HINGE} comparison={['hinge']} />
        <CompareLink product={BOLT} comparison={['a', 'b', 'c', 'd']} />
      </>,
    );
    expect(screen.getByRole('link', { name: 'Compare: DEMO-1' })).toHaveAttribute(
      'href',
      '/compare?slug=hinge&slug=bolt',
    );
    expect(screen.getByRole('link', { name: 'In your comparison: HNG-1' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Comparison is full: DEMO-1' })).toBeInTheDocument();
  });
});

describe('a list of cards', () => {
  it('has the links, and carries the comparison to a product’s page, where the list allows it', () => {
    inRouter(<ProductGrid products={[BOLT]} comparison={['hinge']} />);
    expect(screen.getByRole('link', { name: 'Compare: DEMO-1' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Hex bolt' })).toHaveAttribute(
      'href',
      '/p/bolt?compare=hinge',
    );
  });

  it('has none on a page that does not offer comparing', () => {
    inRouter(<ProductGrid products={[BOLT]} />);
    expect(screen.queryByRole('link', { name: /Compare/ })).toBeNull();
  });
});

describe('ComparisonUnderWay', () => {
  it('shows nothing until something is compared', () => {
    inRouter(<ComparisonUnderWay comparison={[]} />);
    expect(screen.queryByTestId('comparison-under-way')).toBeNull();
  });

  it('counts the products and leads back', () => {
    inRouter(<ComparisonUnderWay comparison={['bolt']} />);
    expect(screen.getByText(/You are comparing 1 product\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the comparison' })).toHaveAttribute(
      'href',
      '/compare?slug=bolt',
    );
  });
});

describe('CompareTable', () => {
  it('lines products up by specification, in a region that can be scrolled from the keyboard', () => {
    inRouter(
      <CompareTable
        products={[BOLT, HINGE]}
        rows={[
          {
            code: 'length',
            label: 'Length',
            unit: 'mm',
            cells: [
              { values: ['40', '50'], text: '40, 50' },
              { values: [], text: NOT_SPECIFIED_TEXT },
            ],
          },
        ]}
      />,
    );
    const region = screen.getByRole('region', { name: 'Products side by side' });
    expect(region).toHaveAttribute('tabindex', '0');

    const row = screen.getByRole('row', { name: /^Length.*mm/ });
    expect(
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['40, 50', 'Not specified']);

    const price = within(screen.getByRole('row', { name: /^Price/ })).getAllByRole('cell');
    expect(price[0]).toHaveTextContent('₹180 per pack of 10, demo price');
    expect(price[1]).toHaveTextContent('Price on quotation');
    expect(screen.getAllByText('Demo product')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Remove: DEMO-1' })).toHaveAttribute(
      'href',
      '/compare?slug=hinge',
    );
    expect(readableText(region)).not.toMatch(/stock|best|recommended|popular/i);
  });
});

describe('CompareTable with one code under two names', () => {
  // The API keeps two rows for one specification code when categories call it differently.
  const row = (label: string, cells: number) => ({
    code: 'size_mm',
    label,
    unit: 'mm',
    cells: Array.from({ length: cells }, (_, index) => ({
      values: [String(index)],
      text: `${label} ${index}`,
    })),
  });
  const cellsOf = (name: RegExp) =>
    within(screen.getByRole('row', { name }))
      .getAllByRole('cell')
      .map((cell) => cell.textContent);

  it('keeps every row in step with its products when one is removed', () => {
    const table = (products: ProductSummary[]) => (
      <CompareTable
        products={products}
        rows={[row('Size', products.length), row('Overall size', products.length)]}
      />
    );
    const Page = ({ products }: { products: ProductSummary[] }) => table(products);
    const Stub = (props: { products: ProductSummary[] }) => {
      const Routes = createRoutesStub([{ path: '/', Component: () => <Page {...props} /> }]);
      return <Routes />;
    };
    const { rerender } = render(<Stub products={[BOLT, HINGE]} />);
    expect(cellsOf(/^Size/)).toEqual(['Size 0', 'Size 1']);
    expect(cellsOf(/^Overall size/)).toEqual(['Overall size 0', 'Overall size 1']);

    rerender(<Stub products={[HINGE]} />);
    expect(cellsOf(/^Size/)).toEqual(['Size 0']);
    expect(cellsOf(/^Overall size/)).toEqual(['Overall size 0']);
    expect(screen.getAllByRole('row', { name: /size/i })).toHaveLength(2);
  });
});

describe('KeepForLater', () => {
  const VARIANT = {
    sku: 'DEMO-1',
    name: null,
    pack: BOLT.pack,
    price: BOLT.price,
    saleMode: 'buy',
    minQuantity: 5,
    quantityStep: 5,
    availability: 'in_stock',
    priceTiers: [],
    specifications: [],
  } as unknown as ProductVariant;
  const LIST = {
    id: '0193e7a0-0000-7000-8000-0000000000bb',
    name: 'Site A',
    lineCount: 0,
    businessName: null,
    createdAt: '2026-12-22T10:00:00.000Z',
    updatedAt: '2026-12-22T10:00:00.000Z',
  };
  const ready = { state: 'ready' as const, saved: null, lists: [LIST], done: null };
  const show = (saves: ProductSaves, more: Partial<Parameters<typeof KeepForLater>[0]> = {}) =>
    inRouter(
      <KeepForLater
        saves={saves}
        variant={VARIANT}
        severalSizes={false}
        csrfToken="token"
        outcome={undefined}
        {...more}
      />,
    );

  it('offers a signed-out visitor to sign in, and nothing to press', () => {
    show({ state: 'signed_out', signInTo: '/login?next=%2Fp%2Fbolt' });
    expect(screen.getByRole('link', { name: 'Sign in to save this product' })).toHaveAttribute(
      'href',
      '/login?next=%2Fp%2Fbolt',
    );
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says plainly when it cannot be shown', () => {
    show({ state: 'unavailable' });
    expect(screen.getByText(/cannot be shown right now/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('saves the size shown, and starts the list’s quantity at its smallest order', () => {
    show(ready);
    const save = screen.getByRole('button', { name: 'Save to wish list' });
    expect(new FormData(save.closest('form') ?? undefined).get('sku')).toBe('DEMO-1');
    expect(screen.getByLabelText('Quantity for the list')).toHaveValue(5);
    expect(screen.getByRole('option', { name: 'Site A' })).toBeInTheDocument();
  });

  it('removes a saved product, and can change the size it was saved with', () => {
    show({ ...ready, saved: { itemId: LIST.id, savedSku: 'DEMO-2' } }, { severalSizes: true });
    expect(screen.getByRole('button', { name: 'Remove from wish list' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save this size instead' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save to wish list' })).toBeNull();
  });

  it('leads to making a list when there is none', () => {
    show({ ...ready, lists: [] });
    expect(screen.getByRole('link', { name: 'Create a purchase list' })).toHaveAttribute(
      'href',
      '/account/purchase-lists',
    );
  });

  it('puts no size on a list that cannot be put there', () => {
    const { unmount } = show(ready, { variant: null });
    expect(screen.getByText(/cannot be ordered at present/)).toBeInTheDocument();
    unmount();
    show(ready, { variant: { ...VARIANT, saleMode: 'quote_only' } });
    expect(screen.getByText(/sold on quotation only/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Quantity for the list')).toBeNull();
  });

  it('says why a change was refused, in place of an earlier success', () => {
    show(
      {
        ...ready,
        done: { text: 'Saved to your wish list.', to: '/account/wishlist', link: 'See' },
      },
      {
        outcome: {
          ok: false,
          intent: KEEP_INTENTS.save,
          message: 'A wish list holds at most 100 products.',
          fields: {},
          values: {},
        },
      },
    );
    expect(screen.getByRole('alert')).toHaveTextContent('at most 100 products');
    expect(screen.queryByText('Saved to your wish list.')).toBeNull();
  });
});
