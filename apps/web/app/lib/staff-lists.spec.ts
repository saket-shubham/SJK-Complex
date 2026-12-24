// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  isNarrowed,
  listAddress,
  listApiQuery,
  listCaption,
  matching,
  readAuditListState,
  readBrandListState,
  readBusinessListState,
  readCategoryListState,
  readPage,
  readProductListState,
  readStaffListState,
  STAFF_LIST_PAGE_SIZE,
} from './staff-lists';

// What a member of staff chose on a staff list, read from the address. A value that makes no
// sense is dropped without a word, and takes nothing with it.

const params = (query: string) => new URLSearchParams(query);
const ID = '0193e7a0-0000-7000-8000-0000000000aa';

describe('the parts every list uses', () => {
  it.each(['', '0', '-1', 'two', '1e3', '0x10', '1.5', '9999999', '100001', null])(
    'reads %j as the first page',
    (value) => {
      expect(readPage(value)).toBe(1);
    },
  );

  it('names a choice in the address only when it is made, and the page only after the first', () => {
    expect(listAddress('/list', { q: '', status: null, role: undefined })).toBe('/list');
    expect(listAddress('/list', { q: 'a b&c' }, 1)).toBe('/list?q=a+b%26c');
    expect(listAddress('/list', { q: 'a' }, 3)).toBe('/list?q=a&page=3');
    expect(isNarrowed({ q: '', status: null })).toBe(false);
    expect(isNarrowed({ q: '', status: 'active' })).toBe(true);
  });

  it('always tells the API the page and its size', () => {
    expect(listApiQuery({ q: '' }, 2)).toBe(`page=2&pageSize=${STAFF_LIST_PAGE_SIZE}`);
  });

  it('says what a list holds and what it is narrowed to', () => {
    expect(listCaption(1, ['brand', 'brands'])).toBe('1 brand');
    expect(listCaption(0, ['brand', 'brands'], [null, matching('')])).toBe('0 brands');
    expect(listCaption(3, ['brand', 'brands'], ['In use', matching('bolt')])).toBe(
      '3 brands: In use, matching "bolt"',
    );
  });
});

describe('the lists', () => {
  it('read every choice they offer', () => {
    expect(readProductListState(params(`state=draft&categoryId=${ID}&q=hinge&page=2`))).toEqual({
      state: 'draft',
      categoryId: ID,
      q: 'hinge',
      page: 2,
    });
    expect(readCategoryListState(params('q=door&status=hidden'))).toEqual({
      q: 'door',
      status: 'hidden',
    });
    expect(readBrandListState(params('q=door&status=inactive&page=2'))).toEqual({
      q: 'door',
      status: 'inactive',
      page: 2,
    });
    expect(readBusinessListState(params('status=submitted&q=traders'))).toEqual({
      status: 'submitted',
      q: 'traders',
      page: 1,
    });
    expect(readStaffListState(params('q=meera&role=staff_sales'))).toEqual({
      q: 'meera',
      role: 'staff_sales',
      page: 1,
    });
  });

  it('drop only the value that makes no sense', () => {
    expect(readProductListState(params('state=gone&categoryId=7&q=hinge&page=x'))).toEqual({
      state: null,
      categoryId: null,
      q: 'hinge',
      page: 1,
    });
    expect(readBrandListState(params('status=hidden&q=%20&page=2'))).toEqual({
      q: '',
      status: null,
      page: 2,
    });
    expect(readBusinessListState(params('status=made-up&page=abc')).status).toBeNull();
    expect(readStaffListState(params('role=seller')).role).toBeNull();
  });
});

describe('readAuditListState', () => {
  it('reads the kind, the thing it is about and the two days', () => {
    expect(
      readAuditListState(
        params(
          `action=report.exported&targetType=order&targetId=${ID}&from=2026-12-01&to=2026-12-31&page=2`,
        ),
      ),
    ).toEqual({
      action: 'report.exported',
      targetType: 'order',
      targetId: ID,
      from: '2026-12-01',
      to: '2026-12-31',
      page: 2,
    });
  });

  it('drops a reference without its kind, and a day that is not one', () => {
    expect(readAuditListState(params(`targetId=${ID}&from=2026-02-30&to=yesterday`))).toEqual({
      action: null,
      targetType: null,
      targetId: null,
      from: null,
      to: null,
      page: 1,
    });
    expect(readAuditListState(params('targetType=Order!&action=made.up')).targetType).toBeNull();
  });
});
