import { apiClient } from './client';
import type { BookingTask, BookingTaskPriority } from './bookingApi';
import type { ItineraryScope, TaskSection } from '../task-sections';
import type { VendorResponseStatus } from '../task-status';

export interface TaskAssignee {
  id: string;
  name: string;
  email: string | null;
}

export interface BookingTaskItem extends BookingTask {
  /** Itinerary-table band this task was assigned from ("Assign Task"); null for ordinary Communication-tab tasks. */
  section: TaskSection | null;
  /** Multi-package bookings: the itinerary this request was sent for; null = the whole booking. */
  itineraryId: string | null;
  itineraryTitle: string | null;
  /** Which half of the Itinerary tab it was assigned from. Missing / null (older tasks) = "main". */
  itineraryScope?: ItineraryScope | null;
  departmentIds: string[];
  departmentNames: string[];
  assignees: TaskAssignee[];
  resolvedById: string | null;
  resolvedByName: string | null;
  /** Number of chat messages (system lines not counted). */
  replyCount: number;
  lastReplyAt: string | null;
  /** Someone else did something on this task since the current user last opened it. Sent by the task list only. */
  unseen?: boolean;
}

/** What the Communication counters count: unresolved tasks the current user hasn't opened yet. */
export const isUnopenedTask = (t: BookingTaskItem) => !!t.unseen && t.status !== 'done' && t.status !== 'cancelled';

export interface BookingTaskReply {
  id: string;
  taskId: string;
  bookingId: string;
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

export interface AssignSectionTaskPayload {
  section: TaskSection;
  note?: string;
  priority?: BookingTaskPriority;
  /** yyyy-MM-dd */
  dueDate?: string;
  /** Multi-package bookings: send the request for ONE costing package. Omit for the whole booking. */
  itineraryId?: string;
  /** Main vs Additional booking itinerary — which Itinerary-tab half the task is assigned from. Omit = "main". */
  itineraryScope?: ItineraryScope;
  /** Only notify these department members; omit to notify the whole department. */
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

  assignSection: (bookingId: string, payload: AssignSectionTaskPayload) =>
    apiClient.post<BookingTaskItem>(`${base(bookingId)}/assign-section`, payload).then((r) => r.data),

  getOne: (bookingId: string, id: string) =>
    apiClient.get<BookingTaskItem>(`${base(bookingId)}/${id}`).then((r) => r.data),

  remove: (bookingId: string, id: string) =>
    apiClient.delete<{ success: true }>(`${base(bookingId)}/${id}`).then((r) => r.data),

  listReplies: (bookingId: string, id: string) =>
    apiClient.get<BookingTaskReply[]>(`${base(bookingId)}/${id}/replies`).then((r) => r.data),

  addReply: (bookingId: string, id: string, message: string) =>
    apiClient.post<BookingTaskReply>(`${base(bookingId)}/${id}/replies`, { message }).then((r) => r.data),

  resolve: (bookingId: string, id: string) =>
    apiClient.patch<BookingTask>(`${base(bookingId)}/${id}/resolve`, {}).then((r) => r.data),

  /** The vendor's answer — only the department the request was sent to may call this. */
  setVendorResponse: (bookingId: string, id: string, status: VendorResponseStatus, note?: string) =>
    apiClient
      .patch<BookingTask>(`${base(bookingId)}/${id}/vendor-response`, { status, note: note?.trim() || undefined })
      .then((r) => r.data),

  reopen: (bookingId: string, id: string) =>
    apiClient.patch<BookingTask>(`${base(bookingId)}/${id}/reopen`, {}).then((r) => r.data),
};