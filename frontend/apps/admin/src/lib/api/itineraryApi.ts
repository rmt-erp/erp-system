// lib/api/itineraryApi.ts
import { apiClient } from './client';

// ── "Generate with AI" tone presets ─────────────────────────────────────────
// Mirrors AI_TONE_PRESETS in backend/modules/itinerary/services/itinerary-ai.service.ts —
// keep both in sync if a tone is added/renamed.

export const AI_TONE_OPTIONS = [
  { value: 'formal', label: 'Formal', description: 'Professional and respectful' },
  { value: 'semi-formal', label: 'Semi-formal', description: 'Professional but conversational' },
  { value: 'neutral', label: 'Neutral', description: 'Straightforward and objective' },
  { value: 'friendly', label: 'Friendly', description: 'Warm and approachable' },
  { value: 'polite', label: 'Polite', description: 'Courteous and respectful' },
  { value: 'passive', label: 'Passive', description: 'Indirect and non-confrontational' },
  { value: 'passive-aggressive', label: 'Passive-aggressive', description: 'Indirectly critical or sarcastic' },
  { value: 'diplomatic', label: 'Diplomatic', description: 'Tactful and solution-oriented' },
  { value: 'empathetic', label: 'Empathetic', description: 'Understanding and compassionate' },
  { value: 'persuasive', label: 'Persuasive', description: 'Designed to convince' },
  { value: 'confident', label: 'Confident', description: 'Self-assured' },
  { value: 'humble', label: 'Humble', description: 'Modest and respectful' },
  { value: 'respectful', label: 'Respectful', description: 'Maintains courtesy throughout' },
  { value: 'professional', label: 'Professional', description: 'Business-appropriate' },
  { value: 'customer-service', label: 'Customer-service', description: 'Helpful and reassuring' },
  { value: 'enthusiastic', label: 'Enthusiastic', description: 'Positive and energetic' },
  { value: 'encouraging', label: 'Encouraging', description: 'Motivating and supportive' },
] as const;

export type AiTone = (typeof AI_TONE_OPTIONS)[number]['value'];

export interface AiDayFillRequest {
  title?: string;
  days: {
    dayNumber: number;
    title: string;
    activities: string[];
    accommodation: string[];
    existing: string[];
    targetWords: number;
  }[];
}


export const DEFAULT_AI_TONE: AiTone = 'professional';

// ── Sub-types ─────────────────────────────────────────────────────────────────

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

export interface ItineraryHotelRoomLine {
  roomTypeName: string;
  capacity: number;
  nettPayable: number;
  fitPrice: number;
  gitPrice: number;
  agentPriceOverride?: number | null;
}

export interface ItineraryHotelMealLine {
  name: string;
  unit?: string | null;
  nettRate: number;
  fitRate: number;
  gitRate: number;
  mandatory?: boolean;
}

export interface ItineraryHotelProductLine {
  name: string;
  unit?: string | null;
  nettRate: number;
  fitRate: number;
  gitRate: number;
}

export interface ItineraryHotelPackagePricingRow {
  label: string;
  nett: number;
  fit: number;
  git: number;
}

export interface ItineraryHotelPackageLine {
  name: string;
  duration?: string | null;
  pricing: ItineraryHotelPackagePricingRow[];
}

export interface ItineraryHotelSelection {
  vendorId: string;
  vendorName: string;
  checkIn?: string | null;
  checkOut?: string | null;
  rooms: ItineraryHotelRoomLine[];
  agentId?: string | null;
  agentName?: string | null;
  currency?: string;
  vendorCurrency?: string;
  notes?: string | null;
  // Partner group the hotel vendor belongs to (e.g. "Group A"). Drives
  // special multi-room/pax pricing for hotels assigned to that group.
  partnerGroupId?: string | null;
  partnerGroupName?: string | null;
  agentPricing?: Array<{ agent: string; currency: string; markup: number }> | null;
  // Snapshot of the vendor's trekking-lodge flag at selection time — when
  // true, this accommodation is excluded from single-supplement costing.
  isTrekkingLodge?: boolean;
  mealLines?: ItineraryHotelMealLine[] | null;
  productLines?: ItineraryHotelProductLine[] | null;
  packageLines?: ItineraryHotelPackageLine[] | null;
  // UI-only runtime fields
  _pricing?: any;
  _assignedRoomTypes?: Array<{ roomTypeName: string; capacity: number; _quantity: number }> | null;
  _assignedRooms?: Array<{ roomTypeName: string; capacity: number; _quantity: number }> | null;
  hotelInventory?: any[] | null;
  selectedInventoryName?: string | null;
  _selectedSeasonName?: string | null;
  // Unique per-row id so multiple bookings of the SAME hotel can coexist as
  // separate selections on a day. Undefined for legacy selections.
  _instanceKey?: string;
}

