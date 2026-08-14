import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  Index,
} from 'typeorm';

/**
 * Settings → Departments (Access Control).
 *
 * Sits in `auth_schema` alongside the `users` table since it exists purely
 * to be referenced by `users.department_id` (see the User-side patch notes
 * in DEPARTMENT_USER_INTEGRATION.md — the User entity itself lives in the
 * separate `@app/auth` library, outside this module's reach).
 *
 * Four departments are pre-seeded on first read (Transport, Ticketing,
 * Hotel, Permit) — see DepartmentsService#seedDefaultsIfEmpty(). Anything
 * beyond those is created ad-hoc by an admin from the Departments page.
 */
@Entity({ schema: 'auth_schema', name: 'departments' })
export class Department {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index({ unique: true })
  @Column({ length: 100 })
  name: string;

  /**
   * Short machine-friendly code, e.g. "TRANSPORT". Auto-derived from `name`
   * on create if not supplied. Uppercased, unique — handy for badges and
   * for any future integration that wants a stable key instead of a UUID.
   */
  @Index({ unique: true })
  @Column({ length: 30 })
  code: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  /**
   * Hex color for the department badge/pill in the UI, e.g. "#2563eb".
   * Purely cosmetic — falls back to a neutral gray in the frontend if null.
   */
  @Column({ type: 'varchar', length: 20, nullable: true })
  color: string | null;

  /**
   * True for the four pre-generated departments (Transport, Ticketing,
   * Hotel, Permit). Default departments can still be renamed/re-colored,
   * but cannot be deleted — every install should always have at least the
   * baseline taxonomy available.
   */
  @Column({ name: 'is_default', default: false })
  isDefault: boolean;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt: Date | null;
}