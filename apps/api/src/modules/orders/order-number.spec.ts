import { describe, expect, it } from 'vitest';
import { ORDER_NUMBER_ALPHABET, ORDER_NUMBER_PATTERN, newOrderNumber } from './order-number.js';

describe('order numbers', () => {
  it('are SO, five characters, five characters', () => {
    for (let index = 0; index < 200; index += 1) {
      expect(newOrderNumber()).toMatch(ORDER_NUMBER_PATTERN);
    }
  });

  it('use digits and capitals, without the letters that are mistaken for others', () => {
    expect(ORDER_NUMBER_ALPHABET).toHaveLength(32);
    expect(new Set(ORDER_NUMBER_ALPHABET).size).toBe(32);
    expect(ORDER_NUMBER_ALPHABET).not.toMatch(/[ILOU]/);
    expect(ORDER_NUMBER_ALPHABET).toMatch(/^[0-9A-Z]+$/);
  });

  it('are drawn from the random source they are given, one draw for each character', () => {
    const draws: number[] = [];
    const number = newOrderNumber((below) => {
      draws.push(below);
      return draws.length - 1;
    });

    expect(number).toBe('SO-01234-56789');
    expect(draws).toEqual(Array.from({ length: 10 }, () => 32));
    expect(newOrderNumber(() => 31)).toBe('SO-ZZZZZ-ZZZZZ');
  });

  it('do not repeat in a few thousand', () => {
    const made = new Set(Array.from({ length: 5_000 }, () => newOrderNumber()));
    expect(made.size).toBe(5_000);
  });
});
