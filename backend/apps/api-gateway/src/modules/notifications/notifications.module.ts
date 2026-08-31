import { Module } from '@nestjs/common';
import { NotificationsModule as SharedNotificationsModule } from '@app/notification';
import { NotificationsController } from './notifications.controller';

@Module({
  imports: [SharedNotificationsModule],
  controllers: [NotificationsController],
})
export class NotificationsFeedModule {}
