import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

export enum ExpenseUnit {
  PER_DAY    = 'per_day',
  PER_NIGHT  = 'per_night',
  PER_MEAL   = 'per_meal',
  PER_PAX    = 'per_pax',
  PER_FLIGHT = 'per_flight',
  PER_TRIP   = 'per_trip',
  LUMP_SUM   = 'lump_sum',
}

export enum ExpenseCategory {
  TRIP_EXPENSES    = 'A—Trip Expenses',
  PERMITS          = 'B—Permits',
  SPECIAL_PERMITS  = 'C—Special Permits',
  MISCELLANEOUS    = 'D—Miscellaneous',
}

@Entity('expense_heads')
export class ExpenseHead {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ length: 200 })
  name: string;

  @Column({
    type: 'enum',
    enum: ExpenseCategory,
    default: ExpenseCategory.TRIP_EXPENSES,
  })
  category: ExpenseCategory;

  @Column({
    type: 'enum',
    enum: ExpenseUnit,
    default: ExpenseUnit.PER_DAY,
  })
  unit: ExpenseUnit;

  /** Whether TDS applies and at what percentage (null = No) */
  @Column({ type: 'boolean', default: false })
  tdsApplicable: boolean;

  @Column({ type: 'decimal', precision: 5, scale: 2, nullable: true })
  tdsRate: number | null;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}