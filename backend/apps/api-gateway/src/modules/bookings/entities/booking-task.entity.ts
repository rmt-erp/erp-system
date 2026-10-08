import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn } from 'typeorm';

export enum BookingTaskStatus {
    TODO = 'todo',
    IN_PROGRESS = 'in_progress',
    DONE = 'done',
    CANCELLED = 'cancelled',
}

export enum BookingTaskPriority {
    LOW = 'low',
    MEDIUM = 'medium',
    HIGH = 'high',
    URGENT = 'urgent',
}

/** One assigned teammate, denormalised onto the task row (see BookingTask.assignees). */
export interface BookingTaskAssignee {
    id: string;
    name: string;
    email: string | null;
}

/**
 * One task tracked against a booking — shown on the booking detail page's
 * Communication tab (formerly a plain discussion/comment thread; every task
 * still carries a free-text `description` so nothing about the old
 * "leave a note for the team" use case is lost, it's just one field on a
 * richer record now). A task can be assigned to a specific teammate, given a
 * due date and priority, and moved through todo → in_progress → done (or
 * cancelled) — the office's actual to-do list for getting a booking fulfilled
 * (e.g. "Call hotel to reconfirm rooms", due before departure, assigned to
 * the ops coordinator), not just a comment log.
 *
 * A task is routed to one or more DEPARTMENTS (`departmentIds` /
 * `departmentNames`) and assigned to one or more USERS (`assignees`). `title`
 * is no longer typed by hand — it is auto-filled from the department names so
 * everything that reads it (notifications, emails, older rows) keeps working.
 * Each task doubles as a small chat: see BookingTaskReply.
 *
 * Author identity is denormalized onto the row at write time (same approach
 * already used for BookingSupplierStatus.updatedBy-style fields elsewhere in
 * this module), and the assignee's identity is denormalized the same way so
 * the list never needs a join back to the users table just to render "who
 * created this / who owns this".
 */
@Entity({ name: 'booking_tasks', schema: 'booking_schema' })
export class BookingTask {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ name: 'booking_id', type: 'uuid' })
    bookingId: string;

    @Column({ type: 'varchar' })
    title: string;

    @Column({ type: 'text', nullable: true })
    description: string | null;

    @Column({
        type: 'enum',
        enum: BookingTaskStatus,
        default: BookingTaskStatus.TODO,
    })
    status: BookingTaskStatus;

    @Column({
        type: 'enum',
        enum: BookingTaskPriority,
        default: BookingTaskPriority.MEDIUM,
    })
    priority: BookingTaskPriority;

    @Column({ name: 'due_date', type: 'date', nullable: true })
    dueDate: Date | null;

    /**
     * Set when the task was created with "Assign Task" on a coloured header band of the
     * booking's Itinerary table (stay, transport, flight, guide, permit, activities,
     * suppliers). Null for ordinary Communication-tab tasks. Section tasks are visible
     * to every member of the owning department — see BookingTaskService#canSeeTask.
     */
    @Column({ name: 'section', type: 'varchar', length: 20, nullable: true })
    section: string | null;

    /** Departments this task is routed to (ids from Settings → Departments). */
    @Column({ name: 'department_ids', type: 'jsonb', default: () => "'[]'" })
    departmentIds: string[];

    /** Department names at the time of writing, so the list renders without a join. */
    @Column({ name: 'department_names', type: 'jsonb', default: () => "'[]'" })
    departmentNames: string[];

    /** Everyone this task is assigned to. The legacy assignee_* columns below mirror the first entry. */
    @Column({ type: 'jsonb', default: () => "'[]'" })
    assignees: BookingTaskAssignee[];

    @Column({ name: 'resolved_by_id', type: 'uuid', nullable: true })
    resolvedById: string | null;

    @Column({ name: 'resolved_by_name', type: 'varchar', nullable: true })
    resolvedByName: string | null;

    @Column({ name: 'assignee_id', type: 'uuid', nullable: true })
    assigneeId: string | null;

    @Column({ name: 'assignee_name', type: 'varchar', nullable: true })
    assigneeName: string | null;

    @Column({ name: 'assignee_email', type: 'varchar', nullable: true })
    assigneeEmail: string | null;

    /** Who created the task — kept as `author*` for continuity with the comment thread this replaced. */
    @Column({ name: 'author_id', type: 'uuid', nullable: true })
    authorId: string | null;

    @Column({ name: 'author_name', type: 'varchar', nullable: true })
    authorName: string | null;

    @Column({ name: 'author_email', type: 'varchar', nullable: true })
    authorEmail: string | null;

    @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
    completedAt: Date | null;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;
}