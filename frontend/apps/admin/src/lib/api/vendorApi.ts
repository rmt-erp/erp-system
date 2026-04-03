// lib/api/vendorApi.ts
import { apiClient } from './client';
import type {
  Vendor, VendorCategory, CategoryStat,
  CreateVendorPayload, UpdateVendorPayload, VendorQuery,
} from '../../app/types/vendor';

export const vendorApi = {
  list: (query?: VendorQuery) =>
    apiClient.get<Vendor[]>('/vendors', { params: query }).then(r => r.data),

  get: (id: string) =>
    apiClient.get<Vendor>(`/vendors/${id}`).then(r => r.data),

  /**
   * Returns { vendor, partnerGroup } — use this on the detail page so you
   * get fitMargin / gitMargin / commissionMargin from the group in one call.
   */
  getWithGroup: (id: string) =>
    apiClient
      .get<{ vendor: Vendor; partnerGroup: PartnerGroupDetail | null }>(`/vendors/${id}/with-group`)
      .then(r => r.data),

  stats: () =>
    apiClient.get<CategoryStat[]>('/vendors/stats').then(r => r.data),

  create: (payload: CreateVendorPayload) =>
    apiClient.post<Vendor>('/vendors', payload).then(r => r.data),

  update: (id: string, payload: UpdateVendorPayload) =>
    apiClient.patch<Vendor>(`/vendors/${id}`, payload).then(r => r.data),

  remove: (id: string) =>
    apiClient.delete(`/vendors/${id}`).then(() => undefined),
};

/** Shape returned by GET /vendors/:id/with-group */
export interface PartnerGroupDetail {
  id: string;
  categoryId: string;
  name: string;
  color: string | null;
  description: string | null;
  baseCommPct: number;
  fitMargin: number;
  gitMargin: number;
  commissionMargin: number;
  code: string | null;
  sortOrder: number;
}

/** Active vendor categories from inventory module */
export const fetchVendorCategories = () =>
  apiClient.get<VendorCategory[]>('/inventory/vendor-categories').then(r => r.data);

/** Inventory module helpers — room types, financial policy, package bases, agents */
export const inventoryApi = {
  getRoomTypes: () =>
    apiClient.get('/inventory/room-types').then(r => r.data),

  getFinancialPolicy: () =>
    apiClient.get('/settings/financial-policy').then(r => r.data),

  listRoomTypes: () =>
    apiClient.get(`/inventory/room-types?active=true`)
      .then(r => r.data),

  getUnits: () =>
    apiClient.get('/inventory/units').then(r => r.data).catch(() => []),

  getMealPlans: () =>
    apiClient.get('/inventory/meal-plans').then(r => r.data).catch(() => []),

  /** Fetch package pricing bases defined in Inventory Setup */
  getPackageBases: () =>
    apiClient.get('/inventory/package-bases').then(r => r.data).catch(() => []),

  /** Fetch travel agents defined in Inventory Setup */
  getAgents: (): Promise<InventoryAgentItem[]> =>
    apiClient.get('/inventory/agents').then(r => r.data).catch(() => []),

  getUSDRate: async (): Promise<number | null> => {
    try {
      // Step 1: get all fiscal years and pick the best one
      const fyRes = await apiClient.get<any[]>('/settings/fiscal-years');
      const fiscalYears: any[] = Array.isArray(fyRes.data) ? fyRes.data : [];

      // Prefer active → not closed → most recent by startDateAd
      const bestFY =
        fiscalYears.find(fy => fy.isActive && !fy.isClosed) ??
        fiscalYears.find(fy => !fy.isClosed) ??
        fiscalYears.sort((a, b) =>
          new Date(b.startDateAd).getTime() - new Date(a.startDateAd).getTime()
        )[0];

      if (!bestFY) return null;

      // Step 2: get currencies with rates for that fiscal year
      const currRes = await apiClient.get<any[]>('/settings/currency', {
        params: { fiscalYearId: bestFY.id },
      });

      const currencies: any[] = Array.isArray(currRes.data) ? currRes.data : [];
      const usd = currencies.find(c => String(c.code ?? '').toUpperCase() === 'USD');

      return usd?.currentRateToNpr ? Number(usd.currentRateToNpr) : null;
    } catch {
      return null;
    }
  },
};

/** Agent item returned from inventory */
export interface InventoryAgentItem {
  id: string;
  name: string;
  currency: string;
  markupPct: number;
  isActive: boolean;
}

// ── Fields the backend DTO allows on CreatePartnerGroupDto / UpdatePartnerGroupDto ──
const ALLOWED_GROUP_FIELDS = new Set([
  'categoryId', 'name', 'color', 'description',
  'baseCommPct', 'fitMargin', 'gitMargin', 'commissionMargin', 'code',
]);

function sanitizeGroupPayload(g: any): Record<string, any> {
  return Object.fromEntries(
    Object.entries(g).filter(([k]) => ALLOWED_GROUP_FIELDS.has(k)),
  );
}

/** Partner groups API */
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
          const payload = sanitizeGroupPayload({ ...rest, categoryId: catId });
          promises.push(apiClient.post('/vendor-partner-groups', payload));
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