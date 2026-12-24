import {
  SHIPMENT_EXCEPTION_REASON_LABELS,
  SHIPMENT_EXCEPTION_REASONS,
  SHIPMENT_RESOLUTION_LABELS,
  TRACKING_EVENT_LABELS,
  type AdminOrder,
  type AdminOrderShipment,
  type AdminTrackingEvent,
  type RecordableTrackingKind,
} from '@app/contracts';
import { Outcome } from '~/components/admin/catalogue';
import { Alert, Badge } from '~/components/ui/feedback';
import { Select, Textarea, TextInput } from '~/components/ui/field';
import {
  ActionButton,
  FormActions,
  SubmitButton,
  useFormKit,
  ValidatedForm,
} from '~/components/ui/form';
import { Section } from '~/components/ui/section';
import { acceptedFor, failureFor, type FormOutcome } from '~/lib/form-state';
import { formatDateTimeIST } from '~/lib/format';
import {
  giveUpFormSchema,
  recordTrackingFormSchema,
  sendAgainFormSchema,
  SHIPPING_INTENTS,
  simulateProblemFormSchema,
} from '~/lib/shipping-forms';

// The dispatch part of a staff order page: handing an order to the carrier simulator, what has
// been reported about its shipment, recording an event, and deciding about a shipment the
// carrier reported a problem with. Which steps are open is what the server says
// (`order.actions`); nothing here states or implies when a parcel will arrive.

interface FormProps {
  csrfToken: string;
  outcome: FormOutcome | undefined;
}

/** What to know about the carrier simulator, wherever a control of it is offered. */
export function CarrierSimulatorNote() {
  return (
    <Alert tone="info" title="This is a demonstration">
      <p>
        The carrier simulator contacts no carrier and moves nothing. The carrier’s name, the
        reference and the events it reports are made up, and are marked “Demo” wherever they are
        shown, to the buyer as well.
      </p>
    </Alert>
  );
}

/** Hands an order over where the carrier simulator books: there is nothing to type. */
export function SimulatedHandOver({ csrfToken, outcome }: FormProps) {
  return (
    <div className="space-y-4">
      <Outcome failed={failureFor(outcome, SHIPPING_INTENTS.handToSimulator)} />
      <h3 className="text-lg">Hand to the carrier simulator</h3>
      <CarrierSimulatorNote />
      <p className="max-w-prose text-ink-muted">
        The stock is real to the store all the same: the packs held for the order leave the count of
        the warehouse. It cannot be undone, and the order can no longer be cancelled.
      </p>
      <ActionButton
        csrfToken={csrfToken}
        intent={SHIPPING_INTENTS.handToSimulator}
        variant="primary"
      >
        Hand to the carrier simulator
      </ActionButton>
    </div>
  );
}

