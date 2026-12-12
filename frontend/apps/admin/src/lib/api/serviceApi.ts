// lib/api/serviceApi.ts
import { apiClient } from './client';
import type { AirlineV2 } from '@/app/(dashboard)/services/components/Servicesharedairlinev2';
import { normalizeInventorySector } from '@/app/(dashboard)/services/components/Servicesharedairlinev2';

export interface GuideStaffRateRecord {
  paymentPerDay:      number;
  markupPercentage:   number;
  baseRateWithMarkup: number;
  totalNpr:           number;
  totalUsd:           number;
  roleId?:            string | null;
  roleName?:          string | null;
  validFrom?:         string | null;
  validUntil?:        string | null;
  pax?:               number | null;
  /** VAT % applied at save time (from Settings → Financial Policy). Absent on rows saved before VAT support existed. */
  vatRateSnapshot?:   number | null;
  /** NPR VAT amount applied at save time. Absent on rows saved before VAT support existed. */
  vatAmount?:         number | null;
  /** Guide-transport flag — the itinerary Pricing Sheet lets these rows' prices be edited per pax column. */
  isGuideTransport?:  boolean;
}

export interface PermitRateRecord {
  id?:              string;
  name:             string;
  shortDescription: string | null;
  basePrice:        number;
  markupPercentage: number;
  totalNpr:         number;
  totalUsd:         number;
  /** True when basePrice is already USD (from a USD-priced group); false when basePrice is NPR and totalUsd was converted via the service's usdRate. */
  isUsd?:           boolean;
}

// ── Service Activity ──────────────────────────────────────────────────────────

export interface ServiceActivityRecord {
  /** UUID of the inventory activity record */
  activityId:   string;
  /** Display name of the activity (copied from inventory) */
  activityName: string;
  /** Free-form name for this service activity entry */
  name:         string;
  /** Optional description */
  description:  string | null;
  /** The group / category label from inventory */
  group:        string;
  /** Optional rate for this validity period (see validFrom / validUntil). */
  rate?:        number | null;
  /** Currency of `rate`. Treated as USD when missing. */
  currency?:    'USD' | 'NPR' | null;
  /** Validity period the rate applies to (YYYY-MM-DD). */
  validFrom?:   string | null;
  validUntil?:  string | null;
}

// ── Agent Pricing ─────────────────────────────────────────────────────────────

export interface ServiceAgentPricingRecord {
  /** Client-generated unique row id */
  id:       string;
  /** Agent name */
  agent:    string;
  /** Currency for this agent */
  currency: string;
  /** Markup percentage (e.g. 50 = 50%) */
  markup:   number;
}

// ── Inventory Agent item (same shape as vendorApi.InventoryAgentItem) ─────────

export interface InventoryAgentItem {
  id:        string;
  name:      string;
  currency:  string;
  markupPct: number;
  isActive:  boolean;
}

// ── Service ───────────────────────────────────────────────────────────────────

export interface Service {
  id:               string;
  code:             string;
  name:             string;
  categoryId:       string;
  category?:        { id: string; name: string; isActive: boolean };
  partnerGroupId:   string | null;
  partnerGroupName: string | null;
  status:           'active' | 'inactive' | 'pending';
  notes:            string | null;
  transportVendorRates?: any[] | null;
  airlineServices?:      any[] | null;
  additionalProducts?:   any[] | null;
  guideStaffRates?:      GuideStaffRateRecord[] | null;
  permitRates?:          PermitRateRecord[] | null;
  airlineV2?:            AirlineV2 | null;
  serviceActivities?:    ServiceActivityRecord[] | null;
  agentPricing?:         ServiceAgentPricingRecord[] | null;
  /** Transport only: pick-up time in 24-hour "HH:mm". */
  pickupTime?:           string | null;
  createdAt:        string;
  updatedAt:        string;
}

export interface CreateServicePayload {
  categoryId:        string;
  partnerGroupId?:   string;
  partnerGroupName?: string;
  name?:             string;
  status?:           'active' | 'inactive' | 'pending';
  transportVendorRates?: any[];
  airlineServices?:      any[];
  additionalProducts?:   any[];
  guideStaffRates?:      GuideStaffRateRecord[];
  permitRates?:          PermitRateRecord[];
  airlineV2?:            AirlineV2;
  serviceActivities?:    ServiceActivityRecord[];
  agentPricing?:         ServiceAgentPricingRecord[];
  fiscalYearId?:         string;
  pickupTime?:           string | null;
}

export type UpdateServicePayload = Partial<CreateServicePayload>;

export interface ServiceQuery {
  search?:     string;
  categoryId?: string;
  status?:     string;
  fiscalYearId?: string;
}

