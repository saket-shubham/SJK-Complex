import type { Category, Pack, ProductSummary } from '@app/contracts';
import { render, screen, within } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { assembleStory } from '~/lib/landing';
import { CHAPTERS, COUNTED_PRODUCTS, KIND_CATEGORY } from '~/site/landing-story';
import { CabinetStory } from './cabinet-story';
import { poseAt } from './scene/pose';
import { sceneWriterOf } from './use-scene-pose';

const CATEGORIES: Category[] = Object.values(KIND_CATEGORY).map((slug) => ({
  slug,
  name: `Kind ${slug}`,
  navLabel: slug,
  description: 'A category.',
  includes: [],
  segments: ['home'],
  parentSlug: null,
}));

function product(slug: string, pack: Pack = { quantity: 50, unit: 'piece' }): ProductSummary {
  return {
    slug,
    title: `Product ${slug}`,
    sku: 'DEMO-1',
    category: { slug: 'fasteners-fixings', name: 'Fasteners and fixings' },
    brand: null,
    variantCount: 1,
    pack,
    price: { amountMinor: 24000, currency: 'INR' },
    saleMode: 'buy',
    demo: true,
  };
}

/** The sample product of each place, which comes after the store's own. */
const SLUGS: string[] = CHAPTERS.flatMap((chapter) => [...chapter.products]).filter(
  (_, index) => index % 2 === 1,
);

function page(categories: Category[] | null, products: ProductSummary[] | null, demo = true) {
  return (
    <MemoryRouter>
      <CabinetStory story={assembleStory(categories, products)} demo={demo} />
    </MemoryRouter>
  );
}

const full = () =>
  page(
    CATEGORIES,
    SLUGS.map((slug) => product(slug)),
  );

function chapter(name: string): HTMLElement {
  return screen.getByRole('region', { name });
}

describe('the cabinet story as the server sends it', () => {
  it('has no style attribute, no style element, and one place for every address', () => {
    const markup = renderToStaticMarkup(full());
    expect(markup).not.toMatch(/\sstyle=|<style/);
    const ids = [...markup.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const { id } of CHAPTERS) {
      expect(ids).toContain(id);
      expect(markup).toContain(`href="#${id}"`);
    }
  });

  it('tells six chapters in order, with their products, packs and demo prices', () => {
    render(full());
    expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
      'The right fitting, in the quantity the job needs',
      'Hinges first',
      'Slides, handles, a tray',
      'Water in, towels up',
      'Fifty means fifty',
      'What are you fitting out?',
    ]);
    const row = within(chapter('Hinges first')).getAllByRole('listitem')[0];
    expect(row).toHaveTextContent(
      /^DemoProduct soft-close-concealed-hinge-full-overlayPack of 50 · ₹240 demo price$/,
    );
    expect(screen.getByText(/^Demo products: names, codes and prices are made up/)).toBeVisible();
  });

  it('leaves out a product the store did not send', () => {
    const missing = 'towel-rail-600mm-stainless';
    render(
      page(
        CATEGORIES,
        SLUGS.filter((slug) => slug !== missing).map((slug) => product(slug)),
      ),
    );
    const links = within(chapter('Water in, towels up')).getAllByRole('link', { name: /^Product/ });
    expect(links).toHaveLength(3);
    expect(screen.queryByText(`Product ${missing}`)).toBeNull();
  });

  it('says fifty only of a pack of fifty', () => {
    const { container } = render(
      page(CATEGORIES, [product(COUNTED_PRODUCTS[0] ?? '', { quantity: 25, unit: 'piece' })]),
    );
    const bolts = chapter('A pack is a count');
    expect(bolts).not.toHaveTextContent(/fifty|bolts in this pack|counted out/i);
    expect(container.querySelector('[data-lb="e0"]')).toBeNull();
  });

  it('keeps its own words, and no row, price, category or choice, without the API', () => {
    const { container } = render(page(null, null, false));
    expect(screen.getAllByRole('heading')).toHaveLength(6);
    expect(container).not.toHaveTextContent(/₹|Demo|Pack of/);
    expect(container.querySelectorAll('a[href^="/c/"], a[href^="/p/"], .kps-choice')).toHaveLength(
      0,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(
      within(chapter('What are you fitting out?'))
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/solutions/home', '/solutions/office', '/solutions/business']);
  });
});

describe('writing a pose to the scene', () => {
  it('moves and colours the parts, and leaves nothing behind', () => {
    const { container } = render(full());
    const scene = container.querySelector<HTMLElement>('.kps-scene');
    if (scene === null) throw new Error('The story has no scene.');
    const before = scene.outerHTML;
    const pose = poseAt(4, 'wide');
    const writer = sceneWriterOf(scene);
    writer.write(pose);

    const room = scene.querySelector<HTMLElement>('[data-cam="room"]');
    expect(room?.getAttribute('style')).toMatch(/^transform:/);
    expect(scene.getAttribute('data-tone-hinge')).toBe('steel');
    expect(scene.hasAttribute('data-tone-bolt')).toBe(false);
    expect(scene.querySelector<HTMLElement>('[data-lb="e0"]')?.style.visibility).toBe('visible');

    writer.clear();
    expect(scene.outerHTML).toBe(before);
  });
});
