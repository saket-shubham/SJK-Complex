import { z } from 'zod';

// Accounts, sign-in and sessions.
//
// Messages in these schemas are written for the person filling in the form: the web app
// shows them next to the field, and the API returns the same words in a 422 answer.

// --- Names on the wire -------------------------------------------------------------------

/** The header that carries the form token on every request that changes something. */
export const CSRF_HEADER = 'X-CSRF-Token';

/**
 * Cookie names. The API sets them; the page server passes them on and looks at nothing but
 * whether the session cookie is there. Over https the `__Host-` form is used, which browsers
 * tie to the exact host; over http (a developer's machine) browsers refuse that form.
 */
export const SESSION_COOKIE_NAMES = { http: 'session', https: '__Host-session' } as const;
export const CSRF_COOKIE_NAMES = { http: 'csrf', https: '__Host-csrf' } as const;

// --- Roles -------------------------------------------------------------------------------

/**
 * Roles a member of staff can hold. Being a customer is not a role: every account can buy.
 * `admin` includes what every other role can do.
 */
export const STAFF_ROLES = [
  'staff_catalogue',
  'staff_inventory',
  'staff_orders',
  'staff_sales',
  'staff_support',
  'admin',
] as const;
export const staffRoleSchema = z.enum(STAFF_ROLES);
export type StaffRole = z.infer<typeof staffRoleSchema>;

/**
 * Known to the database but never given to anyone: the store has one merchant
 * (docs/adr/0010-marketplace-boundaries.md). No endpoint accepts it.
 */
export const RESERVED_ROLES = ['seller'] as const;

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  staff_catalogue: 'Catalogue staff',
  staff_inventory: 'Inventory staff',
  staff_orders: 'Order staff',
  staff_sales: 'Sales staff',
  staff_support: 'Support staff',
  admin: 'Administrator',
};

// --- Fields ------------------------------------------------------------------------------

export const EMAIL_MAX_LENGTH = 254;
export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

/** An email address, trimmed and in lower case: two spellings of one address are one account. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(
    z
      .email('Enter an email address, such as name@example.com')
      .max(EMAIL_MAX_LENGTH, 'This email address is too long'),
  );

/**
 * A new password. Length is the rule; there is no "one digit, one symbol" requirement, which
 * makes passwords harder to remember without making them harder to guess.
 */
export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, `Use at most ${PASSWORD_MAX_LENGTH} characters`);

/** A password being checked, not chosen: any non-empty text, so old passwords keep working. */
export const currentPasswordSchema = z
  .string()
  .min(1, 'Enter your password')
  .max(PASSWORD_MAX_LENGTH, 'This password is too long');

export const fullNameSchema = z
  .string()
  .trim()
  .min(2, 'Enter your name')
  .max(100, 'Use at most 100 characters');

/**
 * An Indian mobile number: ten digits starting 6 to 9, with or without +91 or a leading 0.
 * Stored and returned as +91 followed by the ten digits.
 */
