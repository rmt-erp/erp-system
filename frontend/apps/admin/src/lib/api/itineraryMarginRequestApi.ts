import { apiClient } from './client';

/**
 * Margin-change requests on Partner Inbound day items.
 * A Sales user asks for a new margin %; every Super Admin is notified and sets it
 * on the day item itself. See ItineraryMarginRequestService on the backend.
 */

export type ItineraryMarginRequestStatus = 'pending' | 'approved' | 'declined' | 'cancelled';

export interface ItineraryMarginRequest {
  id: string;
  itineraryId: string;
  itineraryTitle: string | null;
  dayNumber: number;
  /** The Partner Inbound selection's `_instanceKey`. */
  itemKey: string;
  vendorId: string | null;
  vendorName: string | null;
  currentMarginPct: number;
  requestedMarginPct: number;
  note: string | null;
  status: ItineraryMarginRequestStatus;
  requestedBy: string | null;
  requestedByName: string | null;
  decidedBy: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  appliedMarginPct: number | null;
  decisionNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateMarginRequestPayload {
  dayNumber: number;
  itemKey: string;
  vendorId?: string;
  vendorName?: string;
  currentMarginPct: number;
  requestedMarginPct: number;
  note?: string;
}

export interface ResolveMarginRequestPayload {
  decision: 'approved' | 'declined';
  appliedMarginPct?: number;
  note?: string;
}

/** React-query key prefix — invalidate this to refresh both the day item's dropdown and the My Tasks panel. */
export const MARGIN_REQUESTS_KEY = ['itinerary-margin-requests'] as const;

/** Opens the itinerary on the right day with the Partner Inbound item expanded. */
export function marginRequestHref(r: Pick<ItineraryMarginRequest, 'itineraryId' | 'dayNumber' | 'itemKey' | 'id'>): string {
  return `/itinerary/plan/${r.itineraryId}?day=${r.dayNumber}&item=${encodeURIComponent(r.itemKey)}&marginRequest=${r.id}`;
}

export const itineraryMarginRequestApi = {
  listForItinerary: (itineraryId: string) =>
    apiClient
      .get<ItineraryMarginRequest[]>(`/itineraries/${itineraryId}/margin-requests`)
      .then((r) => r.data),

  create: (itineraryId: string, payload: CreateMarginRequestPayload) =>
    apiClient
      .post<ItineraryMarginRequest>(`/itineraries/${itineraryId}/margin-requests`, payload)
      .then((r) => r.data),

  /** My Tasks panel — Super Admin: every pending request; everyone else: their own. */
  inbox: () =>
    apiClient.get<ItineraryMarginRequest[]>('/itinerary-margin-requests').then((r) => r.data),

  resolve: (id: string, payload: ResolveMarginRequestPayload) =>
    apiClient
      .patch<ItineraryMarginRequest>(`/itinerary-margin-requests/${id}/resolve`, payload)
      .then((r) => r.data),
};