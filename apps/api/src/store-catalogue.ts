import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';
import { setUpStoreCatalogue } from './modules/catalogue/index.js';
import { reportStartupFailure } from './platform/bootstrap/startup.js';
import { loadConfig } from './platform/config/app-config.js';
import { loadEnvFile } from './platform/config/load-env.js';

// Fills the store with its own products and takes the sample ones out of it. Run with
// `npm run db:store-catalogue`, after `npm run db:seed`, which makes the categories.

async function main(): Promise<void> {
  loadEnvFile();
  const config = loadConfig();
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: config.database.url }),
  });
  try {
    await setUpStoreCatalogue(prisma, (message) => console.log(message));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(reportStartupFailure);
