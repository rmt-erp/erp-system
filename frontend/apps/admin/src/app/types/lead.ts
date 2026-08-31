// app/types/lead.ts
// Types mirroring backend/apps/api-gateway/src/modules/crm/entities/lead.entity.ts
// and dto/lead.dto.ts. Keep these in sync with the backend enums.

export enum LeadSource {
  WEBSITE = 'website',
  PHONE = 'phone',
  EMAIL = 'email',
  REFERRAL = 'referral',
  SOCIAL_MEDIA = 'social_media',
  WALK_IN = 'walk_in',
  AGENT = 'agent',
  OTHER = 'other',
}

export enum LeadStatus {
  NEW = 'new',
  CONTACTED = 'contacted',
  QUALIFIED = 'qualified',
  PROPOSAL_SENT = 'proposal_sent',
  NEGOTIATION = 'negotiation',
  WON = 'won',
  LOST = 'lost',
  DORMANT = 'dormant',
}

export enum LeadTemperature {
  HOT = 'hot',
  WARM = 'warm',
  COLD = 'cold',
}

export enum GuestGender {
  MALE = 'male',
  FEMALE = 'female',
  OTHER = 'other',
  PREFER_NOT_TO_SAY = 'prefer_not_to_say',
}

export enum GuestRelationship {
  SELF = 'self',
  SPOUSE = 'spouse',
  CHILD = 'child',
  COLLEAGUE = 'colleague',
  FRIEND = 'friend',
  OTHER = 'other',
}

export enum GuestVisaStatus {
  REQUIRED = 'required',
  NOT_REQUIRED = 'not_required',
  IN_PROCESS = 'in_process',
  APPROVED = 'approved',
}

export enum GuestRoomSharingPreference {
  SINGLE = 'single',
  DOUBLE = 'double',
  TWIN = 'twin',
  TRIPLE = 'triple',
}

/** One guest/pax attached to a lead — mirrors backend LeadGuest entity. */
export interface LeadGuest {
  id?: string;
  fullName: string;
  dateOfBirth?: string | null;
  gender?: GuestGender | null;
  relationship?: GuestRelationship | null;
  nationality?: string | null;
  passportNumber?: string | null;
  passportExpiryDate?: string | null;
  passportScanUrl?: string | null;
  visaStatus?: GuestVisaStatus | null;
  dietaryPreference?: string | null;
  medicalCondition?: string | null;
  roomSharingPreference?: GuestRoomSharingPreference | null;
  roomSharingWith?: string | null;
  frequentFlyerNumber?: string | null;
}

