import { describe, expect, it } from 'vitest';
import { readSuggestions, suggestText, suggestUrl } from './suggestions';

describe('suggestText', () => {
  it('asks from two characters, with spaces tidied', () => {
    expect(suggestText('h')).toBeUndefined();
    expect(suggestText('  h  ')).toBeUndefined();
    expect(suggestText('hi')).toBe('hi');
    expect(suggestText('  hex   bolt ')).toBe('hex bolt');
  });

  it('does not ask for text the search would refuse', () => {
    expect(suggestText('a'.repeat(100))).toHaveLength(100);
    expect(suggestText('a'.repeat(101))).toBeUndefined();
  });
});

describe('suggestUrl', () => {
  it('is an address of this site, with the text encoded', () => {
    expect(suggestUrl('hex bolt')).toBe('/api/v1/search/suggest?q=hex+bolt');
    expect(suggestUrl('a&b=c#d')).toBe('/api/v1/search/suggest?q=a%26b%3Dc%23d');
  });
});

describe('readSuggestions', () => {
  const ANSWER = {
    query: 'hin',
    categories: [{ slug: 'door-window-fittings', name: 'Door and window fittings' }],
    products: [
      { slug: 'butt-hinge', title: 'Butt hinge', sku: 'DEMO-DW-1001', demo: true },
      { slug: 'real-hinge', title: 'Real hinge', sku: 'RH-1', demo: false },
    ],
  };

  it('lists categories first, then products, each with its page', () => {
    expect(readSuggestions(ANSWER)).toEqual([
      {
        key: 'c:door-window-fittings',
        kind: 'category',
        to: '/c/door-window-fittings',
        label: 'Door and window fittings',
        demo: false,
      },
      {
        key: 'p:butt-hinge',
        kind: 'product',
        to: '/p/butt-hinge',
        label: 'Butt hinge',
        code: 'DEMO-DW-1001',
        demo: true,
      },
      {
        key: 'p:real-hinge',
        kind: 'product',
        to: '/p/real-hinge',
        label: 'Real hinge',
        code: 'RH-1',
        demo: false,
      },
    ]);
  });

  it('labels a product as sample data unless the answer clearly says it is not', () => {
    const [first, second] = readSuggestions({
      products: [
        { slug: 'a', title: 'A', sku: 'A-1' },
        { slug: 'b', title: 'B', sku: 'B-1', demo: 'no' },
      ],
    });
    expect(first?.demo).toBe(true);
    expect(second?.demo).toBe(true);
  });

  it.each([
    ['nothing', undefined],
    ['text', 'hinge'],
    ['a list', []],
    ['an error document', { status: 422, code: 'VALIDATION_FAILED' }],
    ['lists that are not lists', { categories: 'x', products: 7 }],
  ])('gives no suggestions for %s', (_name, body) => {
    expect(readSuggestions(body)).toEqual([]);
  });

  it('leaves out an entry whose address could lead anywhere else', () => {
    const suggestions = readSuggestions({
      categories: [
        { slug: '../admin', name: 'Up' },
        { slug: 'https://example.com', name: 'Elsewhere' },
        { slug: 'Good-Looking', name: 'Capitals' },
        { slug: 'fine', name: '' },
        null,
        'text',
      ],
      products: [
        { slug: '/p/x', title: 'Slash', sku: 'X' },
        { slug: 'x?y=1', title: 'Query', sku: 'X' },
        { slug: 'ok', title: 'Fine', sku: 'OK-1', demo: false },
        { slug: 'no-code', title: 'No code' },
      ],
    });
    expect(suggestions.map((suggestion) => suggestion.to)).toEqual(['/p/ok']);
  });
});
