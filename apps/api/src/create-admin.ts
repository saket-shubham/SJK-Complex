import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { emailSchema } from '@app/contracts';
import { AdminCommandRefused, StaffService } from './modules/identity/index.js';
import { reportStartupFailure } from './platform/bootstrap/startup.js';
import { loadConfig } from './platform/config/app-config.js';
import { loadEnvFile } from './platform/config/load-env.js';
import { WorkerModule } from './worker.module.js';

// Makes the store's first administrator:
//
//   npm run admin:create -- name@example.com
//
// The account must already exist and have confirmed its email address. The command refuses
// once any administrator exists; from then on roles are given in the back office, by an
// administrator, with a reason. It writes an entry to the audit log.
async function main(): Promise<void> {
  const parsed = emailSchema.safeParse(process.argv[2] ?? '');
  if (!parsed.success) {
    throw new AdminCommandRefused(
      'Give the email address of the account: npm run admin:create -- name@example.com',
    );
  }

  loadEnvFile();
  const config = loadConfig();
  // The worker's module has everything this needs and starts no HTTP server.
  const app = await NestFactory.createApplicationContext(WorkerModule.register(config), {
    logger: ['error', 'warn'],
    abortOnError: false,
  });
  try {
    const { userId } = await app.get(StaffService).bootstrapAdmin(parsed.data);
    console.log(`Account ${userId} is now an administrator.`);
  } finally {
    await app.close();
  }
}

main().catch((error: unknown) => {
  // A refusal is said in one line. Anything else is a fault and keeps its full report.
  if (error instanceof AdminCommandRefused) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }
  reportStartupFailure(error);
});
