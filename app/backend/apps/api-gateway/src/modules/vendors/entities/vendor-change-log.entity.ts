import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  Index,
} from 'typeorm';
import { Vendor } from './vendor.entity';
import { User } from '@app/auth';

// ── Enum ──────────────────────────────────────────────────────────────────────

export enum VendorChangeType {
  CREATE = 'CREATE',
  UPDATE = 'UPDATE',
  DELETE = 'DELETE',
}

// ── Changed-field shape ───────────────────────────────────────────────────────

export interface FieldChange {
  field: string;
  oldValue: any;
  newValue: any;
}

// ── Entity ────────────────────────────────────────────────────────────────────

@Entity({ schema: 'auth_schema', name: 'vendor_change_logs' })
@Index(['vendorId', 'createdAt'])
export class VendorChangeLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  // ── Vendor FK (CASCADE on vendor delete) ─────────────────────────────────
  @Index()
  @Column({ name: 'vendor_id', type: 'uuid' })
  vendorId: string;

  @ManyToOne(() => Vendor, { onDelete: 'CASCADE', eager: false })
  @JoinColumn({ name: 'vendor_id' })
  vendor: Vendor;

  // ── Actor ─────────────────────────────────────────────────────────────────
  @Column({ name: 'changed_by', type: 'uuid', nullable: true })
  changedBy: string | null;

  @ManyToOne(() => User, { eager: false, nullable: true })
  @JoinColumn({ name: 'changed_by' })
  changedByUser: User | null;

  // ── Operation type ────────────────────────────────────────────────────────
  @Column({
    name: 'change_type',
    type: 'enum',
    enum: VendorChangeType,
  })
  changeType: VendorChangeType;

  // ── JSONB diff (UPDATE only; [] for CREATE / DELETE) ──────────────────────
  @Column({ type: 'jsonb', default: '[]' })
  changes: FieldChange[];

  // ── Full snapshots ────────────────────────────────────────────────────────
  /** Snapshot before change. null for CREATE. */
  @Column({ name: 'previous_data', type: 'jsonb', nullable: true })
  previousData: Record<string, any> | null;

  /** Snapshot after change. null for DELETE. */
  @Column({ name: 'new_data', type: 'jsonb', nullable: true })
  newData: Record<string, any> | null;

  // ── Timestamp ─────────────────────────────────────────────────────────────
  @Index()
  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}