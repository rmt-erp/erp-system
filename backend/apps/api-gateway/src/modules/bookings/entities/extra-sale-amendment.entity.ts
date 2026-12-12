import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index } from 'typeorm';

/**
 * Where an extra-sale amendment stands:
 *   pending   → asked for, waiting for the Super Admin
 *   approved  → the Super Admin said yes; the requester may now edit the extra sale (once)
 *   declined  → the Super Admin said no
 *   completed → the edit was saved (the before → after log is stored on the row)
 *   cancelled → withdrawn by the requester before a decision
 */
export type ExtraSaleAmendmentStatus = 'pending' | 'approved' | 'declined' | 'completed' | 'cancelled';

/** One before → after line of the amendment log (same shape the booking Amendment Logs tab already draws). */
export interface ExtraSaleAmendmentChange {
  label: string;
  before: string | null;
  after: string | null;
}

export interface ExtraSaleAmendmentGroup {
  title: string;
  changes: ExtraSaleAmendmentChange[];
}

export interface ExtraSaleAmendmentSection {
  area: 'itinerary' | 'dates' | 'pax' | 'pricing' | 'other';
  title: string;
  groups: ExtraSaleAmendmentGroup[];
}

/** A task that the saved amendment sent to a department. */
export interface ExtraSaleAmendmentTaskSent {
  departmentId: string | null;
  departmentName: string;
  taskId: string;
  summary: string;
}

/**
 * One amendment of an extra sale: the request (with its reason), the Super Admin's decision, and — once the user has
 * edited the extra sale — what changed (before → after) and which departments were told.
 */
@Entity({ name: 'extra_sale_amendments', schema: 'booking_schema' })
export class ExtraSaleAmendment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'extra_sale_id', type: 'uuid' })
  extraSaleId: string;

  @Column({ name: 'ex_number', type: 'varchar', length: 20 })
  exNumber: string;

  /** The QT booking the extra sale is linked to (null for a stand-alone extra sale). */
  @Index()
  @Column({ name: 'booking_id', type: 'uuid', nullable: true })
  bookingId: string | null;

  /** The extra sale's own companion booking. */
  @Index()
  @Column({ name: 'extra_booking_id', type: 'uuid', nullable: true })
  extraBookingId: string | null;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: ExtraSaleAmendmentStatus;

  /** Why the user wants to amend (typed in the request). */
  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @Column({ name: 'requested_by', type: 'uuid', nullable: true })
  requestedBy: string | null;

  @Column({ name: 'requested_by_name', type: 'varchar', length: 255, nullable: true })
  requestedByName: string | null;

  /** The task sent to the Super Admin(s) asking for the approval. */
  @Column({ name: 'approval_task_id', type: 'uuid', nullable: true })
  approvalTaskId: string | null;

  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decidedAt: Date | null;

  @Column({ name: 'decided_by', type: 'uuid', nullable: true })
  decidedBy: string | null;

  @Column({ name: 'decided_by_name', type: 'varchar', length: 255, nullable: true })
  decidedByName: string | null;

  /** The note typed when declining (or approving). */
  @Column({ name: 'decision_note', type: 'text', nullable: true })
  decisionNote: string | null;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt: Date | null;

  @Column({ name: 'completed_by', type: 'uuid', nullable: true })
  completedBy: string | null;

  @Column({ name: 'completed_by_name', type: 'varchar', length: 255, nullable: true })
  completedByName: string | null;

  /** One-line summary of the saved amendment (filled when it is completed). */
  @Column({ type: 'varchar', length: 255, nullable: true })
  headline: string | null;

  /** What the saved amendment changed, before → after (filled when it is completed). */
  @Column({ type: 'jsonb', default: () => `'[]'` })
  sections: ExtraSaleAmendmentSection[];

  /** The department tasks the saved amendment sent (filled when it is completed). */
  @Column({ name: 'tasks_sent', type: 'jsonb', default: () => `'[]'` })
  tasksSent: ExtraSaleAmendmentTaskSent[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}