/** Every event of a shipment as staff see it, with who recorded it and what they noted. */
export function StaffTrackingEvents({ events }: { events: readonly AdminTrackingEvent[] }) {
  if (events.length === 0) {
    return (
      <p className="max-w-prose text-ink-muted">
        Nothing has been reported yet: the first event is written when the order is handed over.
      </p>
    );
  }
  return (
    <ol className="divide-y divide-border" data-testid="staff-tracking-events">
      {events.map((event) => (
        <li key={event.id} className="py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <span className="flex flex-wrap items-center gap-2 font-semibold">
              {TRACKING_EVENT_LABELS[event.kind]}
              {event.demo ? <Badge tone="demo">Demo</Badge> : null}
            </span>
            <time dateTime={event.at} className="text-sm text-ink-muted">
              {formatDateTimeIST(event.at)}
            </time>
          </div>
          {event.exceptionReason !== null ? (
            <p>{SHIPMENT_EXCEPTION_REASON_LABELS[event.exceptionReason]}</p>
          ) : null}
          <p className="text-sm wrap-anywhere text-ink-muted">
            {event.recordedBy === null
              ? 'Recorded by the system'
              : `Recorded by ${event.recordedBy}`}
          </p>
          {event.note !== null ? (
            <p className="mt-1 max-w-prose wrap-anywhere whitespace-pre-line">
              <span className="text-ink-muted">Note for staff: </span>
              {event.note}
            </p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

const RECORD_LABELS = {
  kind: 'What was reported',
  exceptionReason: 'What the problem is',
  note: 'Note for other staff',
};

const PROBLEM_OPTIONS = SHIPMENT_EXCEPTION_REASONS.map((reason) => (
  <option key={reason} value={reason}>
    {SHIPMENT_EXCEPTION_REASON_LABELS[reason]}
  </option>
));

function RecordForm({
  kinds,
  csrfToken,
  outcome,
}: FormProps & { kinds: readonly RecordableTrackingKind[] }) {
  const kit = useFormKit(recordTrackingFormSchema, {
    failure: failureFor(outcome, SHIPPING_INTENTS.record),
    accepted: acceptedFor(outcome, SHIPPING_INTENTS.record),
    values: { kind: '', exceptionReason: '', note: '' },
  });
  const problemPossible = kinds.includes('exception');

  return (
    <div>
      <h3 className="text-lg">Record what the carrier reported</h3>
      <p className="mt-1 mb-4 max-w-prose text-ink-muted">
        Record only what has happened. The time is the server’s, the buyer sees the event at once,
        and an event is never changed or removed. “Delivered” closes the shipment.
      </p>
      <ValidatedForm
        kit={kit}
        csrfToken={csrfToken}
        intent={SHIPPING_INTENTS.record}
        labels={RECORD_LABELS}
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <Select label={RECORD_LABELS.kind} {...kit.field('kind')}>
            <option value="">Choose</option>
            {kinds.map((kind) => (
              <option key={kind} value={kind}>
                {TRACKING_EVENT_LABELS[kind]}
              </option>
            ))}
          </Select>
          {problemPossible ? (
            <Select
              label={RECORD_LABELS.exceptionReason}
              optional
              {...kit.field('exceptionReason')}
            >
              <option value="">There is no problem</option>
              {PROBLEM_OPTIONS}
            </Select>
          ) : null}
        </div>
        <Textarea
          label={RECORD_LABELS.note}
          hint="Never shown to the buyer. At most 500 characters. No personal details."
          rows={3}
          maxLength={500}
          optional
          {...kit.field('note')}
        />
        <FormActions>
          <SubmitButton>Record it</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </div>
  );
}

function SimulatorControls({
  kinds,
  csrfToken,
  outcome,
}: FormProps & { kinds: readonly RecordableTrackingKind[] }) {
  const kit = useFormKit(simulateProblemFormSchema, {
    failure: failureFor(outcome, SHIPPING_INTENTS.simulateProblem),
    accepted: acceptedFor(outcome, SHIPPING_INTENTS.simulateProblem),
    values: { exceptionReason: '' },
  });
  // The steps come in the order a consignment goes through them.
  const next = kinds.find((kind) => kind !== 'exception');

  return (
    <div className="space-y-5">
      <CarrierSimulatorNote />
      <Outcome failed={failureFor(outcome, SHIPPING_INTENTS.advance)} />
      {next !== undefined ? (
        <div>
          <p className="mb-3 max-w-prose">
            The next step it can report is “{TRACKING_EVENT_LABELS[next]}”.
          </p>
          <ActionButton
            csrfToken={csrfToken}
            intent={SHIPPING_INTENTS.advance}
            fields={{ kind: next }}
            variant="primary"
          >
            Advance the simulated consignment
          </ActionButton>
        </div>
      ) : null}
      {kinds.includes('exception') ? (
        <ValidatedForm
          kit={kit}
          csrfToken={csrfToken}
          intent={SHIPPING_INTENTS.simulateProblem}
          labels={{ exceptionReason: RECORD_LABELS.exceptionReason }}
        >
          <div className="max-w-md">
            <Select label={RECORD_LABELS.exceptionReason} {...kit.field('exceptionReason')}>
              <option value="">Choose</option>
              {PROBLEM_OPTIONS}
            </Select>
          </div>
          <FormActions>
            <SubmitButton variant="secondary">Simulate a delivery problem</SubmitButton>
          </FormActions>
        </ValidatedForm>
      ) : null}
    </div>
  );
}

const SEND_AGAIN_LABELS = {
  note: 'Why it is sent again',
  carrier: 'New carrier',
  trackingRef: 'New reference of the carrier',
};

function SendAgainForm({
  shipment,
  byHand,
  csrfToken,
  outcome,
}: FormProps & { shipment: AdminOrderShipment; byHand: boolean }) {
  const kit = useFormKit(sendAgainFormSchema, {
    failure: failureFor(outcome, SHIPPING_INTENTS.sendAgain),
    accepted: acceptedFor(outcome, SHIPPING_INTENTS.sendAgain),
    values: { note: '', carrier: '', trackingRef: '' },
  });

  return (
    <div>
      <h3 className="text-lg">{SHIPMENT_RESOLUTION_LABELS.send_again}</h3>
      <p className="mt-1 mb-4 max-w-prose text-ink-muted">
        A new consignment is booked and the shipment is on its way again. The stock does not change:
        the goods left it when the order was first sent.
      </p>
      {byHand ? null : (
        <div className="mb-4">
          <CarrierSimulatorNote />
        </div>
      )}
      <ValidatedForm
        kit={kit}
        csrfToken={csrfToken}
        intent={SHIPPING_INTENTS.sendAgain}
        labels={SEND_AGAIN_LABELS}
      >
        {byHand ? (
          <div className="grid gap-5 sm:grid-cols-2">
            <TextInput
              label={SEND_AGAIN_LABELS.carrier}
              hint={
                shipment.carrier === null
                  ? 'Who carries the parcel. 2 to 80 characters.'
                  : `Left empty, it stays ${shipment.carrier}.`
              }
              maxLength={80}
              optional
              autoComplete="off"
              {...kit.field('carrier')}
            />
            <TextInput
              label={SEND_AGAIN_LABELS.trackingRef}
              hint={
                shipment.trackingRef === null
                  ? 'Letters, digits, spaces, hyphens and slashes. The buyer is shown it.'
                  : `Left empty, it stays ${shipment.trackingRef}, unless you name another carrier: then the shipment has no reference.`
              }
              maxLength={80}
              optional
              spellCheck={false}
              autoComplete="off"
              {...kit.field('trackingRef')}
            />
          </div>
        ) : null}
        <Textarea
          label={SEND_AGAIN_LABELS.note}
          hint="Kept with the shipment and in the audit log, never shown to the buyer. At least 5 characters. No personal details."
          rows={3}
          maxLength={500}
          {...kit.field('note')}
        />
        <FormActions>
          <SubmitButton>{SHIPMENT_RESOLUTION_LABELS.send_again}</SubmitButton>
        </FormActions>
      </ValidatedForm>
    </div>
  );
}

function GiveUpForm({ csrfToken, outcome }: FormProps) {
  const kit = useFormKit(giveUpFormSchema, {
    failure: failureFor(outcome, SHIPPING_INTENTS.giveUp),
    accepted: acceptedFor(outcome, SHIPPING_INTENTS.giveUp),
  });
  const label = 'Why the shipment is given up';

  return (
    <div>
      <h3 className="text-lg">{SHIPMENT_RESOLUTION_LABELS.cancel_and_refund}</h3>
      <p className="mt-1 mb-4 max-w-prose text-ink-muted">
        The order is cancelled, what was paid for it is refunded in full, and the buyer is told by
        email. It cannot be undone. The goods are not put back into stock by this step: when they
        come back, record them with a stock adjustment.
      </p>
      <ValidatedForm
        kit={kit}
        csrfToken={csrfToken}
        intent={SHIPPING_INTENTS.giveUp}
        labels={{ note: label }}
      >
        <Textarea
          label={label}
          hint="Kept with the shipment and in the audit log, never shown to the buyer. At least 5 characters. No personal details."
          rows={3}
          maxLength={500}
          {...kit.field('note')}
        />
        <FormActions>
          <SubmitButton variant="secondary">
            {SHIPMENT_RESOLUTION_LABELS.cancel_and_refund}
          </SubmitButton>
        </FormActions>
      </ValidatedForm>
    </div>
  );
}

/** Says that a shipment waits for a decision, and why. */
export function ShipmentReviewNotice({ shipment }: { shipment: AdminOrderShipment }) {
  return (
    <Alert tone="warning" title="This shipment needs a decision">
      <p data-testid="shipment-problem">
        The carrier reported a problem
        {shipment.problem === null
          ? '.'
          : `: ${SHIPMENT_EXCEPTION_REASON_LABELS[shipment.problem]}.`}{' '}
        It stays where it is until it is sent again or its order is cancelled.
      </p>
    </Alert>
  );
}

interface TrackingSectionProps extends FormProps {
  order: AdminOrder;
  /** Whether the reader holds a role that may change orders. */
  mayChange: boolean;
}

/**
 * A refused form of this section that the page no longer offers: the order moved on while it
 * was open. The reason is then said here, because there is no form left to say it beside.
 */
function refusalWithoutForm(order: AdminOrder, outcome: FormOutcome | undefined) {
  const { ship, tracking, resolveShipment } = order.actions;
  const simulated = order.shipment?.provider === 'simulator';
  const offered: Record<string, boolean> = {
    [SHIPPING_INTENTS.handToSimulator]: ship && order.dispatch.sandbox,
    [SHIPPING_INTENTS.record]: tracking.length > 0 && !simulated,
    [SHIPPING_INTENTS.advance]: tracking.length > 0 && simulated,
    [SHIPPING_INTENTS.simulateProblem]: tracking.includes('exception') && simulated,
    [SHIPPING_INTENTS.sendAgain]: resolveShipment,
    [SHIPPING_INTENTS.giveUp]: resolveShipment,
  };
  for (const [intent, shown] of Object.entries(offered)) {
    const failed = failureFor(outcome, intent);
    if (failed !== undefined && !shown) return failed;
  }
  return undefined;
}

/**
 * The tracking of an order's shipment: what was reported, and the steps that are open. Draws
 * nothing while the order has not been handed over.
 */
export function TrackingSection({ order, csrfToken, outcome, mayChange }: TrackingSectionProps) {
  const { shipment, actions } = order;
  const lost = refusalWithoutForm(order, outcome);
  if (shipment === null || (shipment.events.length === 0 && shipment.shippedAt === null)) {
    return lost === undefined ? null : <Outcome failed={lost} />;
  }
  const byHand = shipment.provider !== 'simulator';
  // Keyed by what is stored, so that every box is empty again after a save.
  const key = `${shipment.state} ${shipment.events.length}`;

  return (
    <Section
      id="tracking"
      title="Tracking"
      description="What has been reported about the shipment, oldest first. It says what has happened and never when a parcel will arrive."
    >
      <Outcome failed={lost} />
      <div className="space-y-6">
        {actions.resolveShipment ? <ShipmentReviewNotice shipment={shipment} /> : null}
        <StaffTrackingEvents events={shipment.events} />

        {!mayChange && (actions.resolveShipment || actions.tracking.length > 0) ? (
          <p className="max-w-prose">
            Order staff or an administrator can record an event or decide about a delivery problem.
          </p>
        ) : null}

        {mayChange && actions.tracking.length > 0 ? (
          byHand ? (
            <RecordForm
              key={key}
              kinds={actions.tracking}
              csrfToken={csrfToken}
              outcome={outcome}
            />
          ) : (
            <SimulatorControls
              key={key}
              kinds={actions.tracking}
              csrfToken={csrfToken}
              outcome={outcome}
            />
          )
        ) : null}

        {mayChange && actions.resolveShipment ? (
          <div key={key} className="space-y-6">
            <SendAgainForm
              shipment={shipment}
              // The adapter that books now, which need not be the one that booked before.
              byHand={!order.dispatch.sandbox}
              csrfToken={csrfToken}
              outcome={outcome}
            />
            <div className="border-t border-border pt-6">
              <GiveUpForm csrfToken={csrfToken} outcome={outcome} />
            </div>
          </div>
        ) : null}
      </div>
    </Section>
  );
}
