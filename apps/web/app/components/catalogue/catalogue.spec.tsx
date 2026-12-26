import type { Category, ProductSummary } from '@app/contracts';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { readableText } from '~/test/readable-text';
import { CategoryCard, CategoryGrid } from './category-card';
import { CategoryIllustration, ILLUSTRATED_CATEGORIES } from './category-illustration';
import { ProductCard, ProductGrid } from './product-card';

const NBSP = '\u00A0';

const BOLT: ProductSummary = {
  slug: 'hex-bolt-m8-40mm-zinc',
  title: 'Hex bolt M8 × 40 mm, zinc plated',
  sku: 'DEMO-FF-5001',
  category: { slug: 'fasteners-fixings', name: 'Fasteners and fixings' },
  brand: null,
  variantCount: 1,
  pack: { quantity: 50, unit: 'piece' },
  price: { amountMinor: 24_000, currency: 'INR' },
  saleMode: 'buy',
  demo: true,
};

const FASTENERS: Category = {
  slug: 'fasteners-fixings',
  name: 'Fasteners and fixings',
  navLabel: 'Fasteners',
  description: 'Screws, bolts, nuts, washers, anchors and wall plugs, sold by the pack.',
  includes: ['Screws', 'Bolts and nuts'],
  segments: ['home', 'business'],
  parentSlug: null,
};

