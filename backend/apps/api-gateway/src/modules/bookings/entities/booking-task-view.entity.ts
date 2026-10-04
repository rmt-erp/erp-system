import { Entity, PrimaryColumn, Column } from 'typeorm';

/**
 * Per-user "last opened" marker for a booking task — drives the blinking
 * "My Tasks" navbar item. A task counts as UNSEEN for a user when someone
 * else created it / replied on it / resolved or reopened it after the user
 * last opened its chat (or the user has never opened it).
 *
 * Written by BookingTaskService#listReplies, i.e. the moment the user opens
 * the task's thread on the booking's Communication tab. One row per
 * (task, user); deleting the task cascades (FK in the migration).
 */
@Entity({ name: 'booking_task_views', schema: 'booking_schema' })
export class BookingTaskView {
    @PrimaryColumn({ name: 'task_id', type: 'uuid' })
    taskId: string;

    @PrimaryColumn({ name: 'user_id', type: 'uuid' })
    userId: string;

    @Column({ name: 'last_seen_at', type: 'timestamptz', default: () => 'now()' })
    lastSeenAt: Date;
}