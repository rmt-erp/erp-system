import {
  Entity, PrimaryGeneratedColumn, Column,
  CreateDateColumn, UpdateDateColumn, DeleteDateColumn,
} from 'typeorm';

// ── Sub-shapes for day activities ────────────────────────────────────────────

export interface ItineraryDayActivity {
  id: string;
  time?: string | null;
  title: string;
  description?: string | null;
  type: 'custom' | 'hotel' | 'transport' | 'airline' | 'guide' | 'activity' | 'permit';
  refId?: string | null;
  refName?: string | null;
  sellingPrice?: number | null;
  agentPrice?: number | null;
  currency?: string | null;
  durationHours?: number | null;
  notes?: string | null;
}

// A photo attached directly to a day in the plan (not tied to any vendor
// selection) — e.g. scenery shots, reference photos for the client preview.
export interface ItineraryDayImage {
  id: string;
  url: string;
  caption?: string | null;
}

export interface ItineraryDay {
  dayNumber: number;
  title?: string | null;          // editable day title, e.g. "Arrival in Kathmandu"
  activities: ItineraryDayActivity[];
  notes?: string | null;

  _itemOrder?: string[] | null;

  // Selections per day (stored as references to be resolved at render time)
  hotelSelections?: ItineraryHotelSelection[];
  transportSelections?: ItineraryTransportSelection[];
  airlineSelections?: ItineraryAirlineSelection[];
  guideSelections?: ItineraryGuideSelection[];
  permitSelections?: ItineraryPermitSelection[];
  activitySelections?: ItineraryActivitySelection[];
  activitySupplierSelections?: ItineraryActivitySupplierSelection[];

  // Free-standing images attached to this day
  images?: ItineraryDayImage[];
}

// ── Hotel selection for a day ─────────────────────────────────────────────────

export interface ItineraryHotelRoomLine {
  roomTypeName: string;
  capacity: number;              // persons per room
  nettPayable: number;           // per room cost
  fitPrice: number;              // FIT price per room
  gitPrice: number;              // GIT price per room
  agentPriceOverride?: number | null; // manually overridden agent price per room
}

export interface ItineraryHotelSelection {
  vendorId: string;
  vendorName: string;
  checkIn?: string | null;
  checkOut?: string | null;
  rooms: ItineraryHotelRoomLine[];
  agentId?: string | null;       // selected agent for agent pricing
  agentName?: string | null;
  currency?: string;
  notes?: string | null;
}

// ── Transport selection ───────────────────────────────────────────────────────

export interface ItineraryTransportSelection {
  vendorId: string;
  vendorName: string;
  serviceId?: string | null;
  serviceName?: string | null;
  vehicleTypeId?: string | null;
  vehicleTypeName?: string | null;
  capacity?: number | null;
  isReserved?: boolean;          // if true, don't divide by pax
  totalPrice: number;
  perPersonPrice?: number | null;
  currency?: string;
  notes?: string | null;
}

// ── Airline selection ─────────────────────────────────────────────────────────

export interface ItineraryAirlineSelection {
  vendorId: string;
  vendorName: string;
  sectorId?: string | null;
  sectorName?: string | null;
  flightNumber?: string | null;
  sellingPrice: number;
  agentPrice?: number | null;
  currency?: string;
  notes?: string | null;
}

// ── Guide selection ───────────────────────────────────────────────────────────

export interface ItineraryGuideSelection {
  serviceId: string;
  serviceName: string;
  roleId?: string | null;
  roleName?: string | null;
  paymentPerDay: number;
  totalPrice: number;
  perPersonPrice?: number | null;
  currency?: string;
  notes?: string | null;
}

// ── Permit selection ──────────────────────────────────────────────────────────

export interface ItineraryPermitSelection {
  serviceId: string;
  serviceName: string;
  permitName?: string | null;
  totalNpr: number;
  totalUsd: number;
  currency?: string;
  notes?: string | null;
}

// ── Activity selection ────────────────────────────────────────────────────────

export interface ItineraryActivitySelection {
  activityId: string;
  activityName: string;
  sellingPrice?: number | null;
  agentPrice?: number | null;
  currency?: string;
  notes?: string | null;
}

// ── Activity Supplier selection ───────────────────────────────────────────────

export interface ItineraryActivitySupplierSelection {
  vendorId: string;
  vendorName: string;
  activityName?: string | null;
  totalUsd: number;
  agentPrice?: number | null;
  currency?: string;
  agentPricing?: Array<{ agent: string; currency: string; markup: number }> | null;
  notes?: string | null;
}

// ── Agent pricing override ────────────────────────────────────────────────────

export interface ItineraryAgentOverride {
  agentId: string;
  agentName: string;
  /** markup percentage applied on top of selling price */
  markupPct?: number | null;
  /** explicit override map keyed by "type:refId" */
  overrides?: Record<string, number>;
}

// ── Legacy reservation (kept for backward compat) ─────────────────────────────

