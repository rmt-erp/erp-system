// lib/api/serviceApi.ts
import { apiClient } from './client';

// ── Types ─────────────────────────────────────────────────────────────────────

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
  airlineServices?:    any[] | null;
  additionalProducts?:   any[] | null;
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
  airlineServices?:    any[];
  additionalProducts?:   any[];
}

export type UpdateServicePayload = Partial<CreateServicePayload>;

export interface ServiceQuery {
  search?:     string;
  categoryId?: string;
  status?:     string;
}

// ── API ───────────────────────────────────────────────────────────────────────

export const serviceApi = {
  list: (query?: ServiceQuery) =>
    apiClient.get<Service[]>('/services', { params: query }).then(r => r.data),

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
};

// ── Shared inventory helpers (reused by service add/edit pages) ───────────────
// These still call inventory endpoints which are shared infrastructure.

export const serviceInventoryApi = {
  getVehicleTypes: () =>
    apiClient.get('/inventory/vehicle-types').then(r => r.data).catch(() => []),

  getTransportServices: () =>
    apiClient.get('/inventory/transport-services').then(r => r.data).catch(() => []),

  getUSDRate: async (): Promise<number | null> => {
    try {
      const fyRes       = await apiClient.get<any[]>('/settings/fiscal-years');
      const fiscalYears = Array.isArray(fyRes.data) ? fyRes.data : [];

      const bestFY =
        fiscalYears.find(fy => fy.isActive && !fy.isClosed) ??
        fiscalYears.find(fy => !fy.isClosed) ??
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

// ── Vendor-category + partner-group helpers ───────────────────────────────────
// Services use the same vendor_categories and vendor_partner_groups tables.

export const fetchServiceCategories = () =>
  apiClient.get<{ id: string; name: string; isActive: boolean }[]>('/inventory/vendor-categories')
    .then(r => r.data);

export const servicePartnerGroupApi = {
  listByCat: (categoryId: string) =>
    apiClient
      .get('/vendor-partner-groups', { params: { categoryId } })
      .then(r => r.data),
};