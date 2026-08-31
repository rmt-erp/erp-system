import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NotificationService } from './notificiation.service';
import { NodemailerProvider } from './email/nodemailler.provider';
import { EMAIL_PROVIDER } from './notification.constants';
import { InAppNotification } from './entities/in-app-notification.entity';

@Module({
  // TypeOrmModule.forFeature gives NotificationService the in-app feed
  // repo (see notifyUser/listForUser/etc below) alongside the existing
  // email transport — one service, two channels, per the "don't build a
  // second notification pipeline" rule.
  imports: [ConfigModule, TypeOrmModule.forFeature([InAppNotification])],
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