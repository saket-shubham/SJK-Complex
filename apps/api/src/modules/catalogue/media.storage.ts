import { createReadStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Readable } from 'node:stream';
import { Injectable } from '@nestjs/common';
import { AppConfig } from '../../platform/config/app-config.js';

/** Where product pictures are kept. The rest of the module knows only this interface. */
export interface MediaStorage {
  /** Stores a new file. Fails if the key is already used. */
  put(key: string, bytes: Uint8Array): Promise<void>;
  /** Opens a file for reading, or `undefined` if there is none under this key. */
  open(key: string): Promise<{ stream: Readable; size: number } | undefined>;
  /** Removes a file. Removing one that is not there is not an error. */
  remove(key: string): Promise<void>;
}

export const MEDIA_STORAGE = Symbol('MEDIA_STORAGE');

/**
 * The only names a stored file can have: what the server itself made up. Checked again here,
 * so that nothing that reaches this class can name a file outside its folder.
 */
const STORAGE_KEY = /^[a-z0-9-]{1,60}\.(png|jpg|webp)$/;

/**
 * Pictures as files in one folder on this machine (`MEDIA_DIR`).
 *
 * Right for a developer's machine and for one server with a disk that is backed up. Several
 * servers need shared storage instead; that is one more class with these three methods
 * (decision D11 in docs/PROJECT_PLAN.md).
 */
@Injectable()
export class LocalMediaStorage implements MediaStorage {
  private readonly directory: string;
  private ready: Promise<unknown> | undefined;

  constructor(config: AppConfig) {
    this.directory = resolve(config.media.directory);
  }

  private pathOf(key: string): string {
    if (!STORAGE_KEY.test(key)) throw new Error('Not a media storage key');
    return join(this.directory, key);
  }

  async put(key: string, bytes: Uint8Array): Promise<void> {
    const path = this.pathOf(key);
    this.ready ??= mkdir(this.directory, { recursive: true });
    await this.ready;
    // `wx`: never write over a file that exists.
    await writeFile(path, bytes, { flag: 'wx' });
  }

  async open(key: string): Promise<{ stream: Readable; size: number } | undefined> {
    if (!STORAGE_KEY.test(key)) return undefined;
    const path = this.pathOf(key);
    try {
      const { size } = await stat(path);
      return { stream: createReadStream(path), size };
    } catch {
      return undefined;
    }
  }

  async remove(key: string): Promise<void> {
    if (!STORAGE_KEY.test(key)) return;
    await rm(this.pathOf(key), { force: true });
  }
}
