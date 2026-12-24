import { describe, expect, it } from 'vitest';
import { calendarDaySchema, endOfUtcDay, startOfUtcDay } from './dates.js';

describe('a day of the calendar', () => {
  it('is written YYYY-MM-DD', () => {
    for (const day of ['2027-01-01', '2028-02-29', '1999-12-31']) {
      expect(calendarDaySchema.parse(day)).toBe(day);
    }
  });

  it('is refused in another form, with one message', () => {
    for (const text of [
      '01-02-2027',
      '2027-1-1',
      '2027/01/01',
      'yesterday',
      '',
      '2027-01-01T00:00:00Z',
    ]) {
      const result = calendarDaySchema.safeParse(text);
      expect(result.success, text).toBe(false);
      expect(
        result.error?.issues.map((issue) => issue.message),
        text,
      ).toEqual(['Give the date as YYYY-MM-DD']);
    }
  });

  it('is refused when the calendar has no such day', () => {
    for (const text of ['2027-02-30', '2027-02-29', '2027-13-01', '2027-00-10', '2027-04-31']) {
      const result = calendarDaySchema.safeParse(text);
      expect(result.success, text).toBe(false);
      expect(
        result.error?.issues.map((issue) => issue.message),
        text,
      ).toEqual(['This is not a day of the calendar']);
    }
  });

  it('begins and ends in UTC, so that a range counts both of its days', () => {
    expect(startOfUtcDay('2027-01-31').toISOString()).toBe('2027-01-31T00:00:00.000Z');
    expect(endOfUtcDay('2027-01-31').toISOString()).toBe('2027-02-01T00:00:00.000Z');
    expect(endOfUtcDay('2028-02-28').toISOString()).toBe('2028-02-29T00:00:00.000Z');
    expect(endOfUtcDay('2027-12-31').toISOString()).toBe('2028-01-01T00:00:00.000Z');
  });
});
