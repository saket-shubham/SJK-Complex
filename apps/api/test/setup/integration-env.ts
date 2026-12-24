// Runs in every integration test worker before any test file is loaded.
import 'reflect-metadata';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadEnvFile } from '../../src/platform/config/load-env.js';
import { resolveTestDatabaseUrl } from './test-database.js';

loadEnvFile();

// From here on, everything that reads DATABASE_URL gets the test database.
process.env.DATABASE_URL = resolveTestDatabaseUrl(process.env);
process.env.NODE_ENV = 'test';
process.env.APP_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.LOG_PRETTY = 'false';
process.env.TRUST_PROXY_HOPS = '0';
// High enough that ordinary tests never meet the limiter; the rate-limit test lowers it.
process.env.RATE_LIMIT_MAX_REQUESTS = '10000';
// The same for the stricter limit on sign-in routes, which has a test of its own.
process.env.AUTH_RATE_LIMIT_MAX_REQUESTS = '10000';
// Tests state what they need. A developer's own .env must not change what they prove, and
// a machine without one (CI) must be able to run them.
process.env.APP_SECRET = 'integration-test-only-secret-0123456789-abcdefgh';
process.env.STAFF_MFA_REQUIRED = 'false';
// Pictures uploaded by the tests go to a folder of their own, outside the repository.
process.env.MEDIA_DIR = join(tmpdir(), 'hardware-commerce-test-media');
process.env.PUBLIC_ORIGIN = 'http://localhost:5173';
// Payments go through the simulator, which moves no money.
process.env.PAYMENT_PROVIDER = 'simulator';
process.env.RETURN_WINDOW_DAYS = '7';
// Staff enter the carrier by hand, unless a test asks for the carrier simulator.
process.env.CARRIER_PROVIDER = 'manual';
process.env.EXPORT_MAX_ROWS = '5000';
process.env.CORS_ALLOWED_ORIGINS = 'http://localhost:5173,http://127.0.0.1:5173';
