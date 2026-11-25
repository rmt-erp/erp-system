import { Entity, PrimaryGeneratedColumn, Column, Index, CreateDateColumn, UpdateDateColumn } from 'typeorm';

// ── Margin-change request on a Partner Inbound day item ──────────────────────
// A Partner Inbound item's margin % can only be edited by a Super Admin. A
// Sales user who needs a different margin sends a request instead: it is
// stored here, every Super Admin is notified (bell + My Tasks), and the
// notification opens the itinerary on the right day with the item expanded so
// the Super Admin can set the margin on the item itself.
//
// The margin itself is NEVER changed by this table — it lives on the day item
// (`_marginPct` on the activitySupplierSelections entry). This is only the
// request / decision trail.
//
// The day item is identified by (dayNumber, itemKey) where itemKey is the
// selection's `_instanceKey` (stable for the life of the day item).

export type ItineraryMarginRequestStatus = 'pending' | 'approved' | 'declined' | 'cancelled';

@Entity({ schema: 'auth_schema', name: 'itinerary_margin_requests' })
@Index('IDX_itin_margin_req_item', ['itineraryId', 'dayNumber', 'itemKey', 'status'])
export class ItineraryMarginRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'itinerary_id', type: 'uuid' })
  itineraryId: string;

  /** Denormalised so the My Tasks list renders without joining itineraries. */
  @Column({ name: 'itinerary_title', type: 'varchar', length: 300, nullable: true })
  itineraryTitle: string | null;

  @Column({ name: 'day_number', type: 'int' })
  dayNumber: number;

  /** The Partner Inbound selection's `_instanceKey`. */
  @Column({ name: 'item_key', type: 'varchar', length: 300 })
  itemKey: string;

  @Column({ name: 'vendor_id', type: 'varchar', length: 100, nullable: true })
  vendorId: string | null;

  @Column({ name: 'vendor_name', type: 'varchar', length: 300, nullable: true })
  vendorName: string | null;

  /** Margin % on the item when the request was made. */
  @Column({ name: 'current_margin_pct', type: 'numeric', precision: 8, scale: 2, transformer: { to: (v: number) => v, from: (v: string | null) => (v == null ? v : Number(v)) } })
  currentMarginPct: number;

  /** Margin % the Sales user is asking for. */
  @Column({ name: 'requested_margin_pct', type: 'numeric', precision: 8, scale: 2, transformer: { to: (v: number) => v, from: (v: string | null) => (v == null ? v : Number(v)) } })
  requestedMarginPct: number;

  /** Why the change is needed (optional). */
  @Column({ type: 'text', nullable: true })
  note: string | null;

  @Index()
  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status: ItineraryMarginRequestStatus;

  @Column({ name: 'requested_by', type: 'uuid', nullable: true })
  requestedBy: string | null;

  @Column({ name: 'requested_by_name', type: 'varchar', length: 200, nullable: true })
  requestedByName: string | null;

  @Column({ name: 'decided_by', type: 'uuid', nullable: true })
  decidedBy: string | null;

  @Column({ name: 'decided_by_name', type: 'varchar', length: 200, nullable: true })
  decidedByName: string | null;

  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decidedAt: Date | null;

  /** Margin % the Super Admin actually set (may differ from the requested one). */
  @Column({ name: 'applied_margin_pct', type: 'numeric', precision: 8, scale: 2, nullable: true, transformer: { to: (v: number | null) => v, from: (v: string | null) => (v == null ? v : Number(v)) } })
  appliedMarginPct: number | null;

  @Column({ name: 'decision_note', type: 'text', nullable: true })
  decisionNote: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}