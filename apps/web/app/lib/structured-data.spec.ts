import type { ProductDetail } from '@app/contracts';
import { describe, expect, it } from 'vitest';
import {
  breadcrumbData,
  productData,
  productListData,
  structuredDataText,
} from './structured-data';

const SITE = { origin: 'https://shop.example', indexing: true };

const inr = (amountMinor: number) => ({ amountMinor, currency: 'INR' as const });

const PRODUCT: ProductDetail = {
  slug: 'butt-hinge-100mm',
  title: 'Butt hinge 100 mm',
  sku: 'HNG-100-SS',
  category: { slug: 'door-window-hardware', name: 'Door and window hardware' },
  brand: { slug: 'northgate', name: 'Northgate' },
  variantCount: 3,
  pack: { quantity: 2, unit: 'piece' },
  price: inr(24_050),
  saleMode: 'buy',
  demo: false,
  description: 'A steel hinge for an internal door.',
  specifications: [],
  specificationFields: [],
  variants: [
    {
      sku: 'HNG-100-SS',
      name: '100 mm',
      pack: { quantity: 2, unit: 'piece' },
      price: inr(24_050),
      saleMode: 'buy',
      minQuantity: 1,
      quantityStep: 1,
      specifications: [],
      priceTiers: [{ minQuantity: 10, maxQuantity: null, price: inr(20_000) }],
      availability: 'in_stock',
    },
    {
      sku: 'HNG-125-SS',
      name: '125 mm',
      pack: { quantity: 2, unit: 'piece' },
      price: inr(5),
      saleMode: 'buy',
      minQuantity: 1,
      quantityStep: 1,
      specifications: [],
      priceTiers: [],
      availability: 'out_of_stock',
    },
    {
      sku: 'HNG-150-SS',
      name: '150 mm',
      pack: { quantity: 2, unit: 'piece' },
      price: inr(90_000),
      saleMode: 'quote_only',
      minQuantity: 1,
      quantityStep: 1,
      specifications: [],
      priceTiers: [],
      availability: 'not_tracked',
    },
  ],
  unavailableVariants: [
    { sku: 'HNG-075-SS', name: '75 mm', pack: { quantity: 2, unit: 'piece' }, specifications: [] },
  ],
  images: [{ url: '/media/hinge.webp', alt: 'The hinge, open', width: 800, height: 600 }],
};

describe('productData', () => {
  it('states what the page states, and nothing more', () => {
    // Compared whole: a rating, a review, stock or a delivery time would be a further field.
    expect(productData(SITE, PRODUCT, 'HNG-100-SS')).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'Butt hinge 100 mm',
      url: 'https://shop.example/p/butt-hinge-100mm',
      sku: 'HNG-100-SS',
      description: 'A steel hinge for an internal door.',
      brand: { '@type': 'Brand', name: 'Northgate' },
      image: ['https://shop.example/media/hinge.webp'],
      offers: {
        '@type': 'Offer',
        url: 'https://shop.example/p/butt-hinge-100mm',
        price: '240.50',
        priceCurrency: 'INR',
      },
    });
  });

  it('gives the price of the size on show, in rupees with two decimals', () => {
    expect(productData(SITE, PRODUCT, 'HNG-125-SS')).toMatchObject({
      sku: 'HNG-125-SS',
      offers: { price: '0.05' },
    });
  });

  it('gives no price where the page shows none', () => {
    expect(productData(SITE, PRODUCT, 'HNG-150-SS')).not.toHaveProperty('offers');
    expect(productData(SITE, PRODUCT, 'HNG-075-SS')).not.toHaveProperty('offers');
  });

  it('leaves out what the product does not have', () => {
    const bare = productData(
      SITE,
      { ...PRODUCT, brand: null, description: '', images: [] },
      'HNG-100-SS',
    );
    for (const name of ['brand', 'description', 'image']) expect(bare).not.toHaveProperty(name);
  });

  it('leaves out a picture that is not the store’s own', () => {
    const [own] = PRODUCT.images;
    if (own === undefined) throw new Error('a picture expected');
    const standIn = { ...own, url: '/api/v1/media/sample.png', standIn: true };
    const mixed = productData(SITE, { ...PRODUCT, images: [standIn, own] }, 'HNG-100-SS');
    expect(mixed?.image).toEqual(productData(SITE, PRODUCT, 'HNG-100-SS')?.image);
    const none = productData(SITE, { ...PRODUCT, images: [standIn] }, 'HNG-100-SS');
    expect(none).not.toHaveProperty('image');
  });

  it('describes no sample product', () => {
    expect(productData(SITE, { ...PRODUCT, demo: true }, 'HNG-100-SS')).toBeNull();
  });
});

describe('breadcrumbData', () => {
  it('lists the steps from the home page, each with its address on the public origin', () => {
    const trail = [{ label: 'Brands', to: '/brands' }, { label: 'Northgate' }];
    expect(breadcrumbData(SITE, trail, '/brands/northgate')).toEqual({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://shop.example/' },
        { '@type': 'ListItem', position: 2, name: 'Brands', item: 'https://shop.example/brands' },
        {
          '@type': 'ListItem',
          position: 3,
          name: 'Northgate',
          item: 'https://shop.example/brands/northgate',
        },
      ],
    });
  });
});

describe('productListData', () => {
  const real = { slug: 'a', title: 'A', demo: false };
  const sample = { slug: 'b', title: 'B', demo: true };

  it('lists the real products and leaves sample ones out', () => {
    expect(productListData(SITE, 'Northgate', [sample, real])).toMatchObject({
      '@type': 'ItemList',
      itemListElement: [{ position: 1, name: 'A', url: 'https://shop.example/p/a' }],
    });
  });

  it('is nothing when every product is a sample', () => {
    expect(productListData(SITE, 'Northgate', [sample])).toBeNull();
    expect(productListData(SITE, 'Northgate', [])).toBeNull();
  });
});

describe('structuredDataText', () => {
  it('holds no "<", and reads back as what it was made from', () => {
    const data = { name: 'Hinge </script><script>alert(1)</script> <!-- & "quoted"' };
    const text = structuredDataText(data);
    expect(text).not.toContain('<');
    expect(text).toContain('\\u003c/script>');
    expect(JSON.parse(text)).toEqual(data);
  });
});
