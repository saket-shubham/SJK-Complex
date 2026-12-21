import { Global, Module } from '@nestjs/common';
import { AppKeys } from './app-keys.js';

@Global()
@Module({
  providers: [AppKeys],
  exports: [AppKeys],
})
export class SecurityModule {}
