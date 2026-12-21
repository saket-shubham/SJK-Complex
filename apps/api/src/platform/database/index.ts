// Public surface of the database layer. Feature modules import from here, not from the
// generated client's path, so that path can change without touching them.
export { DatabaseModule } from './database.module.js';
export { PrismaService } from './prisma.service.js';
export { Prisma } from '../../generated/prisma/client.js';
export { demoDataAllowed, runSeeders, type SeedContext, type Seeder } from './seed.js';
export {
  MIGRATIONS_DIR,
  getMigrationStatus,
  listShippedMigrations,
  type MigrationStatus,
} from './migration-status.js';
