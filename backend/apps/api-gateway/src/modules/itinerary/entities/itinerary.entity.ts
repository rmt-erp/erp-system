import {
  Entity, PrimaryGeneratedColumn, Column,
  CreateDateColumn, UpdateDateColumn, DeleteDateColumn,
  OneToMany, ManyToOne, JoinColumn,
} from 'typeorm';

// ── Sub-shapes ──────────────────────────────────────────────────────────────

export interface ItineraryDayActivity {
  id: string;                    // uuid generated client-side
  time?: string | null;          // e.g. "09:00"
  title: string;
  description?: string | null;
  type: 'custom' | 'hotel' | 'transport' | 'airline' | 'guide' | 'activity' | 'permit';
  // Reference to a real vendor/service/activity record (optional)
  refId?: string | null;
  refName?: string | null;
  // Pricing (optional, mainly for activity)
  sellingPrice?: number | null;
  agentPrice?: number | null;
  currency?: string | null;
  // Duration (for activities)
  durationHours?: number | null;
  notes?: string | null;
}

export interface ItineraryDay {
  dayNumber: number;             // 1-based
  date: string;                  // ISO date string
  activities: ItineraryDayActivity[];
  notes?: string | null;
}

export interface ItineraryReservation {
  type: 'hotel' | 'transport' | 'airline' | 'guide' | 'activity' | 'permit';
  refId: string;
  refName: string;
  sellingPrice?: number | null;
  agentPrice?: number | null;
  currency?: string | null;
  notes?: string | null;
  // Hotel specific
  checkIn?: string | null;
  checkOut?: string | null;
  roomType?: string | null;
  // Transport specific
  vehicleType?: string | null;
  // Airline specific
  sector?: string | null;
  flightNumber?: string | null;
  // Guide specific
  roleId?: string | null;
  roleName?: string | null;
  daysAssigned?: number | null;
  paymentPerDay?: number | null;
  // Permit specific
  permitType?: string | null;
  // Activity specific (set per itinerary day)
  activityDayRef?: string | null;
}

export interface ItineraryNoteItem {
  id: string;
  content: string;
}

export interface ItineraryNoteList {
  id: string;
  title: string;
  items: ItineraryNoteItem[];
}

export interface ItineraryUntitledSection {
  id: string;
  title: string;
  lists: ItineraryNoteList[];
}

// ── Main entity ─────────────────────────────────────────────────────────────

@Entity({ schema: 'auth_schema', name: 'itineraries' })
export class Itinerary {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255 })
  title: string;                  // destination / trip name

  @Column({ name: 'destination', type: 'varchar', length: 500, nullable: true })
  destination: string | null;

  @Column({ name: 'start_date', type: 'date' })
  startDate: string;              // stored as ISO date

  @Column({ name: 'end_date', type: 'date' })
  endDate: string;

  @Column({ name: 'total_days', type: 'int', default: 1 })
  totalDays: number;

  @Column({ name: 'total_nights', type: 'int', default: 0 })
  totalNights: number;

  @Column({ type: 'varchar', length: 30, default: 'draft' })
  status: 'draft' | 'confirmed' | 'cancelled';  // draft | confirmed | cancelled

  // ── Structured content ──────────────────────────────────────────────────
  @Column({ type: 'jsonb', default: [] })
  days: ItineraryDay[];

  @Column({ type: 'jsonb', default: [] })
  reservations: ItineraryReservation[];

  @Column({ type: 'jsonb', default: [] })
  noteLists: ItineraryNoteList[];

  @Column({ type: 'jsonb', default: [] })
  untitledSections: ItineraryUntitledSection[];

  // ── Pricing summary (computed fields, stored for quick retrieval) ────────
  @Column({ name: 'currency', type: 'varchar', length: 10, default: 'NPR' })
  currency: string;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ name: 'created_by', type: 'varchar', length: 255, nullable: true })
  createdBy: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at' })
  deletedAt: Date | null;
}