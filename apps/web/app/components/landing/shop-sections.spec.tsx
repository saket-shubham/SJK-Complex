import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Category, ProductSummary } from '@app/contracts';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { categoriesTitle } from './category-strip';
import { packLayout, PackTile } from './pack-tile';
import { WIDE_QUERY } from './scene/queries';
import { ShopSections, type ShopSectionsProps } from './shop-sections';

const BOLT: ProductSummary = {
  slug: 'hex-bolt-m8-40mm-zinc',
  title: 'Hex bolt M8 × 40 mm, zinc plated',
  sku: 'DEMO-1001',
  brand: null,
  category: { slug: 'fasteners-fixings', name: 'Fasteners and fixings' },
  pack: { quantity: 50, unit: 'piece' },
  price: { amountMinor: 24000, currency: 'INR' },
  saleMode: 'buy',
  variantCount: 3,
  demo: true,
};
const PLAIN: ProductSummary = {
  ...BOLT,
  slug: 'wood-screw',
  title: 'Wood screw',
  saleMode: 'quote_only',
  variantCount: 1,
  demo: false,
};
const FASTENERS: Category = {
  slug: 'fasteners-fixings',
  name: 'Fasteners and fixings',
  navLabel: 'Fasteners',
  description: 'Bolts and screws.',
  includes: [],
  segments: [],
  parentSlug: null,
};

function tile(product: ProductSummary) {
  const { container } = render(
    <MemoryRouter>
      <PackTile product={product} />
    </MemoryRouter>,
  );
  return container;
}

describe('a product on the pegboard', () => {
  it.each([
    [{ quantity: 50, unit: 'piece' }, 50],
    [{ quantity: 1, unit: 'pair' }, 2],
    [{ quantity: 51, unit: 'piece' }, 1],
  ] as const)('is drawn as the pieces of %o', (pack, pieces) => {
    expect(tile({ ...BOLT, pack }).querySelectorAll('.kps-pack > svg')).toHaveLength(pieces);
  });

  it('has a layout for every number, with room for the largest of each', () => {
    const css = readFileSync(join(import.meta.dirname, 'shop.css'), 'utf8');
    for (let pieces = 1; pieces <= 50; pieces += 1) {
      const rule = new RegExp(`\\.${packLayout(pieces)} \\{\\s*--kps-piece: ([\\d.]+)%`).exec(css);
      const cell = Number(rule?.[1]) + 2;
      const across = Math.floor(100 / cell);
      // the picture inside its padding: 86 wide, and 100 / 1.15 - 14 high
      const high = ((100 / 1.15 - 14) / 86) * 100;
      expect(Math.ceil(pieces / across) * cell, `${String(pieces)} pieces`).toBeLessThanOrEqual(
        high,
      );
    }
  });

  it('says what the store sent, and where it is in the cabinet', () => {
    const text = tile(BOLT).textContent;
    expect(text).toContain('Demo');
    expect(text).toContain('Pack of 50');
    expect(text).toContain('Code DEMO-1001');
    expect(text).toContain('₹240, demo price');
    expect(text).toContain('One of 3 options');
    expect(screen.getByRole('link', { name: 'In the cabinet: 04 Bolts' })).toHaveAttribute(
      'href',
      '/#bolts',
    );
  });

  it('shows the photograph of a product that has one, and marks a sample', () => {
    const image = {
      url: '/api/v1/media/bolt.png',
      alt: 'A zinc plated bolt',
      width: 800,
      height: 600,
    };
    const container = tile({ ...PLAIN, image: { ...image, standIn: true } });
    expect(container.querySelector('img')).toHaveAttribute('src', image.url);
    expect(container.querySelector('.kps-pack')).toBeNull();
    expect(container.textContent).toContain('Sample picture');
  });

  it('shows no figure, no count and no place for a product that has none', () => {
    const container = tile(PLAIN);
    expect(container.querySelectorAll('.kps-pack > svg')).toHaveLength(1);
    expect(container.textContent).toContain('Price on quotation');
    expect(container.textContent).not.toMatch(/₹|Demo|demo|In the cabinet/);
  });
});

describe('the shopping sections', () => {
  const show = (given: Partial<ShopSectionsProps>) =>
    render(
      <MemoryRouter>
        <ShopSections
          categories={{ status: 'ok', data: [FASTENERS] }}
          featured={{ status: 'ok', data: { items: [BOLT, PLAIN] } }}
          storyProducts={{ status: 'ok', data: [BOLT] }}
          collections={[]}
          {...given}
        />
      </MemoryRouter>,
    );

  it('show the categories and the products that were sent', () => {
    show({});
    expect(screen.getByRole('region', { name: 'One category, one store' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Fasteners' })).toHaveAttribute(
      'href',
      '/c/fasteners-fixings',
    );
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();
    // one product is no list
    expect(screen.queryByText('An example list')).toBeNull();
  });

  it('say twice, in order, what could not be loaded, and keep the rest', () => {
    const down = { status: 'unavailable', reference: 'req-1' } as const;
    show({ categories: down, featured: down, storyProducts: down });
    const alerts = screen.getAllByRole('alert');
    expect(alerts.map((alert) => within(alert).getByRole('heading').textContent)).toEqual([
      'The categories could not be loaded',
      'The products could not be loaded',
    ]);
    expect(screen.queryAllByRole('article')).toHaveLength(0);
    expect(
      within(screen.getByRole('region', { name: 'Before you order' })).getAllByRole('link'),
    ).toHaveLength(4);
    expect(screen.getByRole('link', { name: 'Request a bulk quote' })).toBeInTheDocument();
  });

  it('show no product when the products of the story did not come', () => {
    show({ storyProducts: { status: 'unavailable', reference: 'req-2' } });
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.queryAllByRole('article')).toHaveLength(0);
  });

  it('count the categories in words, up to twelve', () => {
    expect(categoriesTitle(8)).toBe('Eight categories, one store');
    expect([categoriesTitle(0), categoriesTitle(13), categoriesTitle(null)]).toEqual(
      Array(3).fill('Product categories'),
    );
  });

  it('ask about the window with the one wide query only', () => {
    const css = readFileSync(join(import.meta.dirname, 'shop.css'), 'utf8');
    expect([...css.matchAll(/@media ([^{]+) \{/g)].map((match) => match[1])).toEqual([WIDE_QUERY]);
  });
});
