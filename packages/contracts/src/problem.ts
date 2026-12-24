import { z } from 'zod';

/** Media type of every error response (RFC 9457). */
export const PROBLEM_CONTENT_TYPE = 'application/problem+json';

/**
 * Error codes the API can return, with their HTTP status and default wording.
 * `code` is the stable machine-readable discriminator; clients must not parse `title` or `detail`.
 *
 * Order matters in one way: the first code listed for a status is the general one for that
 * status, used when the framework raises the status without a code of its own. More specific
 * codes that share a status come after it.
 */
export const PROBLEM_DEFINITIONS = {
  MALFORMED_REQUEST: {
    status: 400,
    title: 'Malformed request',
    detail: 'The request could not be read. Check its syntax and try again.',
  },
  UNAUTHENTICATED: {
    status: 401,
    title: 'Sign-in required',
    detail: 'Sign in to continue.',
  },
  FORBIDDEN: {
    status: 403,
    title: 'Not permitted',
    detail: 'You do not have permission to do this.',
  },
  NOT_FOUND: {
    status: 404,
    title: 'Not found',
    detail: 'The requested resource was not found.',
  },
  METHOD_NOT_ALLOWED: {
    status: 405,
    title: 'Method not allowed',
    detail: 'This HTTP method is not supported here.',
  },
  CONFLICT: {
    status: 409,
    title: 'Conflict',
    detail: 'The request conflicts with the current state. Reload and try again.',
  },
  PAYLOAD_TOO_LARGE: {
    status: 413,
    title: 'Request too large',
    detail: 'The request body is larger than this endpoint accepts.',
  },
  UNSUPPORTED_MEDIA_TYPE: {
    status: 415,
    title: 'Unsupported media type',
    detail: 'The request content type is not supported here.',
  },
  VALIDATION_FAILED: {
    status: 422,
    title: 'Validation failed',
    detail: 'One or more fields are invalid.',
  },
  RATE_LIMITED: {
    status: 429,
    title: 'Too many requests',
    detail: 'Too many requests. Wait a moment and try again.',
  },
  INTERNAL_ERROR: {
    status: 500,
    title: 'Server error',
    detail:
      'Something went wrong on our side. Try again, and quote the request reference if it continues.',
  },
  UPSTREAM_UNAVAILABLE: {
    status: 502,
    title: 'Service unreachable',
    detail: 'The service could not be reached. Try again shortly.',
  },
  SERVICE_UNAVAILABLE: {
    status: 503,
    title: 'Service unavailable',
    detail: 'The service is temporarily unavailable. Try again shortly.',
  },

  // --- Accounts and sessions (Phase 3) ---------------------------------------------------
  /** Wrong email address, wrong password or a locked account: deliberately one answer. */
  INVALID_CREDENTIALS: {
    status: 401,
    title: 'Sign-in failed',
    detail: 'The email address or password is not right.',
  },
  /** The session existed and has ended: it timed out, was signed out or was replaced. */
  SESSION_EXPIRED: {
    status: 401,
    title: 'Session ended',
    detail: 'Your session has ended. Sign in again.',
  },
  /** The password was accepted; the code from the authenticator app is still owed. */
  MFA_REQUIRED: {
    status: 401,
    title: 'Code required',
    detail: 'Enter the code from your authenticator app to finish signing in.',
  },
  EMAIL_NOT_VERIFIED: {
    status: 403,
    title: 'Email address not confirmed',
    detail: 'Confirm your email address with the link we sent before signing in.',
  },
  ACCOUNT_SUSPENDED: {
    status: 403,
    title: 'Account suspended',
    detail: 'This account has been suspended. Contact us if you think this is a mistake.',
  },
  MFA_CODE_INVALID: {
    status: 403,
    title: 'Code not accepted',
    detail: 'That code is not right or has already been used. Wait for a new one and try again.',
  },
  /** A member of staff must switch two-step sign-in on before using the back office. */
  MFA_ENROLMENT_REQUIRED: {
    status: 403,
    title: 'Two-step sign-in needed',
    detail: 'Switch on two-step sign-in in your profile to use the back office.',
  },
  /** The request did not prove that it came from one of this site's own pages. */
  CSRF_FAILED: {
    status: 403,
    title: 'Form expired',
    detail: 'This form is out of date. Reload the page and try again.',
  },
  /** An emailed link that is wrong, expired or already used: deliberately one answer. */
  LINK_EXPIRED: {
    status: 410,
    title: 'Link no longer valid',
    detail: 'This link has expired or has already been used. Ask for a new one.',
  },

  // --- Stock (Phase 6) -------------------------------------------------------------------
  /** Fewer packs can be sold than were asked for. Nothing was held back. */
  INSUFFICIENT_STOCK: {
    status: 409,
    title: 'Not enough in stock',
    detail: 'There are fewer of these in stock than you asked for.',
  },

  // --- Checkout and orders (Phase 7) ---------------------------------------------------
  /**
   * The order is not what the buyer was shown: a price, the stock, the address or a charge
   * changed in between. Nothing was placed. The page shows the order as it now is and asks
   * again.
   */
  CHECKOUT_CHANGED: {
    status: 409,
    title: 'The order has changed',
    detail:
      'Something about this order changed after you last saw it. Nothing was placed. Check the order as it is now and confirm it again.',
  },
  /** Something still stands between the buyer and the order; `errors` lists what. */
  CHECKOUT_NOT_READY: {
    status: 409,
    title: 'The order cannot be placed yet',
    detail: 'This order cannot be placed as it stands. See what needs to be put right.',
  },
  /** The buyer already has an order from this cart that is waiting for payment. */
  ORDER_OPEN: {
    status: 409,
    title: 'An order is already waiting',
    detail:
      'You already have an order waiting for payment. Finish or cancel it before placing another.',
  },

  // --- Payments and refunds (Phase 8) --------------------------------------------------
  /** A message that claims to come from a payment provider and is not signed as one. */
  WEBHOOK_SIGNATURE_INVALID: {
    status: 401,
    title: 'Message not accepted',
    detail: 'This message is not signed by the payment provider, or its signature is too old.',
  },
  /** A refund would give back more than the payment took. Nothing was refunded. */
  REFUND_EXCEEDS_PAYMENT: {
    status: 409,
    title: 'Nothing left to refund',
    detail: 'This payment has nothing left that could be refunded.',
  },
  /** No payment provider is set up, so nothing can be paid for. */
  PAYMENT_UNAVAILABLE: {
    status: 503,
    title: 'Paying is not available',
    detail: 'The store cannot take payments at present. Your order is kept; try again later.',
  },

  // --- Quotations (Phase 9) --------------------------------------------------------------
  /**
   * The revision named is not the one in force, or its hash is not that of the revision in
   * force: the store sent a newer one, or the buyer was shown something else. Nothing was
   * accepted or declined.
   */
  QUOTE_REVISION_STALE: {
    status: 409,
    title: 'The quotation has changed',
    detail:
      'This is not the latest revision of the quotation. Nothing was done. Look at the quotation as it is now.',
  },
  /** The date until which the quotation could be accepted has passed. */
  QUOTE_EXPIRED: {
    status: 409,
    title: 'The quotation has expired',
    detail:
      'The date until which this quotation could be accepted has passed. Ask for a new quotation.',
  },
  /** The quotation is not in a state that allows the step: already accepted, declined, withdrawn or closed. */
  QUOTE_NOT_OPEN: {
    status: 409,
    title: 'The quotation is not open for this',
    detail:
      'This cannot be done with the quotation as it stands. It may already have been accepted, declined, withdrawn or closed.',
  },
  /** The stored figures of the revision do not add up to what was published. Staff must send a new one. */
  QUOTE_INVALID: {
    status: 409,
    title: 'The quotation cannot be accepted',
    detail:
      'The figures of this quotation do not add up, so it cannot be accepted. Nothing was accepted. The store has to send a new revision.',
  },
  /**
   * Accepting would no longer lead to what the buyer was shown: an order where the buyer
   * was told staff would arrange it, or the other way round. Nothing was accepted.
   */
  QUOTE_CHANGED: {
    status: 409,
    title: 'What accepting leads to has changed',
    detail:
      'Accepting this quotation would no longer lead to what you were shown. Nothing was accepted. Read the quotation again and confirm.',
  },
  /** A size on the quotation can no longer be ordered; `errors` names the line. */
  QUOTE_LINE_UNAVAILABLE: {
    status: 409,
    title: 'An item is no longer available',
    detail:
      'An item of this quotation can no longer be ordered. Nothing was accepted. Ask for a change to the quotation.',
  },
  /**
   * The quotation was made for a business, and the buyer is no longer an active member of
   * it, or the business is no longer verified.
   */
  QUOTE_COMPANY_ACCESS: {
    status: 403,
    title: 'Not permitted for this business',
    detail:
      'This quotation was made for a business that you can no longer act for, or that is no longer verified. Nothing was accepted.',
  },
} as const satisfies Record<string, { status: number; title: string; detail: string }>;

