import { SEARCH_SORTS, type ListingFilters, type SearchSort } from '@app/contracts';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createRoutesStub, useLocation } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { ListingState } from '~/lib/listing';
import { ActiveFilters, FilterForm, FilterPanel, SortForm } from './listing-controls';
import { OptionChooser } from './option-chooser';

function show(ui: ReactElement) {
  const Stub = createRoutesStub([{ path: '*', Component: () => ui }]);
  return render(<Stub initialEntries={['/c/fixings']} />);
}

const PLAIN: ListingState = {
  sort: undefined,
  brand: [],
  attr: [],
  priceMin: undefined,
  priceMax: undefined,
  page: 1,
};

const FILTERS: ListingFilters = {
  facets: [
    {
      kind: 'brand',
      code: 'brand',
      label: 'Brand',
      unit: null,
      values: [
        { value: 'north', label: 'North (demo brand)', count: 2, selected: true },
        { value: 'south', label: 'South', count: 1, selected: false },
      ],
    },
    {
      kind: 'attribute',
      code: 'length_mm',
      label: 'Length',
      unit: 'mm',
      values: [
        { value: '75', label: '75', count: 1, selected: false },
        { value: '100', label: '100', count: 2, selected: true },
      ],
    },
  ],
  priceRange: {
    min: { amountMinor: 4000, currency: 'INR' },
    max: { amountMinor: 96000, currency: 'INR' },
  },
  total: 3,
};

const CHOSEN: ListingState = {
  sort: 'price_asc',
  brand: ['north'],
  attr: ['length_mm:100'],
  priceMin: 50,
  priceMax: undefined,
  page: 3,
};

const CATEGORY_SORTS: readonly SearchSort[] = [
  'relevance',
  'name',
  'price_asc',
  'price_desc',
  'newest',
];

const hidden = (form: HTMLElement): [string, string][] =>
  [...form.querySelectorAll<HTMLInputElement>('input[type=hidden]')].map((input) => [
    input.name,
    input.value,
  ]);

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}

/** Sends the one form of `ui` as a visitor with scripts would, and gives the address it leads to. */
async function addressAfterSending(ui: ReactElement, change?: () => void): Promise<string> {
  const { container } = show(
    <>
      {ui}
      <Where />
    </>,
  );
  const form = container.querySelector('form');
  if (form === null) throw new Error('no form');
  change?.();
  fireEvent.submit(form);
  await waitFor(() => {
    expect(screen.getByTestId('where').textContent).not.toBe('/c/fixings');
  });
  return screen.getByTestId('where').textContent;
}

describe('what a list form sends', () => {
  it('leaves an empty price out of the address', async () => {
    const address = await addressAfterSending(
      <FilterForm path="/list" fixed={{}} state={CHOSEN} filters={FILTERS} />,
    );
    expect(address).toBe('/list?sort=price_asc&brand=north&attr=length_mm%3A100&price_min=50');
  });

  it('sends nothing at all when nothing is chosen', async () => {
    const address = await addressAfterSending(
      <FilterForm
        path="/list"
        fixed={{}}
        state={PLAIN}
        filters={{
          ...FILTERS,
          facets: FILTERS.facets.map((facet) => ({
            ...facet,
            values: facet.values.map((value) => ({ ...value, selected: false })),
          })),
        }}
      />,
    );
    expect(address).toBe('/list');
  });

  it('leaves "All categories" out, and keeps the search', async () => {
    const filters: ListingFilters = {
      facets: [
        {
          kind: 'category',
          code: 'category',
          label: 'Category',
          unit: null,
          values: [{ value: 'fixings', label: 'Fixings', count: 4, selected: false }],
        },
      ],
      priceRange: null,
      total: 4,
    };
    const address = await addressAfterSending(
      <FilterForm path="/search" fixed={{ q: 'steel' }} state={PLAIN} filters={filters} />,
    );
    expect(address).toBe('/search?q=steel');
  });

  it('leaves the list’s own order out, and sends any other', async () => {
    const own = await addressAfterSending(
      <SortForm path="/list" fixed={{}} state={CHOSEN} sorts={SEARCH_SORTS} />,
      () => {
        fireEvent.change(screen.getByRole('combobox', { name: 'Order' }), {
          target: { value: 'relevance' },
        });
      },
    );
    expect(own).toBe('/list?brand=north&attr=length_mm%3A100&price_min=50');
  });

  it('switches the fields it left out on again', async () => {
    await addressAfterSending(
      <FilterForm path="/list" fixed={{}} state={CHOSEN} filters={FILTERS} />,
    );
    await waitFor(() => {
      expect(screen.getByRole('textbox', { name: /To ₹/ })).toBeEnabled();
    });
  });
});

