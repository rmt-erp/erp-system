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
    apiClient.delete(`/vendors/${id}`).then(() => undefined),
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

// ── Fields the backend DTO allows on CreatePartnerGroupDto / UpdatePartnerGroupDto ──
// (category is NOT in the DTO — it's resolved server-side from categoryId)
const ALLOWED_GROUP_FIELDS = new Set([
  'categoryId', 'name', 'color', 'description',
  'baseCommPct', 'payTermsDays', 'creditLimitNpr', 'code',
]);

/**
 * Strip any fields the backend DTO doesn't know about.
 * The server has ValidationPipe({ forbidNonWhitelisted: true }) so sending extra
 * properties like id, sortOrder, createdAt, updatedAt, deletedAt, or category
 * causes a 400 "property X should not exist" error.
 */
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
    apiClient.get('/vendor-partner-groups', { params: { categoryId } }).then(r => r.data),

  create: (payload: any) =>
    // FIX: sanitize before sending — strip id, sortOrder, timestamps, category relation
    apiClient.post('/vendor-partner-groups', sanitizeGroupPayload(payload)).then(r => r.data),

  update: (id: string, payload: any) =>
    // FIX: sanitize before sending
    apiClient.patch(`/vendor-partner-groups/${id}`, sanitizeGroupPayload(payload)).then(r => r.data),

  remove: (id: string) =>
    apiClient.delete(`/vendor-partner-groups/${id}`).then(() => undefined),

  /**
   * Bulk save: upserts all groups across all categories.
   *
   * FIX 1: For NEW groups (id starts with "new-"), strip the local id and all
   *   server-only fields before POSTing.
   * FIX 2: For EXISTING groups, use sanitizeGroupPayload so that sortOrder,
   *   createdAt, updatedAt, deletedAt, and the `category` relation object are
   *   never sent — the backend rejects them with "property X should not exist".
   */
  saveAll: async (groupsByCatId: Record<string, any[]>) => {
    const existing = await apiClient.get('/vendor-partner-groups').then(r => r.data as any[]);
    const existingIds = new Set(existing.map((g: any) => g.id));
    const promises: Promise<any>[] = [];

    for (const [catId, groups] of Object.entries(groupsByCatId)) {
      for (const g of groups) {
        if (g.id.startsWith('new-')) {
          // New group — POST with sanitized payload (no local id) and explicit categoryId
          const payload = sanitizeGroupPayload({ ...g, categoryId: catId });
          promises.push(apiClient.post('/vendor-partner-groups', payload));
        } else if (existingIds.has(g.id)) {
          // Existing group — PATCH with only DTO-allowed fields
          const payload = sanitizeGroupPayload(g);
          promises.push(apiClient.patch(`/vendor-partner-groups/${g.id}`, payload));
        }
      }
    }

    return Promise.all(promises);
  },
};