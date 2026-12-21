import { Module } from '@nestjs/common';
import { MailService } from './mail.service.js';
import { MAIL_TRANSPORT } from './mail.types.js';
import { SmtpTransport } from './smtp.transport.js';

@Module({
  providers: [SmtpTransport, { provide: MAIL_TRANSPORT, useExisting: SmtpTransport }, MailService],
  exports: [MailService],
})
export class MailModule {}