describe('FilterForm', () => {
  it('is a GET form to the page itself, so it works without scripts', () => {
    const { container } = show(
      <FilterForm path="/c/fixings" fixed={{}} state={PLAIN} filters={FILTERS} />,
    );
    const form = container.querySelector('form');
    expect(form).toHaveAttribute('method', 'get');
    expect(form).toHaveAttribute('action', '/c/fixings');
    expect(screen.getByRole('button', { name: 'Apply filters' })).toHaveAttribute('type', 'submit');
  });

  it('offers each brand and each specification value, with its unit and its count', () => {
    show(<FilterForm path="/c/fixings" fixed={{}} state={CHOSEN} filters={FILTERS} />);

    const brand = screen.getByRole('group', { name: 'Brand' });
    const north = within(brand).getByRole('checkbox', { name: 'North (demo brand) 2 products' });
    expect(north).toHaveAttribute('name', 'brand');
    expect(north).toHaveAttribute('value', 'north');
    expect(north).toBeChecked();
    expect(within(brand).getByRole('checkbox', { name: 'South 1 product' })).not.toBeChecked();

    const length = screen.getByRole('group', { name: 'Length' });
    const hundred = within(length).getByRole('checkbox', { name: '100 mm 2 products' });
    expect(hundred).toHaveAttribute('name', 'attr');
    expect(hundred).toHaveAttribute('value', 'length_mm:100');
    expect(hundred).toBeChecked();
    expect(within(length).getByRole('checkbox', { name: '75 mm 1 product' })).not.toBeChecked();
  });

  it('asks for a price range in whole rupees and says what the list holds', () => {
    show(<FilterForm path="/c/fixings" fixed={{}} state={CHOSEN} filters={FILTERS} />);
    const price = screen.getByRole('group', { name: 'Price of one pack' });
    const from = within(price).getByRole('textbox', { name: /From ₹/ });
    const to = within(price).getByRole('textbox', { name: /To ₹/ });
    expect(from).toHaveAttribute('name', 'price_min');
    expect(from).toHaveValue('50');
    expect(to).toHaveAttribute('name', 'price_max');
    expect(to).toHaveValue('');
    expect(price).toHaveTextContent('Prices here run from ₹40 to ₹960.');
  });

  it('keeps the order and the page’s own parameters, and starts again from the first page', () => {
    const { container } = show(
      <FilterForm
        path="/search"
        fixed={{ q: 'hex bolt', category: undefined }}
        state={CHOSEN}
        filters={FILTERS}
      />,
    );
    const form = container.querySelector('form');
    if (form === null) throw new Error('no form');
    expect(hidden(form)).toEqual([
      ['q', 'hex bolt'],
      ['sort', 'price_asc'],
    ]);
    expect(form.querySelector('[name=page]')).toBeNull();
  });

  it('offers the categories of search results one at a time, and does not keep the old one', () => {
    const filters: ListingFilters = {
      ...FILTERS,
      facets: [
        {
          kind: 'category',
          code: 'category',
          label: 'Category',
          unit: null,
          values: [
            { value: 'fixings', label: 'Fixings', count: 4, selected: true },
            { value: 'hinges', label: 'Hinges', count: 1, selected: false },
          ],
        },
        ...FILTERS.facets,
      ],
    };
    const { container } = show(
      <FilterForm
        path="/search"
        fixed={{ q: 'steel', category: 'fixings' }}
        state={PLAIN}
        filters={filters}
      />,
    );
    const group = screen.getByRole('group', { name: 'Category' });
    expect(within(group).getByRole('radio', { name: 'All categories' })).not.toBeChecked();
    const fixings = within(group).getByRole('radio', { name: 'Fixings 4 products' });
    expect(fixings).toBeChecked();
    expect(fixings).toHaveAttribute('name', 'category');
    expect(fixings).toHaveAttribute('value', 'fixings');
    const form = container.querySelector('form');
    if (form === null) throw new Error('no form');
    expect(hidden(form)).toEqual([['q', 'steel']]);
  });

  it('offers to clear the filters only when there are some, keeping the order', () => {
    const { unmount } = show(
      <FilterForm
        path="/c/fixings"
        fixed={{}}
        state={{ ...PLAIN, sort: 'name' }}
        filters={FILTERS}
      />,
    );
    expect(screen.queryByRole('link', { name: 'Clear filters' })).not.toBeInTheDocument();
    unmount();

    show(<FilterForm path="/search" fixed={{ q: 'bolt' }} state={CHOSEN} filters={FILTERS} />);
    expect(screen.getByRole('link', { name: 'Clear filters' })).toHaveAttribute(
      'href',
      '/search?q=bolt&sort=price_asc',
    );
  });

  it('says so when the list has nothing to filter by', () => {
    show(
      <FilterForm
        path="/c/fixings"
        fixed={{}}
        state={PLAIN}
        filters={{ facets: [], priceRange: null, total: 1 }}
      />,
    );
    expect(screen.getByText('This list has nothing to filter by.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('has no price fields when every product costs the same, unless a range is on', () => {
    const same: ListingFilters = {
      ...FILTERS,
      priceRange: {
        min: { amountMinor: 5000, currency: 'INR' },
        max: { amountMinor: 5000, currency: 'INR' },
      },
    };
    const { unmount } = show(
      <FilterForm path="/c/fixings" fixed={{}} state={PLAIN} filters={same} />,
    );
    expect(screen.queryByRole('group', { name: 'Price of one pack' })).not.toBeInTheDocument();
    unmount();

    show(
      <FilterForm path="/c/fixings" fixed={{}} state={{ ...PLAIN, priceMax: 10 }} filters={same} />,
    );
    expect(screen.getByRole('group', { name: 'Price of one pack' })).toHaveTextContent(
      'Every price here is ₹50.',
    );
  });
});

describe('FilterPanel', () => {
  it('holds the form twice, folded for a narrow screen and open for a wide one', () => {
    const { container } = show(
      <FilterPanel path="/c/fixings" fixed={{}} state={CHOSEN} filters={FILTERS} chosen={3} />,
    );
    const folded = container.querySelector('details');
    expect(folded).toHaveClass('lg:hidden');
    expect(folded?.querySelector('summary')).toHaveTextContent('Filters (3 on)');
    const open = screen.getByRole('region', { name: 'Filters' });
    expect(open).toHaveClass('hidden', 'lg:block');
    expect(container.querySelectorAll('form')).toHaveLength(2);
  });

  it('does not count filters when none is on', () => {
    const { container } = show(
      <FilterPanel path="/c/fixings" fixed={{}} state={PLAIN} filters={FILTERS} chosen={0} />,
    );
    expect(container.querySelector('summary')?.textContent).toBe('Filters');
  });
});

describe('SortForm', () => {
  it('offers the page’s own order first, under the name the page gives it', () => {
    show(
      <SortForm
        path="/c/fixings"
        fixed={{}}
        state={PLAIN}
        sorts={CATEGORY_SORTS}
        ownOrderLabel="Store order"
      />,
    );
    const select = screen.getByRole('combobox', { name: 'Order' });
    expect(select).toHaveAttribute('name', 'sort');
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([
      'Store order',
      'Name, A to Z',
      'Price, low to high',
      'Price, high to low',
      'Newest first',
    ]);
    expect(select).toHaveValue('relevance');
    expect(screen.getByRole('button', { name: 'Sort' })).toHaveAttribute('type', 'submit');
  });

  it('shows the chosen order, and calls search’s own order best match', () => {
    show(<SortForm path="/search" fixed={{ q: 'bolt' }} state={CHOSEN} sorts={SEARCH_SORTS} />);
    const select = screen.getByRole('combobox', { name: 'Order' });
    expect(select).toHaveValue('price_asc');
    expect(within(select).getAllByRole('option')[0]).toHaveTextContent('Best match');
  });

  it('carries the filters that are on, and goes back to the first page', () => {
    const { container } = show(
      <SortForm
        path="/search"
        fixed={{ q: 'bolt', category: 'fixings' }}
        state={{ ...CHOSEN, priceMax: 900 }}
        sorts={SEARCH_SORTS}
      />,
    );
    const form = container.querySelector('form');
    if (form === null) throw new Error('no form');
    expect(form).toHaveAttribute('action', '/search');
    expect(hidden(form)).toEqual([
      ['q', 'bolt'],
      ['category', 'fixings'],
      ['brand', 'north'],
      ['attr', 'length_mm:100'],
      ['price_min', '50'],
      ['price_max', '900'],
    ]);
    expect(form.querySelector('[name=page]')).toBeNull();
  });
});

describe('ActiveFilters', () => {
  it('is not there when no filter is on', () => {
    show(
      <ActiveFilters
        path="/c/fixings"
        fixed={{}}
        state={{ ...PLAIN, sort: 'name' }}
        filters={{
          ...FILTERS,
          facets: FILTERS.facets.map((facet) => ({
            ...facet,
            values: facet.values.map((value) => ({ ...value, selected: false })),
          })),
        }}
      />,
    );
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('lists each filter as a link that takes that one off', () => {
    show(<ActiveFilters path="/search" fixed={{ q: 'bolt' }} state={CHOSEN} filters={FILTERS} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Filters on:' })).toBeInTheDocument();
    const links = within(screen.getByRole('list')).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      [
        'Remove filter Brand: North (demo brand)',
        '/search?q=bolt&sort=price_asc&attr=length_mm%3A100&price_min=50',
      ],
      ['Remove filter Length: 100 mm', '/search?q=bolt&sort=price_asc&brand=north&price_min=50'],
      ['Remove filter From ₹50', '/search?q=bolt&sort=price_asc&brand=north&attr=length_mm%3A100'],
    ]);
    expect(screen.getByRole('link', { name: 'Clear filters' })).toHaveAttribute(
      'href',
      '/search?q=bolt&sort=price_asc',
    );
  });
});

describe('OptionChooser', () => {
  const OPTIONS = [
    { key: 'A-1', name: '100 mm', note: '₹120, demo price', available: true, to: '/p/x' },
    {
      key: 'A-2',
      name: '150 mm',
      note: 'Price on quotation',
      available: true,
      to: '/p/x?variant=A-2',
    },
    { key: 'A-3', name: '200 mm', note: 'Unavailable', available: false, to: '/p/x?variant=A-3' },
  ];

  it('lists every option as a link to the page with that option chosen', () => {
    show(<OptionChooser options={OPTIONS} current="A-2" announcement="150 mm chosen." />);
    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/p/x',
      '/p/x?variant=A-2',
      '/p/x?variant=A-3',
    ]);
    expect(links[0]).toHaveTextContent('100 mm₹120, demo price');
    expect(links[0]).not.toHaveAttribute('aria-current');
    expect(links[1]).toHaveAttribute('aria-current', 'true');
  });

  it('lists an option that cannot be ordered, says so in words and still lets it be opened', () => {
    show(<OptionChooser options={OPTIONS} current="A-1" announcement="100 mm chosen." />);
    const unavailable = screen.getByRole('link', { name: /200.mm/ });
    expect(unavailable).toHaveTextContent('Unavailable');
    expect(unavailable).toHaveAttribute('href', '/p/x?variant=A-3');
    expect(unavailable).not.toHaveAttribute('aria-disabled');
  });

  it('says which option is chosen where a screen reader hears it', () => {
    show(<OptionChooser options={OPTIONS} current="A-1" announcement="100 mm chosen: ₹120." />);
    expect(screen.getByRole('status')).toHaveTextContent('100 mm chosen: ₹120.');
  });
});
