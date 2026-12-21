/** Outbox events this module writes and delivers. Each one leads to an email. */
export const IDENTITY_EVENTS = {
  /** Payload `{ tokenId }`: send the link that confirms an email address. */
  verificationRequested: 'identity.verification_requested',
  /** Payload `{ tokenId }`: send the link that lets a new password be chosen. */
  passwordResetRequested: 'identity.password_reset_requested',
  /** Payload `{ userId }`: tell an account holder that someone tried to register their address. */
  registrationRepeated: 'identity.registration_repeated',
} as const;
