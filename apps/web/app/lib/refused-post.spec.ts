import { describe, expect, it } from 'vitest';
import { isRefusedCrossSitePost } from './refused-post';

// The two messages React Router 8.5.5 throws when it refuses a form post.
const MISMATCH =
  'The `request.url` origin does not match `origin` header from a forwarded action request. Aborting the action.';
const NOT_A_URL = '`origin` header is not a valid URL. Aborting the action.';

const post = (headers: Record<string, string> = { Origin: 'https://elsewhere.example' }): Request =>
  new Request('http://shop.test/account/profile', { method: 'POST', headers });

describe('isRefusedCrossSitePost', () => {
  it('recognises a form posted from another site', () => {
    expect(isRefusedCrossSitePost(new Error(MISMATCH), post())).toBe(true);
    expect(isRefusedCrossSitePost(new Error(NOT_A_URL), post({ Origin: 'nonsense' }))).toBe(true);
  });

  it('leaves every other failure of a form post to the error log', () => {
    expect(isRefusedCrossSitePost(new Error('connection refused'), post())).toBe(false);
    expect(isRefusedCrossSitePost(new TypeError('x is not a function'), post())).toBe(false);
    expect(isRefusedCrossSitePost('Aborting the action.', post())).toBe(false);
  });

  it('does not apply to a request that carries no origin, or that only reads', () => {
    expect(isRefusedCrossSitePost(new Error(MISMATCH), post({}))).toBe(false);
    const read = new Request('http://shop.test/account', {
      headers: { Origin: 'https://elsewhere.example' },
    });
    expect(isRefusedCrossSitePost(new Error(MISMATCH), read)).toBe(false);
  });
});