export const phoneSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s-]/g, ''))
  .pipe(
    z
      .string()
      .regex(/^(?:\+91|91|0)?[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number')
      .transform((value) => `+91${value.slice(-10)}`),
  );

/** The secret part of a link sent by email. */
export const mailTokenSchema = z
  .string()
  .min(20, 'This link is not complete')
  .max(200, 'This link is not valid')
  .regex(/^[A-Za-z0-9_-]+$/, 'This link is not valid');

/** The six digits shown by an authenticator app. Spaces are ignored. */
export const mfaCodeSchema = z
  .string()
  .transform((value) => value.replace(/\s/g, ''))
  .pipe(z.string().regex(/^\d{6}$/, 'Enter the 6-digit code from your authenticator app'));

// --- Requests ----------------------------------------------------------------------------

/** `POST /auth/register` */
export const registerRequestSchema = z.object({
  fullName: fullNameSchema,
  email: emailSchema,
  password: newPasswordSchema,
});
export type RegisterRequest = z.infer<typeof registerRequestSchema>;

/** `POST /auth/verify-email` */
export const verifyEmailRequestSchema = z.object({ token: mailTokenSchema });
export type VerifyEmailRequest = z.infer<typeof verifyEmailRequestSchema>;

/** `POST /auth/resend-verification` and `POST /auth/password/forgot` */
export const emailOnlyRequestSchema = z.object({ email: emailSchema });
export type EmailOnlyRequest = z.infer<typeof emailOnlyRequestSchema>;

/** `POST /auth/session` */
export const signInRequestSchema = z.object({
  email: emailSchema,
  password: currentPasswordSchema,
});
export type SignInRequest = z.infer<typeof signInRequestSchema>;

/** `POST /auth/session/mfa`, `POST /me/mfa/confirm` */
export const mfaCodeRequestSchema = z.object({ code: mfaCodeSchema });
export type MfaCodeRequest = z.infer<typeof mfaCodeRequestSchema>;

/** `POST /auth/password/reset` */
export const resetPasswordRequestSchema = z.object({
  token: mailTokenSchema,
  password: newPasswordSchema,
});
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;

/** `PATCH /me` */
export const updateProfileRequestSchema = z.object({
  fullName: fullNameSchema,
  /** `null` removes the number. */
  phone: phoneSchema.nullable(),
});
export type UpdateProfileRequest = z.infer<typeof updateProfileRequestSchema>;

/** `POST /me/password` */
export const changePasswordRequestSchema = z.object({
  currentPassword: currentPasswordSchema,
  newPassword: newPasswordSchema,
});
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

/** `POST /me/mfa/disable` */
export const passwordConfirmationRequestSchema = z.object({ password: currentPasswordSchema });
export type PasswordConfirmationRequest = z.infer<typeof passwordConfirmationRequestSchema>;

// --- Responses ---------------------------------------------------------------------------

/** The signed-in person, as they see themselves. */
export const accountSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  fullName: z.string(),
  phone: z.string().nullable(),
  /** Staff roles held. Empty for a customer. */
  roles: z.array(staffRoleSchema),
  isStaff: z.boolean(),
  /** Two-step sign-in is switched on for this account. */
  mfaEnabled: z.boolean(),
  /**
   * True for a member of staff who must switch two-step sign-in on before the back office
   * opens to them.
   */
  mfaEnrolmentRequired: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type Account = z.infer<typeof accountSchema>;

/**
 * `GET /auth/session`, and the answer to signing in.
 *
 *   authenticated false                   nobody is signed in
 *   authenticated true, mfaPending true   the password was right; the code is still owed.
 *                                         `user` is null until it is given.
 *   authenticated true, mfaPending false  signed in
 *
 * `csrfToken` goes into the `X-CSRF-Token` header of every request that changes something.
 */
export const sessionResponseSchema = z.object({
  authenticated: z.boolean(),
  mfaPending: z.boolean(),
  user: accountSchema.nullable(),
  csrfToken: z.string().min(1),
});
export type SessionResponse = z.infer<typeof sessionResponseSchema>;

/** `GET /auth/csrf` */
export const csrfResponseSchema = z.object({ csrfToken: z.string().min(1) });
export type CsrfResponse = z.infer<typeof csrfResponseSchema>;

/**
 * The answer to a request that sends an email. It is the same whether or not an account
 * exists for the address, so the form cannot be used to find out who has an account.
 */
export const acceptedResponseSchema = z.object({ status: z.literal('accepted') });
export type AcceptedResponse = z.infer<typeof acceptedResponseSchema>;

export const doneResponseSchema = z.object({ status: z.literal('done') });
export type DoneResponse = z.infer<typeof doneResponseSchema>;

/**
 * `POST /me/mfa/setup`: what to enter into an authenticator app. Shown once, while two-step
 * sign-in is being switched on.
 */
export const mfaSetupResponseSchema = z.object({
  /** The key in base32, for typing into the app. */
  secret: z.string().min(16),
  /** The same key as an `otpauth://` address, which most apps can open. */
  otpauthUri: z.string().startsWith('otpauth://'),
});
export type MfaSetupResponse = z.infer<typeof mfaSetupResponseSchema>;

// --- Staff administration ------------------------------------------------------------------

export const staffMemberSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  fullName: z.string(),
  roles: z.array(staffRoleSchema),
  mfaEnabled: z.boolean(),
  suspended: z.boolean(),
});
export type StaffMember = z.infer<typeof staffMemberSchema>;

/** Query of `GET /admin/users`. */
export const staffListQuerySchema = z.object({
  /** Part of a name or of an email address, in any case. */
  q: z.string().trim().min(1).max(120).optional(),
  /** Only the members of staff who hold this role. */
  role: staffRoleSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type StaffListQuery = z.infer<typeof staffListQuerySchema>;

/** `GET /admin/users`: everyone who holds a staff role, in order of name, a page at a time. */
export const staffListResponseSchema = z.object({
  items: z.array(staffMemberSchema),
  page: z.int().min(1),
  pageSize: z.int().min(1).max(100),
  total: z.int().nonnegative(),
});
export type StaffListResponse = z.infer<typeof staffListResponseSchema>;

/** Query of `GET /admin/users/lookup`: find one account by its exact email address. */
export const userLookupQuerySchema = z.object({ email: emailSchema });
export type UserLookupQuery = z.infer<typeof userLookupQuerySchema>;

/** Why a privileged change was made. Kept in the audit log. */
export const reasonSchema = z
  .string()
  .trim()
  .min(5, 'Give a reason of at least 5 characters')
  .max(500, 'Use at most 500 characters');

/** `PUT /admin/users/:id/roles`: the complete set of roles the account should hold. */
export const setRolesRequestSchema = z.object({
  roles: z
    .array(staffRoleSchema)
    .max(STAFF_ROLES.length)
    .refine((roles) => new Set(roles).size === roles.length, 'A role is listed twice'),
  reason: reasonSchema,
});
export type SetRolesRequest = z.infer<typeof setRolesRequestSchema>;

/** `POST /admin/users/:id/mfa/reset` */
export const reasonRequestSchema = z.object({ reason: reasonSchema });
export type ReasonRequest = z.infer<typeof reasonRequestSchema>;

export const idParamSchema = z.uuid('This is not a valid reference');
