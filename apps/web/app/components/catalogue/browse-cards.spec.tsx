import type { ListingFilters, ProductPage } from '@app/contracts';
import { render, screen, within } from '@testing-library/react';
import { createRoutesStub, MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { readListingState } from '~/lib/listing';
import { BrandGrid, CollectionGrid, CollectionsSection } from './browse-cards';
import { ProductList } from './product-list';

const REAL = {
  slug: 'fit-a-door',
  title: 'Fit an internal door',
  summary: 'Hinges, a latch and screws.',
  productCount: 1,
  demo: false,
};
const SAMPLE = {
  ...REAL,
  slug: 'shelves-demo',
  title: 'Put up shelves',
  productCount: 4,
  demo: true,
};

describe('brand and collection cards', () => {
  it('link to the page, count the products and mark sample data', () => {
    render(
      <MemoryRouter>
        <CollectionGrid collections={[REAL, SAMPLE]} />
      </MemoryRouter>,
    );
    const [first, second] = screen.getAllByRole('listitem') as [HTMLElement, HTMLElement];
    expect(within(first).getByRole('link', { name: REAL.title })).toHaveAttribute(
      'href',
      '/collections/fit-a-door',
    );
    expect(first).toHaveTextContent('1 product');
    expect(within(first).queryByText('Demo')).toBeNull();
    expect(within(second).getByText('Demo')).toBeInTheDocument();
    expect(second).toHaveTextContent('4 products');
  });

  it('do the same for a brand', () => {
    render(
      <MemoryRouter>
        <BrandGrid
          brands={[{ slug: 'northgate', name: 'Northgate', productCount: 2, demo: true }]}
          heading="h2"
        />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Northgate' })).toBeInTheDocument();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/brands/northgate');
    expect(screen.getByText('Demo')).toBeInTheDocument();
  });
});

describe('the home page’s collections', () => {
  it('are drawn only when there are any', () => {
    const { container, rerender } = render(
      <MemoryRouter>
        <CollectionsSection collections={[]} />
      </MemoryRouter>,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(
      <MemoryRouter>
        <CollectionsSection collections={[REAL]} />
      </MemoryRouter>,
    );
    const section = screen.getByRole('region', { name: 'Shop by job' });
    expect(within(section).getByRole('link', { name: 'All collections' })).toHaveAttribute(
      'href',
      '/collections',
    );
    expect(section.textContent).not.toMatch(/recommended|popular|best/i);
  });
});

const NO_FILTERS: ListingFilters = { facets: [], priceRange: null, total: 0 };
const CHOSEN: ListingFilters = {
  facets: [
    {
      kind: 'category',
      code: 'category',
      label: 'Category',
      unit: null,
      values: [{ value: 'fasteners-fixings', label: 'Fasteners', count: 1, selected: true }],
    },
  ],
  priceRange: null,
  total: 0,
};

function draw(
  query: string,
  products: Partial<ProductPage>,
  { category, filters }: { category?: string; filters?: ListingFilters } = {},
) {
  const state = readListingState(new URLSearchParams(query), ['relevance', 'name']);
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: () => (
        <ProductList
          path="/brands/northgate"
          fixed={{ category, compare: 'hinge' }}
          state={state}
          products={{ items: [], page: 1, pageSize: 24, total: 0, ...products }}
          sorts={['relevance', 'name']}
          ownOrderLabel="Store order"
          filters={filters ?? NO_FILTERS}
        />
      ),
    },
  ]);
  render(<Stub initialEntries={['/']} />);
}

describe('ProductList', () => {
  it('offers the way out of a choice that leaves nothing', () => {
    draw('sort=name', {}, { category: 'fasteners-fixings', filters: CHOSEN });
    expect(screen.getByText('No products match these filters')).toBeInTheDocument();
    expect(screen.getByTestId('listing-summary')).toHaveTextContent(
      'No products with these filters',
    );
    expect(screen.getByRole('link', { name: 'Clear filters' })).toHaveAttribute(
      'href',
      '/brands/northgate?compare=hinge&sort=name',
    );
    expect(screen.getByRole('link', { name: /Category: Fasteners/ })).toHaveAttribute(
      'href',
      '/brands/northgate?compare=hinge&sort=name',
    );
  });

  it('says that a page past the last one is not there, and keeps the category on the way back', () => {
    draw('page=9', { total: 30 }, { category: 'fasteners-fixings', filters: CHOSEN });
    expect(screen.getByText('There is no page 9 of this list')).toBeInTheDocument();
    expect(screen.getByText('The list has 2 pages.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the first page' })).toHaveAttribute(
      'href',
      '/brands/northgate?category=fasteners-fixings&compare=hinge',
    );
  });

  it('says so when it has nothing at all', () => {
    draw('', {});
    expect(screen.getByText('No products here at present')).toBeInTheDocument();
    expect(screen.queryByTestId('listing-summary')).toBeNull();
  });
});
