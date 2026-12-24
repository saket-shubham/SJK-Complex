import type { ProductSummary } from '@app/contracts';
import { renderToString } from 'react-dom/server';
import { createRoutesStub } from 'react-router';
import { render, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PageStructuredData, StructuredData } from './structured-data';

const REAL: ProductSummary = {
  slug: 'butt-hinge-100mm',
  title: 'Butt hinge 100 mm',
  sku: 'HNG-100-SS',
  category: { slug: 'door-window-hardware', name: 'Door and window hardware' },
  brand: null,
  variantCount: 1,
  pack: { quantity: 2, unit: 'piece' },
  price: { amountMinor: 24_050, currency: 'INR' },
  saleMode: 'buy',
  demo: false,
};

/** The component on a page of a site whose root loader gave these settings. */
async function blocksOn(indexing: boolean, indexable: boolean): Promise<string[]> {
  const Stub = createRoutesStub([
    {
      id: 'root',
      path: '/',
      loader: () => ({ site: { origin: 'https://shop.example', indexing } }),
      HydrateFallback: () => null,
      Component: () => (
        <main>
          <PageStructuredData
            indexable={indexable}
            path="/brands/northgate"
            trail={[{ label: 'Brands', to: '/brands' }, { label: 'Northgate' }]}
            list={{ name: 'Northgate', products: [REAL] }}
          />
        </main>
      ),
    },
  ]);
  const { container } = render(<Stub initialEntries={['/']} />);
  await waitFor(() => {
    expect(container.querySelector('main')).not.toBeNull();
  });
  return [...container.querySelectorAll('script[type="application/ld+json"]')].map(
    (script) => (JSON.parse(script.textContent) as { '@type': string })['@type'],
  );
}

describe('structured data on a page', () => {
  it('is there when the site and the page may both be indexed', async () => {
    expect(await blocksOn(true, true)).toEqual(['BreadcrumbList', 'ItemList']);
  });

  it('is absent when either of them may not', async () => {
    expect(await blocksOn(false, true)).toEqual([]);
    expect(await blocksOn(true, false)).toEqual([]);
  });

  it('cannot be ended or commented out by a name, in the HTML the server sends', () => {
    const name = 'Hinge </script><script>alert("x")</script> <!-- <SCRIPT & more';
    const html = renderToString(<StructuredData data={{ name }} />);
    const body = /^<script type="application\/ld\+json">(.*)<\/script>$/.exec(html)?.[1] ?? '';
    expect(body).not.toContain('<');
    // Read as a browser reads it: the text of the element, with nothing escaped as HTML.
    expect(JSON.parse(body)).toEqual({ name });
  });
});
