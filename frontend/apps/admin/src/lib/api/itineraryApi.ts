// lib/api/itineraryApi.ts
import { apiClient } from './client';

// ── Types ─────────────────────────────────────────────────────────────────────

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

export interface ItineraryDay {
  dayNumber: number;
  date: string;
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
  // Hotel
  checkIn?: string | null;
  checkOut?: string | null;
  roomType?: string | null;
  // Transport
  vehicleType?: string | null;
  // Airline
  sector?: string | null;
  flightNumber?: string | null;
  // Guide
  roleId?: string | null;
  roleName?: string | null;
  daysAssigned?: number | null;
  paymentPerDay?: number | null;
  // Permit
  permitType?: string | null;
  // Activity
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

export interface Itinerary {
  id: string;
  title: string;
  destination: string | null;
  startDate: string;
  endDate: string;
  totalDays: number;
  totalNights: number;
  status: 'draft' | 'confirmed' | 'cancelled';
  days: ItineraryDay[];
  reservations: ItineraryReservation[];
  noteLists: ItineraryNoteList[];
  untitledSections: ItineraryUntitledSection[];
  currency: string;
  notes: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateItineraryPayload {
  title: string;
  destination?: string;
  startDate: string;
  endDate: string;
  status?: 'draft' | 'confirmed' | 'cancelled';
  days?: ItineraryDay[];
  reservations?: ItineraryReservation[];
  noteLists?: ItineraryNoteList[];
  untitledSections?: ItineraryUntitledSection[];
  currency?: string;
  notes?: string;
}

export type UpdateItineraryPayload = Partial<CreateItineraryPayload>;

export interface ItineraryQuery {
  search?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
}

// ── API ───────────────────────────────────────────────────────────────────────

export const itineraryApi = {
  list: (query?: ItineraryQuery) =>
    apiClient.get<Itinerary[]>('/itineraries', { params: query }).then(r => r.data),

  get: (id: string) =>
    apiClient.get<Itinerary>(`/itineraries/${id}`).then(r => r.data),

  stats: () =>
    apiClient.get<{ status: string; count: number }[]>('/itineraries/stats').then(r => r.data),

  create: (payload: CreateItineraryPayload) =>
    apiClient.post<Itinerary>('/itineraries', payload).then(r => r.data),

  update: (id: string, payload: UpdateItineraryPayload) =>
    apiClient.patch<Itinerary>(`/itineraries/${id}`, payload).then(r => r.data),

  remove: (id: string) =>
    apiClient.delete(`/itineraries/${id}`).then(() => undefined),
};