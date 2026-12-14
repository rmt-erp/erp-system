import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Unique } from 'typeorm';

/**
 * A recurring, department-wide reminder that is not tied to a booking — shown on "My Tasks" and the
 * dashboard's Task Updates for the members of the department it belongs to.
 *
 * Today's only kind is `transport_allocation`: the Transport department's monthly "Transport
 * allocation reminder", created on the 10th of every month (see TransportAllocationReminderService).
 * One row per (kind, period); `period` is the month as 'YYYY-MM'. Any member of the department can
 * mark it resolved, which resolves it for the whole department.
 */
@Entity({ name: 'department_reminders', schema: 'booking_schema' })
@Unique('UQ_department_reminders_kind_period', ['kind', 'period'])
export class DepartmentReminder {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ type: 'varchar', length: 60 })
    kind: string;

    /** The month this reminder is for, 'YYYY-MM' (Kathmandu time). */
    @Column({ type: 'varchar', length: 7 })
    period: string;

    @Column({ type: 'varchar' })
    title: string;

    @Column({ type: 'text', nullable: true })
    message: string | null;

    @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true })
    resolvedAt: Date | null;

    @Column({ name: 'resolved_by_id', type: 'uuid', nullable: true })
    resolvedById: string | null;

    @Column({ name: 'resolved_by_name', type: 'varchar', nullable: true })
    resolvedByName: string | null;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;
}