export interface ItineraryTransportSelection {
  vendorId: string;
  vendorName: string;
  serviceId?: string | null;
  serviceName?: string | null;
  vehicleTypeId?: string | null;
  vehicleTypeName?: string | null;
  capacity?: number | null;
  isReserved?: boolean;
  totalPrice: number;
  perPersonPrice?: number | null;
  currency?: string;
  notes?: string | null;
  // Local Transport group (LOCAL_VEHICLE partnerType) only — which of the
  // rate's two totals (per-person vs per-reservation) this selection uses.
  // Ignored for all other partner types.
  localPricingMode?: "per_person" | "reservation" | null;
  // Local Transport group only — manual rate entered on the itinerary because
  // the service's own rate is often unconfirmed/empty. Entered in NPR; a markup
  // % (default 20) is added on top and the total is converted to USD.
  //   Per Person mode      → `_localManualPerPersonNpr` (NPR per head — never divided by pax)
  //   Per Reservation mode → `_localManualVehicleNpr` (NPR for ONE vehicle) + `_localManualPax`
  //   Both                 → `_localManualMarkupPct` (null/undefined = 20)
  // It takes priority over the stored rate (but not over a Pricing Sheet column edit).
  _localManualPerPersonNpr?: number | null;
  _localManualVehicleNpr?: number | null;
  _localManualMarkupPct?: number | null;
  // LEGACY — older itineraries saved a USD price of ONE vehicle here (with
  // `_localManualPax`). Still honoured until an NPR rate replaces it.
  _localManualPrice?: number | null;
  _localManualPax?: number | null;
  // Per-pax-column manual prices typed on the Pricing Sheet (parallel to the
  // pax columns; null/undefined = no override). Local Transport only.
  _pricingOverrides?: (number | null)[];
  allVehicleRates?: Array<{
    vehicleTypeId: string;
    vehicleTypeName: string;
    serviceId?: string;
    serviceName?: string;
    totalUsd: number;
    reservationTotalUsd?: number | null;
    partnerType?: string | null;
    // Local Transport group (LOCAL_VEHICLE) rate fields
    perPersonTotalUsd?: number | null;
    perPersonVehicleDetail?: string | null;
    reservationVehicleDetail?: string | null;
    pricingType?: string | null;
    description?: string | null;
    _inventoryCap?: number | null;
  }> | null;
  // UI-only runtime fields
  _pricing?: any;
  _vehicleQty?: number | null;
  _vehicleCap?: number | null;
  // Unique per-row id so multiple bookings of the SAME vendor/vehicle can
  // coexist as separate selections on a day. Undefined for legacy selections.
  _instanceKey?: string;
}

export interface ItineraryAirlineSelection {
  /** Booking pages, domestic flights: departure date, arrival date (yyyy-MM-dd) and 24h time (HH:mm). */
  flightDate?: string | null;
  flightArrivalDate?: string | null;
  flightTime?: string | null;
  vendorId: string;
  vendorName: string;
  serviceId?: string | null;
  sectorId?: string | null;
  sectorName?: string | null;
  flightNumber?: string | null;
  sellingPrice: number;
  agentPrice?: number | null;
  currency?: string;
  notes?: string | null;
  partnerGroupId?: string | null;
  partnerGroupName?: string | null;
  // UI-only runtime fields
  _pricing?: any;
  _selectedAirlineType?: "local" | "foreigner" | "international" | "charter";
  // International fares fluctuate booking-to-booking and are never fetched
  // automatically — this is the office's manually entered per-person fare,
  // which always wins over the service's stored (indicative) selling price.
  // Only meaningful when _selectedAirlineType === "international" | "charter".
  _manualPricePerPerson?: number | null;
  // Unique per-row id so multiple bookings of the SAME airline/sector can
  // coexist as separate selections on a day. Undefined for legacy selections.
  _instanceKey?: string;
}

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
  // UI-only runtime fields
  _pricing?: any;
  _guideQty?: number | null;
  _guideRole?: any | null;
  // Unique per-row id so multiple bookings of the SAME guide service can
  // coexist as separate selections on a day. Undefined for legacy selections.
  _instanceKey?: string;
}

