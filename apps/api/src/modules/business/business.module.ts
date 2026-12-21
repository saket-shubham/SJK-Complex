import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/index.js';
import { IdentityModule } from '../identity/index.js';
import { MailModule } from '../mail/index.js';
import { OutboxModule } from '../outbox/index.js';
import { AdminBusinessController } from './admin-business.controller.js';
import { BusinessController } from './business.controller.js';
import { BusinessMailer } from './business.mailer.js';
import { BusinessService } from './business.service.js';

@Module({
  imports: [OutboxModule, AuditModule, MailModule, IdentityModule],
  controllers: [BusinessController, AdminBusinessController],
  providers: [BusinessService, BusinessMailer],
  exports: [BusinessService],
})
export class BusinessModule {}