export const serviceApi = {
  list: (query?: ServiceQuery) =>
    apiClient.get<{ data: Service[]; total: number; page: number; limit: number }>('/services', { params: query }).then(r => r.data),

  get: (id: string) =>
    apiClient.get<Service>(`/services/${id}`).then(r => r.data),

  stats: () =>
    apiClient.get<{ categoryName: string; count: number }[]>('/services/stats').then(r => r.data),

  create: (payload: CreateServicePayload) =>
    apiClient.post<Service>('/services', payload).then(r => r.data),

  update: (id: string, payload: UpdateServicePayload) =>
    apiClient.patch<Service>(`/services/${id}`, payload).then(r => r.data),

  remove: (id: string) =>
    apiClient.delete(`/services/${id}`).then(() => undefined),

  importFromFiscalYear: (sourceFiscalYearId: string, targetFiscalYearId: string) =>
    apiClient.post<{ imported: number }>('/services/import', { sourceFiscalYearId, targetFiscalYearId }).then(r => r.data),

  recalculateAirline: (
    partnerGroupId: string,
    payload: { vatRate: number },
  ) =>
    apiClient
      .post<{ updated: number }>(`/services/recalculate-airline/${partnerGroupId}`, payload)
      .then(r => r.data),

  recalculateAllAirline: (payload: { vatRate: number; usdRate?: number | null }) =>
    apiClient
      .post<{ updated: number }>('/services/recalculate-airline/all', payload)
      .then(r => r.data),

  recalculateBySector: (
    inventorySectorId: string,
    payload: {
      baseFareRate:      number;
      fuelSurchargeRate: number;
      airportRate:       number;
      vatRate:           number;
      usdRate?:          number | null;
    },
  ) =>
    apiClient
      .post<{ updated: number }>(
        `/services/recalculate-by-sector/${inventorySectorId}`,
        payload,
      )
      .then(r => r.data),
};

export const serviceInventoryApi = {
  getVehicleTypes: () =>
    apiClient.get('/inventory/vehicle-types').then(r => r.data).catch(() => []),

  getTransportServices: () =>
    apiClient.get('/inventory/transport-services').then(r => r.data).catch(() => []),

  getGuideRoles: () =>
    apiClient.get<{ id: string; name: string }[]>('/inventory/guide-roles')
      .then(r => r.data).catch(() => []),

  getGuideStatuses: () =>
    apiClient.get<{ id: string; name: string }[]>('/inventory/guide-statuses')
      .then(r => r.data).catch(() => []),

  getAirlineSectors: () =>
    apiClient.get('/inventory/airport-sectors')
      .then(r => {
        const raw = Array.isArray(r.data) ? r.data : [];
        return raw.map(normalizeInventorySector);
      })
      .catch(() => []),

  /** Fetch all active inventory activities for the Activities tab */
  getActivities: () =>
    apiClient
      .get<{ id: string; productName: string; description: string | null; isActive: boolean }[]>(
        '/inventory/activities',
      )
      .then(r => (Array.isArray(r.data) ? r.data : []))
      .catch(() => []),

  /** Fetch all active inventory agents (same endpoint as vendorApi.inventoryApi.getAgents) */
  getAgents: (): Promise<InventoryAgentItem[]> =>
    apiClient.get('/inventory/agents').then(r => r.data).catch(() => []),

  getUSDRate: async (): Promise<number | null> => {
    try {
      const fyRes       = await apiClient.get<any[]>('/settings/fiscal-years');
      const fiscalYears = Array.isArray(fyRes.data) ? fyRes.data : [];

      const bestFY =
        fiscalYears.find((fy: any) => fy.isActive && !fy.isClosed) ??
        fiscalYears.find((fy: any) => !fy.isClosed) ??
        fiscalYears.sort((a: any, b: any) =>
          new Date(b.startDateAd).getTime() - new Date(a.startDateAd).getTime(),
        )[0];

      if (!bestFY) return null;

      const currRes    = await apiClient.get<any[]>('/settings/currency', {
        params: { fiscalYearId: bestFY.id },
      });
      const currencies = Array.isArray(currRes.data) ? currRes.data : [];
      const usd        = currencies.find((c: any) => String(c.code ?? '').toUpperCase() === 'USD');
      return usd?.currentRateToNpr ? Number(usd.currentRateToNpr) : null;
    } catch {
      return null;
    }
  },
};

export const fetchServiceCategories = () =>
  apiClient
    .get<{ id: string; name: string; isActive: boolean }[]>('/inventory/vendor-categories')
    .then(r => r.data);

export const servicePartnerGroupApi = {
  listByCat: (categoryId: string, airlineType?: string | null) =>
    apiClient
      .get('/vendor-partner-groups', {
        params: {
          categoryId,
          ...(airlineType ? { airlineType } : {}),
        },
      })
      .then(r => {
        const data: any[] = r.data;
        const normalized = data.map(g => {
          if (g.airlineType) return g;  // already tagged, trust it
          if (g.code?.startsWith('AIR-F')) return { ...g, airlineType: 'foreigner' };
          if (g.code?.startsWith('AIR-L')) return { ...g, airlineType: 'local' };
          return g;
        });

        return normalized;
      }),
};