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
  stats: () =>
    apiClient.get<CategoryStat[]>('/vendors/stats').then(r => r.data),
  create: (payload: CreateVendorPayload) =>
    apiClient.post<Vendor>('/vendors', payload).then(r => r.data),
  update: (id: string, payload: UpdateVendorPayload) =>
    apiClient.patch<Vendor>(`/vendors/${id}`, payload).then(r => r.data),
  remove: (id: string) =>
    apiClient.delete(`/vendors/${id}`),
};

/** Active vendor categories from inventory module */
export const fetchVendorCategories = () =>
  apiClient.get<VendorCategory[]>('/inventory/vendor-categories').then(r => r.data);

/** Inventory module helpers — room types and financial policy */
export const inventoryApi = {
  getRoomTypes: () =>
    apiClient.get('/inventory/room-types').then(r => r.data),

  getFinancialPolicy: () =>
    apiClient.get('/settings/financial-policy').then(r => r.data),
};

/** Partner groups API */
export const partnerGroupApi = {
  listAll: () =>
    apiClient.get('/vendor-partner-groups').then(r => r.data),

  listByCat: (categoryId: string) =>
    apiClient.get('/vendor-partner-groups', { params: { categoryId } }).then(r => r.data),

  create: (payload: any) =>
    apiClient.post('/vendor-partner-groups', payload).then(r => r.data),

  update: (id: string, payload: any) =>
    apiClient.patch(`/vendor-partner-groups/${id}`, payload).then(r => r.data),

  remove: (id: string) =>
    apiClient.delete(`/vendor-partner-groups/${id}`),

  /** Bulk save: upserts all groups across all categories */
  saveAll: async (groupsByCatId: Record<string, any[]>) => {
    const existing = await apiClient.get('/vendor-partner-groups').then(r => r.data as any[]);
    const existingIds = new Set(existing.map((g: any) => g.id));
    const promises: Promise<any>[] = [];
    for (const [catId, groups] of Object.entries(groupsByCatId)) {
      for (const g of groups) {
        if (g.id.startsWith('new-')) {
          const { id: _id, ...rest } = g;
          promises.push(apiClient.post('/vendor-partner-groups', { ...rest, categoryId: catId }));
        } else if (existingIds.has(g.id)) {
          promises.push(apiClient.patch(`/vendor-partner-groups/${g.id}`, g));
        }
      }
    }
    return Promise.all(promises);
  },
};