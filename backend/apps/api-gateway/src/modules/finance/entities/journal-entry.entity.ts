import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { JournalSource, JournalStatus } from '../constants/finance.constants';
import { numericTransformer } from '../utils/money.util';
import { JournalLine } from './journal-line.entity';

/**
 * Header of a double-entry journal entry.
 *
 * Lifecycle:  draft → posted → reversed
 *  • draft    — editable, has no effect on any balance.
 *  • posted   — immutable; counted in every ledger / trial balance.
 *  • reversed — a posted entry that has been cancelled by a mirror-image
 *               reversal entry (`reversalOfId` on the new one points back).
 *               Both stay in the ledger; together they net to zero.
 *
 * Entries written by other parts of the system (a booking payment, a vendor
 * invoice, a bank deposit, an expense …) carry sourceType / sourceId so the
 * originating record can always be found from the ledger and vice-versa, and
 * `bookingId` so everything that touched a booking can be listed together.
 */
@Entity({ name: 'journal_entries', schema: 'finance_schema' })
@Index('UQ_finance_journal_entries_number', ['entryNumber'], { unique: true })
@Index('IDX_finance_journal_entries_date', ['entryDate'])
@Index('IDX_finance_journal_entries_booking', ['bookingId'])
@Index('IDX_finance_journal_entries_source', ['sourceType', 'sourceId'])
export class JournalEntry {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'entry_number', type: 'varchar', length: 30 })
  entryNumber: string;

  /** Accounting date (YYYY-MM-DD). */
  @Column({ name: 'entry_date', type: 'date' })
  entryDate: string;

  @Column({ name: 'fiscal_year_id', type: 'uuid', nullable: true })
  fiscalYearId: string | null;

  @Column({ name: 'accounting_period_id', type: 'uuid', nullable: true })
  accountingPeriodId: string | null;

  @Column({ type: 'varchar', length: 500 })
  description: string;

  /** External reference — cheque no., invoice no., voucher no. … */
  @Column({ type: 'varchar', length: 100, nullable: true })
  reference: string | null;

  @Column({ type: 'varchar', length: 20, default: 'manual' })
  source: JournalSource;

  @Column({ name: 'source_type', type: 'varchar', length: 40, nullable: true })
  sourceType: string | null;

  @Column({ name: 'source_id', type: 'uuid', nullable: true })
  sourceId: string | null;

  /** Booking this entry belongs to (booking_schema.bookings.id), if any. */
  @Column({ name: 'booking_id', type: 'uuid', nullable: true })
  bookingId: string | null;

  @Column({ type: 'varchar', length: 12, default: 'draft' })
  status: JournalStatus;

  /** Currency the line amounts are entered in. */
  @Column({ type: 'varchar', length: 5 })
  currency: string;

  /** Units of base currency per 1 unit of `currency` (1 when they match). */
  @Column({ name: 'exchange_rate', type: 'numeric', precision: 18, scale: 6, default: 1, transformer: numericTransformer })
  exchangeRate: number;

  /** Totals in `currency`. */
  @Column({ name: 'total_debit', type: 'numeric', precision: 18, scale: 2, default: 0, transformer: numericTransformer })
  totalDebit: number;

  @Column({ name: 'total_credit', type: 'numeric', precision: 18, scale: 2, default: 0, transformer: numericTransformer })
  totalCredit: number;

  /** For a reversal entry: the entry it cancels. */
  @Column({ name: 'reversal_of_id', type: 'uuid', nullable: true })
  reversalOfId: string | null;

  /** For a reversed entry: the reversal that cancelled it. */
  @Column({ name: 'reversed_by_id', type: 'uuid', nullable: true })
  reversedById: string | null;

  @Column({ name: 'posted_at', type: 'timestamptz', nullable: true })
  postedAt: Date | null;

  @Column({ name: 'posted_by_id', type: 'uuid', nullable: true })
  postedById: string | null;

  @Column({ name: 'posted_by_name', type: 'varchar', length: 150, nullable: true })
  postedByName: string | null;

  @Column({ name: 'created_by_id', type: 'uuid', nullable: true })
  createdById: string | null;

  @Column({ name: 'created_by_name', type: 'varchar', length: 150, nullable: true })
  createdByName: string | null;

  @OneToMany(() => JournalLine, (l) => l.journalEntry, { cascade: ['insert'] })
  lines: JournalLine[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}