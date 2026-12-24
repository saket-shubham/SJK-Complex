import { Injectable, type OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import { AppConfig } from '../../platform/config/app-config.js';
import { PrismaService } from '../../platform/database/index.js';
import { MailService } from '../mail/index.js';
import { OutboxRegistry, type OutboxEvent, type OutboxHandlerContext } from '../outbox/index.js';
import { QUOTE_EVENTS } from './quote.events.js';

const quotePayload = z.object({ quoteId: z.uuid() });
const revisionPayload = z.object({ quoteId: z.uuid(), revisionNo: z.int().positive() });

/** An amount in paise as it is written to a buyer, such as "₹1,250.00". */
function rupees(amountMinor: bigint): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
  }).format(Number(amountMinor) / 100);
}

/** A day as it is written to a buyer, such as "31 December 2026", as the calendar in India has it. */
function indiaDay(moment: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(moment);
}

interface Letter {
  subject: string;
  lines: string[];
}

type QuoteForMail = NonNullable<Awaited<ReturnType<QuoteMailer['quoteOf']>>>;

/**
 * Tells a buyer what happened to their quotation, by email, when the worker delivers the
 * outbox event of the step: the request was received, a quotation is ready (every revision
 * that is published, with the date until which it can be accepted), it was accepted (with
 * the order to pay for, or that staff will be in touch), or staff closed the request (with
 * the reason).
 *
 * One message for each event, however often the event is delivered: the event's id is
 * written to `notifications` with a unique index before anything is sent, and a row that
 * already says "sent" ends the handler.
 *
 * The messages state what happened and nothing else: no delivery time is promised, and
 * nothing is said to have been paid.
 */
@Injectable()
export class QuoteMailer implements OnModuleInit {
  constructor(
    private readonly registry: OutboxRegistry,
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly mail: MailService,
  ) {}

  onModuleInit(): void {
    this.registry.register(QUOTE_EVENTS.requested, (event, context) =>
      this.about(event, context, quotePayload.parse(event.payload).quoteId, (quote) => ({
        subject: `We have your request ${quote.quoteNumber}`,
        lines: [
          `We have received your request for a quotation. Its reference is ${quote.quoteNumber}.`,
          'Our team will prepare a quotation and write to you when it is ready.',
        ],
      })),
    );
    this.registry.register(QUOTE_EVENTS.revisionPublished, (event, context) =>
      this.aboutRevision(event, context),
    );
    this.registry.register(QUOTE_EVENTS.accepted, (event, context) =>
      this.about(event, context, quotePayload.parse(event.payload).quoteId, (quote) => {
        // An order that closed unpaid has opened the quotation again: nothing to report.
        if (quote.status !== 'accepted') return null;
        return quote.order === null
          ? {
              subject: `You accepted quotation ${quote.quoteNumber}`,
              lines: [
                `You have accepted quotation ${quote.quoteNumber}.`,
                'No order has been placed and nothing has been charged. Our team will get in touch to arrange it with you.',
              ],
            }
          : {
              subject: `You accepted quotation ${quote.quoteNumber}`,
              lines: [
                `You have accepted quotation ${quote.quoteNumber}. Order ${quote.order.orderNumber} has been placed at the quoted prices and waits for payment.`,
                `Pay for it here: ${this.config.http.publicOrigin}/checkout/order/${quote.order.id}`,
                'Nothing is charged until you pay. An order that is not paid for in time lapses, and the quotation can then be accepted again while its date has not passed.',
              ],
            };
      }),
    );
    this.registry.register(QUOTE_EVENTS.closed, (event, context) =>
      this.aboutClosing(event, context),
    );
  }

  private async about(
    event: OutboxEvent,
    context: OutboxHandlerContext,
    quoteId: string,
    write: (quote: QuoteForMail) => Letter | null,
  ): Promise<void> {
    const quote = await this.quoteOf(quoteId);
    if (quote === null) return;
    const letter = write(quote);
    if (letter !== null) await this.sendOnce(event, context, quote, letter);
  }

  private async aboutRevision(event: OutboxEvent, context: OutboxHandlerContext): Promise<void> {
    const { quoteId, revisionNo } = revisionPayload.parse(event.payload);
    const quote = await this.quoteOf(quoteId);
    const revision = await this.prisma.quoteRevision.findUnique({
      where: { quoteId_revisionNo: { quoteId, revisionNo } },
      select: { state: true, totalMinor: true, deliveryMinor: true, validUntil: true },
    });
    if (quote === null || revision === null || revision.validUntil === null) return;
    if (revision.state === 'draft') return;
    await this.sendOnce(event, context, quote, {
      subject: `Your quotation ${quote.quoteNumber} is ready`,
      lines: [
        revisionNo === 1
          ? `Your quotation ${quote.quoteNumber} is ready.`
          : `A new revision (${String(revisionNo)}) of your quotation ${quote.quoteNumber} is ready. It replaces the one before it.`,
        `Its total is ${rupees(revision.totalMinor)}.${
          revision.deliveryMinor === null
            ? ' Delivery is to be arranged and is not part of the total.'
            : ''
        }`,
        `It can be accepted until the end of ${indiaDay(revision.validUntil)}.`,
      ],
    });
  }

  private async aboutClosing(event: OutboxEvent, context: OutboxHandlerContext): Promise<void> {
    const { quoteId } = quotePayload.parse(event.payload);
    const quote = await this.quoteOf(quoteId);
    if (quote === null) return;
    const closing = await this.prisma.quoteEvent.findFirst({
      where: { quoteId, kind: 'closed' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { note: true },
    });
    await this.sendOnce(event, context, quote, {
      subject: `Your request ${quote.quoteNumber} was closed`,
      lines: [
        `Your request for a quotation, ${quote.quoteNumber}, has been closed by the store.`,
        ...(closing === null || closing.note === null ? [] : [`The reason: ${closing.note}`]),
        'You can ask for a new quotation at any time.',
      ],
    });
  }

  private quoteOf(quoteId: string) {
    return this.prisma.quote.findUnique({
      where: { id: quoteId },
      select: {
        id: true,
        quoteNumber: true,
        status: true,
        requesterId: true,
        requester: { select: { email: true, fullName: true } },
        order: { select: { id: true, orderNumber: true } },
      },
    });
  }

  /** Sends one message for an event, and records it, so that a second delivery sends nothing. */
  private async sendOnce(
    event: OutboxEvent,
    context: OutboxHandlerContext,
    quote: QuoteForMail,
    letter: Letter,
  ): Promise<void> {
    await this.prisma.$executeRaw`
      INSERT INTO notifications (id, outbox_event_id, user_id, kind, quote_id)
      VALUES (uuidv7(), ${event.id}::uuid, ${quote.requesterId}::uuid, ${event.type}, ${quote.id}::uuid)
      ON CONFLICT (outbox_event_id) DO NOTHING`;
    const notification = await this.prisma.notification.findUnique({
      where: { outboxEventId: event.id },
      select: { sentAt: true },
    });
    if (notification === null || notification.sentAt !== null) return;

    await this.mail.send(
      {
        to: quote.requester.email,
        subject: letter.subject,
        text: [
          `Hello ${quote.requester.fullName},`,
          '',
          ...letter.lines,
          '',
          `Your quotation: ${this.config.http.publicOrigin}/account/quotes/${quote.id}`,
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