export interface ItineraryPermitSelection {
  serviceId: string;
  serviceName: string;
  permitName?: string | null;
  totalNpr: number;
  totalUsd: number;
  currency?: string;
  notes?: string | null;
  // UI-only runtime fields
  _pricing?: any;
  // Unique per-row id so multiple bookings of the SAME permit service can
  // coexist as separate selections on a day. Undefined for legacy selections.
  _instanceKey?: string;
}

export interface ItineraryActivitySelection {
  activityId: string;
  activityName: string;
  productName?: string | null;
  description?: string | null;
  sellingPrice?: number | null;
  agentPrice?: number | null;
  currency?: string;
  notes?: string | null;
  // UI-only runtime fields
  _pricing?: any;
  // Unique per-row id so multiple bookings of the SAME activity can coexist
  // as separate selections on a day. Undefined for legacy selections.
  _instanceKey?: string;
}

export interface ItineraryActivitySupplierSelection {
  vendorId: string;
  vendorName: string;
  activityName?: string | null;
  totalUsd: number;
  agentPrice?: number | null;
  currency?: string;
  agentPricing?: Array<{ agent: string; currency: string; markup: number }> | null;
  notes?: string | null;
  // UI-only runtime fields
  _pricing?: any;
  // Identifies which vendor.activityVendorRates[] entry this selection came
  // from, so multiple activities from the SAME vendor can coexist as separate
  // selections on a day. Undefined for legacy single-activity selections.
  _rateKey?: string;
  // Unique per-row id so multiple bookings of the SAME vendor+activity can
  // coexist as separate selections on a day. Undefined for legacy selections.
  _instanceKey?: string;
}

// A photo attached directly to a day (not tied to any vendor selection)
export interface ItineraryDayImage {
  id: string;
  url: string;
  caption?: string | null;
}

export interface ItineraryDay {
  dayNumber: number;
  title?: string | null;
  activities: ItineraryDayActivity[];
  notes?: string | null;
  hotelSelections?: ItineraryHotelSelection[];
  transportSelections?: ItineraryTransportSelection[];
  airlineSelections?: ItineraryAirlineSelection[];
  guideSelections?: ItineraryGuideSelection[];
  permitSelections?: ItineraryPermitSelection[];
  activitySelections?: ItineraryActivitySelection[];
  activitySupplierSelections?: ItineraryActivitySupplierSelection[];
  // Free-standing images attached to this day
  images?: ItineraryDayImage[];
  // UI-only runtime fields
  _itemOrder?: string[] | null;
}

export interface ItineraryAgentOverride {
  agentId: string;
  agentName: string;
  markupPct?: number | null;
  overrides?: Record<string, number>;
}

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

// Tour Leader room requirement — one row per capacity tier selected for the
// tour leader(s), e.g. { roomTypeName: "Single", capacity: 1, quantity: 1 }.
// Mirrors the same shape as hotel _assignedRoomTypes (capacity-driven), but
// is stored at the itinerary level since it isn't tied to one specific hotel.
export interface ItineraryTourLeaderRoom {
  roomTypeName: string;
  capacity: number;
  quantity: number;
}

export interface Itinerary {
  id: string;
  title: string;
  destination: string | null;
  // ── CRM funnel links ────────────────────────────────────────────────────
  // Optional trail back to the Lead/Customer/Quotation this itinerary came
  // from — set via the "Link to CRM" picker on this form, or automatically
  // when the itinerary was built from a quotation's "Build Itinerary"
  // action. Mirrors Booking's own leadId/quotationId/customerName.
  leadId?: string | null;
  customerId?: string | null;
  quotationId?: string | null;
  customerName?: string | null;
  numberOfDays: number;
  groupSize: number;
  hasGitFitPricing: boolean;
  hasAgentPricing: boolean;
  selectedAgentIds?: string[] | null;
  gitFitType?: 'git' | 'fit' | 'nett' | null;
  startDate: string | null;
  endDate: string | null;
  totalDays: number;
  totalNights: number;
  status: 'draft' | 'confirmed' | 'cancelled';
  days: ItineraryDay[];
  reservations: ItineraryReservation[];
  noteLists: ItineraryNoteList[];
  untitledSections: ItineraryUntitledSection[];
  agentOverride: ItineraryAgentOverride | null;
  currency: string;
  notes: string | null;
  fiscalYearId: string | null;
  createdBy: string | null;
  /** Display name of whoever created this itinerary (null if unknown). Filled in by the API on the list endpoint. */
  createdByName?: string | null;
  createdAt: string;
  updatedAt: string;
  singleSupplement?: number | null;
  // ── Tour Leader ────────────────────────────────────────────────────────────
  /** Toggle — whether this itinerary includes a tour leader / leaders */
  hasTourLeader?: boolean;
  /** Number of tour leaders accompanying the group */
  tourLeaderCount?: number | null;
  /** Room type(s)/capacity(ies) assigned to cover the tour leader(s) */
  tourLeaderRooms?: ItineraryTourLeaderRoom[] | null;
  // ── Markup ─────────────────────────────────────────────────────────────────
  /** Toggle — whether a markup % should be applied on top of the Quote to get Selling Price */
  hasMarkup?: boolean;
  /** Markup percentage (e.g. 10 = 10%) applied to every Quote column to derive Selling Price */
  markupPercent?: number | null;
  // ── Editable PDF (WYSIWYG "Edit PDF" tab) ────────────────────────────────
  coverTitle?: string | null;
  coverSubtitle?: string | null;
  proposalFor?: string | null;
  /** YYYY-MM-DD */
  proposalValidity?: string | null;
  pdfBodyHtml?: string | null;
  pdfGeneratedAt?: string | null;
  // ── Lock / Unlock (final version protection) ─────────────────────────────
  /** True once this itinerary has been finalized/locked — no further edits until unlocked. */
  isLocked?: boolean;
  lockedAt?: string | null;
  lockedBy?: string | null;
  lockedByName?: string | null;
  unlockedAt?: string | null;
  unlockedBy?: string | null;
  unlockedByName?: string | null;
  // ── Merge provenance ──────────────────────────────────────────────────────
  // Set when this itinerary was produced by merging two or more other
  // itineraries together (see itineraryApi.mergeItineraries) — a frozen
  // snapshot of each source's id + title at merge time. Null otherwise.
  mergedFrom?: { id: string; title: string }[] | null;
}

