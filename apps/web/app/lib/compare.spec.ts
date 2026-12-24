import { COMPARE_MAX_PRODUCTS, MAX_FILTER_VALUES } from '@app/contracts';
import { describe, expect, it } from 'vitest';
import {
  carryComparison,
  compareChoice,
  compareHref,
  comparisonParam,
  readCompared,
  readComparison,
  withoutProduct,
} from './compare';

const FOUR = ['a', 'b', 'c', 'd'];

describe('the products named in the address of the comparison', () => {
  it('are read in order, each once, without what cannot be a product', () => {
    const params = new URLSearchParams('slug=bolt&slug=hinge&slug=bolt&slug=../x&slug=&slug=No');
    expect(readCompared(params)).toEqual(['bolt', 'hinge']);
  });

  it('may be more than fit, up to what the API takes: its answer says which were left out', () => {
    const many = Array.from({ length: MAX_FILTER_VALUES + 5 }, (_, index) => `p-${String(index)}`);
    const read = readCompared(new URLSearchParams(many.map((slug) => ['slug', slug])));
    expect(read).toEqual(many.slice(0, MAX_FILTER_VALUES));
  });

  it('are none in a plain address', () => {
    expect(readCompared(new URLSearchParams())).toEqual([]);
  });
});

describe('the comparison under way', () => {
  it('survives being carried in an address and read again', () => {
    const path = carryComparison('/c/hinges?page=2', ['bolt', 'hinge']);
    const url = new URL(path, 'http://site.invalid');
    expect(url.searchParams.get('page')).toBe('2');
    expect(readComparison(url.searchParams)).toEqual(['bolt', 'hinge']);
  });

  it('leaves an address as it is when there is none', () => {
    expect(carryComparison('/c/hinges', [])).toBe('/c/hinges');
    expect(comparisonParam([])).toBeUndefined();
  });

  it('is never more than fits, and drops nonsense and repeats', () => {
    const params = new URLSearchParams({ compare: 'a,b,a,<script>,c,d,e' });
    expect(readComparison(params)).toEqual(FOUR);
    expect(FOUR).toHaveLength(COMPARE_MAX_PRODUCTS);
  });
});

describe('the "Compare" link of a product', () => {
  it('adds the product at the end', () => {
    expect(compareChoice([], 'bolt')).toEqual({ state: 'add', to: '/compare?slug=bolt' });
    expect(compareChoice(['bolt'], 'hinge')).toEqual({
      state: 'add',
      to: '/compare?slug=bolt&slug=hinge',
    });
  });

  it('opens the comparison as it is when the product is in it already', () => {
    expect(compareChoice(['bolt', 'hinge'], 'bolt')).toEqual({
      state: 'in',
      to: '/compare?slug=bolt&slug=hinge',
    });
    expect(compareChoice(FOUR, 'd').state).toBe('in');
  });

  it('adds nothing to a full comparison', () => {
    expect(compareChoice(FOUR, 'e')).toEqual({ state: 'full', to: compareHref(FOUR) });
  });
});

describe('removing a product', () => {
  it('leaves the others in their order', () => {
    expect(withoutProduct(FOUR, 'b')).toEqual(['a', 'c', 'd']);
    expect(withoutProduct(FOUR, 'z')).toEqual(FOUR);
  });

  it('leads to the empty comparison when it was the last', () => {
    expect(compareHref(withoutProduct(['a'], 'a'))).toBe('/compare');
  });
});
