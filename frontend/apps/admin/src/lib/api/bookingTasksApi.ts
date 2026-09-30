import { apiClient } from './client';
import type { BookingTask, BookingTaskPriority } from './bookingApi';

/**
 * Department-routed, multi-assignee task chat on a booking (Communication tab).
 * Kept in its own file so bookingApi.ts stays untouched — this extends the
 * existing BookingTask shape with the new fields.
 */

export interface TaskAssignee {
  id: string;
  name: string;
  email: string | null;
}

export interface BookingTaskItem extends BookingTask {
  departmentIds: string[];
  departmentNames: string[];
  assignees: TaskAssignee[];
  resolvedById: string | null;
  resolvedByName: string | null;
  /** Number of chat messages (system lines not counted). */
  replyCount: number;
  lastReplyAt: string | null;
}

export interface BookingTaskReply {
  id: string;
  taskId: string;
  bookingId: string;
  /** 'message' = typed by a person, 'system' = event line ("X marked this task as resolved"). */
  kind: 'message' | 'system';
  message: string;
  authorId: string | null;
  authorName: string | null;
  authorEmail: string | null;
  createdAt: string;
}

export interface TaskDepartmentOption {
  id: string;
  name: string;
  code: string;
  color: string | null;
}

export interface TaskUserOption {
  id: string;
  name: string;
  email: string;
  departmentId: string | null;
}

export interface TaskOptions {
  departments: TaskDepartmentOption[];
  users: TaskUserOption[];
}

export interface CreateBookingTaskPayload {
  departmentIds: string[];
  description: string;
  priority?: BookingTaskPriority;
  assigneeIds?: string[];
}

const base = (bookingId: string) => `/bookings/${bookingId}/tasks`;

export const bookingTasksApi = {
  list: (bookingId: string) =>
    apiClient.get<BookingTaskItem[]>(base(bookingId)).then((r) => r.data),

  options: (bookingId: string) =>
    apiClient.get<TaskOptions>(`${base(bookingId)}/options`).then((r) => r.data),

  create: (bookingId: string, payload: CreateBookingTaskPayload) =>
    apiClient.post<BookingTaskItem>(base(bookingId), payload).then((r) => r.data),

  remove: (bookingId: string, id: string) =>
    apiClient.delete<{ success: true }>(`${base(bookingId)}/${id}`).then((r) => r.data),

  listReplies: (bookingId: string, id: string) =>
    apiClient.get<BookingTaskReply[]>(`${base(bookingId)}/${id}/replies`).then((r) => r.data),

  addReply: (bookingId: string, id: string, message: string) =>
    apiClient.post<BookingTaskReply>(`${base(bookingId)}/${id}/replies`, { message }).then((r) => r.data),

  resolve: (bookingId: string, id: string) =>
    apiClient.patch<BookingTask>(`${base(bookingId)}/${id}/resolve`, {}).then((r) => r.data),

  reopen: (bookingId: string, id: string) =>
    apiClient.patch<BookingTask>(`${base(bookingId)}/${id}/reopen`, {}).then((r) => r.data),
};