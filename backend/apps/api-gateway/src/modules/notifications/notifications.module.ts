import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NotificationsModule as SharedNotificationsModule } from '@app/notification';
import { User } from '@app/auth';
import { NotificationsController } from './notifications.controller';

@Module({
  // TypeOrmModule.forFeature([User]) is only for the admin "team activity"
  // enrichment in the controller (attaching a recipient name to each row) —
  // living here in api-gateway rather than inside @app/notification avoids
  // a circular lib dependency (libs/auth already depends on
  // @app/notification via UsersService's welcome-email flow).
  imports: [SharedNotificationsModule, TypeOrmModule.forFeature([User])],
  controllers: [NotificationsController],
})
export class NotificationsFeedModule {}