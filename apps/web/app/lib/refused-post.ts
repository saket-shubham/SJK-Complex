/**
 * Whether an error is React Router refusing a form that was posted from another site.
 *
 * React Router compares the `Origin` header of every form post with the site's own address
 * before any action runs, and throws an ordinary `Error` when they differ. The visitor gets
 * 400 and the access log records it; nothing in the site failed, so it does not belong in
 * the error log, where anyone on the internet could otherwise write lines at will.
 *
 * The check is narrow on purpose: it goes by the closing words of React Router's own
 * message. If a later version words it differently, the refusal is logged as an error
 * again, which is noisy but hides nothing.
 */
const REFUSAL_ENDING = 'Aborting the action.';

export function isRefusedCrossSitePost(error: unknown, request: Request): boolean {
  return (
    error instanceof Error &&
    error.message.endsWith(REFUSAL_ENDING) &&
    request.method !== 'GET' &&
    request.method !== 'HEAD' &&
    request.headers.has('origin')
  );
}
