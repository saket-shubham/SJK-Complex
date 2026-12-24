import type { AdminOrder, AdminOrderShipment, AdminTrackingEvent } from '@app/contracts';
import { render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createRoutesStub } from 'react-router';
import { describe, expect, it } from 'vitest';
import { TrackingEvents } from '~/components/checkout/tracking-events';
import type { FormFailure } from '~/lib/form-state';
import { SHIPPING_INTENTS } from '~/lib/shipping-forms';
import { SimulatedHandOver, TrackingSection } from './tracking';

// The tracking of a shipment, for staff and for the buyer. What is offered is what the server
// says is open, and only to somebody who may change orders.

function show(ui: ReactElement) {
  const Stub = createRoutesStub([{ path: '*', Component: () => ui }]);
  return render(<Stub initialEntries={['/admin/orders/1']} />);
}

const BOOKED: AdminTrackingEvent = {
  id: '0193e7a0-0000-7000-8000-0000000000d1',
  kind: 'booked',
  at: '2026-12-15T06:15:00.000Z',
  demo: false,
  source: 'staff',
  exceptionReason: null,
  note: null,
  recordedBy: 'Meera Staff',
};
const PROBLEM: AdminTrackingEvent = {
  ...BOOKED,
  id: '0193e7a0-0000-7000-8000-0000000000d2',
  kind: 'exception',
  at: '2026-12-17T08:45:00.000Z',
  exceptionReason: 'damaged',
  note: 'One corner was wet.',
};
const SHIPMENT: AdminOrderShipment = {
  state: 'shipped',
  carrier: 'Blue Road Carriers',
  trackingRef: 'ZR-2041/7',
  createdAt: '2026-12-14T09:00:00.000Z',
  shippedAt: '2026-12-15T06:15:00.000Z',
  deliveredAt: null,
  simulated: false,
  provider: 'manual',
  problem: null,
  events: [BOOKED],
};

const NO_ACTIONS: AdminOrder['actions'] = {
  startPacking: false,
  ship: false,
  deliver: false,
  cancel: false,
  tracking: [],
  resolveShipment: false,
};

/** The parts of an order that the section reads. */
function orderWith(
  shipment: Partial<AdminOrderShipment> | null,
  actions: Partial<AdminOrder['actions']> = {},
  sandbox = false,
): AdminOrder {
  const order: Pick<AdminOrder, 'shipment' | 'actions' | 'dispatch'> = {
    shipment: shipment === null ? null : { ...SHIPMENT, ...shipment },
    actions: { ...NO_ACTIONS, ...actions },
    dispatch: { provider: sandbox ? 'simulator' : 'manual', label: 'Label', sandbox },
  };
  return order as AdminOrder;
}

const ON_ITS_WAY = {
  tracking: ['in_transit', 'out_for_delivery', 'delivered', 'exception'],
} satisfies Partial<AdminOrder['actions']>;

const failed = (intent: string, over: Partial<FormFailure> = {}): FormFailure => ({
  ok: false,
  intent,
  message: undefined,
  fields: {},
  values: {},
  ...over,
});

function section(order: AdminOrder, mayChange = true, outcome?: FormFailure) {
  return show(
    <TrackingSection order={order} csrfToken="token" outcome={outcome} mayChange={mayChange} />,
  );
}

