import { Injectable } from '@nestjs/common';
import type { RecordTrackingRequest, ResolveShipmentRequest } from '@app/contracts';
import type { Prisma } from '../../platform/database/index.js';
import { AppException } from '../../platform/errors/app-exception.js';
import { AuditService } from '../audit/index.js';
import { Carriers, trackingSourceOf } from '../shipping/index.js';
import { OrderTransitions, type LockedOrder, type StaffActor } from './order-transitions.js';
import {
  SHIPMENT_VIEW,
  bookingsOf,
  recordableKinds,
  writeTrackingEvent,
} from './tracking-events.js';

type Db = Prisma.TransactionClient;

/**
 * What happens to a shipment after it is handed over: the tracking events staff record
 * (or, with the carrier simulator, press a button for), and the decision about a shipment
 * the carrier reported a problem with.
 *
 * A request names an event or a decision, never a state or a time. Each method runs in
 * the caller's transaction with the order's row locked, so two requests about the same
 * shipment are taken one after the other. A step of the order itself (delivered,
 * cancelled) is a method of `OrderTransitions`, which this class calls.
 */
@Injectable()
export class ShipmentTracking {
  constructor(
    private readonly transitions: OrderTransitions,
    private readonly carriers: Carriers,
    private readonly audit: AuditService,
  ) {}

  /** Records what the carrier reported. `delivered` is the order's own step. */
  async record(
    transaction: Db,
    order: LockedOrder,
    body: RecordTrackingRequest,
    staff: StaffActor,
    now: Date,
  ): Promise<void> {
    const shipment = await transaction.shipment.findUnique({
      where: { orderId: order.id },
      include: SHIPMENT_VIEW,
    });
    const allowed = recordableKinds(order.status, shipment?.state ?? null, shipment?.events ?? []);
    if (shipment === null || allowed.length === 0) {
      throw new AppException('CONFLICT', {
        detail:
          shipment?.state === 'exception'
            ? 'The carrier reported a problem with this shipment. Decide first whether it is sent again or given up.'
            : 'Nothing can be recorded for this shipment as it stands.',
      });
    }
    if (!allowed.includes(body.kind)) {
      throw new AppException('CONFLICT', {
        detail: 'The shipment is already past that step. Read the page again.',
      });
    }

    if (body.kind === 'delivered') {
      await this.transitions.deliver(transaction, order, staff, now, body.note);
      return;
    }
    if (body.kind === 'exception') {
      const { count } = await transaction.shipment.updateMany({
        where: { id: shipment.id, state: 'shipped' },
        data: { state: 'exception' },
      });
      if (count === 0) throw new Error('A shipment changed while its order was locked');
    }
    await writeTrackingEvent(transaction, {
      shipmentId: shipment.id,
      kind: body.kind,
      exceptionReason: body.exceptionReason,
      source: trackingSourceOf(shipment.provider),
      isDemo: shipment.isDemo,
      note: body.note,
      actorId: staff.actorId,
      at: now,
    });
    if (body.kind === 'exception') {
      await this.audit.record(transaction, {
        actorId: staff.actorId,
        action: 'shipment.problem_recorded',
        targetType: 'order',
        targetId: order.id,
        requestId: staff.requestId,
        data: {
          orderNumber: order.orderNumber,
          shipmentId: shipment.id,
          problem: body.exceptionReason,
          source: trackingSourceOf(shipment.provider),
        },
      });
    }
  }

  /** Decides about a shipment under review: send it again, or give it up and refund. */
  async resolve(
    transaction: Db,
    order: LockedOrder,
    body: ResolveShipmentRequest,
    staff: StaffActor,
    now: Date,
  ): Promise<void> {
    if (body.resolution === 'cancel_and_refund') {
      await this.transitions.cancelUndelivered(transaction, order, staff, body.note, now);
      return;
    }

    const shipment = await transaction.shipment.findUnique({
      where: { orderId: order.id },
      include: SHIPMENT_VIEW,
    });
    if (order.status !== 'shipped' || shipment?.state !== 'exception') {
      throw new AppException('CONFLICT', {
        detail: 'This shipment does not wait for a decision.',
      });
    }
    // A new consignment, booked by the adapter in use now. By hand, what staff leave
    // out stays as it was. A reference belongs to the carrier that gave it: with another
    // carrier named and no reference typed, the shipment has none.
    const carrier = this.carriers.current();
    const otherCarrier = body.carrier !== null && body.carrier !== shipment.carrier;
    const booking = await carrier.book({
      shipmentId: shipment.id,
      orderNumber: order.orderNumber,
      attempt: bookingsOf(shipment.events) + 1,
      // A made-up carrier is never carried over to a consignment that is real.
      carrier: body.carrier ?? (shipment.isDemo ? null : shipment.carrier),
      trackingRef:
        body.trackingRef ?? (shipment.isDemo || otherCarrier ? null : shipment.trackingRef),
    });
    const { count } = await transaction.shipment.updateMany({
      where: { id: shipment.id, state: 'exception' },
      data: {
        state: 'shipped',
        carrier: booking.carrier,
        trackingRef: booking.trackingRef,
        provider: carrier.code,
        isDemo: booking.demo,
      },
    });
    if (count === 0) throw new Error('A shipment changed while its order was locked');
    await writeTrackingEvent(transaction, {
      shipmentId: shipment.id,
      kind: 'booked',
      source: trackingSourceOf(carrier.code),
      isDemo: booking.demo,
      note: body.note,
      actorId: staff.actorId,
      at: now,
    });
    await this.audit.record(transaction, {
      actorId: staff.actorId,
      action: 'shipment.sent_again',
      targetType: 'order',
      targetId: order.id,
      requestId: staff.requestId,
      data: {
        orderNumber: order.orderNumber,
        shipmentId: shipment.id,
        carrier: booking.carrier,
        trackingRef: booking.trackingRef,
        reason: body.note,
      },
    });
  }
}
