import { Global, Module } from '@nestjs/common';
import { MailService } from './services/mail.service';

/**
 * Global so MailService can be injected anywhere (BookingsModule, future
 * notification features, etc.) without re-importing this module everywhere.
 *
 * Requires `nodemailer` (npm i nodemailer @types/nodemailer) and these env
 * vars set in the backend's .env:
 *   SMTP_HOST, SMTP_PORT, SMTP_SECURE (true/false), SMTP_USER, SMTP_PASS,
 *   MAIL_FROM_NAME, MAIL_FROM_EMAIL
 */
@Global()
@Module({
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}