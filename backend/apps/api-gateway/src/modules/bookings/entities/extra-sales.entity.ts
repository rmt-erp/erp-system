import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  Index,
} from 'typeorm';

/** Where an extra sale stands with the Super Admin. */
export type ExtraSaleApprovalStatus = 'pending' | 'approved' | 'declined';

/** The "Payment Status" of the Extra Sales table. NULL = not set yet. */
export type ExtraSalePaymentStatus = 'confirmed' | 'cancelled';

/** One service picked in the Extra Sales form (same shape as an item added through the itinerary's "Add item" modal). */
export interface ExtraSaleServiceItem {
  id?: string | null;
  name: string;
  category?: string | null;
  [key: string]: unknown;
}

/** One pax the extra sale is for, with the price that applies to them. */
export interface ExtraSalePax {
  name: string;
  /** Price for this pax in the sale's currency (per-person sales); null for a per-total sale. */
  price?: number | null;
  [key: string]: unknown;
}

/**
 * An extra sale: an extra service sold on top of (or outside) a booking. Every one gets its own EX
 * reference number — `027EX0001` = last 3 digits of the chosen year + EX + a 4-digit sequence that restarts
 * every year.
 *
 * Company / agent / tour leader / file number are COPIES of what was on the booking (or typed in when no
 * booking was chosen), so the list never needs a join and an old extra sale never changes if the booking does.
 */
@Entity({ name: 'extra_sales', schema: 'booking_schema' })
export class ExtraSale {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** e.g. 027EX0001 */
  @Column({ name: 'ex_number', type: 'varchar', length: 20, unique: true })
  exNumber: string;

  @Index()
  @Column({ type: 'int' })
  year: number;

  /** The booking this extra sale was linked to by QT number — null when it is not tied to a booking. */
  @Index()
  @Column({ name: 'booking_id', type: 'uuid', nullable: true })
  bookingId: string | null;

  @Column({ name: 'qt_number', type: 'varchar', length: 40, nullable: true })
  qtNumber: string | null;

  /** Company = a brand from Settings → Company / Brands. */
  @Column({ name: 'brand_id', type: 'uuid', nullable: true })
  brandId: string | null;

  @Column({ name: 'company_name', type: 'varchar', length: 255, nullable: true })
  companyName: string | null;

  @Column({ name: 'service_date', type: 'date', nullable: true })
  serviceDate: string | null;

  /** Pax / group member name. */
  @Column({ name: 'pax_group_name', type: 'varchar', length: 255, nullable: true })
  paxGroupName: string | null;

  @Column({ name: 'file_number', type: 'varchar', length: 120, nullable: true })
  fileNumber: string | null;

  /** The booking's agent, or RMT / FIT when there is no booking. */
  @Column({ name: 'agent_name', type: 'varchar', length: 255, nullable: true })
  agentName: string | null;

  /** Group / tour leader, or "None". */
  @Column({ name: 'tour_leader', type: 'varchar', length: 255, nullable: true })
  tourLeader: string | null;

  @Column({ name: 'pax_count', type: 'int', nullable: true })
  paxCount: number | null;

  @Column({ name: 'service_items', type: 'jsonb', default: () => `'[]'` })
  serviceItems: ExtraSaleServiceItem[];

  /**
   * The real itinerary day(s) (hotel / transport / airline / guide / permit / activity selections with their pricing)
   * built with the itinerary's "Add item" modal. `serviceItems` above is only the readable list of names.
   * Empty on extra sales saved before this column existed.
   */
  @Column({ name: 'service_days', type: 'jsonb', default: () => `'[]'` })
  serviceDays: any[];

  /**
   * The companion booking record that backs this extra sale's itinerary page. It is a service-only booking whose number
   * IS the EX number. With a QT booking linked, its itinerary is shown on that booking's Itinerary tab ("Extra
   * itinerary"); without one, it is the extra sale's own booking-style page.
   */
  @Index()
  @Column({ name: 'extra_booking_id', type: 'uuid', nullable: true })
  extraBookingId: string | null;

  /** 'per_person' | 'total' */
  @Column({ name: 'price_basis', type: 'varchar', length: 20, default: 'total' })
  priceBasis: 'per_person' | 'total';

  /** 'USD' | 'NPR' */
  @Column({ type: 'varchar', length: 10, default: 'USD' })
  currency: string;

