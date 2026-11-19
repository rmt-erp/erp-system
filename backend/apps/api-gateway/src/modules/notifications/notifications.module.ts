import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NotificationsModule as SharedNotificationsModule } from '@app/notification';
import { User } from '@app/auth';
import { BookingTask } from '../bookings/entities/booking-task.entity';
import { NotificationsController } from './notifications.controller';

@Module({
  // TypeOrmModule.forFeature([User]) is only for the admin "team activity"
  // enrichment in the controller (attaching a recipient name to each row) —
  // living here in api-gateway rather than inside @app/notification avoids
  // a circular lib dependency (libs/auth already depends on
  // @app/notification via UsersService's welcome-email flow).
  // BookingTask is read-only here: the feed hides notifications of tasks that are already resolved.
  imports: [SharedNotificationsModule, TypeOrmModule.forFeature([User, BookingTask])],
  controllers: [NotificationsController],
})
export class NotificationsFeedModule {}