// lib/api/activitiesApi.ts
import { apiClient } from './client';
import type {
  Activity,
  ActivityQuery,
  CreateActivityPayload,
  UpdateActivityPayload,
  TimelineResponse,
  DueTask,
} from '../../app/types/crm-activity';

export const activitiesApi = {
  list: (query?: ActivityQuery) =>
    apiClient.get<{ data: Activity[]; meta?: any }>('/crm/activities', { params: query }).then((r) => r.data),

  /** Current user's due/overdue tasks, with customer/lead name attached — drop straight into a dashboard widget. */
  due: () => apiClient.get<DueTask[]>('/crm/activities/due').then((r) => r.data),

  get: (id: string) => apiClient.get<Activity>(`/crm/activities/${id}`).then((r) => r.data),

  create: (payload: CreateActivityPayload) =>
    apiClient.post<Activity>('/crm/activities', payload).then((r) => r.data),

  update: (id: string, payload: UpdateActivityPayload) =>
    apiClient.patch<Activity>(`/crm/activities/${id}`, payload).then((r) => r.data),

  complete: (id: string, outcome?: string) =>
    apiClient.patch<Activity>(`/crm/activities/${id}/complete`, { outcome }).then((r) => r.data),

  remove: (id: string) => apiClient.delete(`/crm/activities/${id}`).then(() => undefined),
};

export const timelineApi = {
  /** Merged tasks + calls + emails feed for a customer, lead, or agent, newest first. */
  get: (type: 'customer' | 'lead' | 'agent', id: string) =>
    apiClient.get<TimelineResponse>(`/crm/timeline/${type}/${id}`).then((r) => r.data),
};

export const communicationsApi = {
  getByCustomer: (customerId: string, page = 1, limit = 20) =>
    apiClient
      .get(`/crm/communications/customer/${customerId}`, { params: { page, limit } })
      .then((r) => r.data),

  getByLead: (leadId: string, page = 1, limit = 20) =>
    apiClient.get(`/crm/communications/lead/${leadId}`, { params: { page, limit } }).then((r) => r.data),

  getByAgent: (agentId: string, page = 1, limit = 20) =>
    apiClient.get(`/crm/communications/agent/${agentId}`, { params: { page, limit } }).then((r) => r.data),

  logCall: (payload: { customerId?: string; leadId?: string; agentId?: string; duration: number; outcome: string; notes?: string }) =>
    apiClient.post('/crm/communications/log-call', payload).then((r) => r.data),

  // No logEmail here anymore — real sent emails are pulled automatically
  // from emailLogApi (see TImeLIneFeed.tsx's emailLogEvents()) instead of
  // being manually logged.
};