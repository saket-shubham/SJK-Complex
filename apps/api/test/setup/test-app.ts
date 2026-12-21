import type { AddressInfo } from 'node:net';
import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/configure-app.js';
import {
  MAIL_TRANSPORT,
  type MailMessage,
  type MailTransport,
} from '../../src/modules/mail/index.js';
import { OutboxWorker } from '../../src/modules/outbox/index.js';
import { loadConfig, type AppConfig } from '../../src/platform/config/app-config.js';
import { PrismaService } from '../../src/platform/database/index.js';

export interface TestApp {
  app: NestExpressApplication;
  /** Base URL of the listening server, for example http://127.0.0.1:53211. */
  url: string;
  config: AppConfig;
  prisma: PrismaService;
  /** Every email the application has sent, oldest first. Nothing leaves the process. */
  mailbox: MailMessage[];
  /**
   * Does what the worker process does: delivers the outbox events that are waiting, which is
   * what sends the emails. Returns when nothing is left to deliver.
   */
  deliverOutbox(): Promise<void>;
  close(): Promise<void>;
}

export interface TestAppOptions {
  /** Environment overrides for this application instance only. */
  env?: Record<string, string>;
  /** Extra controllers that exist only to exercise shared behaviour. */
  controllers?: Type<unknown>[];
}

/**
 * Starts the real application, configured exactly as `main.ts` configures it, on a free port.
 * Tests talk to it over HTTP so that middleware, guards, pipes and filters are all in play.
 */
export async function createTestApp(options: TestAppOptions = {}): Promise<TestApp> {
  const config = loadConfig({ ...process.env, ...options.env });
  const mailbox: MailMessage[] = [];
  const transport: MailTransport = {
    send: (message) => {
      mailbox.push({ to: message.to, subject: message.subject, text: message.text });
      return Promise.resolve();
    },
  };
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.register(config)],
    controllers: options.controllers ?? [],
  })
    .overrideProvider(MAIL_TRANSPORT)
    .useValue(transport)
    .compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>({ bufferLogs: true });
  configureApp(app, config);
  await app.listen(0, '127.0.0.1');

  const { port } = app.getHttpServer().address() as AddressInfo;
  return {
    app,
    url: `http://127.0.0.1:${port}`,
    config,
    prisma: app.get(PrismaService),
    mailbox,
    async deliverOutbox() {
      const worker = app.get(OutboxWorker);
      // Events left by an earlier test file with no handler here are retried later, not now,
      // so this loop ends.
      for (let pass = 0; pass < 20; pass += 1) {
        if ((await worker.runOnce()).claimed === 0) return;
      }
      throw new Error('The outbox did not empty after 20 passes.');
    },
    close: () => app.close(),
  };
}
