import { ConfigError } from '../config/app-config.js';

/**
 * Last-resort handler for a process that could not start.
 * Runs before logging is available, so it writes to stderr directly. A configuration error
 * prints only its list of problems; anything else prints the error itself.
 */
export function reportStartupFailure(error: unknown): never {
  if (error instanceof ConfigError) {
    console.error(error.message);
  } else {
    console.error('Start-up failed:', error);
  }
  process.exit(1);
}
