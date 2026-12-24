import { describe, expect, it } from 'vitest';
import { accountStateFormSchema, supportNoteFormSchema } from './backoffice-forms';
import { fieldErrorsOf } from './form-state';

const problemOf = (schema: typeof supportNoteFormSchema, body: string) => {
  const parsed = schema.safeParse({ body });
  return parsed.success ? null : fieldErrorsOf(parsed.error).body;
};

describe('the note form', () => {
  it('trims a note and makes its line breaks single', () => {
    expect(supportNoteFormSchema.parse({ body: '  One.\r\nTwo.\r\n\r\nThree.  ' })).toEqual({
      body: 'One.\nTwo.\n\nThree.',
    });
  });

  it('refuses a note that says nothing and one that is too long', () => {
    expect(problemOf(supportNoteFormSchema, '  a ')).toBe('Write at least 3 characters');
    expect(problemOf(supportNoteFormSchema, 'x'.repeat(2001))).toBe('Use at most 2000 characters');
  });

  it('counts a line break once, as the box in the browser does', () => {
    expect(
      problemOf(supportNoteFormSchema, `${'x'.repeat(1000)}\r\n${'x'.repeat(999)}`),
    ).toBeNull();
  });
});

describe('the form that suspends or reinstates an account', () => {
  it('needs a reason', () => {
    expect(accountStateFormSchema.safeParse({ reason: 'Asked for by phone' }).success).toBe(true);
    const parsed = accountStateFormSchema.safeParse({ reason: ' no ' });
    expect(parsed.success ? {} : fieldErrorsOf(parsed.error)).toEqual({
      reason: 'Give a reason of at least 5 characters',
    });
  });
});
