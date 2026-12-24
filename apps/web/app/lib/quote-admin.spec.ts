// @vitest-environment node
import { ACCEPTED_QUOTE_VIEWS, QUOTE_STATUSES } from '@app/contracts';
import { describe, expect, it } from 'vitest';
import {
  adminQuoteListApiQuery,
  adminQuoteListHref,
  formatDay,
  publishRefusal,
  QUOTE_VIEWS,
  readAdminQuoteListState,
  viewOf,
} from './quote-admin';

// The queue of quotations: what was chosen in its address, and the address of each choice.

const read = (query: string) => readAdminQuoteListState(new URLSearchParams(query));
const PLAIN = { status: null, accepted: null, q: '', page: 1 };

describe('the address of the queue', () => {
  it('reads every choice', () => {
    expect(read('')).toEqual(PLAIN);
    expect(read('status=submitted&q=%20QR-7%20&page=3')).toEqual({
      status: 'submitted',
      accepted: null,
      q: 'QR-7',
      page: 3,
    });
    for (const status of QUOTE_STATUSES) expect(read(`status=${status}`).status).toBe(status);
    for (const view of ACCEPTED_QUOTE_VIEWS) expect(read(`accepted=${view}`).accepted).toBe(view);
  });

  it('lets a kind of acceptance take the place of the status, as the API does', () => {
    expect(read('accepted=to_follow_up&status=quoted')).toEqual({
      ...PLAIN,
      accepted: 'to_follow_up',
    });
  });

  it.each(['status=paid', 'accepted=yes', 'q=%20', `q=${'A'.repeat(41)}`, 'page=0', 'page=1e3'])(
    'drops %s and keeps what stands beside it',
    (query) => {
      expect(read(query)).toEqual(PLAIN);
      expect(read(`${query}&status=quoted`).status).toBe(
        query.startsWith('status') ? null : 'quoted',
      );
    },
  );

  it('gives an address that reads back as the same choices', () => {
    for (const state of [
      { ...PLAIN, status: 'expired' as const, q: 'a b&c', page: 7 },
      { ...PLAIN, accepted: 'with_order' as const, page: 2 },
    ]) {
      expect(read(adminQuoteListHref(state).split('?')[1] ?? '')).toEqual(state);
    }
    expect(adminQuoteListHref(PLAIN)).toBe('/admin/quotes');
  });

  it('asks the API with the choices, the page and the page size', () => {
    expect(adminQuoteListApiQuery({ ...PLAIN, accepted: 'to_follow_up', q: 'QR 7' })).toBe(
      'accepted=to_follow_up&q=QR+7&page=1&pageSize=25',
    );
  });
});

describe('the views of the queue', () => {
  it('cover every status, with acceptances split by what they led to', () => {
    const statuses = QUOTE_VIEWS.map((view) => view.status).filter((status) => status !== null);
    expect([...statuses, 'accepted'].sort()).toEqual([...QUOTE_STATUSES].sort());
    expect(QUOTE_VIEWS.flatMap((view) => view.accepted ?? []).sort()).toEqual(
      [...ACCEPTED_QUOTE_VIEWS].sort(),
    );
  });

  it('are found from the address, each with words of its own for an empty list', () => {
    expect(viewOf(PLAIN)).toBeUndefined();
    expect(viewOf({ status: 'accepted', accepted: null })?.label).toBe('Accepted');
    for (const view of QUOTE_VIEWS) expect(viewOf(view)).toBe(view);
    expect(new Set(QUOTE_VIEWS.map((view) => view.empty)).size).toBe(QUOTE_VIEWS.length);
  });
});

describe('words', () => {
  it('writes a day of the calendar as it is, whatever the time zone', () => {
    expect(formatDay('2026-12-31')).toBe('31 Dec 2026');
    expect(formatDay('2027-01-01')).toBe('1 Jan 2027');
  });

  it('says why a draft could not be published', () => {
    expect(publishRefusal(['items'])).toContain('at least one line');
    expect(publishRefusal(['validUntil'])).toContain('last day');
    expect(publishRefusal([])).toBe('The draft was not published. Save it again, then publish it.');
  });
});
