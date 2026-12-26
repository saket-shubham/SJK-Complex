import type { Category } from '@app/contracts';
import { render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createRoutesStub } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readableText } from '~/test/readable-text';
import { SearchForm } from './search-form';
import { StoreFooter } from './store-footer';
import { StoreHeader } from './store-header';

const CATEGORIES: Category[] = [
  {
    slug: 'door-window-fittings',
    name: 'Door and window fittings',
    navLabel: 'Door & window',
    description: 'Hinges, handles, bolts and stays for doors and windows.',
    includes: ['Hinges'],
    segments: ['home'],
    parentSlug: null,
  },
  {
    slug: 'fasteners-fixings',
    name: 'Fasteners and fixings',
    navLabel: 'Fasteners',
    description: 'Screws, bolts, nuts, washers, anchors and wall plugs, sold by the pack.',
    includes: ['Screws'],
    segments: ['home', 'business'],
    parentSlug: null,
  },
];

/** Renders inside a router that knows one page, at the given address. */
function renderAt(address: string, ui: ReactElement) {
  const Stub = createRoutesStub([{ path: '*', Component: () => ui }]);
  return render(<Stub initialEntries={[address]} />);
}

beforeEach(() => {
  // jsdom has no media queries. The header only listens for the window becoming wide.
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
});

describe('SearchForm', () => {
  it('is an ordinary form that sends the text to /search, so it works without scripts', () => {
    renderAt('/', <SearchForm />);
    const form = screen.getByRole('search');
    const box = within(form).getByRole('combobox', { name: 'Search products and categories' });

    expect(form).toHaveAttribute('method', 'get');
    expect(form).toHaveAttribute('action', '/search');
    expect(box).toHaveAttribute('name', 'q');
    expect(box).toBeRequired();
    expect(within(form).getByRole('button', { name: 'Search' })).toHaveAttribute('type', 'submit');
  });

  it('accepts no more text than the API does', () => {
    renderAt('/', <SearchForm />);
    expect(screen.getByRole('combobox')).toHaveAttribute('maxlength', '100');
  });

  it('starts with the current search', () => {
    renderAt('/search?q=hinge', <SearchForm defaultQuery="hinge" />);
    expect(screen.getByRole('combobox')).toHaveValue('hinge');
  });

  it('can be named, so that two forms on one page can be told apart', () => {
    renderAt('/search', <SearchForm label="Search again" tone="plain" />);
    expect(screen.getByRole('search', { name: 'Search again' })).toBeInTheDocument();
  });

  it('has a shorter hint for a narrow box', () => {
    renderAt('/', <SearchForm compact />);
    expect(screen.getByRole('combobox')).toHaveAttribute('placeholder', 'Search products');
  });

  it('has no hint in the row of a phone, where the box may be too short for one', () => {
    renderAt('/', <SearchForm narrow />);
    const box = screen.getByRole('combobox', { name: 'Search products and categories' });
    expect(box).not.toHaveAttribute('placeholder');
  });
});

