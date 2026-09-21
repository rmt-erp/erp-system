import {
  Entity, PrimaryGeneratedColumn, Column, Index,
  CreateDateColumn, UpdateDateColumn,
} from 'typeorm';

// ── Comment / issue thread on an itinerary ───────────────────────────────────
// Backs two surfaces:
//   1. The comment icon on each day's accordion header (itinerary/plan/[id])
//      — targetType = 'day', dayNumber set, itemType/itemKey null.
//   2. The comment icon on each costing row (itinerary/pricing/[id]) —
//      targetType = 'costing_item', itemType + itemKey identify the row
//      (e.g. itemType='hotel', itemKey='hotel:hotel katmandu grand') —
//      dayNumber null since a costing row can be a merged total across
//      several days (see PricingSheet's consolidateItems/consolidateGuides).
//
// One thread per (itineraryId, targetType, dayNumber, itemType, itemKey) —
// see the unique index below. Every comment/resolve/reopen action appends
// an entry to `messages` so the popup can show a full history, while
// `status` tracks the current open/resolved state that drives the
// red/green dot on the icon and the itinerary.unlock gate (see
// ItineraryService#assertResolvable).
//
// NOTE: dayNumber/itemType/itemKey are NOT NULL with sentinel defaults
// (0 / '' / '') rather than nullable — Postgres treats every NULL as
// distinct for uniqueness purposes, so a nullable unique index would
// silently allow duplicate "day 1" threads (both with itemType/itemKey
// NULL) to be created. Sentinels keep the unique index actually unique.
// The service layer (ItineraryCommentService#normalizeTarget) is the only
// place that should construct these values.

export type ItineraryCommentTargetType = 'day' | 'costing_item';

// Mirrors the costing sections actually rendered on the Pricing page
// (PricingSheet.tsx) — transport, hotel/accommodation, guide/staff,
// permit, activity, activity_supplier — plus 'airline' since it's also a
// per-row costing section there.
export type ItineraryCommentItemType =
  | 'hotel'
  | 'transport'
  | 'airline'
  | 'guide'
  | 'permit'
  | 'activity'
  | 'activity_supplier';

export type ItineraryCommentStatus = 'open' | 'resolved';

export type ItineraryCommentMessageType = 'comment' | 'resolved' | 'reopened';

export interface ItineraryCommentMessage {
  id: string;
  authorId: string | null;
  authorName: string | null;
  text: string;
  type: ItineraryCommentMessageType;
  createdAt: string; // ISO timestamp
}

@Entity({ schema: 'auth_schema', name: 'itinerary_comments' })
@Index('IDX_itin_comments_thread', [
  'itineraryId', 'targetType', 'dayNumber', 'itemType', 'itemKey',
], { unique: true })
export class ItineraryComment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ name: 'itinerary_id', type: 'uuid' })
  itineraryId: string;

  @Column({ name: 'target_type', type: 'varchar', length: 20 })
  targetType: ItineraryCommentTargetType;

  /** Set (>0) only when targetType = 'day'; sentinel 0 otherwise — see note above. */
  @Column({ name: 'day_number', type: 'int', default: 0 })
  dayNumber: number;

  /** Set only when targetType = 'costing_item'; sentinel '' otherwise. */
  @Column({ name: 'item_type', type: 'varchar', length: 30, default: '' })
  itemType: ItineraryCommentItemType | '';

  /**
   * Stable identity for the costing row this thread is attached to —
   * see buildCommentItemKey() on the frontend (PricingSheet.tsx). Kept as
   * a plain string (not a DB foreign key) since costing "rows" are
   * derived/merged from the itinerary.days JSON, not their own table rows.
   * Sentinel '' when targetType = 'day'.
   */
  @Column({ name: 'item_key', type: 'varchar', length: 300, default: '' })
  itemKey: string;

  /** Denormalized human-readable label, purely for admin/debugging use. */
  @Column({ name: 'item_label', type: 'varchar', length: 300, nullable: true })
  itemLabel: string | null;

  @Column({ type: 'varchar', length: 20, default: 'open' })
  status: ItineraryCommentStatus;

  @Column({ type: 'jsonb', default: [] })
  messages: ItineraryCommentMessage[];

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @Column({ name: 'created_by_name', type: 'varchar', nullable: true })
  createdByName: string | null;

  @Column({ name: 'resolved_by', type: 'uuid', nullable: true })
  resolvedBy: string | null;

  @Column({ name: 'resolved_by_name', type: 'varchar', nullable: true })
  resolvedByName: string | null;

  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true })
  resolvedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}