describe('TrackingSection', () => {
  it('is not there before an order is handed over', () => {
    section(orderWith(null));
    expect(screen.queryByRole('region', { name: 'Tracking' })).toBeNull();
  });

  it('lists each event with its time, the problem, the note and who recorded it', () => {
    section(orderWith({ events: [BOOKED, PROBLEM] }));
    const items = within(screen.getByTestId('staff-tracking-events')).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Handed to the carrier');
    expect(items[0]).toHaveTextContent('15 Dec 2026, 11:45 IST');
    expect(items[0]).toHaveTextContent('Recorded by Meera Staff');
    expect(items[1]).toHaveTextContent('The carrier reported a problem');
    expect(items[1]).toHaveTextContent('Damaged on the way');
    expect(items[1]).toHaveTextContent('One corner was wet.');
    expect(screen.queryByText('Demo')).toBeNull();
  });

  it('offers a shipment entered by hand the events the server names, and no others', () => {
    section(orderWith({}, { tracking: ['out_for_delivery', 'exception'] }));
    const kinds = within(screen.getByLabelText('What was reported')).getAllByRole('option');
    expect(kinds.map((option) => option.textContent)).toEqual([
      'Choose',
      'Out for delivery',
      'The carrier reported a problem',
    ]);
    expect(screen.queryByRole('button', { name: /simulate/i })).toBeNull();
  });

  it('gives the simulator a button for its next step, under words that say what it is', () => {
    section(orderWith({ provider: 'simulator', simulated: true }, ON_ITS_WAY, true));
    expect(screen.getByText('This is a demonstration')).toBeInTheDocument();
    expect(screen.getByText(/contacts no carrier/)).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Advance the simulated consignment' });
    const form = button.closest('form') as HTMLFormElement;
    expect(new FormData(form).get('kind')).toBe('in_transit');
    expect(screen.getByRole('button', { name: 'Simulate a delivery problem' })).toBeInTheDocument();
    expect(screen.queryByLabelText('What was reported')).toBeNull();
  });

  it('shows support staff the events and no control', () => {
    section(orderWith({}, ON_ITS_WAY), false);
    expect(screen.getByTestId('staff-tracking-events')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText(/Order staff or an administrator can record/)).toBeInTheDocument();
  });

  it('says why a shipment needs a decision and offers both, each with its note', () => {
    section(
      orderWith(
        { state: 'exception', problem: 'damaged', events: [BOOKED, PROBLEM] },
        { resolveShipment: true },
      ),
    );
    expect(screen.getByTestId('shipment-problem')).toHaveTextContent('Damaged on the way');
    expect(screen.getByRole('button', { name: 'Send it again' })).toBeInTheDocument();
    expect(screen.getByLabelText('Why it is sent again')).toBeRequired();
    expect(screen.getByText('Left empty, it stays Blue Road Carriers.')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Cancel the order and refund it' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Why the shipment is given up')).toBeRequired();
    expect(screen.getByText(/not put back into stock/)).toBeInTheDocument();
  });

  it('asks for no carrier when the simulator books the new consignment', () => {
    section(orderWith({ state: 'exception', problem: 'damaged' }, { resolveShipment: true }, true));
    expect(screen.queryByLabelText(/New carrier/)).toBeNull();
    expect(screen.getByText('This is a demonstration')).toBeInTheDocument();
  });

  it('puts a refusal beside its form, or above when the form is no longer offered', () => {
    const refusal = failed(SHIPPING_INTENTS.record, {
      message: 'The shipment is already delivered.',
    });
    const { unmount } = section(orderWith({}, ON_ITS_WAY), true, refusal);
    expect(screen.getAllByText('The shipment is already delivered.')).toHaveLength(1);
    unmount();
    section(orderWith({ state: 'delivered' }), true, refusal);
    expect(screen.getByRole('alert')).toHaveTextContent('The shipment is already delivered.');
  });
});

describe('SimulatedHandOver', () => {
  it('has nothing to type and says that no carrier is contacted', () => {
    show(<SimulatedHandOver csrfToken="token" outcome={undefined} />);
    expect(
      screen.getByRole('button', { name: 'Hand to the carrier simulator' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByText(/contacts no carrier/)).toBeInTheDocument();
  });
});

describe('TrackingEvents', () => {
  it('shows the buyer what happened and when, and nothing that is for staff', () => {
    show(<TrackingEvents events={[BOOKED, { ...PROBLEM, demo: true }]} />);
    const items = within(screen.getByTestId('tracking-events')).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Handed to the carrier15 Dec 2026, 11:45 IST');
    expect(items[1]).toHaveTextContent('Demo');
    expect(screen.queryByText(/wet|Damaged|Meera/)).toBeNull();
  });

  it('shows nothing while there is no event', () => {
    show(<TrackingEvents events={[]} />);
    expect(screen.queryByText('What the carrier reported')).toBeNull();
  });
});
