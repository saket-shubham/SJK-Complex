import { Injectable, Logger } from '@nestjs/common';
import type { HealthResponse, ReadinessResponse } from '@app/contracts';
import { AppConfig } from '../../platform/config/app-config.js';
import {
  PrismaService,
  getMigrationStatus,
  listShippedMigrations,
} from '../../platform/database/index.js';

/** A probe must answer quickly even when the database does not. */
const DATABASE_CHECK_TIMEOUT_MS = 2_000;

type Checks = ReadinessResponse['checks'];

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);
  /** Read once: the set of migrations shipped with a build cannot change while it runs. */
  private readonly shippedMigrations = listShippedMigrations();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
  ) {}

  liveness(): HealthResponse {
    return {
      status: 'ok',
      version: this.config.version,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  async readiness(): Promise<ReadinessResponse> {
    const checks = await this.runChecks();
    const ready = checks.database === 'up' && checks.migrations === 'applied';
    if (!ready) {
      this.logger.warn({ checks }, 'Readiness check failed');
    }
    return {
      status: ready ? 'ready' : 'not_ready',
      checks,
      timestamp: new Date().toISOString(),
    };
  }

  private async runChecks(): Promise<Checks> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error(`No answer within ${DATABASE_CHECK_TIMEOUT_MS} ms`)),
        DATABASE_CHECK_TIMEOUT_MS,
      );
    });

    try {
      const migrations = await Promise.race([
        getMigrationStatus(this.prisma, this.shippedMigrations),
        timeout,
      ]);
      return { database: 'up', migrations };
    } catch (error) {
      // The reason stays in the log. The response says only that the database is down, so a
      // public endpoint never reveals hosts, credentials or driver messages.
      this.logger.error({ err: error }, 'Database check failed');
      return { database: 'down', migrations: 'unknown' };
    } finally {
      clearTimeout(timer);
    }
  }
}
