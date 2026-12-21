import { describe, expect, it } from 'vitest';
import { parseCookies, singleHeader } from './http.ts';

describe('parseCookies', () => {
  it('reads each cookie by name and keeps the value exactly as sent', () => {
    const cookies = parseCookies('session=abc.def%3D; csrf=AbC_-123;  theme=dark');

    expect([...cookies]).toEqual([
      ['session', 'abc.def%3D'],
      ['csrf', 'AbC_-123'],
      ['theme', 'dark'],
    ]);
  });

  it('keeps everything after the first equals sign as the value', () => {
    expect(parseCookies('token=a=b=c').get('token')).toBe('a=b=c');
  });

  it('takes the first of two cookies with one name, as the browser lists the closer one first', () => {
    expect(parseCookies('session=first; session=second').get('session')).toBe('first');
  });

  it.each([undefined, '', ';;', 'no-equals-sign', '=value-without-name'])(
    'finds no cookie in %j',
    (header) => {
      expect(parseCookies(header).size).toBe(0);
    },
  );
});

describe('singleHeader', () => {
  it('takes the first value of a header that was sent twice', () => {
    expect(singleHeader(['http://a.example', 'http://b.example'])).toBe('http://a.example');
    expect(singleHeader('http://a.example')).toBe('http://a.example');
    expect(singleHeader(undefined)).toBeUndefined();
  });
});
