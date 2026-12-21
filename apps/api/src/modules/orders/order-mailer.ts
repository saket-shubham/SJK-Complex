import { Injectable, type OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import { AppConfig } from '../../platform/config/app-config.js';
import { PrismaService } from '../../platform/database/index.js';
import { MailService } from '../mail/index.js';
import { OutboxRegistry, type OutboxEvent, type OutboxHandlerContext } from '../outbox/index.js';
import { ORDER_EVENTS } from './order.events.js';

const orderPayload = z.object({ orderId: z.uuid() });
const cancelledPayload = z.object({ orderId: z.uuid(), refundMinor: z.int().nonnegative() });
const refundPayload = z.object({ orderId: z.uuid(), refundId: z.uuid() });
const returnPayload = z.object({ returnId: z.uuid() });

const SIMULATED = 'This was a simulated payment: no money moved.';

/** An amount in paise as it is written to a buyer, such as "₹1,250.00". */
export function rupees(amountMinor: bigint | number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
  }).format(Number(amountMinor) / 100);
}

interface Letter {
  subject: string;
  lines: string[];
}

/**
 * Tells a buyer what happened to their order, by email, when the worker delivers the
 * outbox event of the step.
 *
 * One message for each event, however often the event is delivered: the event's id is
 * written to `notifications` with a unique index before anything is sent, and a row that
 * already says "sent" ends the handler. A provider's message that arrives twice does not
 * come this far at all, because it is processed once and so writes one event.
 *
 * The messages state what happened and nothing else: no delivery time is promised.
 */
@Injectable()
export class OrderMailer implements OnModuleInit {
  constructor(
    private readonly registry: OutboxRegistry,
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly mail: MailService,
  ) {}

  onModuleInit(): void {
    this.registry.register(ORDER_EVENTS.confirmed, (event, context) =>
      this.aboutOrder(event, context, orderPayload.parse(event.payload).orderId, (order) => ({
        subject: `Order ${order.orderNumber} is confirmed`,
        lines: [
          `We have received your payment of ${rupees(order.totalMinor)} for order ${order.orderNumber}.`,
          ...(order.document?.sandbox === true ? [SIMULATED] : []),
          ...(order.document === null ? [] : [`Its order summary is ${order.document.number}.`]),
          'We will write again when the order has been sent.',
        ],
      })),
    );
    this.registry.register(ORDER_EVENTS.shipped, (event, context) =>
      this.aboutOrder(event, context, orderPayload.parse(event.payload).orderId, (order) => ({
        subject: `Order ${order.orderNumber} has been sent`,
        lines: [
          `Order ${order.orderNumber} has been handed to the carrier${
            order.shipment?.carrier ? `, ${order.shipment.carrier}` : ''
          }.`,
          ...(order.shipment?.trackingRef
            ? [`The carrier's reference is ${order.shipment.trackingRef}.`]
            : []),
        ],
      })),
    );
    this.registry.register(ORDER_EVENTS.delivered, (event, context) =>
      this.aboutOrder(event, context, orderPayload.parse(event.payload).orderId, (order) => {
        const days = this.config.orders.returnWindowDays;
        return {
          subject: `Order ${order.orderNumber} was delivered`,
          lines: [
            `Order ${order.orderNumber} has been recorded as delivered.`,
            ...(days > 0
              ? [
                  `If something is not right, you can ask for a return from the order's page within ${days} ${days === 1 ? 'day' : 'days'}.`,
                ]
              : []),
          ],
        };
      }),
    );
    this.registry.register(ORDER_EVENTS.cancelled, (event, context) => {
      const { orderId, refundMinor } = cancelledPayload.parse(event.payload);
      return this.aboutOrder(event, context, orderId, (order) => ({
        subject: `Order ${order.orderNumber} was cancelled`,
        lines: [
          `Order ${order.orderNumber} has been cancelled.`,
          ...(refundMinor > 0
            ? [
                `A refund of ${rupees(refundMinor)} has been asked of the payment provider. We will write again when it is confirmed.`,
              ]
            : []),
        ],
      }));
    });
    this.registry.register(ORDER_EVENTS.refundProcessed, (event, context) =>
      this.aboutRefund(event, context),
    );
    this.registry.register(ORDER_EVENTS.returnDecided, (event, context) =>
      this.aboutReturn(event, context),
    );
  }

