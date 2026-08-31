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

export const notificationsApi = {
  list: (limit?: number) =>
    apiClient.get<AppNotification[]>('/notifications', { params: limit ? { limit } : undefined }).then((r) => r.data),

  unreadCount: () =>
    apiClient.get<{ count: number }>('/notifications/unread-count').then((r) => r.data.count),

  markRead: (id: string) => apiClient.patch(`/notifications/${id}/read`).then((r) => r.data),

  markAllRead: () => apiClient.patch('/notifications/read-all').then((r) => r.data),
};