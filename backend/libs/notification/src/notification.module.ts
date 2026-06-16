import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NotificationService } from './notificiation.service';
import { NodemailerProvider } from './email/nodemailler.provider';
import { EMAIL_PROVIDER } from './notification.constants';

@Module({
  imports: [ConfigModule], // ensures ConfigService is available
  providers: [
    // ── Transport Layer (swappable) ──────────────────────────────────────────
    {
      provide: EMAIL_PROVIDER,
      useClass: NodemailerProvider,
    },

    // ── Core Logic Layer ─────────────────────────────────────────────────────
    NotificationService,
  ],
  exports: [NotificationService],
})
export class NotificationsModule {}