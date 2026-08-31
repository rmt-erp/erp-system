// lib/api/crmAnalyticsApi.ts
import { apiClient } from './client';
import type { CrmAnalytics, UpcomingReminders } from '../../app/types/crm-analytics';

export const crmAnalyticsApi = {
  get: () => apiClient.get<CrmAnalytics>('/crm/analytics').then((r) => r.data),

  getReminders: () => apiClient.get<UpcomingReminders>('/crm/analytics/reminders').then((r) => r.data),
};