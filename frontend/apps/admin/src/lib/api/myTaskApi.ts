import { apiClient } from './client';
import type { BookingTaskPriority, BookingTaskStatus } from './bookingApi';
import type { TaskAssignee } from './bookingTasksApi';
import { communicationTaskHref, isTaskSection, sectionTaskHref, type TaskSection } from '../task-sections';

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
  /** Itinerary-table band this task was assigned from ("Assign Task"), or null for an ordinary task. */
  section: TaskSection | null;
  /** Multi-package bookings: the itinerary a section request was sent for (null = whole booking). */
  itineraryId: string | null;
  itineraryTitle: string | null;
  dueDate: string | null;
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

/**
 * Where clicking a task should go: a section ("Assign Task") task opens the booking's Itinerary tab
 * at the exact band it was assigned from; any other task opens its chat on the Communication tab.
 */
export const taskHref = (t: Pick<MyTask, 'bookingId' | 'id' | 'section'>) =>
  isTaskSection(t.section) ? sectionTaskHref(t.bookingId, t.section, t.id) : communicationTaskHref(t.bookingId, t.id);