function inRouter(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

/** Words that would claim what the store does not know: stock, ratings, sales, delivery. */
const CLAIMS =
  /\b(in stock|out of stock|available|availability|ratings?|reviews?|stars?|sold|best ?sellers?|popular|discount|delivery|delivered|dispatch|ships|guarantee|warranty|certified)\b|only \d+ left|% off/i;

describe('ProductCard', () => {
  it('shows what the API sent: name, code, category, pack and the price of one pack', () => {
    inRouter(<ProductCard product={BOLT} />);
    const card = screen.getByRole('article');

    // Compared exactly: the spaces inside the size are the kind that do not break.
    expect(within(card).getByRole('heading', { level: 3 }).textContent).toBe(
      `Hex bolt M8${NBSP}×${NBSP}40${NBSP}mm, zinc plated`,
    );
    expect(within(card).getByText('Code DEMO-FF-5001')).toBeInTheDocument();
    expect(within(card).getByText('Fasteners and fixings')).toBeInTheDocument();
    expect(within(card).getByText('Pack of 50')).toBeInTheDocument();
    expect(within(card).getByText('₹240')).toBeInTheDocument();
    expect(within(card).getByText('per pack of 50, demo price')).toBeInTheDocument();
  });

  it("links to the product's page, with the product's name as the link text", () => {
    inRouter(<ProductCard product={BOLT} />);
    const links = screen.getAllByRole('link');

    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', '/p/hex-bolt-m8-40mm-zinc');
    expect(links[0]?.textContent).toBe(`Hex bolt M8${NBSP}×${NBSP}40${NBSP}mm, zinc plated`);
  });

  it('labels a demo product and its price as a demo', () => {
    inRouter(<ProductCard product={BOLT} />);
    expect(screen.getByText('Demo')).toBeInTheDocument();
    expect(screen.getByText(/demo price/)).toBeInTheDocument();
  });

  it('drops the demo labels for a product that is not sample data', () => {
    inRouter(<ProductCard product={{ ...BOLT, demo: false }} />);
    expect(screen.queryByText('Demo')).toBeNull();
    expect(screen.queryByText(/demo price/)).toBeNull();
    expect(screen.getByText('per pack of 50')).toBeInTheDocument();
  });

  it('names the brand when the product has one, and says nothing about a brand otherwise', () => {
    const brand = { slug: 'northfield-demo', name: 'Northfield (demo brand)' };
    const { unmount } = inRouter(<ProductCard product={{ ...BOLT, brand }} />);
    expect(screen.getByText('Northfield (demo brand)')).toBeInTheDocument();
    unmount();

    inRouter(<ProductCard product={BOLT} />);
    expect(screen.queryByText(/brand/i)).toBeNull();
  });

  it('says how many sizes or packs there are when the price shown is only the first one', () => {
    const { unmount } = inRouter(<ProductCard product={{ ...BOLT, variantCount: 3 }} />);
    expect(screen.getByText('One of 3 options')).toBeInTheDocument();
    unmount();

    inRouter(<ProductCard product={BOLT} />);
    expect(screen.queryByText(/options/)).toBeNull();
  });

  it('shows "Price on quotation" in place of an amount for an item sold by quotation only', () => {
    inRouter(
      <ProductCard
        product={{ ...BOLT, saleMode: 'quote_only', price: { amountMinor: 0, currency: 'INR' } }}
      />,
    );
    const card = screen.getByRole('article');

    expect(within(card).getByText('Price on quotation')).toBeInTheDocument();
    expect(readableText(card)).not.toMatch(/₹/);
    expect(within(card).queryByText(/per pack/)).toBeNull();
  });

  it('claims nothing the store does not know: no stock, rating, review, discount or delivery', () => {
    inRouter(<ProductCard product={BOLT} />);

    expect(readableText(screen.getByRole('article'))).not.toMatch(CLAIMS);
    // The only button-like thing on a card is its link: nothing pretends to add to a cart.
    expect(screen.queryByRole('button')).toBeNull();
  });

  // The check above is only worth something if it would notice a claim. Each of these is put
  // into a rendered card as a line of its own, the way a component would add it.
  it.each(['In stock', 'Only 3 left', '4.5 stars', '20% off', 'Free delivery', 'Best seller'])(
    'would be caught saying "%s"',
    (claim) => {
      inRouter(<ProductCard product={BOLT} />);
      const card = screen.getByRole('article');
      const line = document.createElement('p');
      line.textContent = claim;
      card.querySelector('h3')?.after(line);

      expect(card).toContainElement(line);
      expect(readableText(card)).toMatch(CLAIMS);
    },
  );

  it('uses the heading level the page asks for', () => {
    inRouter(<ProductCard product={BOLT} heading="h2" />);
    expect(screen.getByRole('heading', { level: 2 })).toBeInTheDocument();
  });

  it('draws the category picture as decoration, with no text alternative to read out', () => {
    inRouter(<ProductCard product={BOLT} />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('article').querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows the photograph instead of the drawing, and says when it is not the store’s own', () => {
    const image = {
      url: '/api/v1/media/bolt.png',
      alt: 'A zinc plated bolt',
      width: 800,
      height: 600,
    };
    const { unmount } = inRouter(<ProductCard product={{ ...BOLT, image }} />);
    const card = screen.getByRole('article');
    const photograph = card.querySelector('img');
    expect(photograph).toHaveAttribute('src', image.url);
    expect(photograph).toHaveAttribute('width', '800');
    expect(photograph).toHaveAttribute('height', '600');
    expect(photograph).toHaveAttribute('loading', 'lazy');
    expect(card.querySelector('svg')).toBeNull();
    expect(card).not.toHaveTextContent('Sample picture');
    unmount();

    inRouter(<ProductCard product={{ ...BOLT, image: { ...image, standIn: true } }} />);
    expect(screen.getByRole('article')).toHaveTextContent('Sample picture');
  });
});

describe('ProductGrid', () => {
  it('lists the products in the order given', () => {
    const second = {
      ...BOLT,
      slug: 'wall-plug',
      title: 'Wall plug with screw',
      sku: 'DEMO-FF-5002',
    };
    inRouter(<ProductGrid products={[BOLT, second]} />);

    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[1]).toHaveTextContent('Wall plug with screw');
  });
});

describe('CategoryCard', () => {
  it("links to the category's page by its name and carries its description", () => {
    inRouter(<CategoryCard category={FASTENERS} />);

    expect(screen.getByRole('link', { name: 'Fasteners and fixings' })).toHaveAttribute(
      'href',
      '/c/fasteners-fixings',
    );
    expect(
      screen.getByRole('heading', { level: 3, name: 'Fasteners and fixings' }),
    ).toBeInTheDocument();
    expect(screen.getByText(FASTENERS.description)).toBeInTheDocument();
  });

  it('is laid out as a list of categories', () => {
    inRouter(<CategoryGrid categories={[FASTENERS]} heading="h2" />);
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 2 })).toBeInTheDocument();
  });
});

describe('CategoryIllustration', () => {
  it('has a drawing of its own for plywood and for each of the eight launch categories', () => {
    expect([...ILLUSTRATED_CATEGORIES].sort()).toEqual([
      'bathroom-accessories',
      'cabinet-furniture-hardware',
      'door-window-fittings',
      'fasteners-fixings',
      'kitchen-organisers',
      'office-maintenance',
      'plumbing-fittings',
      'plywood-boards',
      'storage-shelving',
    ]);
  });

  it('draws each category differently, and a carton for a category it does not know', () => {
    const drawn = (slug: string) =>
      render(<CategoryIllustration slug={slug} />).container.innerHTML;

    const drawings = ILLUSTRATED_CATEGORIES.map(drawn);
    expect(new Set(drawings).size).toBe(ILLUSTRATED_CATEGORIES.length);

    const carton = drawn('a-category-added-later');
    expect(carton).toContain('<svg');
    expect(drawings).not.toContain(carton);
    expect(drawn('another-new-category')).toBe(carton);
  });
});