export interface ItineraryReservation {
  type: 'hotel' | 'transport' | 'airline' | 'guide' | 'activity' | 'permit';
  refId: string;
  refName: string;
  sellingPrice?: number | null;
  agentPrice?: number | null;
  currency?: string | null;
  notes?: string | null;
  checkIn?: string | null;
  checkOut?: string | null;
  roomType?: string | null;
  vehicleType?: string | null;
  sector?: string | null;
  flightNumber?: string | null;
  roleId?: string | null;
  roleName?: string | null;
  daysAssigned?: number | null;
  paymentPerDay?: number | null;
  permitType?: string | null;
  activityDayRef?: string | null;
}

export interface ItineraryNoteItem { id: string; content: string; }
export interface ItineraryNoteList  { id: string; title: string; items: ItineraryNoteItem[]; }
export interface ItineraryUntitledSection { id: string; title: string; lists: ItineraryNoteList[]; }

// ── Tour Leader room requirement ─────────────────────────────────────────────
// Capacity-driven (not hotel-specific) — one row per room tier selected to
// cover the tour leader(s), e.g. { roomTypeName: "Single", capacity: 1, quantity: 1 }.
export interface ItineraryTourLeaderRoom {
  roomTypeName: string;
  capacity: number;
  quantity: number;
}

// ── Main entity ───────────────────────────────────────────────────────────────

@Entity({ schema: 'auth_schema', name: 'itineraries' })
export class Itinerary {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'fiscal_year_id', type: 'uuid', nullable: true })
  fiscalYearId: string | null;

  @Column({ type: 'varchar', length: 255 })
  title: string;

  @Column({ name: 'destination', type: 'varchar', length: 500, nullable: true })
  destination: string | null;

  // ── NEW: PAX / pricing flags ────────────────────────────────────────────────

  /** Number of days — replaces the old date-derived calculation as source of truth */
  @Column({ name: 'number_of_days', type: 'int', default: 1 })
  numberOfDays: number;

  /** Group size (PAX count) */
  @Column({ name: 'group_size', type: 'int', default: 1 })
  groupSize: number;

  /** Whether GIT/FIT pricing is enabled */
  @Column({ name: 'has_git_fit_pricing', type: 'boolean', default: false })
  hasGitFitPricing: boolean;

  @Column({ name: 'git_fit_type', type: 'varchar', length: 10, nullable: true })
  gitFitType: 'git' | 'fit' | 'nett' | null;

  /** Whether agent pricing is enabled */
  @Column({ name: 'has_agent_pricing', type: 'boolean', default: false })
  hasAgentPricing: boolean;

  /** IDs of selected agents for this itinerary (used for agent-specific pricing) */
  @Column({ name: 'selected_agent_ids', type: 'jsonb', nullable: true, default: [] })
  selectedAgentIds: string[];

  // ── Tour Leader ──────────────────────────────────────────────────────────────

  /** Whether this itinerary includes a tour leader / leaders */
  @Column({ name: 'has_tour_leader', type: 'boolean', default: false })
  hasTourLeader: boolean;

  /** Number of tour leaders accompanying the group */
  @Column({ name: 'tour_leader_count', type: 'int', nullable: true, default: 0 })
  tourLeaderCount: number | null;

  /** Room type(s)/capacity(ies) assigned to cover the tour leader(s) */
  @Column({ name: 'tour_leader_rooms', type: 'jsonb', nullable: true, default: [] })
  tourLeaderRooms: ItineraryTourLeaderRoom[] | null;

  // ── Markup ─────────────────────────────────────────────────────────────────

  /** Whether a markup % should be applied on top of the Quote to get Selling Price */
  @Column({ name: 'has_markup', type: 'boolean', default: false })
  hasMarkup: boolean;

  /** Markup percentage (e.g. 10 = 10%) applied to every Quote column */
  @Column({
    name: 'markup_percent',
    type: 'numeric',
    precision: 6,
    scale: 2,
    nullable: true,
    transformer: {
      to: (value: number | null) => value,
      from: (value: string | null) => (value === null ? null : Number(value)),
    },
  })
  markupPercent: number | null;

  // ── Dates (optional, for calendar/booking features) ─────────────────────────

  @Column({ name: 'start_date', type: 'date', nullable: true })
  startDate: string | null;

  @Column({ name: 'end_date', type: 'date', nullable: true })
  endDate: string | null;

  @Column({ name: 'total_days', type: 'int', default: 1 })
  totalDays: number;

  @Column({ name: 'total_nights', type: 'int', default: 0 })
  totalNights: number;

  @Column({ type: 'varchar', length: 30, default: 'draft' })
  status: 'draft' | 'confirmed' | 'cancelled';

  // ── Structured plan content ──────────────────────────────────────────────────

  /** Each element = one day with its selections */
  @Column({ type: 'jsonb', default: [] })
  days: ItineraryDay[];

  /** Legacy reservations blob (backward compat) */
  @Column({ type: 'jsonb', default: [] })
  reservations: ItineraryReservation[];

  @Column({ type: 'jsonb', default: [] })
  noteLists: ItineraryNoteList[];

  @Column({ type: 'jsonb', default: [] })
  untitledSections: ItineraryUntitledSection[];

  /** Selected agent overrides for agent-priced itineraries */
  @Column({ name: 'agent_override', type: 'jsonb', nullable: true })
  agentOverride: ItineraryAgentOverride | null;

  // ── Pricing summary ──────────────────────────────────────────────────────────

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