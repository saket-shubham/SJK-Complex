import { z } from 'zod';

const booleanFlag = z.enum(['true', 'false']).transform((value) => value === 'true');

function integer(min: number, max: number) {
  return z.coerce.number().int().min(min).max(max);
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

/**
 * Every environment variable the web server reads. None of them reaches the browser: the
 * client bundle is built without access to the environment, and the pages call the API
 * through this server on their own origin.
 */
const envSchema = z
  .object({
    /** Deployment stage: decides which safety rules apply. */
    APP_ENV: z.enum(['local', 'test', 'staging', 'production']),
    /** Build identifier attached to every log line. Set by the deployment pipeline. */
    APP_VERSION: z.string().min(1).max(64).default('0.0.0-dev'),

    WEB_HOST: z.string().min(1).default('127.0.0.1'),
    WEB_PORT: integer(1, 65535).default(5173),
    /** Where this server reaches the API, for page rendering and for the /api proxy. */
    API_ORIGIN: z.string().refine(isOrigin, {
      message: 'must be an origin such as http://127.0.0.1:3000 (no path or slash)',
    }),
    /** Reverse proxies in front of this server whose X-Forwarded-For entry can be trusted. */
    WEB_TRUST_PROXY_HOPS: integer(0, 10).default(0),

    /**
     * The address visitors use for the site. Canonical links, the sitemap and share previews
     * are built from it. It is a setting, never taken from the request, because a request can
     * claim any host name it likes.
     */
    PUBLIC_ORIGIN: z.string().refine(isOrigin, {
      message: 'must be an origin such as http://127.0.0.1:5173 (no path or slash)',
    }),
    /**
     * Lets search engines index the public pages. Off until the owner approves the launch:
     * while it is off every page says `noindex` and robots.txt turns crawlers away.
     */
    SEARCH_INDEXING: booleanFlag.default(false),

    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    /** Human-readable logs for a developer terminal. Deployed services log JSON. */
    LOG_PRETTY: booleanFlag.default(false),
  })
  .superRefine((env, context) => {
    const deployed = env.APP_ENV === 'staging' || env.APP_ENV === 'production';
    if (deployed && env.LOG_PRETTY) {
      context.addIssue({
        code: 'custom',
        path: ['LOG_PRETTY'],
        message: 'must be false in staging and production (logs must be JSON)',
      });
    }
    if (deployed && !env.PUBLIC_ORIGIN.startsWith('https://')) {
      context.addIssue({
        code: 'custom',
        path: ['PUBLIC_ORIGIN'],
        message: 'must use https in staging and production',
      });
    }
    // A demonstration or staging copy must never compete with the real site in search results.
    if (env.SEARCH_INDEXING && env.APP_ENV !== 'production') {
      context.addIssue({
        code: 'custom',
        path: ['SEARCH_INDEXING'],
        message: 'can only be true when APP_ENV is production',
      });
    }
  });

type Env = z.infer<typeof envSchema>;

/** Development serves source files through Vite. Production serves the built application. */
export type WebMode = 'development' | 'production';

export interface WebConfig {
  readonly mode: WebMode;
  readonly appEnv: Env['APP_ENV'];
  readonly version: string;
  readonly host: string;
  readonly port: number;
  readonly apiOrigin: string;
  readonly trustProxyHops: number;
  readonly publicOrigin: string;
  readonly searchIndexing: boolean;
  readonly log: { readonly level: Env['LOG_LEVEL']; readonly pretty: boolean };
}

/** Raised at start-up when the environment is incomplete or inconsistent. */
export class ConfigError extends Error {
  readonly problems: readonly string[];

  constructor(problems: readonly string[]) {
    super(
      ['Invalid environment configuration:', ...problems.map((problem) => `  - ${problem}`)].join(
        '\n',
      ),
    );
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

/**
 * Validates the environment and returns typed settings.
 * The error lists variable names and what is wrong with them, never their values.
 */
export function loadWebConfig(env: NodeJS.ProcessEnv, mode: WebMode): WebConfig {
  // An empty value (`WEB_PORT=`) means "not set" so that defaults apply.
  const provided = Object.fromEntries(
    Object.entries(env).filter(([, value]) => value !== undefined && value !== ''),
  );
  const result = envSchema.safeParse(provided);
  if (!result.success) {
    throw new ConfigError(
      result.error.issues.map((issue) => {
        const name = issue.path.length > 0 ? issue.path.join('.') : 'environment';
        const [variable] = issue.path;
        // A rule written in this file (code "custom") already says what is wrong.
        const missing =
          issue.code !== 'custom' &&
          issue.path.length === 1 &&
          typeof variable === 'string' &&
          !(variable in provided);
        return `${name}: ${missing ? 'is required' : issue.message}`;
      }),
    );
  }

  const data = result.data;
  return {
    mode,
    appEnv: data.APP_ENV,
    version: data.APP_VERSION,
    host: data.WEB_HOST,
    port: data.WEB_PORT,
    apiOrigin: data.API_ORIGIN,
    trustProxyHops: data.WEB_TRUST_PROXY_HOPS,
    publicOrigin: data.PUBLIC_ORIGIN,
    searchIndexing: data.SEARCH_INDEXING,
    log: { level: data.LOG_LEVEL, pretty: data.LOG_PRETTY },
  };
}
