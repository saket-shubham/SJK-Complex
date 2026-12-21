import { Injectable, type OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import { AppConfig } from '../../platform/config/app-config.js';
import { PrismaService } from '../../platform/database/index.js';
import { MailService } from '../mail/index.js';
import { OutboxRegistry, type OutboxEvent, type OutboxHandlerContext } from '../outbox/index.js';
import {
  AuthService,
  RESET_PASSWORD_TOKEN_MINUTES,
  VERIFY_EMAIL_TOKEN_HOURS,
} from './auth.service.js';
import { IDENTITY_EVENTS } from './identity.events.js';

const tokenPayload = z.object({ tokenId: z.uuid() });
const userPayload = z.object({ userId: z.uuid() });

/**
 * Writes and sends this module's emails when the worker delivers their outbox events.
 *
 * The outbox delivers at least once, so each handler must be safe to run again. A link's row
 * records when its email was handed over (`sent_at`), and a handler that finds it set does
 * nothing. If the process stops between sending and recording, the same link is sent a
 * second time, which is harmless.
 */
@Injectable()
export class IdentityMailer implements OnModuleInit {
  constructor(
    private readonly registry: OutboxRegistry,
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly mail: MailService,
    private readonly auth: AuthService,
  ) {}

  onModuleInit(): void {
    this.registry.register(IDENTITY_EVENTS.verificationRequested, (event, context) =>
      this.sendLink(event, context, 'verify_email'),
    );
    this.registry.register(IDENTITY_EVENTS.passwordResetRequested, (event, context) =>
      this.sendLink(event, context, 'reset_password'),
    );
    this.registry.register(IDENTITY_EVENTS.registrationRepeated, (event, context) =>
      this.sendRegistrationNotice(event, context),
    );
  }

  private async sendLink(
    event: OutboxEvent,
    context: OutboxHandlerContext,
    purpose: 'verify_email' | 'reset_password',
  ): Promise<void> {
    const { tokenId } = tokenPayload.parse(event.payload);
    const token = await this.prisma.authToken.findUnique({
      where: { id: tokenId },
      select: {
        purpose: true,
        usedAt: true,
        sentAt: true,
        expiresAt: true,
        user: { select: { email: true, fullName: true } },
      },
    });
    // Replaced by a newer link, already used, expired, or already sent: nothing to do.
    if (
      token === null ||
      token.purpose !== purpose ||
      token.usedAt !== null ||
      token.sentAt !== null ||
      token.expiresAt <= new Date()
    ) {
      return;
    }

    const site = this.config.site.name;
    const page = purpose === 'verify_email' ? 'verify-email' : 'reset-password';
    const link = `${this.config.http.publicOrigin}/${page}?token=${this.auth.linkSecret(tokenId)}`;
    const message =
      purpose === 'verify_email'
        ? {
            subject: `Confirm your email address for ${site}`,
            text: [
              `Hello ${token.user.fullName},`,
              '',
              `Open this link to confirm your email address and finish creating your ${site} account:`,
              '',
              link,
              '',
              `The link works once and for ${VERIFY_EMAIL_TOKEN_HOURS} hours.`,
              'If you did not create an account, ignore this email. Nothing will happen.',
            ].join('\n'),
          }
        : {
            subject: `Choose a new password for ${site}`,
            text: [
              `Hello ${token.user.fullName},`,
              '',
              'Open this link to choose a new password:',
              '',
              link,
              '',
              `The link works once and for ${RESET_PASSWORD_TOKEN_MINUTES} minutes.`,
              'If you did not ask for this, ignore this email. Your password stays as it is.',
            ].join('\n'),
          };

    await this.mail.send({ to: token.user.email, ...message }, context.signal);
    await this.prisma.authToken.updateMany({
      where: { id: tokenId, sentAt: null },
      data: { sentAt: new Date() },
    });
  }

  private async sendRegistrationNotice(
    event: OutboxEvent,
    context: OutboxHandlerContext,
  ): Promise<void> {
    const { userId } = userPayload.parse(event.payload);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, fullName: true },
    });
    if (user === null) return;

    const site = this.config.site.name;
    const origin = this.config.http.publicOrigin;
    await this.mail.send(
      {
        to: user.email,
        subject: `You already have a ${site} account`,
        text: [
          `Hello ${user.fullName},`,
          '',
          `Someone tried to create a ${site} account with this email address, which already has one.`,
          'Nothing about your account has changed.',
          '',
          `If it was you, sign in here: ${origin}/login`,
          `If you have forgotten your password: ${origin}/forgot-password`,
          'If it was not you, you can ignore this email.',
        ].join('\n'),
      },
      context.signal,
    );
  }
}
