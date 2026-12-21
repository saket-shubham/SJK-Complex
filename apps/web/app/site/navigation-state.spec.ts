import { describe, expect, it } from 'vitest';
import { KEEP_FOCUS, keepsFocus, rereadWhenRefused } from './navigation-state';

describe('keepsFocus', () => {
  it('is true only for a move marked with KEEP_FOCUS', () => {
    expect(keepsFocus(KEEP_FOCUS)).toBe(true);
    expect(keepsFocus({ keepFocus: 'yes' })).toBe(false);
    expect(keepsFocus(null)).toBe(false);
    expect(keepsFocus(undefined)).toBe(false);
    expect(keepsFocus('keepFocus')).toBe(false);
  });
});

describe('rereadWhenRefused', () => {
  it('reads the page again after a form that was refused', () => {
    for (const actionStatus of [400, 404, 409, 422, 500, 503]) {
      expect(rereadWhenRefused({ actionStatus, defaultShouldRevalidate: false })).toBe(true);
    }
  });

  it('leaves everything else to React Router', () => {
    for (const defaultShouldRevalidate of [true, false]) {
      expect(rereadWhenRefused({ defaultShouldRevalidate })).toBe(defaultShouldRevalidate);
      expect(rereadWhenRefused({ actionStatus: 200, defaultShouldRevalidate })).toBe(
        defaultShouldRevalidate,
      );
      expect(rereadWhenRefused({ actionStatus: 302, defaultShouldRevalidate })).toBe(
        defaultShouldRevalidate,
      );
    }
  });
});
