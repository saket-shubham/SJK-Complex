// The forms of the tracking section of a staff order page. Each schema runs in the browser
// and in the page's action, and is built from the request it becomes. None names a time, a
// state or an amount: the server stamps an event, decides what it means for the order and
// works out a refund.
import {
  RECORDABLE_TRACKING_KINDS,
  SHIPMENT_EXCEPTION_REASONS,
  recordTrackingRequestSchema,
  resolveShipmentRequestSchema,
} from '@app/contracts';
import { z } from 'zod';

/** What each form of the section is called in its hidden field. */
export const SHIPPING_INTENTS = {
  /** Hand the order to the carrier simulator. */
  handToSimulator: 'hand-to-simulator',
  /** Record by hand what the carrier reported. */
  record: 'record-tracking',
  /** Move the simulated consignment one step on. */
  advance: 'advance-simulated',
  /** Let the simulated consignment run into a problem. */
  simulateProblem: 'simulate-problem',
  /** Send a shipment under review again. */
  sendAgain: 'send-again',
  /** Give a shipment under review up: cancel its order and refund it. */
  giveUp: 'give-up-shipment',
} as const;

const problem = z.enum(SHIPMENT_EXCEPTION_REASONS, { error: 'Say what the problem is' });

/** "Record what the carrier reported": the event, which problem it was, and a note. */
export const recordTrackingFormSchema = z
  .object({
    kind: z.enum(RECORDABLE_TRACKING_KINDS, { error: 'Choose what the carrier reported' }),
    // A choice left at "none" arrives as empty text.
    exceptionReason: z.union([z.literal('').transform(() => null), problem]).default(null),
    note: z.string().default(''),
  })
  // The request's own schema has the last word: which events need a reason, and how long a
  // note may be.
  .pipe(z.preprocess((value) => value, recordTrackingRequestSchema));

/** "Advance the simulated consignment": the step, from the button's hidden field. */
export const advanceSimulatedFormSchema = z.object({
  kind: z.enum(RECORDABLE_TRACKING_KINDS).exclude(['exception']),
});

/** "Simulate a delivery problem": which one. */
export const simulateProblemFormSchema = z.object({ exceptionReason: problem });

/** "Send it again": why, and the new consignment's carrier and reference where they changed. */
export const sendAgainFormSchema = resolveShipmentRequestSchema.omit({ resolution: true });

/** "Cancel the order and refund it": why. */
export const giveUpFormSchema = resolveShipmentRequestSchema.pick({ note: true });
