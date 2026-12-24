import { describe, expect, it } from 'vitest';
import {
  customerListApiQuery,
  customerListHref,
  isCustomerSearch,
  noteCountText,
  notesHref,
  readCustomerListState,
  readNotesPage,
} from './customer-lists';

const read = (query: string) => readCustomerListState(new URLSearchParams(query));

describe('the choices on the customer list', () => {
  it('are read from the address', () => {
    expect(read('q=+asha+&status=suspended&page=3')).toEqual({
      q: 'asha',
      typed: 'asha',
      problem: null,
      status: 'suspended',
      page: 3,
    });
  });

  it.each(['', 'q=', 'q=+++', 'status=gone', 'page=two', 'page=0', 'page=1e3'])(
    'drop what makes no sense, and then there is no search: %j',
    (query) => {
      const state = read(query);
      expect(state).toEqual({ q: '', typed: '', problem: null, status: null, page: 1 });
      expect(isCustomerSearch(state)).toBe(false);
    },
  );

  it('keep a search that cannot be made, with the reason, and ask for nothing', () => {
    const short = read('q=a&status=active');
    expect(short).toMatchObject({ q: '', typed: 'a', problem: 'Type at least 2 characters' });
    expect(isCustomerSearch(short)).toBe(false);

    const long = read(`q=${'x'.repeat(500)}`);
    expect(long.problem).toBe('Use at most 120 characters');
    expect(long.typed).toHaveLength(200);
  });

  it('are a search when there is a text or a state', () => {
    expect(isCustomerSearch(read('q=ab'))).toBe(true);
    expect(isCustomerSearch(read('status=active'))).toBe(true);
  });

  it('go to the API without an empty search box', () => {
    expect(customerListApiQuery(read('status=active'))).toBe('page=1&pageSize=25&status=active');
    expect(customerListApiQuery(read('q=a%40b&page=2'))).toBe('page=2&pageSize=25&q=a%40b');
  });

  it('make the address of each page', () => {
    expect(customerListHref()).toBe('/admin/customers');
    expect(customerListHref({ ...read('q=asha+v&status=active'), page: 2 })).toBe(
      '/admin/customers?q=asha+v&status=active&page=2',
    );
  });
});

describe('the pages of the notes', () => {
  it('are chosen in the address of the record they are about', () => {
    expect(readNotesPage(new URLSearchParams('notes=2'))).toBe(2);
    expect(readNotesPage(new URLSearchParams('notes=-2'))).toBe(1);
    expect(readNotesPage(new URLSearchParams())).toBe(1);
    expect(notesHref('/admin/orders/7', 1)).toBe('/admin/orders/7#notes');
    expect(notesHref('/admin/orders/7', 2)).toBe('/admin/orders/7?notes=2#notes');
  });

  it('are counted in words', () => {
    const page = { items: [], page: 1, pageSize: 20 };
    expect(noteCountText({ ...page, total: 1 })).toBe('1 note');
    expect(noteCountText({ ...page, total: 0 })).toBe('0 notes');
  });
});
