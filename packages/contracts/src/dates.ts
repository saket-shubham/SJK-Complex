import { z } from 'zod';

// Days of the calendar, as a list's filter or a report's range takes them.

/**
 * One day, written `YYYY-MM-DD`. A range of two of them counts both, and the days are those
 * of the UTC calendar: `from=2027-01-01` and `to=2027-01-31` is the whole of January in UTC.
 */
export const calendarDaySchema = z
  .string()
  // One message for one mistake: a text of another form is not asked whether it is a day.
  .regex(/^\d{4}-\d{2}-\d{2}$/, { message: 'Give the date as YYYY-MM-DD', abort: true })
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
  }, 'This is not a day of the calendar');
export type CalendarDay = z.infer<typeof calendarDaySchema>;

/** The first moment of a day of the UTC calendar. */
export function startOfUtcDay(day: CalendarDay): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

/** The first moment of the day after: what a range ends before. */
export function endOfUtcDay(day: CalendarDay): Date {
  return new Date(startOfUtcDay(day).getTime() + 24 * 60 * 60 * 1000);
}