// ── Editable PDF (WYSIWYG "Edit PDF" tab) ────────────────────────────────────

export interface ItineraryPdfImage {
  id: string;
  itineraryId: string;
  dayNumber: number | null;
  imageUrl: string;
  caption: string | null;
  sortOrder: number;
  createdAt: string;
}

export interface UpdateItineraryPdfPayload {
  coverTitle?: string;
  coverSubtitle?: string;
  proposalFor?: string;
  /** YYYY-MM-DD, or '' to clear */
  proposalValidity?: string;
  pdfBodyHtml?: string;
  /** Which itinerary type `pdfBodyHtml` is (Descriptive = full, Client = short, Office) — kept as that type's last saved version. */
  pdfVersionLevel?: 'full' | 'short' | 'office';
}

export interface WysiwygItineraryPdfDocument {
  itinerary: Itinerary;
  images: ItineraryPdfImage[];
  bodyHtml: string;
  coverTitle: string;
  coverSubtitle: string;
  /** Read-only, derived server-side from the itinerary's start/end dates, e.g. "16 – 26 MAY 2027". '' when no start date. */
  coverDateLine: string;
  /** Editable: who the proposal is for. '' when not set. */
  proposalFor: string;
  /** Editable: proposal valid-until date, YYYY-MM-DD. '' when not set. */
  proposalValidity: string;
  /** Read-only: the itinerary's creation date, already formatted, e.g. "03 Dec 2026". */
  proposalDate: string;
  /** Read-only: the itinerary's group size. */
  groupSize: number | null;
  /** Last saved body of each itinerary type — the "Generated Itinerary" dropdown. */
  savedVersions?: { full?: string; short?: string; office?: string };
  /** The itinerary type the current saved body was saved as, if known. */
  currentVersion?: 'full' | 'short' | 'office' | null;
}

export interface CreateItineraryPayload {
  title: string;
  destination?: string;
  // ── CRM funnel links ────────────────────────────────────────────────────
  leadId?: string;
  customerId?: string;
  quotationId?: string;
  customerName?: string;
  numberOfDays: number;
  groupSize: number;
  hasGitFitPricing: boolean;
  hasAgentPricing: boolean;
  selectedAgentIds?: string[];
  startDate?: string;
  endDate?: string;
  status?: 'draft' | 'confirmed' | 'cancelled';
  days?: ItineraryDay[];
  reservations?: ItineraryReservation[];
  currency?: string;
  notes?: string;
  gitFitType: 'git' | 'fit' | 'nett';
  fiscalYearId?: string;
  // ── Tour Leader ──────────────────────────────────────────────────────────
  hasTourLeader?: boolean;
  tourLeaderCount?: number | null;
  tourLeaderRooms?: ItineraryTourLeaderRoom[] | null;
  // ── Markup ──────────────────────────────────────────────────────────────
  hasMarkup?: boolean;
  markupPercent?: number | null;
}

export type UpdateItineraryPayload = Partial<CreateItineraryPayload>;

