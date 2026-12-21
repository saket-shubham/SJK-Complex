import { Global, Module, type DynamicModule } from '@nestjs/common';
import { AppConfig } from './app-config.js';

/**
 * Makes the validated settings injectable everywhere.
 * The settings are validated before the application is created (see `main.ts`), so a bad
 * environment stops start-up with a readable message instead of failing inside a provider.
 */
@Global()
@Module({})
export class ConfigModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: ConfigModule,
      providers: [{ provide: AppConfig, useValue: config }],
      exports: [AppConfig],
    };
  }
}
