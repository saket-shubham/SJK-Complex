import { Injectable, type OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import { businessStatusSchema, type BusinessStatus } from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import { PrismaService } from '../../platform/database/index.js';
import { UserDirectory } from '../identity/index.js';
import { MailService } from '../mail/index.js';
import { OutboxRegistry, type OutboxEvent, type OutboxHandlerContext } from '../outbox/index.js';
import { BUSINESS_EVENTS } from './business.events.js';

const payloadSchema = z.object({ businessId: z.uuid(), status: businessStatusSchema });

const OUTCOME: Partial<Record<BusinessStatus, { subject: string; line: string }>> = {
  approved: {
    subject: 'Your business account is verified',
    line: 'Your business account has been verified. You now buy as a verified business.',
  },
  rejected: {
    subject: 'Your business account application needs changes',
    line: 'We could not verify your business account from the details given. You can correct them and send the application again.',
  },
  suspended: {
    subject: 'Your business account has been suspended',
    line: 'Your business account has been suspended. You can still buy as an ordinary customer.',
  },
};

/**
 * Tells the owner of a business what staff decided.
 *
 * The outbox can deliver an event twice. A repeat would send the same notice again, which
 * does no harm; and the notice is skipped when the business has since moved on to another
 * status, so an old event never announces something that is no longer true.
 */
@Injectable()
export class BusinessMailer implements OnModuleInit {
  constructor(
    private readonly registry: OutboxRegistry,
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly mail: MailService,
    private readonly directory: UserDirectory,
  ) {}

  onModuleInit(): void {
    this.registry.register(BUSINESS_EVENTS.decided, (event, context) =>
      this.notify(event, context),
    );
  }

  private async notify(event: OutboxEvent, context: OutboxHandlerContext): Promise<void> {
    const { businessId, status } = payloadSchema.parse(event.payload);
    const outcome = OUTCOME[status];
    const business = await this.prisma.business.findUnique({
      where: { id: businessId },
      select: {
        legalName: true,
        status: true,
        reviewNote: true,
        memberships: { where: { role: 'owner', status: 'active' }, select: { userId: true } },
      },
    });
    const ownerId = business?.memberships[0]?.userId;
    if (
      outcome === undefined ||
      business === null ||
      business.status !== status ||
      ownerId === undefined
    ) {
      return;
    }
    const owner = (await this.directory.findByIds([ownerId])).get(ownerId);
    if (owner === undefined) return;

    await this.mail.send(
      {
        to: owner.email,
        subject: `${outcome.subject} (${this.config.site.name})`,
        text: [
          `Hello ${owner.fullName},`,
          '',
          `${business.legalName}: ${outcome.line}`,
          ...(business.reviewNote !== null
            ? ['', `Note from our team: ${business.reviewNote}`]
            : []),
          '',
          `See the details in your account: ${this.config.http.publicOrigin}/account/business`,
        ].join('\n'),
      },
      context.signal,
    );
  }
}
