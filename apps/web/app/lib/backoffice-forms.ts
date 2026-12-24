// The forms of the customer pages and of the support notes. As in `form-schemas.ts`, the same
// schema runs in the browser and in the page's action.
import { addSupportNoteRequestSchema, reasonRequestSchema } from '@app/contracts';
import { z } from 'zod';

/**
 * A support note. A browser sends a line break as two characters and counts it as one, so
 * the breaks are made single first: a note that fits its box is never refused as too long.
 */
export const supportNoteFormSchema = z.object({
  body: z
    .string()
    .transform((text) => text.replace(/\r\n?/g, '\n'))
    .pipe(addSupportNoteRequestSchema.shape.body),
});

/** The reason for suspending or reinstating an account. Which of the two is the form's name. */
export const accountStateFormSchema = reasonRequestSchema;
