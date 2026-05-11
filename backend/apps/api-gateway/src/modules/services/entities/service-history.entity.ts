import {
  Entity, PrimaryGeneratedColumn, Column,
  ManyToOne, JoinColumn, CreateDateColumn, Index,
} from 'typeorm';
import { Service } from './service.entity';

/**
 * ServiceHistory — one row per update, storing a full JSONB snapshot
 * of the service's pricing/rate data at the moment BEFORE the update
 * was applied. Newest rows (highest createdAt) represent the most
 * recent state before the latest change.
 */
@Entity({ schema: 'auth_schema', name: 'service_history' })
@Index(['serviceId', 'createdAt'])
export class ServiceHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'service_id', type: 'uuid' })
  serviceId: string;

  @ManyToOne(() => Service, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'service_id' })
  service: Service;

  /**
   * Full snapshot of the service data captured BEFORE this update.
   * Contains: name, categoryId, categoryName, partnerGroupId,
   * partnerGroupName, status, transportVendorRates, airlineServices,
   * additionalProducts, guideStaffRates, permitRates, airlineV2,
   * notes, updatedAt (the DB updatedAt at time of capture).
   */
  @Column({ type: 'jsonb' })
  snapshot: Record<string, any>;

  /** Optional: who triggered the update. Populate from JWT/session later. */
  @Column({ name: 'changed_by', type: 'varchar', length: 255, nullable: true })
  changedBy: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}