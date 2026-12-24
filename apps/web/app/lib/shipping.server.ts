// Server only: what the action of the staff order page does with the forms of its tracking
// section. The action has already checked who is asking.
import {
  adminOrderSchema,
  type HandOverRequest,
  type RecordTrackingRequest,
  type ResolveShipmentRequest,
} from '@app/contracts';
import type { ServerContext } from '~/server-context';
import { apiSend } from './api.server';
import { checkForm, refused, rejected, success, type SubmittedForm } from './forms.server';
import {
  advanceSimulatedFormSchema,
  giveUpFormSchema,
  recordTrackingFormSchema,
  sendAgainFormSchema,
  SHIPPING_INTENTS,
  simulateProblemFormSchema,
} from './shipping-forms';

const RECORDED = 'The event has been recorded. The buyer sees it on the page of the order.';
const PROBLEM = 'The problem has been recorded. The shipment now waits for a decision.';

/** What is asked of the API: the end of the order's path, and a body the contract knows. */
type Step =
  | { path: 'ship'; body: Partial<HandOverRequest> }
  | { path: 'tracking'; body: RecordTrackingRequest }
  | { path: 'tracking/resolve'; body: ResolveShipmentRequest };

/**
 * Handles a form of the tracking section. `base` is the API path of the order. Answers
 * `null` for a form that is not one of them, which is then the caller's to deal with.
 */
export async function handleShippingForm(server: ServerContext, form: SubmittedForm, base: string) {
  const send = async (step: Step, done: string) => {
    const result = await apiSend(server, {
      method: 'POST',
      path: `${base}/${step.path}`,
      body: step.body,
      csrfToken: form.csrfToken,
      schema: adminOrderSchema,
    });
    return result.status === 'ok' ? success(form, done) : refused(server, form, result);
  };

  switch (form.intent) {
    case SHIPPING_INTENTS.handToSimulator:
      // Nothing is named: the simulator makes up the carrier and the reference.
      return send(
        { path: 'ship', body: {} },
        'The order has been handed to the carrier simulator. Its goods have left the stock, and no carrier was contacted.',
      );
    case SHIPPING_INTENTS.record: {
      const checked = checkForm(recordTrackingFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      return send(
        { path: 'tracking', body: checked.data },
        checked.data.kind === 'exception' ? PROBLEM : RECORDED,
      );
    }
    case SHIPPING_INTENTS.advance: {
      const checked = checkForm(advanceSimulatedFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      return send(
        {
          path: 'tracking',
          body: { kind: checked.data.kind, exceptionReason: null, note: null },
        },
        'The simulated consignment has moved one step on. No carrier was contacted.',
      );
    }
    case SHIPPING_INTENTS.simulateProblem: {
      const checked = checkForm(simulateProblemFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      return send(
        {
          path: 'tracking',
          body: { kind: 'exception', exceptionReason: checked.data.exceptionReason, note: null },
        },
        PROBLEM,
      );
    }
    case SHIPPING_INTENTS.sendAgain: {
      const checked = checkForm(sendAgainFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      return send(
        { path: 'tracking/resolve', body: { resolution: 'send_again', ...checked.data } },
        'The shipment has been sent again.',
      );
    }
    case SHIPPING_INTENTS.giveUp: {
      const checked = checkForm(giveUpFormSchema, form);
      if (!checked.ok) return rejected(checked.failure);
      return send(
        {
          path: 'tracking/resolve',
          body: {
            resolution: 'cancel_and_refund',
            note: checked.data.note,
            carrier: null,
            trackingRef: null,
          },
        },
        'The order has been cancelled, and what was paid for it is refunded in full. Its goods are not back in stock.',
      );
    }
    default:
      return null;
  }
}
