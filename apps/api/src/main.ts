import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { API_BASE_PATH } from '@app/contracts';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';
import { reportStartupFailure } from './platform/bootstrap/startup.js';
import { loadConfig } from './platform/config/app-config.js';
import { loadEnvFile } from './platform/config/load-env.js';

async function main(): Promise<void> {
  loadEnvFile();
  // Validate settings before anything else exists, so a bad environment fails with a clear
  // list of what to fix instead of an error from deep inside a provider.
  const config = loadConfig();

  const app = await NestFactory.create<NestExpressApplication>(AppModule.register(config), {
    bufferLogs: true,
    abortOnError: false,
  });
  configureApp(app, config);

  await app.listen(config.http.port, config.http.host);

  const origin = `http://${config.http.host}:${config.http.port}`;
  new Logger('Api').log(
    {
      url: `${origin}${API_BASE_PATH}`,
      docs: config.openapi.enabled ? `${origin}${API_BASE_PATH}/docs` : 'disabled',
    },
    'API listening',
  );
}

main().catch(reportStartupFailure);
