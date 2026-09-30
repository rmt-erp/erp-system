import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from 'typeorm';

export type BookingTaskReplyKind = 'message' | 'system';

/**
 * One line in a task's chat thread. `message` rows are what people type;
 * `system` rows are small event lines ("X marked this task as resolved",
 * "X reopened this task") written by BookingTaskService so the thread reads
 * as a complete history. Deleting the parent task cascades (FK in the
 * migration) to its replies.
 */
@Entity({ name: 'booking_task_replies', schema: 'booking_schema' })
export class BookingTaskReply {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Index()
    @Column({ name: 'task_id', type: 'uuid' })
    taskId: string;

    @Index()
    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

    @Column({ type: 'varchar', default: 'message' })
    kind: BookingTaskReplyKind;

    @Column({ type: 'text' })
    message: string;

    @Column({ name: 'author_id', type: 'uuid', nullable: true })
    authorId: string | null;

    @Column({ name: 'author_name', type: 'varchar', nullable: true })
    authorName: string | null;

    @Column({ name: 'author_email', type: 'varchar', nullable: true })
    authorEmail: string | null;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}