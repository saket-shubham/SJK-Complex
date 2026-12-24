import { z } from 'zod';

const booleanFlag = z.enum(['true', 'false']).transform((value) => value === 'true');

function integer(min: number, max: number) {
  return z.coerce.number().int().min(min).max(max);
}

function isPostgresUrl(value: string): boolean {
  try {
    const url = new URL(value);
    const isPostgres = url.protocol === 'postgresql:' || url.protocol === 'postgres:';
    return isPostgres && url.hostname !== '' && url.pathname.length > 1;
  } catch {
    return false;
  }
}

/** An origin is scheme, host and optional port: no path, query or trailing slash. */
function isOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value;
  } catch {
    return false;
  }
}

const originList = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin !== ''),
  )
  .pipe(
    z.array(
      z.string().refine(isOrigin, {
        message: 'each entry must be an origin such as https://shop.example (no path or slash)',
      }),
    ),
  );

/**
 * The value of APP_SECRET in `.env.example`. It is public, so it must never protect a site
 * that anyone else can reach.
 */
export const EXAMPLE_APP_SECRET = 'local-development-only-secret-not-for-any-real-site';

/**
 * Every environment variable the API and worker read. Nothing else in the codebase touches
 * `process.env`, so this file is the complete list of runtime settings.
 */
