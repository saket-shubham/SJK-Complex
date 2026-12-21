import pino, { type Logger } from 'pino';
import type { WebConfig } from './env.ts';

export type { Logger };

/**
 * Structured logs in the same shape as the API's, so both services can be read together
 * and one request followed across them by its reference.
 */
export function createLogger(config: WebConfig): Logger {
  return pino({
    level: config.log.level,
    base: { service: 'web', env: config.appEnv, version: config.version },
    ...(config.log.pretty
      ? {
          transport: {
            target: 'pino-pretty',
            options: { singleLine: true, translateTime: 'SYS:HH:MM:ss.l', ignore: 'pid,hostname' },
          },
        }
      : {}),
  });
}
