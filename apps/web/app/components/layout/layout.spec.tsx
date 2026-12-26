import type { Category } from '@app/contracts';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

/** The panel under "Products", closed or open. */
function categoryPanel(): HTMLElement {
  return screen.getByRole('navigation', { name: 'Categories', hidden: true });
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

  it('in the header says "Search" and, once open, what it searches and its button', () => {
    renderAt('/', <SearchForm />);
    const box = screen.getByRole('combobox', { name: 'Search products and categories' });
    expect(box).toHaveAttribute('placeholder', 'Search');
    // app.css opens it while it is in use, by these names.
    expect(box.closest('form')).toHaveClass('shelf-search-form');
  });

  it('keeps the focus in the header’s box while its button is pressed', () => {
    // A browser that gives a pressed button no focus would close the panel before the click.
    renderAt('/', <SearchForm />);
    expect(fireEvent.mouseDown(screen.getByRole('button', { name: 'Search' }))).toBe(false);
  });

  it('gives the header’s box up on Escape when there is no list to close', () => {
    renderAt('/', <SearchForm />);
    const box = screen.getByRole('combobox');
    act(() => box.focus());
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(box).not.toHaveFocus();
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

  it('hangs its board on a wall in the band’s own colour, and the mark lets the board through', () => {
    // `band` is peacock in the store's palette and the ink in the theme's own.
    renderAt('/', <StoreHeader categories={CATEGORIES} />);
    const brand = within(screen.getByRole('banner')).getByRole('link', { name: 'KP' });

    expect(brand.closest('.store-band')).toHaveClass('bg-band');
    expect(brand.closest('.shelf-board')).not.toBeNull();
    expect(brand.querySelector('svg circle')).toBeNull();
    expect(brand.querySelector('svg path')).toHaveAttribute('fill-rule', 'evenodd');
  });

  it('names the band that the home page pins, with its menus inside it and the strip outside', () => {
    // app.css pins `.store-band` in the peacock palette only; the menu drawer is outside it too.
    renderAt('/', <StoreHeader categories={CATEGORIES} />);
    const header = screen.getByRole('banner');
    const band = header.querySelector<HTMLElement>('.store-band');

    expect(header).toHaveClass('store-header');
    expect(band?.parentElement).toBe(header);
    expect(band).toContainElement(screen.getByRole('button', { name: 'Menu' }));
    expect(band).toContainElement(screen.getByRole('link', { name: 'Cart' }));
    expect(band).not.toContainElement(screen.getByText(/^Trial store/));
    expect(band).toContainElement(categoryPanel());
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

  it('lists the categories by their short names under "Products", then all of them', () => {
    renderAt('/', <StoreHeader categories={CATEGORIES} />);
    expect(
      within(categoryPanel())
        .getAllByRole('link', { hidden: true })
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Door & window', '/c/door-window-fittings'],
      ['Fasteners', '/c/fasteners-fixings'],
      ['All categories', '/categories'],
    ]);
  });

  it('marks the category being viewed', () => {
    renderAt('/c/fasteners-fixings', <StoreHeader categories={CATEGORIES} />);
    const panel = within(categoryPanel());
    expect(panel.getByRole('link', { name: 'Fasteners', hidden: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(panel.getByRole('link', { name: 'Door & window', hidden: true })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('still offers "All categories" when the categories could not be loaded', () => {
    renderAt('/', <StoreHeader categories={[]} />);
    const links = within(categoryPanel()).getAllByRole('link', { hidden: true });
    expect(links.map((link) => link.textContent)).toEqual(['All categories']);
  });

  it('opens a menu with its drawings, and closes it on Escape, a press elsewhere and a link', async () => {
    renderAt('/', <StoreHeader categories={CATEGORIES} />);
    const menu = categoryPanel().closest('details');
    const word = menu?.querySelector('summary');
    if (menu === null || word === null || word === undefined) throw new Error('no menu');
    // Until it is opened it is words only: the drawings are no part of what the server sends.
    expect(menu.querySelector('.shelf-cell svg')).toBeNull();

    const open = async () => {
      act(() => {
        menu.open = true;
      });
      await waitFor(() => expect(menu.querySelectorAll('.shelf-cell svg')).toHaveLength(2));
    };
    await open();
    fireEvent.keyDown(word, { key: 'Escape' });
    expect(menu.open).toBe(false);
    expect(word).toHaveFocus();

    await open();
    fireEvent.pointerDown(categoryPanel());
    expect(menu.open).toBe(true);
    fireEvent.pointerDown(document.body);
    expect(menu.open).toBe(false);

    await open();
    fireEvent.click(within(categoryPanel()).getByText('Fasteners'));
    await waitFor(() => expect(menu.open).toBe(false));
  });

  it('leads from "Shop by need" to the three kinds of buyer and the collections', () => {
    renderAt('/', <StoreHeader categories={CATEGORIES} />);
    const panel = screen.getByRole('navigation', { name: 'Shop by need', hidden: true });
    expect(
      within(panel)
        .getAllByRole('link', { hidden: true })
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/solutions/home', '/solutions/office', '/solutions/business', '/collections']);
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

  it('shows the current search in its one search box', () => {
    renderAt('/search?q=towel+rail', <StoreHeader categories={CATEGORIES} />);
    expect(screen.getByRole('combobox')).toHaveValue('towel rail');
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
