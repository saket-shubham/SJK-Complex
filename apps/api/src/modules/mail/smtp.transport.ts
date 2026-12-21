import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { AppConfig } from '../../platform/config/app-config.js';
import type { MailMessage, MailTransport } from './mail.types.js';

/**
 * Sends email through the SMTP server named in the settings. On a developer machine that is
 * the mail catcher from Docker Compose, which keeps every message and delivers none.
 */
@Injectable()
export class SmtpTransport implements MailTransport, OnModuleDestroy {
  private transporter: Transporter | undefined;

  constructor(private readonly config: AppConfig) {}

  async send(message: MailMessage & { from: string }): Promise<void> {
    // Created on first use, so a process that never sends mail opens no connection.
    this.transporter ??= createTransport({
      host: this.config.mail.host,
      port: this.config.mail.port,
      secure: this.config.mail.secure,
      ...(this.config.mail.user !== undefined && this.config.mail.password !== undefined
        ? { auth: { user: this.config.mail.user, pass: this.config.mail.password } }
        : {}),
      // Fail well inside the outbox lease, so a slow mail server leads to a retry, not a stall.
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 10_000,
    });
    await this.transporter.sendMail({
      from: message.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
    });
  }

  onModuleDestroy(): void {
    this.transporter?.close();
  }
}
