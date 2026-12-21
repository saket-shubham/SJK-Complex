import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/index.js';
import { MailModule } from '../mail/index.js';
import { OutboxModule } from '../outbox/index.js';
import { AccessGuard } from './access.guard.js';
import { AccountController } from './account.controller.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { CsrfGuard } from './csrf.guard.js';
import { CsrfService } from './csrf.service.js';
import { IdentityMailer } from './identity.mailer.js';
import { SessionService } from './session.service.js';
import { StaffController } from './staff.controller.js';
import { StaffService } from './staff.service.js';
import { UserDirectory } from './user-directory.js';

/**
 * Accounts, sign-in, sessions and staff roles. It also provides the two guards that every
 * request passes through; `AppModule` registers them, in order.
 */
@Module({
  imports: [OutboxModule, AuditModule, MailModule],
  controllers: [AuthController, AccountController, StaffController],
  providers: [
    AuthService,
    SessionService,
    CsrfService,
    StaffService,
    UserDirectory,
    IdentityMailer,
    AccessGuard,
    CsrfGuard,
  ],
  exports: [AccessGuard, CsrfGuard, StaffService, UserDirectory],
})
export class IdentityModule {}
