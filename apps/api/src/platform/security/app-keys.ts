import { hkdfSync } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { AppConfig } from '../config/app-config.js';

/** What a derived key is used for. Each purpose gets a different key from the one secret. */
export type KeyPurpose =
  'csrf' | 'mail-token' | 'address-hash' | 'mfa-secret' | 'payment-simulator-webhook';

/**
 * Derives a 256-bit key for one purpose from APP_SECRET (HKDF-SHA-256). A value made with
 * one key is meaningless to another, so a form token can never pass as an emailed link.
 */
export function deriveKey(secret: string, purpose: KeyPurpose): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, 'hardware-commerce', `key/${purpose}/v1`, 32));
}

/** The derived keys, made once at start-up. */
@Injectable()
export class AppKeys {
  readonly csrf: Buffer;
  readonly mailToken: Buffer;
  readonly addressHash: Buffer;
  readonly mfaSecret: Buffer;
  /** Signs and checks the messages of the payment simulator. A real provider has its own secret. */
  readonly paymentSimulatorWebhook: Buffer;

  constructor(config: AppConfig) {
    this.csrf = deriveKey(config.auth.secret, 'csrf');
    this.mailToken = deriveKey(config.auth.secret, 'mail-token');
    this.addressHash = deriveKey(config.auth.secret, 'address-hash');
    this.mfaSecret = deriveKey(config.auth.secret, 'mfa-secret');
    this.paymentSimulatorWebhook = deriveKey(config.auth.secret, 'payment-simulator-webhook');
  }
}