export interface SavePlanPayload {
  days: ItineraryDay[];
  agentOverride?: ItineraryAgentOverride | null;
  /**
   * Ask the server to set numberOfDays / totalDays / totalNights / endDate
   * from the number of days being saved. Only sent when a multi-day hotel
   * package added days to the plan; leave unset everywhere else.
   */
  syncDayCount?: boolean;
}

export interface ItineraryQuery {
  search?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  fiscalYearId?: string;
  // Phase 4 — Agent 360 view. Backend does a jsonb-containment match
  // against selectedAgentIds and bypasses per-user ownership scoping when
  // this is set (see ItineraryService.findAll).
  agentId?: string;
  // Only return itineraries with no lead_id/customer_id set yet — used by
  // the Lead form's itinerary picker so a user can never pick one that's
  // already the record of truth for someone else (see ItineraryPicker).
  unlinked?: boolean;
  // Only return itineraries that have been "Verified & Locked". Used by the
  // Bookings module's itinerary picker (bookings/new page) so a booking can
  // never be started from an itinerary that's still a draft/unverified.
  isLocked?: boolean;
  // Optional pagination. Omit `limit` to get every itinerary (the default, as before).
  limit?: number;
  offset?: number;
}

/** Per-status totals behind the tab badges on the All itineraries page. */
export interface ItineraryStatusCounts {
  total: number;
  draft: number;
  confirmed: number;
  cancelled: number;
}

// ── Merge ────────────────────────────────────────────────────────────────────
// Combine any two (or more) itineraries the caller can view into one
// brand-new itinerary — see ItineraryService#mergeItineraries on the
// backend for the exact merge rules. Sources are left untouched.
export interface MergeItinerariesPayload {
  /** Ids of the itineraries to merge, in the order their days should appear. */
  itineraryIds: string[];
  /** Optional title for the merged itinerary; auto-generated when omitted. */
  title?: string;
  /** Optional destination for the merged itinerary; auto-generated when omitted. */
  destination?: string;
}

// ── API ───────────────────────────────────────────────────────────────────────

