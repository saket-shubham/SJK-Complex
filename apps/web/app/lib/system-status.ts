import {
  API_BASE_PATH,
  REQUEST_ID_HEADER,
  readinessResponseSchema,
  type ReadinessResponse,
} from '@app/contracts';

type Checks = ReadinessResponse['checks'];

/** What one check of the services found. */
export type SystemStatus =
  | {
      api: 'reachable';
      database: Checks['database'];
      migrations: Checks['migrations'];
      /** ISO 8601 time at which the check finished. */
      checkedAt: string;
    }
  | { api: 'unreachable'; checkedAt: string };

export interface CheckOptions {
  /**
   * Where to send the request. Leave empty in the browser: the request then goes to the page's
   * own origin and the web server forwards it. On the server, pass the API's address.
   */
  baseUrl?: string;
  /** Request reference to pass on, so the API's log lines carry it too. */
  requestId?: string;
  timeoutMs?: number;
}

/**
 * Asks the API whether it is ready (`GET /api/v1/health/ready`).
 *
 * It never throws. An API that cannot be reached, answers too slowly or answers with anything
 * other than a readiness report is reported as unreachable, which is a state the page shows,
 * not an error it has to handle.
 */
export async function checkSystemStatus(options: CheckOptions = {}): Promise<SystemStatus> {
  const { baseUrl = '', requestId, timeoutMs = 4_000 } = options;

  try {
    const response = await fetch(`${baseUrl}${API_BASE_PATH}/health/ready`, {
      headers: {
        Accept: 'application/json',
        ...(requestId !== undefined ? { [REQUEST_ID_HEADER]: requestId } : {}),
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    // "Ready" (200) and "not ready" (503) carry the same body, so the status code is not
    // what decides. The shared schema is: a response that fits it came from the API.
    const report = readinessResponseSchema.safeParse(await response.json());
    if (report.success) {
      return {
        api: 'reachable',
        database: report.data.checks.database,
        migrations: report.data.checks.migrations,
        checkedAt: new Date().toISOString(),
      };
    }
  } catch {
    // Connection refused, timeout or a body that is not JSON: all mean "unreachable" here.
  }
  return { api: 'unreachable', checkedAt: new Date().toISOString() };
}
