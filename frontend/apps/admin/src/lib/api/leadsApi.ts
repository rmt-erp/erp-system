// lib/api/leadsApi.ts
import { apiClient } from './client';
import type {
  Lead,
  LeadQuery,
  PaginatedLeads,
  LeadStats,
  CreateLeadPayload,
  UpdateLeadPayload,
} from '../../app/types/lead';
import type { LeadStatus, LeadTemperature } from '../../app/types/lead';

export const leadsApi = {
  list: (query?: LeadQuery) =>
    apiClient.get<PaginatedLeads>('/crm/leads', { params: query }).then((r) => r.data),

  get: (id: string) => apiClient.get<Lead>(`/crm/leads/${id}`).then((r) => r.data),

  stats: () => apiClient.get<LeadStats>('/crm/leads/stats').then((r) => r.data),

  create: (payload: CreateLeadPayload) =>
    apiClient.post<Lead>('/crm/leads', payload).then((r) => r.data),

  /** Uploads a guest's passport/ID scan; returns a URL to store on that guest's `passportScanUrl`. */
  uploadPassportScan: (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return apiClient
      .post<{ url: string }>('/crm/leads/upload/passport-scan', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data.url);
  },

  update: (id: string, payload: UpdateLeadPayload) =>
    apiClient.patch<Lead>(`/crm/leads/${id}`, payload).then((r) => r.data),

  updateStatus: (id: string, status: LeadStatus, reason?: string) =>
    apiClient.patch<Lead>(`/crm/leads/${id}/status`, { status, reason }).then((r) => r.data),

  assign: (id: string, assignedTo: string) =>
    apiClient.patch<Lead>(`/crm/leads/${id}/assign`, { assignedTo }).then((r) => r.data),

  convertToCustomer: (id: string, customerId: string) =>
    apiClient.post<Lead>(`/crm/leads/${id}/convert`, { customerId }).then((r) => r.data),

  remove: (id: string) => apiClient.delete(`/crm/leads/${id}`).then(() => undefined),

  // ── Bulk actions ───────────────────────────────────────────────────────────
  bulkAssign: (ids: string[], assignedTo: string) =>
    apiClient.patch<{ updated: number }>('/crm/leads/bulk/assign', { ids, assignedTo }).then((r) => r.data),

  bulkTemperature: (ids: string[], temperature: LeadTemperature) =>
    apiClient.patch<{ updated: number }>('/crm/leads/bulk/temperature', { ids, temperature }).then((r) => r.data),

  bulkStatus: (ids: string[], status: LeadStatus) =>
    apiClient.patch<{ updated: number }>('/crm/leads/bulk/status', { ids, status }).then((r) => r.data),

  bulkDelete: (ids: string[]) =>
    apiClient.post<{ deleted: number }>('/crm/leads/bulk/delete', { ids }).then((r) => r.data),

  // ── Communications (call/email log + timeline) ─────────────────────────────
  getCommunications: (leadId: string, page = 1, limit = 20) =>
    apiClient
      .get(`/crm/communications/lead/${leadId}`, { params: { page, limit } })
      .then((r) => r.data),

  logCall: (payload: { leadId: string; duration: number; outcome: string; notes?: string }) =>
    apiClient.post('/crm/communications/log-call', payload).then((r) => r.data),

  // No logEmail here anymore — a lead's sent emails are pulled automatically
  // from emailLogApi (see TImeLIneFeed.tsx's emailLogEvents()) instead of
  // being manually logged.
};

// Full customers CRUD (list/get/update/family/loyalty/segment/stats) now lives in
// ./customersApi — re-exported here so existing `import { customersApi } from
// '@/lib/api/leadsApi'` call sites keep working unchanged.
export { customersApi } from './customersApi';
import { customersApi } from './customersApi';

/**
 * Zoho-style "Convert" action: creates a Customer record from the lead's
 * contact details, then marks the lead as WON and links it to that
 * customer. Requires the lead to have an email and phone on file, since
 * CreateCustomerDto treats both as required.
 */
export const convertLeadToCustomer = async (lead: Lead) => {
  const customer = await customersApi.create({
    firstName: lead.firstName,
    lastName: lead.lastName || '-',
    email: lead.email || `${lead.leadNumber.toLowerCase()}@no-email.placeholder`,
    phone: lead.phone || '-',
  });
  return leadsApi.convertToCustomer(lead.id, customer.id);
};

export interface AppUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  avatarUrl?: string | null;
}

/** Lightweight user directory fetch, reused for the "Assigned to" filters/forms. */
export const usersApi = {
  list: () => apiClient.get<AppUser[]>('/users').then((r) => (Array.isArray(r.data) ? r.data : [])),
};