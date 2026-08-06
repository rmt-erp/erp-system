import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MailService } from './services/mail.service';
import { EmailTemplateService } from './services/email-template.service';
import { EmailLogService } from './services/email-log.service';
import { EmailTemplateController } from './controller/email-template.controller';
import { EmailLogController } from './controller/email-log.controller';
import { EmailTemplate } from './entities/email-template.entity';
import { EmailLog } from './entities/email-log.entity';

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
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([EmailTemplate, EmailLog])],
  controllers: [EmailTemplateController, EmailLogController],
  providers: [MailService, EmailTemplateService, EmailLogService],
  exports: [MailService, EmailTemplateService, EmailLogService],
})
export class MailModule {}