export const envSchema = z
  .object({
    /** Library behaviour: optimisations and error verbosity. */
    NODE_ENV: z.enum(['development', 'test', 'production']),
    /** Deployment stage: decides which safety rules apply. */
    APP_ENV: z.enum(['local', 'test', 'staging', 'production']),
    /** Build identifier shown by the health endpoint. Set by the deployment pipeline. */
    APP_VERSION: z.string().min(1).max(64).default('0.0.0-dev'),

    API_HOST: z.string().min(1).default('127.0.0.1'),
    API_PORT: integer(1, 65535).default(3000),
    DATABASE_URL: z.string().refine(isPostgresUrl, {
      message: 'must be a postgresql:// connection URL that names a database',
    }),
    /** Browser origins allowed to call the API. Comma-separated. */
    CORS_ALLOWED_ORIGINS: originList.default([]),
    /** Reverse proxies in front of the API whose X-Forwarded-For entry can be trusted. */
    TRUST_PROXY_HOPS: integer(0, 10).default(0),
    /**
     * The address visitors use for the site. Links in emails are built from it, a form post is
     * accepted only from it (or from CORS_ALLOWED_ORIGINS), and its scheme decides whether
     * cookies are marked Secure.
     */
    PUBLIC_ORIGIN: z
      .string()
      .refine(isOrigin, {
        message: 'must be an origin such as https://shop.example (no path or slash)',
      })
      .default('http://localhost:5173'),

    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    /** Human-readable logs for a developer terminal. Deployed services log JSON. */
    LOG_PRETTY: booleanFlag.default(false),

    /** Serves the API reference at /api/v1/docs. Defaults to on everywhere except production. */
    OPENAPI_ENABLED: booleanFlag.optional(),

    RATE_LIMIT_WINDOW_SECONDS: integer(1, 3600).default(60),
    RATE_LIMIT_MAX_REQUESTS: integer(1, 100_000).default(300),
    /** The stricter limit for sign-in, registration and the links sent by email. */
    AUTH_RATE_LIMIT_WINDOW_SECONDS: integer(1, 3600).default(60),
    AUTH_RATE_LIMIT_MAX_REQUESTS: integer(1, 100_000).default(10),

    /**
     * The one secret the API holds. Separate keys for form tokens, emailed links, address
     * hashes and two-step sign-in secrets are derived from it, so none of them can stand in
     * for another.
     */
    APP_SECRET: z.string().min(32).max(512),
    /** A customer's session ends after this long without a request. */
    SESSION_IDLE_MINUTES: integer(5, 43_200).default(1440),
    /** A customer's session ends this long after sign-in whatever happens. */
    SESSION_ABSOLUTE_DAYS: integer(1, 90).default(30),
    STAFF_SESSION_IDLE_MINUTES: integer(5, 1440).default(60),
    STAFF_SESSION_ABSOLUTE_HOURS: integer(1, 168).default(12),
    /** Staff must complete two-step sign-in. Defaults to on in staging and production. */
    STAFF_MFA_REQUIRED: booleanFlag.optional(),
    /** Password of the demo accounts. Read only by the seeder, only where APP_ENV is local or test. */
    DEMO_USER_PASSWORD: z.string().min(12).max(128).optional(),

    /** The store's name as it appears in emails and in an authenticator app. */
    SITE_NAME: z.string().min(1).max(60).default('Fixwell Supply (demo)'),
    /**
     * The folder uploaded product pictures are stored in. A relative path is taken from the
     * folder the API is started in. It must be on a disk that is backed up.
     */
    MEDIA_DIR: z.string().min(1).max(500).default('var/media'),

    SMTP_HOST: z.string().min(1).default('127.0.0.1'),
    SMTP_PORT: integer(1, 65535).default(1025),
    /** True for a connection that is encrypted from the start (usually port 465). */
    SMTP_SECURE: booleanFlag.default(false),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASSWORD: z.string().min(1).optional(),
    /** The sender of every email, as `Name <address>` or a bare address. */
    MAIL_FROM: z.string().min(3).max(200).default('Fixwell Supply (demo) <no-reply@shop.example>'),

    OUTBOX_POLL_INTERVAL_MS: integer(100, 60_000).default(1000),
    OUTBOX_BATCH_SIZE: integer(1, 500).default(20),
    OUTBOX_MAX_ATTEMPTS: integer(1, 50).default(8),
    /** How long a worker may hold an event before another worker may take it over. */
    OUTBOX_LEASE_SECONDS: integer(5, 3600).default(60),
    OUTBOX_RETRY_BASE_SECONDS: integer(1, 3600).default(5),
    OUTBOX_RETRY_MAX_SECONDS: integer(1, 86_400).default(900),

    /**
     * How long stock is held back for something that is not yet paid for, unless the caller
     * names another time. After it the worker gives the stock back.
     */
    STOCK_RESERVATION_TTL_SECONDS: integer(30, 86_400).default(900),
    /** How often the worker looks for holds that have run out of time. */
    STOCK_SWEEP_INTERVAL_MS: integer(250, 600_000).default(15_000),
    /** How often the worker checks every stock record against its history. */
    STOCK_RECONCILE_INTERVAL_MS: integer(1_000, 86_400_000).default(3_600_000),

    /** How long the cart of a visitor who has not signed in is kept after its last addition. */
    CART_GUEST_DAYS: integer(1, 365).default(30),
    /** How often the worker looks for orders whose wait for payment is over. */
    ORDER_SWEEP_INTERVAL_MS: integer(250, 600_000).default(15_000),

    /**
     * Who takes payments. `none`: nobody, and no order can be paid for. `simulator`: a
     * stand-in that moves no money, for development, tests and demonstrations; production
     * refuses it. A real provider is added as a new value here, with its own adapter.
     * Left out, it is the simulator on a development or test machine and `none` anywhere
     * else, so that a deployed site takes no payment until somebody says how.
     */
    PAYMENT_PROVIDER: z.enum(['none', 'simulator']).optional(),
    /** How old the signature of a provider's message may be before it is refused. */
    PAYMENT_WEBHOOK_TOLERANCE_SECONDS: integer(30, 3600).default(300),
    /** Simulator only: how long "reports it late" waits before the report is sent. */
    PAYMENT_SIMULATOR_LATE_SECONDS: integer(1, 86_400).default(20),
    /** For how many days after delivery a buyer may ask to return goods. */
    RETURN_WINDOW_DAYS: integer(0, 365).default(7),
    /** The most days from the day it is written that a quotation may stay open to acceptance. */
    QUOTE_MAX_VALIDITY_DAYS: integer(1, 365).default(30),
    /** The most lines a request for a quotation, and a quotation, may have. */
    QUOTE_MAX_LINES: integer(1, 200).default(50),

    /**
     * Who books a consignment when an order is handed over. `manual`: staff type the
     * carrier and its reference, and record what happened by hand. `simulator`: a stand-in
     * that contacts nobody and makes up a reference, for demonstrations; production refuses
     * it. A real carrier is added as a new value here, with its own adapter.
     */
    CARRIER_PROVIDER: z.enum(['manual', 'simulator']).default('manual'),
    /** The most rows a report may hold. A report with more is refused, never cut short. */
    EXPORT_MAX_ROWS: integer(1, 50_000).default(5_000),
  })
  .superRefine((env, context) => {
    const deployed = env.APP_ENV === 'staging' || env.APP_ENV === 'production';

    if (deployed && env.NODE_ENV !== 'production') {
      context.addIssue({
        code: 'custom',
        path: ['NODE_ENV'],
        message: `must be "production" when APP_ENV is "${env.APP_ENV}"`,
      });
    }
    if (env.APP_ENV === 'production' && env.OPENAPI_ENABLED === true) {
      context.addIssue({
        code: 'custom',
        path: ['OPENAPI_ENABLED'],
        message: 'must not be enabled in production',
      });
    }
    if (deployed && env.LOG_PRETTY) {
      context.addIssue({
        code: 'custom',
        path: ['LOG_PRETTY'],
        message: 'must be false in staging and production (logs must be JSON)',
      });
    }
    if (deployed && env.CORS_ALLOWED_ORIGINS.length === 0) {
      context.addIssue({
        code: 'custom',
        path: ['CORS_ALLOWED_ORIGINS'],
        message: 'must list at least one origin in staging and production',
      });
    }
    if (deployed && env.CORS_ALLOWED_ORIGINS.some((origin) => !origin.startsWith('https://'))) {
      context.addIssue({
        code: 'custom',
        path: ['CORS_ALLOWED_ORIGINS'],
        message: 'must contain only https:// origins in staging and production',
      });
    }
    if (deployed && !env.PUBLIC_ORIGIN.startsWith('https://')) {
      context.addIssue({
        code: 'custom',
        path: ['PUBLIC_ORIGIN'],
        message: 'must be an https:// origin in staging and production',
      });
    }
    if (deployed && env.APP_SECRET === EXAMPLE_APP_SECRET) {
      context.addIssue({
        code: 'custom',
        path: ['APP_SECRET'],
        message: 'must not be the example value in staging and production',
      });
    }
    if (deployed && env.APP_SECRET.length < 43) {
      context.addIssue({
        code: 'custom',
        path: ['APP_SECRET'],
        message: 'must be at least 43 characters in staging and production',
      });
    }
    if (deployed && env.STAFF_MFA_REQUIRED === false) {
      context.addIssue({
        code: 'custom',
        path: ['STAFF_MFA_REQUIRED'],
        message: 'must be true in staging and production',
      });
    }
    if (env.APP_ENV === 'production' && env.PAYMENT_PROVIDER === 'simulator') {
      context.addIssue({
        code: 'custom',
        path: ['PAYMENT_PROVIDER'],
        message: 'must not be "simulator" in production: the simulator moves no money',
      });
    }
    if (env.APP_ENV === 'production' && env.CARRIER_PROVIDER === 'simulator') {
      context.addIssue({
        code: 'custom',
        path: ['CARRIER_PROVIDER'],
        message: 'must not be "simulator" in production: the simulator contacts no carrier',
      });
    }
    if (deployed && env.DEMO_USER_PASSWORD !== undefined) {
      context.addIssue({
        code: 'custom',
        path: ['DEMO_USER_PASSWORD'],
        message: 'must not be set in staging and production (demo accounts do not exist there)',
      });
    }
    if ((env.SMTP_USER === undefined) !== (env.SMTP_PASSWORD === undefined)) {
      context.addIssue({
        code: 'custom',
        path: ['SMTP_PASSWORD'],
        message: 'SMTP_USER and SMTP_PASSWORD must be set together or not at all',
      });
    }
    if (env.SESSION_IDLE_MINUTES > env.SESSION_ABSOLUTE_DAYS * 24 * 60) {
      context.addIssue({
        code: 'custom',
        path: ['SESSION_IDLE_MINUTES'],
        message: 'must not be longer than SESSION_ABSOLUTE_DAYS',
      });
    }
    if (env.STAFF_SESSION_IDLE_MINUTES > env.STAFF_SESSION_ABSOLUTE_HOURS * 60) {
      context.addIssue({
        code: 'custom',
        path: ['STAFF_SESSION_IDLE_MINUTES'],
        message: 'must not be longer than STAFF_SESSION_ABSOLUTE_HOURS',
      });
    }
    if (env.OUTBOX_RETRY_MAX_SECONDS < env.OUTBOX_RETRY_BASE_SECONDS) {
      context.addIssue({
        code: 'custom',
        path: ['OUTBOX_RETRY_MAX_SECONDS'],
        message: 'must not be smaller than OUTBOX_RETRY_BASE_SECONDS',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;
