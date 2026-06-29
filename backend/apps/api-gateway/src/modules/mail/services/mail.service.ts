import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

export interface MailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export interface SendMailOptions {
  to: string[];
  cc?: string[];
  subject: string;
  html: string;
  attachments?: MailAttachment[];
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: nodemailer.Transporter;

  constructor() {
    this.transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
    });
  }

  async send(options: SendMailOptions): Promise<{ messageId: string }> {
    const fromName = process.env.MAIL_FROM_NAME ?? 'Travel Desk';
    const fromEmail = process.env.MAIL_FROM_EMAIL ?? process.env.SMTP_USER;

    try {
      const info = await this.transporter.sendMail({
        from: `"${fromName}" <${fromEmail}>`,
        to: options.to.join(','),
        cc: options.cc?.join(','),
        subject: options.subject,
        html: options.html,
        attachments: options.attachments?.map((a) => ({
          filename: a.filename,
          content: a.content,
          contentType: a.contentType ?? 'application/pdf',
        })),
      });
      this.logger.log(`Mail sent: ${info.messageId} -> ${options.to.join(', ')}`);
      return { messageId: info.messageId };
    } catch (err) {
      this.logger.error(`Failed to send mail to ${options.to.join(', ')}`);
      throw err;
    }
  }
}