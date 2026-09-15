// lib/api/itineraryCommentApi.ts
//
// Client for the comment/issue-thread endpoints backing:
//   1. The comment icon on each day's accordion header (Itinerary Plan page)
//   2. The comment icon on each costing row (Itinerary Pricing page)
//
// Mirrors backend/apps/api-gateway/src/modules/itinerary/entities/itinerary-comment.entity.ts
// and itinerary-comment.controller.ts (Phase 1) — keep both in sync if the
// shape changes. Modeled on bookingApi's comment functions
// (lib/api/bookingApi.ts) and BookingCommentsPanel.tsx for consistency with
// the rest of the app's comment UI.

import { apiClient } from './client';

// ── Types ─────────────────────────────────────────────────────────────────────

export type ItineraryCommentTargetType = 'day' | 'costing_item';

// Matches the costing sections actually rendered on the Pricing page
// (PricingSheet.tsx) — one comment icon per row of each of these types.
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

/** One comment/issue thread — a day header or a single costing row. */
export interface ItineraryComment {
  id: string;
  itineraryId: string;
  targetType: ItineraryCommentTargetType;
  dayNumber: number; // 0 when targetType = 'costing_item'
  itemType: ItineraryCommentItemType | ''; // '' when targetType = 'day'
  itemKey: string; // '' when targetType = 'day'
  itemLabel: string | null;
  status: ItineraryCommentStatus;
  messages: ItineraryCommentMessage[];
  createdBy: string | null;
  createdByName: string | null;
  resolvedBy: string | null;
  resolvedByName: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Identifies which thread a request is about — see ItineraryCommentTargetDto on the backend. */
export type ItineraryCommentTarget =
  | { targetType: 'day'; dayNumber: number }
  | { targetType: 'costing_item'; itemType: ItineraryCommentItemType; itemKey: string; itemLabel?: string };

export interface RequestLockResult {
  requested: true;
  notifiedCount: number;
  openIssueCount: number;
}

/** One row in the dashboard "Verify & Lock Requests" widget. Mirrors ItineraryService#LockRequestSummary. */
export interface LockRequestSummary {
  id: string;
  title: string;
  destination: string | null;
  numberOfDays: number;
  groupSize: number;
  status: 'pending' | 'approved' | 'declined';
  requestedAt: string;
  requestedByName: string | null;
  decidedAt: string | null;
  decidedByName: string | null;
  declineReason: string | null;
}

// ── API ───────────────────────────────────────────────────────────────────────

export const itineraryCommentApi = {
  /** Every comment thread on this itinerary — CommentPopover filters this down to the one thread it needs. */
  list: (itineraryId: string) =>
    apiClient.get<ItineraryComment[]>(`/itineraries/${itineraryId}/comments`).then((r) => r.data),

  /** Adds a comment, creating the thread on first use. Reopens an already-resolved thread. */
  addComment: (itineraryId: string, target: ItineraryCommentTarget, text: string) =>
    apiClient
      .post<ItineraryComment>(`/itineraries/${itineraryId}/comments`, { ...target, text })
      .then((r) => r.data),

  resolve: (itineraryId: string, commentId: string, note?: string) =>
    apiClient
      .patch<ItineraryComment>(`/itineraries/${itineraryId}/comments/${commentId}/resolve`, { note })
      .then((r) => r.data),

  reopen: (itineraryId: string, commentId: string, note?: string) =>
    apiClient
      .patch<ItineraryComment>(`/itineraries/${itineraryId}/comments/${commentId}/reopen`, { note })
      .then((r) => r.data),

  /**
   * "Request Verify & Lock" — the button Sales/the Travel Consultant sees
   * instead of an actionable Lock button on the Plan page (see
   * LockControlBtn). Notifies every Super Admin in-app + email; does not
   * lock anything itself.
   */
  requestLock: (itineraryId: string) =>
    apiClient.post<RequestLockResult>(`/itineraries/${itineraryId}/request-lock`).then((r) => r.data),

  /**
   * Feed for the dashboard "Verify & Lock Requests" widget. Reviewers see
   * every request; everyone else only sees the ones they made themselves —
   * scoping happens server-side (see ItineraryService#listLockRequests).
   */
  listLockRequests: (limit?: number) =>
    apiClient
      .get<LockRequestSummary[]>('/itineraries/requests/verify-lock', { params: limit ? { limit } : undefined })
      .then((r) => r.data),

  /** Declines a pending request instead of locking it — reviewer-only. */
  declineLockRequest: (itineraryId: string, reason?: string) =>
    apiClient
      .post<void>(`/itineraries/${itineraryId}/decline-lock-request`, { reason })
      .then((r) => r.data),
};

// ── Helpers shared by DayAccordion + PricingSheet ───────────────────────────

/** Stable key for a 'day' thread — matches how threads are looked up in the list returned above. */
export function dayCommentKey(dayNumber: number): string {
  return `day:${dayNumber}`;
}

/**
 * Stable key for a 'costing_item' thread. Must exactly match whatever
 * PricingSheet uses to build a row's itemKey (e.g. buildCommentItemKey in
 * PricingSheet.tsx) — the icon looks up its thread by this same string.
 */
export function costingItemCommentKey(itemType: ItineraryCommentItemType, itemKey: string): string {
  return `${itemType}:${itemKey}`;
}

/** Finds the single thread (if any) matching a target, out of the full list returned by `list()`. */
export function findThreadForTarget(
  comments: ItineraryComment[],
  target: ItineraryCommentTarget,
): ItineraryComment | undefined {
  if (target.targetType === 'day') {
    return comments.find((c) => c.targetType === 'day' && c.dayNumber === target.dayNumber);
  }
  return comments.find(
    (c) => c.targetType === 'costing_item' && c.itemType === target.itemType && c.itemKey === target.itemKey,
  );
}