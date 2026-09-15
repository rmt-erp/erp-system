// lib/api/notificationsApi.ts
import { apiClient } from './client';

export interface AppNotification {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string | null;
  link: string | null;
  isRead: boolean;
  createdAt: string;
}

/** Shape returned by the admin-wide feed — same fields, plus who it was sent to. */
export interface AdminAppNotification extends AppNotification {
  recipientName: string | null;
  recipientEmail: string | null;
}

export const notificationsApi = {
  list: (limit?: number, offset?: number) =>
    apiClient
      .get<AppNotification[]>('/notifications', {
        params: { ...(limit ? { limit } : {}), ...(offset ? { offset } : {}) },
      })
      .then((r) => r.data),

  count: () => apiClient.get<{ count: number }>('/notifications/count').then((r) => r.data.count),

  unreadCount: () =>
    apiClient.get<{ count: number }>('/notifications/unread-count').then((r) => r.data.count),

  markRead: (id: string) => apiClient.patch(`/notifications/${id}/read`).then((r) => r.data),

  markAllRead: () => apiClient.patch('/notifications/read-all').then((r) => r.data),

  // ── Admin-wide feed (super_admin/admin only — see NotificationsController#listAllForAdmin) ──
  // Every user's notifications, not just the caller's own — backs the
  // dashboard's Recent Comments widget for admin roles so they see comment
  // activity across the whole office, not only threads they personally
  // participated in.
  listAllForAdmin: (limit?: number, offset?: number) =>
    apiClient
      .get<AdminAppNotification[]>('/notifications/admin/all', {
        params: { ...(limit ? { limit } : {}), ...(offset ? { offset } : {}) },
      })
      .then((r) => r.data),

  countAllForAdmin: () =>
    apiClient.get<{ count: number }>('/notifications/admin/count').then((r) => r.data.count),
};