  /** The price typed in the form (per person or for the whole group, depending on priceBasis). */
  @Column({
    name: 'unit_price',
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
    transformer: { to: (v: number) => v, from: (v: string | null) => (v == null ? 0 : Number(v)) },
  })
  unitPrice: number;

  /** What the extra sale comes to in total. */
  @Column({
    name: 'total_amount',
    type: 'numeric',
    precision: 14,
    scale: 2,
    default: 0,
    transformer: { to: (v: number) => v, from: (v: string | null) => (v == null ? 0 : Number(v)) },
  })
  totalAmount: number;

  @Column({ name: 'pax_list', type: 'jsonb', default: () => `'[]'` })
  paxList: ExtraSalePax[];

  /** Free-text "Review" note typed at the bottom of step 1. */
  @Column({ type: 'text', nullable: true })
  review: string | null;

  // ── Payment (step 2 of the Create form). All optional. Amounts are in the sale's currency. ──

  @Column({ name: 'payment_collection_by', type: 'varchar', length: 255, nullable: true })
  paymentCollectionBy: string | null;

  /**
   * The PERSON the allowance is payable to (a name, not an amount). Stored in `allowance_payable_name`; the old numeric
   * `allowance_payable` column is no longer mapped.
   */
  @Column({ name: 'allowance_payable_name', type: 'varchar', length: 255, nullable: true })
  allowancePayable: string | null;

  @Column({ name: 'allowance_paid_date', type: 'date', nullable: true })
  allowancePaidDate: string | null;

  @Column({
    name: 'commission_payable',
    type: 'numeric',
    precision: 14,
    scale: 2,
    nullable: true,
    transformer: { to: (v: number | null) => v, from: (v: string | null) => (v == null ? null : Number(v)) },
  })
  commissionPayable: number | null;

  @Column({ name: 'commission_payable_date', type: 'date', nullable: true })
  commissionPayableDate: string | null;

  /** The tour leader (from Inventory) the commission is payable to. */
  @Column({ name: 'commission_tour_leader', type: 'varchar', length: 255, nullable: true })
  commissionTourLeader: string | null;

  @Column({ type: 'varchar', length: 20, default: 'booked' })
  status: string;

  // ── Verification (the Super Admin checks every new extra sale) ──

  /**
   * 'pending' (new, waiting for the Super Admin) → 'approved' or 'declined'. A declined extra sale is hidden from the main
   * list (it only shows under the "Declined" filter) and can no longer be opened.
   */
  @Column({ name: 'approval_status', type: 'varchar', length: 20, default: 'pending' })
  approvalStatus: ExtraSaleApprovalStatus;

  /** Payment Status column of the Extra Sales table — set from the table's dropdown (migration 1797000000000). */
  @Column({ name: 'payment_status', type: 'varchar', length: 20, nullable: true })
  paymentStatus: ExtraSalePaymentStatus | null;

  /** True only while approved (kept in step with `approvalStatus`; older code and data read this flag). */
  @Column({ name: 'is_verified', type: 'boolean', default: false })
  isVerified: boolean;

  @Column({ name: 'verified_at', type: 'timestamptz', nullable: true })
  verifiedAt: Date | null;

  @Column({ name: 'verified_by', type: 'uuid', nullable: true })
  verifiedBy: string | null;

  @Column({ name: 'verified_by_name', type: 'varchar', length: 255, nullable: true })
  verifiedByName: string | null;

  @Column({ name: 'declined_at', type: 'timestamptz', nullable: true })
  declinedAt: Date | null;

  @Column({ name: 'declined_by', type: 'uuid', nullable: true })
  declinedBy: string | null;

  @Column({ name: 'declined_by_name', type: 'varchar', length: 255, nullable: true })
  declinedByName: string | null;

  /** Optional note the Super Admin typed when declining. */
  @Column({ name: 'decline_reason', type: 'text', nullable: true })
  declineReason: string | null;

  /** The task sent to the Super Admin(s) asking for the verification (closed when the sale is verified). */
  @Column({ name: 'verification_task_id', type: 'uuid', nullable: true })
  verificationTaskId: string | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @Column({ name: 'created_by_name', type: 'varchar', length: 255, nullable: true })
  createdByName: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz' })
  deletedAt: Date | null;
}