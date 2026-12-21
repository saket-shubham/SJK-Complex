import type { PrismaClient } from '../../generated/prisma/client.js';
import type { AppConfig } from '../config/app-config.js';
import { getMigrationStatus } from './migration-status.js';

/** What a seeder is given to work with. */
export interface SeedContext {
  prisma: PrismaClient;
  config: AppConfig;
  /** Says something to the person running the seed. */
  log: (message: string) => void;
}

/**
 * One set of seed data. The list of seeders is in `src/seed.ts`.
 *
 * Rules every seeder must follow:
 *   - Idempotent: running it twice leaves the same data as running it once (use upserts).
 *   - `reference` data is what the application needs in order to work at all and is applied
 *     in every environment.
 *   - `demo` data exists for development, tests and demonstrations. It must be labelled as
 *     demo wherever a person can see it. It is applied only where APP_ENV is `local` or
 *     `test`: never in staging or production, which other people can reach.
 */
export interface Seeder {
  readonly name: string;
  readonly kind: 'reference' | 'demo';
  run(context: SeedContext): Promise<void>;
}

/** True where demo data may exist. */
export function demoDataAllowed(config: AppConfig): boolean {
  return config.appEnv === 'local' || config.appEnv === 'test';
}

/** Runs the seeders that apply to this environment, in order. Returns their names. */
export async function runSeeders(
  seeders: readonly Seeder[],
  context: SeedContext,
): Promise<string[]> {
  const migrations = await getMigrationStatus(context.prisma);
  if (migrations !== 'applied') {
    throw new Error(
      `Migrations are ${migrations}. Apply them before seeding (npm run db:migrate).`,
    );
  }

  const applicable = seeders.filter(
    (seeder) => seeder.kind === 'reference' || demoDataAllowed(context.config),
  );
  for (const seeder of applicable) {
    await seeder.run(context);
    context.log(`Seeded ${seeder.kind} data: ${seeder.name}`);
  }
  return applicable.map((seeder) => seeder.name);
}