export type ErrorCode = keyof typeof PROBLEM_DEFINITIONS;

const GENERAL_CODE_BY_STATUS: ReadonlyMap<number, ErrorCode> = (
  Object.keys(PROBLEM_DEFINITIONS) as ErrorCode[]
).reduce((codes, code) => {
  const { status } = PROBLEM_DEFINITIONS[code];
  return codes.has(status) ? codes : codes.set(status, code);
}, new Map<number, ErrorCode>());

/**
 * The general code of an HTTP status: the first one listed for it above. A bare 401 is
 * "sign-in required", not one of the specific sign-in failures that share the status.
 * Undefined for a status that has no code.
 */
export function generalCodeForStatus(status: number): ErrorCode | undefined {
  return GENERAL_CODE_BY_STATUS.get(status);
}

export const fieldErrorSchema = z.object({
  /** Dot-separated path of the offending field; empty for errors about the whole payload. */
  path: z.string(),
  /** Machine-readable reason, for example `TOO_SMALL`. */
  code: z.string().min(1),
  /** Human-readable explanation that is safe to show next to the field. */
  message: z.string().min(1),
});

export type FieldError = z.infer<typeof fieldErrorSchema>;

/**
 * Error body returned by every endpoint.
 * `code` is typed as a string so that an older client still parses errors added by a newer API.
 */
export const problemDetailsSchema = z.object({
  type: z.string().min(1),
  title: z.string().min(1),
  status: z.number().int().min(400).max(599),
  code: z.string().min(1),
  detail: z.string().optional(),
  /** Reference to quote to support; the same value is in the `X-Request-Id` response header. */
  requestId: z.string().min(1),
  errors: z.array(fieldErrorSchema).optional(),
});

export type ProblemDetails = z.infer<typeof problemDetailsSchema>;

/** Returns true when `code` is one this version of the contracts knows about. */
export function isKnownErrorCode(code: string): code is ErrorCode {
  return Object.hasOwn(PROBLEM_DEFINITIONS, code);
}
