// lib/api/vendorApi.ts
import { apiClient } from './client';
import type {
  Vendor, VendorCategory, CategoryStat,
  CreateVendorPayload, UpdateVendorPayload, VendorQuery,
} from '../../app/types/vendor';
import type { VendorChangeLog, VendorChangeLogQuery, PaginatedChangeLogs } from '../../app/types/vendor';

export const vendorApi = {
  list: (query?: VendorQuery) =>
    apiClient.get<{ data: Vendor[]; total: number; page: number; limit: number }>('/vendors', { params: query }).then(r => r.data),

  get: (id: string) =>
    apiClient.get<Vendor>(`/vendors/${id}`).then(r => r.data),

  /**
   * Returns { vendor, partnerGroup } — use on the detail page so you get
   * fitMargin / gitMargin / commissionMargin from the group in one call.
   */
  getWithGroup: (id: string) =>
    apiClient
      .get<{ vendor: Vendor; partnerGroup: PartnerGroupDetail | null }>(`/vendors/${id}/with-group`)
      .then(r => r.data),

  stats: () =>
    apiClient.get<CategoryStat[]>('/vendors/stats').then(r => r.data),

  create: (payload: CreateVendorPayload) =>
    apiClient.post<Vendor>('/vendors', payload).then(r => r.data),

  /**
   * Upload a single compliance document.
   * Returns { path, originalName, size } where `path` is the relative server path
   * to store in the vendor's doc field (e.g. "uploads/vendor/docs/1234.pdf").
   */
  uploadDoc: (file: File): Promise<{ path: string; originalName: string; size: number }> => {
    const form = new FormData();
    form.append('file', file);
    return apiClient
      .post<{ path: string; originalName: string; size: number }>('/vendors/upload-doc', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then(r => r.data);
  },

  update: (id: string, payload: UpdateVendorPayload) =>
    apiClient.patch<Vendor>(`/vendors/${id}`, payload).then(r => r.data),

  remove: (id: string) =>
    apiClient.delete(`/vendors/${id}`).then(() => undefined),

  // ── Change Logs ────────────────────────────────────────────────────────────

  /** Last 5 log entries for the Dashboard Recent Activity widget. */
  getRecentChangeLogs: (id: string): Promise<VendorChangeLog[]> =>
    apiClient
      .get<VendorChangeLog[]>(`/vendors/${id}/change-logs/recent`)
      .then(r => r.data),

  /** Full paginated audit trail for the Change Logs tab. */
  getChangeLogs: (id: string, query?: VendorChangeLogQuery): Promise<PaginatedChangeLogs> =>
    apiClient
      .get<PaginatedChangeLogs>(`/vendors/${id}/change-logs`, { params: query })
      .then(r => r.data),

  getActivities: (): Promise<{ id: string; productName: string; description: string | null; isActive: boolean }[]> =>
    apiClient.get('/inventory/activities').then(r => Array.isArray(r.data) ? r.data : []).catch(() => []),

  /**
   * Revert a vendor to the state captured in a specific change-log entry.
   * The backend restores `previousData` from the log and writes a new
   * audit entry marking the revert.
   *
   * Not available for CREATE logs (returns 400).
   */
  revertToLog: (vendorId: string, logId: string): Promise<Vendor> =>
    apiClient
      .post<Vendor>(`/vendors/${vendorId}/change-logs/${logId}/revert`)
      .then(r => r.data),

  importFromFiscalYear: (sourceFiscalYearId: string, targetFiscalYearId: string) =>
    apiClient.post<{ imported: number }>('/vendors/import', { sourceFiscalYearId, targetFiscalYearId }).then(r => r.data),
};

/** Shape returned by GET /vendors/:id/with-group */
export interface PartnerGroupDetail {
  id:               string;
  categoryId:       string;
  name:             string;
  color:            string | null;
  description:      string | null;
  baseCommPct:      number;
  fitMargin:        number;
  gitMargin:        number;
  commissionMargin: number;
  code:             string | null;
  sortOrder:        number;
}

/** Active vendor categories from inventory module */
export const fetchVendorCategories = () =>
  apiClient.get<VendorCategory[]>('/inventory/vendor-categories').then(r => r.data);

/** Inventory module helpers */
export const inventoryApi = {
  getRoomTypes: (): Promise<InventoryRoomTypeItem[]> =>
    apiClient.get('/inventory/room-types').then(r => r.data),

  getFinancialPolicy: () =>
    apiClient.get('/settings/financial-policy').then(r => r.data),

  listRoomTypes: (): Promise<InventoryRoomTypeItem[]> =>
    apiClient.get('/inventory/room-types?active=true').then(r => r.data),

  getUnits: () =>
    apiClient.get('/inventory/units').then(r => r.data).catch(() => []),

  getMealPlans: () =>
    apiClient.get('/inventory/meal-plans').then(r => r.data).catch(() => []),

  getPackageBases: () =>
    apiClient.get('/inventory/package-bases').then(r => r.data).catch(() => []),

  getAgents: (): Promise<InventoryAgentItem[]> =>
    apiClient.get('/inventory/agents').then(r => r.data).catch(() => []),

  // Phase 4 — Agent 360 view single-record fetch (same enrichment as the list).
  getAgent: (id: string): Promise<AgentDetail> =>
    apiClient.get(`/inventory/agents/${id}`).then(r => r.data),

  getVehicleTypes: () =>
    apiClient.get('/inventory/vehicle-types').then(r => r.data).catch(() => []),

  getTransportServices: () =>
    apiClient.get('/inventory/transport-services').then(r => r.data).catch(() => []),

  getTransportVendorRates: (vendorId: string) =>
  apiClient.get<any>(`/vendors/${vendorId}`).then(r => r.data?.transportVendorRates ?? []).catch(() => []),

  replaceTransportVendorRates: (vendorId: string, rates: any[]) =>
    apiClient.patch(`/vendors/${vendorId}`, { transportVendorRates: rates }).then(r => r.data),

  getRoadCaptains: (): Promise<{ id: string; name: string; phone?: string }[]> =>
    apiClient.get('/inventory/road-captains').then(r => r.data).catch(() => []),

  getVehicleConsultants: (): Promise<{ id: string; name: string; phone?: string }[]> =>
    apiClient.get('/inventory/sales-persons').then(r => r.data).catch(() => []),

  getUSDRate: async (): Promise<number | null> => {
    try {
      const fyRes       = await apiClient.get<any[]>('/settings/fiscal-years');
      const fiscalYears = Array.isArray(fyRes.data) ? fyRes.data : [];

      const bestFY =
        fiscalYears.find(fy => fy.isActive && !fy.isClosed) ??
        fiscalYears.find(fy => !fy.isClosed) ??
        fiscalYears.sort((a, b) =>
          new Date(b.startDateAd).getTime() - new Date(a.startDateAd).getTime()
        )[0];

      if (!bestFY) return null;

      const currRes    = await apiClient.get<any[]>('/settings/currency', {
        params: { fiscalYearId: bestFY.id },
      });
      const currencies = Array.isArray(currRes.data) ? currRes.data : [];
      const usd        = currencies.find(c => String(c.code ?? '').toUpperCase() === 'USD');
      return usd?.currentRateToNpr ? Number(usd.currentRateToNpr) : null;
    } catch {
      return null;
    }
  },
};

/** Agent item returned from inventory */
export interface InventoryAgentItem {
  id:        string;
  name:      string;
  currency:  string;
  markupPct: number;
  isActive:  boolean;
}

// Phase 4 — full record returned by GET /inventory/agents/:id, for the
// Agent 360 view. Superset of InventoryAgentItem (the list-row shape).
export interface AgentDetail extends InventoryAgentItem {
  agencyAddress: string | null;
  contactPerson: string | null;
  contactNumber: string | null;
  emailId: string | null;
  invoicingEmailId: string | null;
  invoicingCurrency: string;
  pricingType: 'default' | 'agent';
  creditFacility: boolean;
  creditTerms: string | null;
  invoicingTerms: string | null;
  paymentTerms: string | null;
  invoicingCompany: string | null;
  logoUrl: string | null;
  salesPerson: { id: string; name: string; email: string | null; phone: string | null } | null;
  salesPersons: { id: string; name: string; email: string | null; phone: string | null }[];
  createdAt: string;
}

export interface InventoryRoomTypeItem {
  id:        string;
  name:      string;
  capacity:  number | null;
  sortOrder: number;
  isActive:  boolean;
}

const ALLOWED_GROUP_FIELDS = new Set([
  'categoryId', 'name', 'color', 'description',
  'baseCommPct', 'fitMargin', 'gitMargin', 'commissionMargin', 'code',
  'partnerType', 'markupPercentage', 'serviceType', 'airlineType',
  'fuelSurcharge', 'airportTax', 'isUsd',
]);

function sanitizeGroupPayload(g: any): Record<string, any> {
  return Object.fromEntries(
    Object.entries(g).filter(([k]) => ALLOWED_GROUP_FIELDS.has(k)),
  );
}

export const partnerGroupApi = {
  listAll: () =>
    apiClient.get('/vendor-partner-groups').then(r => r.data),

  listByCat: (categoryId: string) =>
    apiClient
      .get('/vendor-partner-groups', { params: { categoryId } })
      .then(r => r.data),

  create: (payload: any) =>
    apiClient
      .post('/vendor-partner-groups', sanitizeGroupPayload(payload))
      .then(r => r.data),

  update: (id: string, payload: any) => {
    const { categoryId: _ignored, ...rest } = payload;
    return apiClient
      .patch(`/vendor-partner-groups/${id}`, sanitizeGroupPayload(rest))
      .then(r => r.data);
  },

  remove: (id: string) =>
    apiClient.delete(`/vendor-partner-groups/${id}`).then(() => undefined),

  saveAll: async (groupsByCatId: Record<string, any[]>): Promise<void> => {
    const promises: Promise<any>[] = [];
    for (const [catId, groups] of Object.entries(groupsByCatId)) {
      for (const g of groups) {
        if (String(g.id).startsWith('new-')) {
          const { id: _tempId, ...rest } = g;
          promises.push(
            apiClient.post('/vendor-partner-groups', sanitizeGroupPayload({ ...rest, categoryId: catId }))
          );
        } else {
          promises.push(
            apiClient.patch(`/vendor-partner-groups/${g.id}`, sanitizeGroupPayload(g))
          );
        }
      }
    }
    await Promise.all(promises);
  },
};