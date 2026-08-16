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

export interface Lead {
  id: string;
  leadNumber: string;

  firstName: string;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  alternatePhone: string | null;

  source: LeadSource;
  status: LeadStatus;
  temperature: LeadTemperature;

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
  source?: LeadSource;
  destination?: string;
  packageInterest?: string;
  travelDateFrom?: string;
  travelDateTo?: string;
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