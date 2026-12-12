import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MailService } from './services/mail.service';
import { EmailTemplateService } from './services/email-template.service';
import { EmailLogService } from './services/email-log.service';
import { UserGmailCredentialService } from './services/user-gmail-credential.service';
import { UserEmailSignatureService } from './services/user-email-signature.service';
import { EmailTemplateController } from './controller/email-template.controller';
import { EmailLogController } from './controller/email-log.controller';
import { GmailSettingsController } from './controller/gmail-settings.controller';
import { EmailSignatureController } from './controller/email-signature.controller';
import { EmailTemplate } from './entities/email-template.entity';
import { EmailLog } from './entities/email-log.entity';
import { EmailLogAttachment } from './entities/email-log-attachment.entity';
import { UserGmailCredential } from './entities/user-gmail-credential.entity';
import { UserEmailSignature } from './entities/user-email-signature.entity';
import { MailThread } from './entities/mail-thread.entity';

/**
 * Global so MailService/EmailLogService can be injected anywhere
 * (BookingsModule, ItineraryModule, future notification features, etc.)
 * without re-importing this module everywhere.
 *
 * Requires `nodemailer` (npm i nodemailer @types/nodemailer) and these env
 * vars set in the backend's .env:
 *   SMTP_HOST, SMTP_PORT, SMTP_SECURE (true/false), SMTP_USER, SMTP_PASS,
 *   MAIL_FROM_NAME, MAIL_FROM_EMAIL
 *
 * Also owns email_templates (the "Template" dropdown in any Send Email
 * modal) and email_logs (the "Sent Emails" review page under
 * Settings -> Communications) -- both are generic across the app, not
 * itinerary-specific, even though the itinerary Plan page is the first
 * caller.
 *
 * Also owns user_gmail_credentials (the "Send email as me" card on the
 * Profile page — GmailSettingsController) -- each user's own Gmail address +
 * App Password, used by MailService.send()'s `senderOverride` so mail goes
 * out FROM that user's own Gmail account instead of the shared SMTP_* env
 * vars. UserGmailCredentialService is exported so ItineraryService /
 * BookingsService can look a sender's credentials up before calling
 * mailService.send().
 *
 * Also owns user_email_signatures (the "Email Signature" card on the Profile
 * page — EmailSignatureController) -- each user's own signature image.
 * UserEmailSignatureService is exported so the email flows can look a
 * sender's signature up.
 *
 * Also owns mail_threads (see MailThread) — MailService uses it to keep every e-mail to the same
 * address in ONE conversation.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([EmailTemplate, EmailLog, EmailLogAttachment, UserGmailCredential, UserEmailSignature, MailThread])],
  controllers: [EmailTemplateController, EmailLogController, GmailSettingsController, EmailSignatureController],
  providers: [MailService, EmailTemplateService, EmailLogService, UserGmailCredentialService, UserEmailSignatureService],
  exports: [MailService, EmailTemplateService, EmailLogService, UserGmailCredentialService, UserEmailSignatureService],
})
export class MailModule {}