  private async aboutOrder(
    event: OutboxEvent,
    context: OutboxHandlerContext,
    orderId: string,
    write: (order: NonNullable<Awaited<ReturnType<OrderMailer['orderOf']>>>) => Letter,
  ): Promise<void> {
    const order = await this.orderOf(orderId);
    if (order === null) return;
    await this.sendOnce(event, context, order, write(order));
  }

  private async aboutRefund(event: OutboxEvent, context: OutboxHandlerContext): Promise<void> {
    const { orderId, refundId } = refundPayload.parse(event.payload);
    const order = await this.orderOf(orderId);
    const refund = await this.prisma.refund.findUnique({
      where: { id: refundId },
      select: { amountMinor: true, provider: true },
    });
    if (order === null || refund === null) return;
    await this.sendOnce(event, context, order, {
      subject: `Refund for order ${order.orderNumber}`,
      lines: [
        `The payment provider has confirmed a refund of ${rupees(refund.amountMinor)} for order ${order.orderNumber}.`,
        ...(refund.provider === 'simulator'
          ? ['This was a simulated refund: no money moved.']
          : []),
      ],
    });
  }

  private async aboutReturn(event: OutboxEvent, context: OutboxHandlerContext): Promise<void> {
    const { returnId } = returnPayload.parse(event.payload);
    const returned = await this.prisma.return.findUnique({
      where: { id: returnId },
      select: { orderId: true, state: true, decisionNote: true },
    });
    if (returned === null) return;
    const order = await this.orderOf(returned.orderId);
    if (order === null) return;
    const accepted = returned.state !== 'rejected';
    await this.sendOnce(event, context, order, {
      subject: `Your return for order ${order.orderNumber}`,
      lines: accepted
        ? [
            `Your return for order ${order.orderNumber} has been accepted. Please send the goods back.`,
            ...(returned.decisionNote === null ? [] : [`From the store: ${returned.decisionNote}`]),
            'When they have arrived, their value is refunded to the payment you made.',
          ]
        : [
            `Your return for order ${order.orderNumber} has not been accepted.`,
            ...(returned.decisionNote === null ? [] : [`The reason: ${returned.decisionNote}`]),
          ],
    });
  }

  private orderOf(orderId: string) {
    return this.prisma.order.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        orderNumber: true,
        totalMinor: true,
        buyerId: true,
        buyer: { select: { email: true, fullName: true } },
        document: { select: { number: true, sandbox: true } },
        shipment: { select: { carrier: true, trackingRef: true } },
      },
    });
  }

  /** Sends one message for an event, and records it, so that a second delivery sends nothing. */
  private async sendOnce(
    event: OutboxEvent,
    context: OutboxHandlerContext,
    order: NonNullable<Awaited<ReturnType<OrderMailer['orderOf']>>>,
    letter: Letter,
  ): Promise<void> {
    await this.prisma.$executeRaw`
      INSERT INTO notifications (id, outbox_event_id, user_id, kind, order_id)
      VALUES (uuidv7(), ${event.id}::uuid, ${order.buyerId}::uuid, ${event.type}, ${order.id}::uuid)
      ON CONFLICT (outbox_event_id) DO NOTHING`;
    const notification = await this.prisma.notification.findUnique({
      where: { outboxEventId: event.id },
      select: { sentAt: true },
    });
    if (notification === null || notification.sentAt !== null) return;

    await this.mail.send(
      {
        to: order.buyer.email,
        subject: letter.subject,
        text: [
          `Hello ${order.buyer.fullName},`,
          '',
          ...letter.lines,
          '',
          `Your order: ${this.config.http.publicOrigin}/account/orders/${order.id}`,
        ].join('\n'),
      },
      context.signal,
    );
    await this.prisma.notification.updateMany({
      where: { outboxEventId: event.id, sentAt: null },
      data: { sentAt: new Date() },
    });
  }
}
