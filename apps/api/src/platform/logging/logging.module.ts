import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { Module, type DynamicModule } from '@nestjs/common';
import { LoggerModule, type Params } from 'nestjs-pino';
import { API_BASE_PATH } from '@app/contracts';
import { AppConfig } from '../config/app-config.js';
import {
  REDACT_CENSOR,
  REDACT_PATHS,
  pathOnly,
  serializeRequest,
  serializeResponse,
} from './redaction.js';

export type ServiceName = 'api' | 'worker';

const HEALTH_PATH = `${API_BASE_PATH}/health`;

/** Health probes arrive every few seconds; logging each one would bury everything else. */
function isHealthProbe(request: IncomingMessage): boolean {
  const path = pathOnly(request.url);
  return path === HEALTH_PATH || path === `${HEALTH_PATH}/ready`;
}

export function buildLoggerParams(config: AppConfig, service: ServiceName): Params {
  return {
    pinoHttp: {
      level: config.log.level,
      base: { service, env: config.appEnv, version: config.version },
      // The request-id middleware has already assigned an id; the fallback covers code paths
      // that reach the logger without it.
      genReqId: (request) => request.id ?? randomUUID(),
      redact: { paths: REDACT_PATHS, censor: REDACT_CENSOR },
      serializers: { req: serializeRequest, res: serializeResponse },
      autoLogging: { ignore: isHealthProbe },
      customLogLevel: (_request, response, error) => {
        if (error !== undefined || response.statusCode >= 500) return 'error';
        if (response.statusCode >= 400) return 'warn';
        return 'info';
      },
      ...(config.log.pretty
        ? {
            transport: {
              target: 'pino-pretty',
              options: {
                singleLine: true,
                translateTime: 'SYS:HH:MM:ss.l',
                ignore: 'pid,hostname',
              },
            },
          }
        : {}),
    },
  };
}

/** Structured JSON logging through pino for both the HTTP API and the worker. */
@Module({})
export class LoggingModule {
  static forService(service: ServiceName): DynamicModule {
    return {
      module: LoggingModule,
      imports: [
        LoggerModule.forRootAsync({
          inject: [AppConfig],
          useFactory: (config: AppConfig) => buildLoggerParams(config, service),
        }),
      ],
    };
  }
}
