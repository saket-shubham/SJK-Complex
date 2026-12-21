import type { ProblemDetails } from '@app/contracts';

/**
 * What asking the API for something came to. Loaders return this instead of throwing, so a
 * page can show what it has and say plainly what is missing.
 *
 *   ok           the API answered and the answer has the agreed shape
 *   not_found    the API answered that there is no such thing (404)
 *   unavailable  anything else: no connection, too slow, an error, or an unexpected answer.
 *                `reference` is the request reference a visitor can quote.
 */
export type ApiResult<T> =
  | { status: 'ok'; data: T }
  | { status: 'not_found' }
  | { status: 'unavailable'; reference: string };

/** The data of a successful result, or `fallback` for any other. */
export function dataOr<T>(result: ApiResult<T> | undefined, fallback: T): T {
  return result?.status === 'ok' ? result.data : fallback;
}

/**
 * What sending a change to the API came to.
 *
 *   ok           the change was made
 *   refused      the API said no and said why. `problem.code` tells the cases apart;
 *                `problem.detail` and `problem.errors` are worded for the visitor.
 *   unavailable  no connection, too slow, a server error or an unexpected answer. The change
 *                may or may not have been made.
 */
export type ApiSendResult<T> =
  | { status: 'ok'; data: T }
  | { status: 'refused'; problem: ProblemDetails }
  | { status: 'unavailable'; reference: string };
