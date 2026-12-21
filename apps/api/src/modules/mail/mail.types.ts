/** One plain-text email. */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

/**
 * Whatever carries an email away. The application has one, chosen by configuration: SMTP.
 * Tests replace it with one that keeps the messages in memory.
 */
export interface MailTransport {
  send(message: MailMessage & { from: string }, signal?: AbortSignal): Promise<void>;
}

export const MAIL_TRANSPORT = Symbol('MAIL_TRANSPORT');