/** A row from the manageable Lead Source list (GET/POST/PATCH/DELETE /crm/lead-sources). */
export interface LeadSourceItem {
  id: string;
  name: string;
  /** True for (at most) one row — the source that defaults on the Lead form and reveals the Agent picker. */
  isAgentSource: boolean;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Lead {
  id: string;
  leadNumber: string;

  firstName: string;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  alternatePhone: string | null;

  // ── Zoho-style primary contact fields ──────────────────────────────────
  companyName: string | null;
  nationality: string | null;
  preferredLanguage: string | null;
  preferredContactMethod: 'call' | 'email' | 'whatsapp' | null;
  address: string | null;
  city: string | null;
  country: string | null;

  /** One entry per guest/pax on the lead. */
  guests?: LeadGuest[];

  /** @deprecated — use sourceId/sourceName. Kept in sync server-side for old filters/badges. */
  source: LeadSource;
  status: LeadStatus;
  temperature: LeadTemperature;

  // ── Dynamic lead source (Phase 5) ───────────────────────────────────────
  /** ID of a row from GET /crm/lead-sources. Preferred over `source`. */
  sourceId: string | null;
  /** Denormalized snapshot of the source's name at the time it was set. */
  sourceName: string | null;

  /** ID of an inventory agent (GET /inventory/agents), set when sourceId points at the "Agent" source. */
  agentId: string | null;
  /** Denormalized snapshot of the agent's name at the time it was set. */
  agentName: string | null;

  // Denormalized snapshot of the linked itinerary (see `itineraryId`) —
  // no longer directly editable on the lead form, kept in sync server-side.
  destination: string | null;
  packageInterest: string | null;
  travelDateFrom: string | null;
  travelDateTo: string | null;
  adultsCount: number;
  childrenCount: number;
  infantsCount: number;
  budgetMin: number | null;
  budgetMax: number | null;
  currency: string;
  specialRequirements: string | null;

  assignedTo: string | null;
  assignedAt: string | null;

  nextFollowUpDate: string | null;
  lastContactedAt: string | null;

  convertedToCustomerId: string | null;
  convertedAt: string | null;
  lostReason: string | null;
  lostAt: string | null;

  notes: string | null;
  tags: string[] | null;

  createdBy: string | null;
  createdAt: string;
  updatedAt: string;

  // ── Linked itinerary ─────────────────────────────────────────────────────
  // Replaces free-text destination/package/travel-date entry — the lead is
  // linked to a real, user-created Itinerary instead (see ItineraryPicker).
  itineraryId: string | null;
  /** Lightweight summary of the linked itinerary, attached server-side by LeadsService — not a separate fetch. */
    /** Lightweight summary of the linked itinerary, attached server-side by LeadsService — not a separate fetch. */
  itinerary?: {
    id: string;
    title: string;
    destination: string | null;
    startDate: string | null;
    endDate: string | null;
    groupSize: number;
    /** Matches ItineraryPicker's SelectedItinerary['status'] exactly — keep in sync. */
    status: 'draft' | 'confirmed' | 'cancelled';
  } | null;

  // Optional convenience field the frontend may attach after joining with
  // the users list — not returned by the API itself.
  assignedToName?: string | null;
}

export interface CreateLeadPayload {
  firstName: string;
  lastName?: string;
  email?: string;
  phone?: string;
  alternatePhone?: string;
  companyName?: string;
  nationality?: string;
  preferredLanguage?: string;
  preferredContactMethod?: 'call' | 'email' | 'whatsapp';
  address?: string;
  city?: string;
  country?: string;
  /** One entry per guest/pax (adults + children + infants). Replaces any existing guests on update. */
  guests?: LeadGuest[];
  /** @deprecated — use sourceId instead. */
  source?: LeadSource;
  /** ID of a row from GET /crm/lead-sources. Preferred over `source`. */
  sourceId?: string;
  /** ID of an inventory agent (GET /inventory/agents) — set when the selected source is "Agent". */
  agentId?: string;
  /** ID of an existing itinerary to link — destination/package/dates are derived from it server-side. */
  itineraryId?: string;
  adultsCount?: number;
  childrenCount?: number;
  infantsCount?: number;
  budgetMin?: number;
  budgetMax?: number;
  currency?: string;
  specialRequirements?: string;
  notes?: string;
  tags?: string[];
}

export interface UpdateLeadPayload extends Partial<CreateLeadPayload> {
  status?: LeadStatus;
  temperature?: LeadTemperature;
  assignedTo?: string;
  nextFollowUpDate?: string;
  /** Clears the linked itinerary (and the denormalized destination/dates that came from it). */
  unlinkItinerary?: boolean;
}

export interface LeadQuery {
  statuses?: string; // comma-separated
  temperatures?: string; // comma-separated
  sources?: string; // comma-separated
  assignedTo?: string;
  unassigned?: boolean;
  followUp?: 'overdue' | 'today' | 'this_week' | 'no_followup';
  search?: string;
  fromDate?: string;
  toDate?: string;
  sortBy?: 'createdAt' | 'nextFollowUpDate' | 'updatedAt' | 'firstName';
  sortOrder?: 'ASC' | 'DESC';
  page?: number;
  limit?: number;
}

export interface PaginatedLeads {
  data: Lead[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}

export interface LeadStatCount {
  status?: string;
  temperature?: string;
  source?: string;
  count: string;
}

export interface LeadStats {
  total: number;
  won: number;
  lost: number;
  unassigned: number;
  overdueFollowUps: number;
  conversionRate: number;
  byStatus: LeadStatCount[];
  byTemperature: LeadStatCount[];
  bySource: LeadStatCount[];
}

// ── Display metadata (Zoho-style colors/labels) ─────────────────────────────

export const LEAD_TEMPERATURE_META: Record<LeadTemperature, { label: string; dot: string; text: string; bg: string; border: string }> = {
  [LeadTemperature.HOT]: { label: 'Hot', dot: 'bg-red-500', text: 'text-red-700', bg: 'bg-red-50', border: 'border-red-200' },
  [LeadTemperature.WARM]: { label: 'Warm', dot: 'bg-amber-500', text: 'text-amber-700', bg: 'bg-amber-50', border: 'border-amber-200' },
  [LeadTemperature.COLD]: { label: 'Cold', dot: 'bg-sky-500', text: 'text-sky-700', bg: 'bg-sky-50', border: 'border-sky-200' },
};

export const LEAD_STATUS_META: Record<LeadStatus, { label: string; text: string; bg: string; border: string }> = {
  [LeadStatus.NEW]: { label: 'New', text: 'text-slate-700', bg: 'bg-slate-100', border: 'border-slate-200' },
  [LeadStatus.CONTACTED]: { label: 'Contacted', text: 'text-indigo-700', bg: 'bg-indigo-50', border: 'border-indigo-200' },
  [LeadStatus.QUALIFIED]: { label: 'Qualified', text: 'text-violet-700', bg: 'bg-violet-50', border: 'border-violet-200' },
  [LeadStatus.PROPOSAL_SENT]: { label: 'Proposal Sent', text: 'text-cyan-700', bg: 'bg-cyan-50', border: 'border-cyan-200' },
  [LeadStatus.NEGOTIATION]: { label: 'Negotiation', text: 'text-orange-700', bg: 'bg-orange-50', border: 'border-orange-200' },
  [LeadStatus.WON]: { label: 'Won', text: 'text-emerald-700', bg: 'bg-emerald-50', border: 'border-emerald-200' },
  [LeadStatus.LOST]: { label: 'Lost', text: 'text-rose-700', bg: 'bg-rose-50', border: 'border-rose-200' },
  [LeadStatus.DORMANT]: { label: 'Dormant', text: 'text-stone-600', bg: 'bg-stone-100', border: 'border-stone-200' },
};

export const LEAD_SOURCE_META: Record<LeadSource, { label: string }> = {
  [LeadSource.WEBSITE]: { label: 'Website' },
  [LeadSource.PHONE]: { label: 'Phone' },
  [LeadSource.EMAIL]: { label: 'Email' },
  [LeadSource.REFERRAL]: { label: 'Referral' },
  [LeadSource.SOCIAL_MEDIA]: { label: 'Social Media' },
  [LeadSource.WALK_IN]: { label: 'Walk-in' },
  [LeadSource.AGENT]: { label: 'Agent' },
  [LeadSource.OTHER]: { label: 'Other' },
};

/** Pipeline order used for the Kanban board — mirrors Zoho's lead stages. */
export const LEAD_PIPELINE_STAGES: LeadStatus[] = [
  LeadStatus.NEW,
  LeadStatus.CONTACTED,
  LeadStatus.QUALIFIED,
  LeadStatus.PROPOSAL_SENT,
  LeadStatus.NEGOTIATION,
  LeadStatus.WON,
  LeadStatus.LOST,
  LeadStatus.DORMANT,
];

export function leadFullName(lead: Pick<Lead, 'firstName' | 'lastName'>): string {
  return [lead.firstName, lead.lastName].filter(Boolean).join(' ');
}