export const itineraryApi = {
  list: (query?: ItineraryQuery) =>
    apiClient.get<Itinerary[]>('/itineraries', { params: query }).then(r => r.data),

  statusCounts: (fiscalYearId?: string) =>
    apiClient
      .get<ItineraryStatusCounts>('/itineraries/status-counts', { params: fiscalYearId ? { fiscalYearId } : undefined })
      .then(r => r.data),

  get: (id: string) =>
    apiClient.get<Itinerary>(`/itineraries/${id}`).then(r => r.data),

  stats: (fiscalYearId?: string) =>
    apiClient.get<{ status: string; count: number }[]>('/itineraries/stats', { params: fiscalYearId ? { fiscalYearId } : undefined }).then(r => r.data),

  create: (payload: CreateItineraryPayload) =>
    apiClient.post<Itinerary>('/itineraries', payload).then(r => r.data),

  /**
   * "Build Itinerary from this Quotation" — called from the quotation
   * detail page. Creates a brand-new Itinerary pre-filled from the
   * quotation (customer/lead link, day count, pax, line items placed as
   * day-1 activities). Land the office on /itinerary/plan/[id] with the
   * result to finish it in the normal itinerary editor.
   */
  createFromQuotation: (quotationId: string) =>
    apiClient.post<Itinerary>(`/itineraries/from-quotation/${quotationId}`).then(r => r.data),

  update: (id: string, payload: UpdateItineraryPayload) =>
    apiClient.patch<Itinerary>(`/itineraries/${id}`, payload).then(r => r.data),

  /** Save only the plan (days + agentOverride) without touching the header. */
  savePlan: (id: string, payload: SavePlanPayload) =>
    apiClient.patch<Itinerary>(`/itineraries/${id}/plan`, payload).then(r => r.data),

  /**
   * Deletes ONE specific day out of the plan — Super Admin / Admin /
   * Administrator only (see usePermission('itinerary.deleteDay')). The
   * backend renumbers every day after it and recalculates
   * numberOfDays/totalDays/totalNights/endDate, so the returned itinerary
   * is the full, already-consistent replacement — callers should just
   * `setItinerary(updated)` with it rather than merging it into local state.
   */
  deleteDay: (id: string, dayNumber: number) =>
    apiClient.delete<Itinerary>(`/itineraries/${id}/days/${dayNumber}`).then(r => r.data),

  importFromFiscalYear: (sourceFiscalYearId: string, targetFiscalYearId: string) =>
    apiClient.post<{ imported: number }>('/itineraries/import', { sourceFiscalYearId, targetFiscalYearId }).then(r => r.data),

  /**
   * "Merge itineraries" — combines any two or more itineraries the caller
   * has view access to into one brand-new itinerary. Every source is left
   * untouched; the result is a fresh record with its own id, so land the
   * office on /itinerary/plan/[id] with the returned itinerary's id to
   * finish reviewing it.
   */
  mergeItineraries: (payload: MergeItinerariesPayload) =>
    apiClient.post<Itinerary>('/itineraries/merge', payload).then(r => r.data),

  /**
   * "Clone this trip" — from the itinerary/all list. Makes an independent
   * copy of a single itinerary (same days/pricing/config, reset to a fresh
   * draft — see ItineraryService#duplicateItinerary on the backend for
   * exactly what is and isn't copied). The result is a fresh record with
   * its own id, so land the office on /itinerary/plan/[id] with it.
   */
  duplicate: (id: string, title?: string) =>
    apiClient.post<Itinerary>(`/itineraries/${id}/duplicate`, { title }).then(r => r.data),

  remove: (id: string) =>
    apiClient.delete(`/itineraries/${id}`).then(() => undefined),

  // ── Lock / Unlock (final version protection) ────────────────────────────
  // Locking marks this itinerary as the final version — no further edits
  // until it's unlocked again by an admin, manager or super admin.

  lock: (id: string) =>
    apiClient.patch<Itinerary>(`/itineraries/${id}/lock`).then(r => r.data),

  unlock: (id: string) =>
    apiClient.patch<Itinerary>(`/itineraries/${id}/unlock`).then(r => r.data),

  // ── Editable PDF (WYSIWYG "Edit PDF" tab) ──────────────────────────────────

  getWysiwygDocument: (id: string) =>
    apiClient.get<WysiwygItineraryPdfDocument>(`/itineraries/${id}/pdf-document`).then(r => r.data),

  updatePdfContent: (id: string, payload: UpdateItineraryPdfPayload) =>
    apiClient.patch<Itinerary>(`/itineraries/${id}/pdf-content`, payload).then(r => r.data),

  regenerateDefaultBody: (id: string, detailLevel: 'full' | 'short' = 'full') =>
    apiClient
      .post<{ bodyHtml: string }>(`/itineraries/${id}/pdf-document/regenerate`, undefined, { params: { detailLevel } })
      .then(r => r.data.bodyHtml),

  /**
   * "Generate with AI" — sends the editor's *current* body HTML to the
   * backend, which rephrases everything except the ITINERARY and
   * ACCOMMODATION sections via the office's own ChatGPT key (configured
   * under Settings → AI Integration), in the requested tone (see
   * AI_TONE_OPTIONS above; defaults to "professional"), and returns the
   * rephrased HTML. A longer timeout than the apiClient default (30s) is
   * used since a ChatGPT round-trip routinely takes longer than a normal
   * API call — same reasoning as PDF_RENDER_TIMEOUT_MS below.
   */
  AI_REPHRASE_TIMEOUT_MS: 90_000,

  /**
   * `mode: 'rephrase'` (default) keeps roughly the original length — right
   * for the PDF editor, where sections can carry pricing/facts blocks.
   * `mode: 'compose'` asks the backend to expand short input into a
   * complete, ready-to-send email in the given tone — used by the Send
   * Email modal, whose starting point is a 2-3 sentence template stub.
   */
  aiRephraseBody: (
    id: string,
    bodyHtml: string,
    detailLevel: 'full' | 'short' = 'full',
    tone: AiTone = DEFAULT_AI_TONE,
    mode: 'rephrase' | 'compose' = 'rephrase',
  ) =>
    apiClient
      .post<{ bodyHtml: string }>(
        `/itineraries/${id}/pdf-document/ai-rephrase`,
        { bodyHtml, detailLevel, tone, mode },
        { timeout: itineraryApi.AI_REPHRASE_TIMEOUT_MS },
      )
      .then(r => r.data.bodyHtml),

  /**
   * "Fill page gaps" — extra text for Day by Day days that leave empty space at the foot of their page (see
   * dayGapFiller.ts). Pure transform of what is posted; days the AI could not write are missing from the result.
   */
  aiFillDayGaps: (id: string, request: AiDayFillRequest) =>
    apiClient
      .post<{ days: { dayNumber: number; paragraphs: string[] }[] }>(
        `/itineraries/${id}/pdf-document/ai-day-fill`,
        request,
        { timeout: itineraryApi.AI_REPHRASE_TIMEOUT_MS },
      )
      .then(r => r.data.days ?? []),

  /**
   * Trip Summary route map: the prompt behind the current map (trip name, destination, day titles + items), shown in
   * the "Generate with new prompt" dialog for the office to edit. Read-only.
   */
  getRouteMapPrompt: (id: string) =>
    apiClient
      .get<{ prompt: string }>(`/itineraries/${id}/pdf-document/route-map-prompt`)
      .then(r => r.data.prompt ?? ''),

  /** Draws a new route map from an edited prompt. Returns the image src (a data URI); nothing is saved. */
  generateRouteMap: (id: string, prompt: string) =>
    apiClient
      .post<{ src: string }>(
        `/itineraries/${id}/pdf-document/route-map`,
        { prompt },
        { timeout: itineraryApi.AI_REPHRASE_TIMEOUT_MS },
      )
      .then(r => r.data.src),

  /**
   * Streaming twin of aiRephraseBody, over Server-Sent Events — lets the
   * caller show live progress (`onChunk`) instead of a silent 20-30s wait
   * for the whole rephrase to finish. Uses raw `fetch` rather than axios:
   * axios (in the browser) buffers the whole response and only resolves
   * once it's complete, which defeats the purpose of streaming — `fetch`'s
   * `response.body` is a real incremental `ReadableStream`.
   *
   * Resolves with the same final `bodyHtml` string `aiRephraseBody` above
   * returns (apply this to the editor once the promise resolves — the
   * per-chunk `onChunk` text is raw, possibly-mid-tag model output and
   * must never be written into the CKEditor document directly).
   */
  aiRephraseBodyStream: async (
    id: string,
    bodyHtml: string,
    detailLevel: 'full' | 'short' = 'full',
    tone: AiTone = DEFAULT_AI_TONE,
    onChunk?: (delta: string) => void,
  ): Promise<string> => {
    const token = typeof document !== 'undefined'
      ? document.cookie.match(/(?:^|; )token=([^;]*)/)?.[1]
      : undefined;

    const response = await fetch(`${apiClient.defaults.baseURL}/itineraries/${id}/pdf-document/ai-rephrase/stream`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${decodeURIComponent(token)}` } : {}),
      },
      body: JSON.stringify({ bodyHtml, detailLevel, tone }),
    });

    if (!response.ok || !response.body) {
      const text = await response.text().catch(() => '');
      throw new Error(text || `AI generation failed (${response.status})`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // SSE frames are separated by a blank line ("\n\n").
      const frames = buffer.split('\n\n');
      buffer = frames.pop() ?? ''; // last (possibly incomplete) frame carried over

      for (const frame of frames) {
        const eventLine = frame.split('\n').find((l) => l.startsWith('event:'));
        const dataLine = frame.split('\n').find((l) => l.startsWith('data:'));
        if (!eventLine || !dataLine) continue;
        const event = eventLine.slice('event:'.length).trim();
        let payload: any;
        try {
          payload = JSON.parse(dataLine.slice('data:'.length).trim());
        } catch {
          continue;
        }

        if (event === 'chunk') {
          onChunk?.(payload.delta ?? '');
        } else if (event === 'done') {
          return payload.bodyHtml ?? '';
        } else if (event === 'error') {
          throw new Error(payload.message || 'AI generation failed');
        }
      }
    }

    throw new Error('AI generation stream ended unexpectedly');
  },

  /**
   * The /pdf endpoint renders through Puppeteer on the backend (a fresh
   * headless browser launch + two full-page `networkidle0` renders + a
   * pdf-lib merge), which routinely takes well past the apiClient default
   * of 30s — especially on a cold browser launch. Without this override,
   * axios aborts the request with ECONNABORTED ("timeout of 30000ms
   * exceeded") well before the backend is done, which is what was making
   * "Download PDF" look broken even though generation itself was fine.
   * Scoped to just this request so the rest of the app keeps its fast
   * 30s default.
   */
  PDF_RENDER_TIMEOUT_MS: 120_000,

  /**
   * Fetches the rendered itinerary PDF as a blob and returns a temporary
   * object URL suitable for an <iframe src="..."> preview. Same auth
   * reasoning as downloadPdf below. Callers must revoke the returned URL
   * (window.URL.revokeObjectURL) once done.
   */
  getPdfBlobUrl: async (id: string): Promise<string> => {
    const response = await apiClient.get(`/itineraries/${id}/pdf`, {
      responseType: 'blob',
      timeout: itineraryApi.PDF_RENDER_TIMEOUT_MS,
    });
    const blob = new Blob([response.data], { type: 'application/pdf' });
    return window.URL.createObjectURL(blob);
  },

  /**
   * Downloads the rendered itinerary PDF and saves it in the browser.
   *
   * POSTs to /pdf/live with the editor's *current* in-memory content
   * (`liveContent` — coverTitle/coverSubtitle/pdfBodyHtml straight from
   * ItineraryPdfEditor's React state), rather than GET-ing /pdf, which only
   * ever renders whatever was last written to the DB via "Save". Without
   * this, clicking "Download PDF" without saving first produced a file
   * missing whatever hadn't been saved yet — new body edits, a just-
   * regenerated body, a freshly-typed cover title, even the auto-appended
   * weather graphic — while the live preview right next to it showed all of
   * it, since the preview renders straight from that same React state. This
   * is fetched as a blob (not a bare <a href>) so the request goes through
   * apiClient and carries the auth token — see bookingApi.downloadPdf for
   * the full reasoning.
   */
  downloadPdf: async (
    id: string,
    liveContent: { coverTitle: string; coverSubtitle: string; proposalFor?: string; proposalValidity?: string; pdfBodyHtml: string },
    filename?: string,
  ): Promise<void> => {
    const response = await apiClient.post(`/itineraries/${id}/pdf/live`, liveContent, {
      responseType: 'blob',
      timeout: itineraryApi.PDF_RENDER_TIMEOUT_MS,
    });
    const blob = new Blob([response.data], { type: 'application/pdf' });
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename || `${id}-itinerary.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(blobUrl);
  },

  /**
   * GET :id/email-preview — seeds the SendEmailModal with default
   * recipients (resolved server-side from `selectedAgentIds`), the default
   * "itinerary" template's subject/body (merge fields already applied),
   * and the full list of templates the office can switch between.
   */
  getEmailPreview: (id: string) =>
    apiClient
      .get<import('@/app/types/email').ItineraryEmailPreview>(`/itineraries/${id}/email-preview`)
      .then(r => r.data),

  /**
   * "Send Email" button on the Plan page — sends whatever the office
   * finalized in the SendEmailModal (To/CC/Reply-To/Subject/Body). Attaches
   * the itinerary PDF at `payload.pdfDetailLevel` (Client Itinerary if
   * omitted), rendered fresh from the live itinerary server-side. Uses the
   * same generous timeout as the PDF endpoints since this renders a PDF
   * (via Puppeteer) before sending.
   */
  sendPlanEmail: (id: string, payload: import('@/app/types/email').SendItineraryEmailInput) =>
    apiClient
      .post<{ sentTo: string[] }>(`/itineraries/${id}/send-email`, payload, {
        timeout: itineraryApi.PDF_RENDER_TIMEOUT_MS,
      })
      .then(r => r.data),

  listImages: (id: string) =>
    apiClient.get<ItineraryPdfImage[]>(`/itineraries/${id}/images`).then(r => r.data),

  /**
   * Returns `{ image, images }` — `image` is the row that was just created
   * (use this to know exactly what was uploaded), `images` is the full,
   * freshly-sorted list (use this to refresh UI state). Do NOT try to infer
   * "the image just uploaded" from `images` by position — that list is
   * sorted `dayNumber ASC, sortOrder ASC`, not by upload recency, so e.g.
   * the cover image (`dayNumber: null`) can sort after every content image.
   */
  /**
   * @param slotIndex 1-based gallery slot number — only meaningful when
   * `dayNumber` is `0` (see the "Images" panel / GalleryImagesPanel in
   * ItineraryPdfEditor.tsx and ItineraryService#addImage's doc comment on
   * the backend). Uploading again into the same slot REPLACES whatever was
   * there, same as a per-day photo. Omit for the cover image (dayNumber:
   * null) and for real per-day photos (dayNumber > 0).
   */
  uploadImage: (id: string, file: File, dayNumber?: number | null, caption?: string, slotIndex?: number) => {
    const form = new FormData();
    form.append('file', file);
    if (dayNumber !== undefined && dayNumber !== null) form.append('dayNumber', String(dayNumber));
    if (caption) form.append('caption', caption);
    if (slotIndex !== undefined) form.append('slotIndex', String(slotIndex));
    return apiClient
      .post<{ image: ItineraryPdfImage; images: ItineraryPdfImage[] }>(`/itineraries/${id}/images`, form, { headers: { 'Content-Type': 'multipart/form-data' } })
      .then(r => r.data);
  },

  removeImage: (id: string, imageId: string) =>
    apiClient.delete<ItineraryPdfImage[]>(`/itineraries/${id}/images/${imageId}`).then(r => r.data),
};