describe('StoreHeader', () => {
  it('says on every page that this is a demonstration', () => {
    renderAt('/', <StoreHeader categories={CATEGORIES} />);
    const header = screen.getByRole('banner');
    expect(
      within(header).getByText('Trial store. Payments are simulated: no money moves.'),
    ).toBeInTheDocument();
  });

  it('draws its band, and the hole of the mark on it, in the band’s own colour', () => {
    // `band` is the ink on every page but the home page, whose palette makes it peacock
    // (app.css). Drawn in the ink itself, the home page's band would be as dark as its text.
    renderAt('/', <StoreHeader categories={CATEGORIES} />);
    const brand = within(screen.getByRole('banner')).getByRole('link', { name: 'KP' });

    const band = brand.closest('.on-inverse');
    expect(band).toHaveClass('bg-band');
    expect(band).not.toHaveClass('bg-ink');
    const hole = brand.querySelector('svg circle');
    expect(hole).toHaveClass('fill-band');
    expect(hole).not.toHaveClass('fill-ink');
  });

  it('names the band that the home page pins, with the strip and the category bar outside it', () => {
    // app.css pins `.store-band` in the peacock palette only; the menu drawer is outside it too.
    renderAt('/', <StoreHeader categories={CATEGORIES} />);
    const header = screen.getByRole('banner');
    const band = header.querySelector<HTMLElement>('.store-band');

    expect(header).toHaveClass('store-header');
    expect(band?.parentElement).toBe(header);
    expect(band).toContainElement(screen.getByRole('button', { name: 'Menu' }));
    expect(band).toContainElement(screen.getByRole('link', { name: 'Cart' }));
    expect(band).not.toContainElement(screen.getByText(/^Trial store/));
    expect(band).not.toContainElement(screen.getByRole('navigation', { name: 'Categories' }));
    expect(band?.querySelector('dialog')).toBeNull();
  });

  it('shows no number on the cart while the cart is empty or not known', () => {
    renderAt('/', <StoreHeader categories={CATEGORIES} cartLines={null} />);
    const header = screen.getByRole('banner');
    expect(within(header).getByRole('link', { name: 'Cart' })).toHaveAttribute('href', '/cart');
    expect(within(header).queryByTestId('cart-count')).toBeNull();
  });

  it('shows how many lines the cart has, on the icon and in words', () => {
    renderAt('/', <StoreHeader categories={CATEGORIES} cartLines={3} />);
    const header = screen.getByRole('banner');
    expect(within(header).getByRole('link', { name: 'Cart, 3 lines' })).toHaveAttribute(
      'href',
      '/cart',
    );
    expect(within(header).getByTestId('cart-count')).toHaveTextContent('3');
  });

  it('says "1 line" for one, and "99+" on the icon past ninety-nine', () => {
    const { unmount } = renderAt('/', <StoreHeader categories={CATEGORIES} cartLines={1} />);
    expect(screen.getByRole('link', { name: 'Cart, 1 line' })).toBeInTheDocument();
    unmount();

    renderAt('/', <StoreHeader categories={CATEGORIES} cartLines={120} />);
    expect(screen.getByTestId('cart-count')).toHaveTextContent('99+');
    expect(screen.getByRole('link', { name: 'Cart, 120 lines' })).toBeInTheDocument();
  });

  it('offers "Sign in" to a visitor who is not signed in, and no account link', () => {
    renderAt('/help', <StoreHeader categories={CATEGORIES} />);
    const header = screen.getByRole('banner');

    expect(within(header).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(within(header).queryByRole('link', { name: 'Account' })).toBeNull();
  });

  it('links the name to the home page, and offers the account and the cart', () => {
    renderAt('/help', <StoreHeader categories={CATEGORIES} signedIn />);
    const header = screen.getByRole('banner');

    expect(within(header).queryByRole('link', { name: 'Sign in' })).toBeNull();

    expect(within(header).getByRole('link', { name: 'KP' })).toHaveAttribute('href', '/');
    expect(within(header).getByRole('link', { name: 'Account' })).toHaveAttribute(
      'href',
      '/account',
    );
    expect(within(header).getByRole('link', { name: 'Cart' })).toHaveAttribute('href', '/cart');
    expect(within(header).getByRole('link', { name: 'Bulk quote' })).toHaveAttribute(
      'href',
      '/bulk-quote',
    );
  });

  it('lists the categories by their short names, after a link to all of them', () => {
    renderAt('/', <StoreHeader categories={CATEGORIES} />);
    const bar = screen.getByRole('navigation', { name: 'Categories' });

    expect(
      within(bar)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['All categories', '/categories'],
      ['Door & window', '/c/door-window-fittings'],
      ['Fasteners', '/c/fasteners-fixings'],
    ]);
  });

  it('marks the category being viewed in the bar', () => {
    renderAt('/c/fasteners-fixings', <StoreHeader categories={CATEGORIES} />);
    const bar = screen.getByRole('navigation', { name: 'Categories' });

    expect(within(bar).getByRole('link', { name: 'Fasteners' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(bar).getByRole('link', { name: 'Door & window' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('still offers "All categories" when the categories could not be loaded', () => {
    renderAt('/', <StoreHeader categories={[]} />);
    const bar = screen.getByRole('navigation', { name: 'Categories' });
    expect(within(bar).getAllByRole('link')).toHaveLength(1);
    expect(within(bar).getByRole('link', { name: 'All categories' })).toBeInTheDocument();
  });

  it('has a menu button that says what it opens and that it is closed', () => {
    renderAt('/', <StoreHeader categories={CATEGORIES} />);
    const button = screen.getByRole('button', { name: 'Menu' });

    expect(button).toHaveAttribute('aria-haspopup', 'dialog');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    const drawer = document.getElementById(button.getAttribute('aria-controls') ?? '');
    expect(drawer?.tagName).toBe('DIALOG');
  });

  it('puts every category and the help pages in the menu', () => {
    renderAt('/', <StoreHeader categories={CATEGORIES} />);
    // The menu is a closed dialog, so its links are looked up among hidden elements too.
    const menu = screen.getByRole('navigation', { name: 'Menu', hidden: true });
    const hrefs = within(menu)
      .getAllByRole('link', { hidden: true })
      .map((link) => link.getAttribute('href'));

    expect(hrefs).toEqual(
      expect.arrayContaining([
        '/categories',
        '/c/door-window-fittings',
        '/c/fasteners-fixings',
        '/solutions/home',
        '/solutions/office',
        '/solutions/business',
        '/bulk-quote',
        '/business',
        '/help',
        '/contact',
        '/policy/delivery',
        '/policy/returns',
      ]),
    );
  });

  it('shows the current search in both search boxes on the results page', () => {
    renderAt('/search?q=towel+rail', <StoreHeader categories={CATEGORIES} />);
    const boxes = screen.getAllByRole('combobox');
    expect(boxes).toHaveLength(2);
    for (const box of boxes) expect(box).toHaveValue('towel rail');
  });
});

describe('StoreFooter', () => {
  it('is one navigation landmark with a headed list for each group of links', () => {
    renderAt('/', <StoreFooter categories={CATEGORIES} />);
    const footer = screen.getByRole('contentinfo');
    const nav = within(footer).getByRole('navigation', { name: 'Footer' });

    expect(
      within(nav)
        .getAllByRole('heading', { level: 2 })
        .map((h) => h.textContent),
    ).toEqual(['Categories', 'Shop', 'Business buyers', 'Support', 'About this site']);
    expect(within(nav).getByRole('list', { name: 'Categories' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'Fasteners and fixings' })).toHaveAttribute(
      'href',
      '/c/fasteners-fixings',
    );
  });

  it('leaves the category group out when the categories could not be loaded', () => {
    renderAt('/', <StoreFooter categories={[]} />);
    expect(screen.queryByRole('heading', { name: 'Categories' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Shop' })).toBeInTheDocument();
  });

  it('says what kind of build this is, and makes no claim about the business', () => {
    renderAt('/', <StoreFooter categories={CATEGORIES} />);
    const text = readableText(screen.getByRole('contentinfo'));

    expect(text).toContain('Demonstration build.');
    expect(text).toContain('KP stands for Krishna Ply');
    expect(text).toContain('Payments are simulated: no money moves and nothing is delivered.');
    // No invented company details, registrations or seals.
    expect(text).not.toMatch(
      /©|copyright|GSTIN|CIN\b|Pvt|Ltd|registered|ISO|certified|secure payment/i,
    );
  });

  it('links to the licences of the fonts as a file the browser loads itself', () => {
    renderAt('/', <StoreFooter categories={CATEGORIES} />);
    expect(screen.getByRole('link', { name: 'Font licences' })).toHaveAttribute(
      'href',
      '/font-licences.txt',
    );
  });
});
