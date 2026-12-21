import { Inject, Injectable } from '@nestjs/common';
import { AppConfig } from '../../platform/config/app-config.js';
import { MAIL_TRANSPORT, type MailMessage, type MailTransport } from './mail.types.js';

/**
 * Sends email. Call it from an outbox handler, never from a request: a request must not wait
 * for a mail server, and a message must not go out for a change that was rolled back.
 */
@Injectable()
export class MailService {
  constructor(
    private readonly config: AppConfig,
    @Inject(MAIL_TRANSPORT) private readonly transport: MailTransport,
  ) {}

  async send(message: MailMessage, signal?: AbortSignal): Promise<void> {
    await this.transport.send({ ...message, from: this.config.mail.from }, signal);
  }
}
