import { envSchema, type Env } from './env.schema.js';

/** Raised at start-up when the environment is incomplete or inconsistent. */
export class ConfigError extends Error {
  constructor(readonly problems: readonly string[]) {
    super(
      ['Invalid environment configuration:', ...problems.map((problem) => `  - ${problem}`)].join(
        '\n',
      ),
    );
    this.name = 'ConfigError';
  }
}

/**
 * Who takes payments. Unless a setting says so, a development or test machine uses the
 * simulator and a deployed site uses nobody.
 */
function paymentProviderOf(env: Env): 'simulator' | null {
  const chosen =
    env.PAYMENT_PROVIDER ??
    (env.APP_ENV === 'local' || env.APP_ENV === 'test' ? 'simulator' : 'none');
  return chosen === 'none' ? null : chosen;
}

/**
 * Validated, typed runtime settings. Created once at start-up and injected where needed.
 * Code outside `platform/config` never reads `process.env`.
 */
export class AppConfig {
  readonly nodeEnv: Env['NODE_ENV'];
  readonly appEnv: Env['APP_ENV'];
  readonly version: string;
  readonly http: {
    readonly host: string;
    readonly port: number;
    readonly corsAllowedOrigins: readonly string[];
    readonly trustProxyHops: number;
    /** The address visitors use for the site, without a trailing slash. */
    readonly publicOrigin: string;
  };
  readonly database: { readonly url: string };
  readonly log: { readonly level: Env['LOG_LEVEL']; readonly pretty: boolean };
  readonly openapi: { readonly enabled: boolean };
  readonly rateLimit: {
    readonly windowSeconds: number;
    readonly maxRequests: number;
    readonly authWindowSeconds: number;
    readonly authMaxRequests: number;
  };
  readonly auth: {
    /** Never log or return this. Keys for each purpose are derived from it. */
    readonly secret: string;
    readonly sessionIdleMinutes: number;
    readonly sessionAbsoluteMinutes: number;
    readonly staffSessionIdleMinutes: number;
    readonly staffSessionAbsoluteMinutes: number;
    readonly staffMfaRequired: boolean;
    /** Cookies are marked Secure and carry the `__Host-` prefix when the site is on https. */
    readonly secureCookies: boolean;
    readonly demoUserPassword: string | undefined;
  };
  readonly site: { readonly name: string };
  /** Where uploaded product pictures are kept. */
  readonly media: { readonly directory: string };
  readonly mail: {
    readonly host: string;
    readonly port: number;
    readonly secure: boolean;
    readonly user: string | undefined;
    readonly password: string | undefined;
    readonly from: string;
  };
  readonly outbox: {
    readonly pollIntervalMs: number;
    readonly batchSize: number;
    readonly maxAttempts: number;
    readonly leaseSeconds: number;
    readonly retryBaseSeconds: number;
    readonly retryMaxSeconds: number;
  };
  readonly stock: {
    readonly reservationTtlSeconds: number;
    readonly sweepIntervalMs: number;
    readonly reconcileIntervalMs: number;
  };
  readonly cart: {
    /** How long a visitor's cart is kept after its last addition. */
    readonly guestDays: number;
  };
  readonly orders: {
    /**
     * How long an order waits for payment before it lapses and its stock is given back.
     * It is the time stock is held for something not yet paid for.
     */
    readonly paymentWindowSeconds: number;
    readonly sweepIntervalMs: number;
    /** For how many days after delivery a return may be asked for. */
    readonly returnWindowDays: number;
  };
  readonly quotes: {
    /** The most days from the day it is written that a quotation may stay open to acceptance. */
    readonly maxValidityDays: number;
    /** The most lines a request for a quotation, and a quotation, may have. */
    readonly maxLines: number;
  };
  readonly payments: {
    /** `null`: no provider is set up, and nothing can be paid for. */
    readonly provider: 'simulator' | null;
    readonly webhookToleranceSeconds: number;
    readonly simulatorLateSeconds: number;
  };
  readonly shipping: {
    /** Who books a consignment when an order is handed over. */
    readonly provider: 'manual' | 'simulator';
  };
  readonly exports: {
    /** The most rows a report may hold. */
    readonly maxRows: number;
  };

