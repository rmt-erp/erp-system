import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { IEmailProvider, EmailPayload } from '../interfaces/notification.interfaces';

@Injectable()
export class NodemailerProvider implements IEmailProvider, OnModuleInit {
  private readonly logger = new Logger(NodemailerProvider.name);
  private transporter: Transporter;

  constructor(private readonly config: ConfigService) {}

  /** Build the transporter once at startup so TCP connections are reused */
  onModuleInit() {
    const host   = this.config.get<string>('SMTP_HOST', 'smtp.gmail.com');
    const port   = Number(this.config.get<number>('SMTP_PORT', 587));
    const secure = this.config.get<string>('SMTP_SECURE', 'false') === 'true';

    this.logger.log(`SMTP config → host: ${host}, port: ${port}, secure: ${secure}`);

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      requireTLS: !secure,   // enforce STARTTLS upgrade on port 587
      auth: {
        user: this.config.get<string>('SMTP_USER'),
        pass: this.config.get<string>('SMTP_PASS'),
      },
      tls: {
        rejectUnauthorized: false,   // remove this in production once certs are confirmed
      },
    });

    this.logger.log('SMTP transporter initialised');
  }

  async sendEmail(payload: EmailPayload): Promise<void> {
    const fromName  = this.config.get<string>('SMTP_FROM_NAME',    'Travel ERP');
    const fromEmail = this.config.get<string>('SMTP_FROM_EMAIL',   this.config.get<string>('SMTP_USER', ''));
    console.log(payload);
    try {
      const info = await this.transporter.sendMail({
        from:     `"${fromName}" <${fromEmail}>`,
        to:       Array.isArray(payload.to) ? payload.to.join(', ') : payload.to,
        subject:  payload.subject,
        text:     payload.text,
        html:     payload.html,
        replyTo:  payload.replyTo,
      });

      this.logger.log(`Email sent → ${payload.to} | messageId: ${info.messageId}`);
    } catch (err) {
      // Log and rethrow so callers / schedulers can handle failures gracefully
      this.logger.error(`Failed to send email to ${payload.to}`, (err as Error).stack);
      throw err;
    }
  }
}