import { apiClient } from './client';
import type { BookingTaskPriority, BookingTaskStatus } from './bookingApi';
import type { TaskAssignee } from './bookingTasksApi';

/**
 * Cross-booking task inbox ("My Tasks"). The backend only ever returns tasks
 * the signed-in user created or is assigned to — see MyTasksController.
 */

export type MyTaskRelation = 'assigned_to_me' | 'assigned_by_me' | 'both';

export interface MyTask {
  id: string;
  bookingId: string;
  bookingNumber: string | null;
  customerName: string | null;
  title: string;
  description: string | null;
  status: BookingTaskStatus;
  priority: BookingTaskPriority;
  departmentNames: string[];
  assignees: TaskAssignee[];
  authorId: string | null;
  authorName: string | null;
  relation: MyTaskRelation;
  replyCount: number;
  lastReplyAt: string | null;
  /** Someone else did something on this task since the user last opened it. */
  unseen: boolean;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface MyTasksSummary {
  total: number;
  /** To do + in progress. */
  open: number;
  /** Tasks with activity the user hasn't looked at yet. */
  unseen: number;
}

export const myTasksApi = {
  list: () => apiClient.get<MyTask[]>('/my-tasks').then((r) => r.data),
  summary: () => apiClient.get<MyTasksSummary>('/my-tasks/summary').then((r) => r.data),
};

/** Where clicking a task should go: the booking's Communication tab with that task opened. */
export const taskHref = (t: Pick<MyTask, 'bookingId' | 'id'>) =>
  `/bookings/${t.bookingId}?tab=communication&task=${t.id}`;