  constructor(env: Env) {
    this.nodeEnv = env.NODE_ENV;
    this.appEnv = env.APP_ENV;
    this.version = env.APP_VERSION;
    this.http = {
      host: env.API_HOST,
      port: env.API_PORT,
      corsAllowedOrigins: env.CORS_ALLOWED_ORIGINS,
      trustProxyHops: env.TRUST_PROXY_HOPS,
      publicOrigin: env.PUBLIC_ORIGIN,
    };
    this.database = { url: env.DATABASE_URL };
    this.log = { level: env.LOG_LEVEL, pretty: env.LOG_PRETTY };
    this.openapi = { enabled: env.OPENAPI_ENABLED ?? env.APP_ENV !== 'production' };
    this.rateLimit = {
      windowSeconds: env.RATE_LIMIT_WINDOW_SECONDS,
      maxRequests: env.RATE_LIMIT_MAX_REQUESTS,
      authWindowSeconds: env.AUTH_RATE_LIMIT_WINDOW_SECONDS,
      authMaxRequests: env.AUTH_RATE_LIMIT_MAX_REQUESTS,
    };
    const deployed = env.APP_ENV === 'staging' || env.APP_ENV === 'production';
    this.auth = {
      secret: env.APP_SECRET,
      sessionIdleMinutes: env.SESSION_IDLE_MINUTES,
      sessionAbsoluteMinutes: env.SESSION_ABSOLUTE_DAYS * 24 * 60,
      staffSessionIdleMinutes: env.STAFF_SESSION_IDLE_MINUTES,
      staffSessionAbsoluteMinutes: env.STAFF_SESSION_ABSOLUTE_HOURS * 60,
      staffMfaRequired: env.STAFF_MFA_REQUIRED ?? deployed,
      secureCookies: env.PUBLIC_ORIGIN.startsWith('https://'),
      demoUserPassword: env.DEMO_USER_PASSWORD,
    };
    this.site = { name: env.SITE_NAME };
    this.media = { directory: env.MEDIA_DIR };
    this.mail = {
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      user: env.SMTP_USER,
      password: env.SMTP_PASSWORD,
      from: env.MAIL_FROM,
    };
    this.outbox = {
      pollIntervalMs: env.OUTBOX_POLL_INTERVAL_MS,
      batchSize: env.OUTBOX_BATCH_SIZE,
      maxAttempts: env.OUTBOX_MAX_ATTEMPTS,
      leaseSeconds: env.OUTBOX_LEASE_SECONDS,
      retryBaseSeconds: env.OUTBOX_RETRY_BASE_SECONDS,
      retryMaxSeconds: env.OUTBOX_RETRY_MAX_SECONDS,
    };
    this.stock = {
      reservationTtlSeconds: env.STOCK_RESERVATION_TTL_SECONDS,
      sweepIntervalMs: env.STOCK_SWEEP_INTERVAL_MS,
      reconcileIntervalMs: env.STOCK_RECONCILE_INTERVAL_MS,
    };
    this.cart = { guestDays: env.CART_GUEST_DAYS };
    this.orders = {
      paymentWindowSeconds: env.STOCK_RESERVATION_TTL_SECONDS,
      sweepIntervalMs: env.ORDER_SWEEP_INTERVAL_MS,
      returnWindowDays: env.RETURN_WINDOW_DAYS,
    };
    this.quotes = {
      maxValidityDays: env.QUOTE_MAX_VALIDITY_DAYS,
      maxLines: env.QUOTE_MAX_LINES,
    };
    this.payments = {
      provider: paymentProviderOf(env),
      webhookToleranceSeconds: env.PAYMENT_WEBHOOK_TOLERANCE_SECONDS,
      simulatorLateSeconds: env.PAYMENT_SIMULATOR_LATE_SECONDS,
    };
    this.shipping = { provider: env.CARRIER_PROVIDER };
    this.exports = { maxRows: env.EXPORT_MAX_ROWS };
  }

  /** Staging and production: the environments that are reachable from outside. */
  get isDeployed(): boolean {
    return this.appEnv === 'staging' || this.appEnv === 'production';
  }
}

/**
 * Validates the environment and returns typed settings.
 *
 * The error lists variable names and what is wrong with them, never their values, so a
 * misconfigured secret cannot end up in a terminal or a log.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  // An empty value (`API_PORT=`) means "not set" so that defaults apply.
  const provided = Object.fromEntries(
    Object.entries(env).filter(([, value]) => value !== undefined && value !== ''),
  );
  const result = envSchema.safeParse(provided);
  if (!result.success) {
    throw new ConfigError(
      result.error.issues.map((issue) => {
        const name = issue.path.length > 0 ? issue.path.join('.') : 'environment';
        const [variable] = issue.path;
        // A rule written in this codebase (code "custom") already says what is wrong.
        const missing =
          issue.code !== 'custom' &&
          issue.path.length === 1 &&
          typeof variable === 'string' &&
          !(variable in provided);
        return `${name}: ${missing ? 'is required' : issue.message}`;
      }),
    );
  }
  return new AppConfig(result.data);
}
