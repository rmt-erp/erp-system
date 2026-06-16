export interface EmailPayload {
  /** Recipient address(es) */
  to: string | string[];
  subject: string;
  /** Plain-text fallback */
  text?: string;
  /** Rich HTML body */
  html?: string;
  /** Optional reply-to */
  replyTo?: string;
}

/** Generic channel contract — swap providers without touching business logic */
export interface IEmailProvider {
  sendEmail(payload: EmailPayload): Promise<void>;
}

/** High-level notification descriptor consumed by NotificationService */
export interface NotificationPayload {
  type: 'email'; // extend: | 'sms' | 'push'
  email?: EmailPayload;
}