import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { AccountSubType, AccountType } from '../constants/finance.constants';

/**
 * One node of the Chart of Accounts.
 *
 *  • `isGroup` accounts are headings that only roll up their children —
 *    nothing can be posted to them.
 *  • `systemKey` marks accounts the auto-posting engine looks up by key
 *    (Accounts Receivable, Accounts Payable, TDS Payable …); those are
 *    `isSystem` and are protected from deletion / retyping.
 */
@Entity({ name: 'accounts', schema: 'finance_schema' })
@Index('UQ_finance_accounts_code', ['code'], { unique: true })
export class Account {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 20 })
  code: string;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'varchar', length: 20 })
  type: AccountType;

  @Column({ name: 'sub_type', type: 'varchar', length: 40, nullable: true })
  subType: AccountSubType | null;

  @Column({ name: 'parent_id', type: 'uuid', nullable: true })
  parentId: string | null;

  @ManyToOne(() => Account, (a) => a.children, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'parent_id' })
  parent: Account | null;

  @OneToMany(() => Account, (a) => a.parent)
  children: Account[];

  /** Heading account — rolls up children, cannot be posted to. */
  @Column({ name: 'is_group', type: 'boolean', default: false })
  isGroup: boolean;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  /** Protected account used by auto-posting (cannot be deleted / retyped). */
  @Column({ name: 'is_system', type: 'boolean', default: false })
  isSystem: boolean;

  /** Stable lookup key for auto-posting, e.g. 'ACCOUNTS_RECEIVABLE'. */
  @Column({ name: 'system_key', type: 'varchar', length: 50, nullable: true })
  @Index('UQ_finance_accounts_system_key', { unique: true, where: '"system_key" IS NOT NULL' })
  systemKey: string | null;

  /** Optional: restrict the account to a single currency (e.g. a USD bank account). */
  @Column({ type: 'varchar', length: 5, nullable: true })
  currency: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}