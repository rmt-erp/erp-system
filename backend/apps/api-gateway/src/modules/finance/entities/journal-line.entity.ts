import {
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { numericTransformer } from '../utils/money.util';
import { Account } from './account.entity';
import { JournalEntry } from './journal-entry.entity';

/**
 * One debit OR credit line of a journal entry.
 *
 * `debit` / `credit` are in the entry's currency; `baseDebit` / `baseCredit`
 * are the same amounts converted to the company's base currency at the
 * entry's exchange rate — every report (trial balance, ledger, dashboard)
 * sums the base columns so multi-currency books still add up.
 *
 * Optional dimensions (booking, cost centre, vendor, customer) let reports
 * slice the ledger by trip, department or counterparty.
 */
@Entity({ name: 'journal_lines', schema: 'finance_schema' })
@Index('IDX_finance_journal_lines_entry', ['journalEntryId'])
@Index('IDX_finance_journal_lines_account', ['accountId'])
@Index('IDX_finance_journal_lines_booking', ['bookingId'])
@Check(
  'CHK_finance_journal_lines_amounts',
  '"debit" >= 0 AND "credit" >= 0 AND NOT ("debit" > 0 AND "credit" > 0)',
)
export class JournalLine {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'journal_entry_id', type: 'uuid' })
  journalEntryId: string;

  @ManyToOne(() => JournalEntry, (e) => e.lines, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'journal_entry_id' })
  journalEntry: JournalEntry;

  @Column({ name: 'line_number', type: 'int', default: 1 })
  lineNumber: number;

  @Column({ name: 'account_id', type: 'uuid' })
  accountId: string;

  @ManyToOne(() => Account, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'account_id' })
  account: Account;

  @Column({ type: 'varchar', length: 500, nullable: true })
  description: string | null;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: 0, transformer: numericTransformer })
  debit: number;

  @Column({ type: 'numeric', precision: 18, scale: 2, default: 0, transformer: numericTransformer })
  credit: number;

  @Column({ name: 'base_debit', type: 'numeric', precision: 18, scale: 2, default: 0, transformer: numericTransformer })
  baseDebit: number;

  @Column({ name: 'base_credit', type: 'numeric', precision: 18, scale: 2, default: 0, transformer: numericTransformer })
  baseCredit: number;

  @Column({ name: 'booking_id', type: 'uuid', nullable: true })
  bookingId: string | null;

  /** setting cost_centres.id */
  @Column({ name: 'cost_centre_id', type: 'uuid', nullable: true })
  costCentreId: string | null;

  @Column({ name: 'vendor_id', type: 'uuid', nullable: true })
  vendorId: string | null;

  @Column({ name: 'customer_id', type: 'uuid', nullable: true })
  customerId: string | null;

  /** Free-text counterparty when no vendor/customer record applies. */
  @Column({ name: 'party_name', type: 'varchar', length: 200, nullable: true })
  partyName: string | null;
}