import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';
import { demoBusinessesSeeder } from './modules/business/index.js';
import {
  demoCatalogueSeeder,
  demoCollectionsSeeder,
  demoParcelSizesSeeder,
  launchCategoriesSeeder,
  searchSynonymsSeeder,
} from './modules/catalogue/index.js';
import { demoDeliveryMethodsSeeder, demoPincodesSeeder } from './modules/delivery/index.js';
import { demoUsersSeeder } from './modules/identity/index.js';
import { demoStockSeeder } from './modules/inventory/index.js';
import { demoSuppliersSeeder } from './modules/suppliers/index.js';
import { reportStartupFailure } from './platform/bootstrap/startup.js';
import { loadConfig } from './platform/config/app-config.js';
import { loadEnvFile } from './platform/config/load-env.js';
import { runSeeders, type Seeder } from './platform/database/seed.js';

// Seed entry point. Run with `npm run db:seed`.
//
// Seeders run in this order. Later phases add theirs.
// The store's own seller record is not seeded: the migration that made the table inserted it.
const seeders: readonly Seeder[] = [
  demoUsersSeeder,
  demoBusinessesSeeder,
  launchCategoriesSeeder,
  searchSynonymsSeeder,
  demoCatalogueSeeder,
  demoCollectionsSeeder,
  demoParcelSizesSeeder,
  demoPincodesSeeder,
  demoDeliveryMethodsSeeder,
  demoStockSeeder,
  demoSuppliersSeeder,
];

async function main(): Promise<void> {
  loadEnvFile();
  const config = loadConfig();
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: config.database.url }),
  });

  try {
    const ran = await runSeeders(seeders, {
      prisma,
      config,
      log: (message) => console.log(message),
    });
    if (ran.length === 0) {
      console.log(`Nothing to seed where APP_ENV is "${config.appEnv}".`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch(reportStartupFailure);
