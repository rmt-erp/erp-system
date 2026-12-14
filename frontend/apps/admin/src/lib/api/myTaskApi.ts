import { apiClient } from './client';
import type { BookingTaskPriority, BookingTaskStatus } from './bookingApi';
import type { TaskAssignee } from './bookingTasksApi';
import { communicationTaskHref, isTaskSection, sectionTaskHref, type ItineraryScope, type TaskSection } from '../task-sections';

/**
 * Cross-booking task inbox ("My Tasks"). The backend only ever returns tasks
 * the signed-in user created or is assigned to — see MyTasksController.
 */

export type MyTaskRelation = 'assigned_to_me' | 'assigned_by_me' | 'both';

export interface MyTaskActivity {
  message: string;
  authorName: string | null;
  at: string;
  /** The signed-in user wrote it themselves. */
  byMe: boolean;
  kind: 'message' | 'system';
}

export interface MyTask {
  id: string;
  bookingId: string;
  bookingNumber: string | null;
  customerName: string | null;
  /** 'block' = room block held for an agent; 'standard' = normal booking. Optional so an older API response still type-checks. */
  bookingType?: 'standard' | 'block' | null;
  /** The booking's file name (bookingNumber is the QT number once it exists). */
  bookingFileName?: string | null;
  /** The booking's primary itinerary and its (combined) title. */
  bookingItineraryId?: string | null;
  bookingItineraryTitle?: string | null;
  /** The booking's arrival (departure) date, yyyy-MM-dd. Optional so an older API response still type-checks. */
  bookingDepartureDate?: string | null;
  title: string;
  description: string | null;
  status: BookingTaskStatus;
  priority: BookingTaskPriority;
  /** Itinerary-table band this task was assigned from ("Assign Task"), or null for an ordinary task. */
  section: TaskSection | null;
  /** Multi-package bookings: the itinerary a section request was sent for (null = whole booking). */
  itineraryId: string | null;
  itineraryTitle: string | null;
  /** Which half of the booking's Itinerary tab the task was assigned from (null / missing = main). */
  itineraryScope?: ItineraryScope | null;
  dueDate: string | null;
  departmentNames: string[];
  assignees: TaskAssignee[];
  authorId: string | null;
  authorName: string | null;
  relation: MyTaskRelation;
  replyCount: number;
  lastReplyAt: string | null;
  /**
   * Newest line of the task's thread — a chat message or a system line such as
   * "Priya changed Hotel Yak & Yeti status: Pending → Confirmed". Null for a task with no thread lines yet.
   */
  lastActivity: MyTaskActivity | null;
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

/**
 * Department reminder that is not tied to a booking — today the Transport department's monthly
 * "Transport allocation reminder" (created on the 10th of every month). Any Transport member can resolve it.
 */
export interface TransportReminder {
  id: string;
  kind: string;
  /** 'YYYY-MM' */
  period: string;
  /** e.g. "December 2026" */
  periodLabel: string;
  title: string;
  message: string | null;
  createdAt: string;
  resolvedAt: string | null;
  resolvedByName: string | null;
}

export const TRANSPORT_REMINDERS_KEY = ['my-tasks', 'reminders'] as const;

export const myTasksApi = {
  list: () => apiClient.get<MyTask[]>('/my-tasks').then((r) => r.data),
  summary: () => apiClient.get<MyTasksSummary>('/my-tasks/summary').then((r) => r.data),
  reminders: () => apiClient.get<TransportReminder[]>('/my-tasks/reminders').then((r) => r.data),
  resolveReminder: (id: string) =>
    apiClient.patch<TransportReminder>(`/my-tasks/reminders/${id}/resolve`).then((r) => r.data),
};

/**
 * Where clicking a task should go: a section ("Assign Task") task opens the booking's Itinerary tab
 * at the exact band it was assigned from; any other task opens its chat on the Communication tab.
 */
export const taskHref = (t: Pick<MyTask, 'bookingId' | 'id' | 'section'> & { itineraryScope?: ItineraryScope | null }) =>
  isTaskSection(t.section)
    ? sectionTaskHref(t.bookingId, t.section, t.id, t.itineraryScope)
    : communicationTaskHref(t.bookingId, t.id);

/**
 * The itinerary a task belongs to, for tasks about block bookings: the one the request was sent for (multi-itinerary
 * blocks), otherwise the booking's own itinerary. Null when the booking was built without one.
 */
export const taskItinerary = (t: Pick<MyTask, 'itineraryId' | 'itineraryTitle' | 'bookingItineraryId' | 'bookingItineraryTitle'>) => ({
  id: t.itineraryId ?? t.bookingItineraryId ?? null,
  title: t.itineraryTitle ?? t.bookingItineraryTitle ?? null,
});

/**
 * Where clicking a task in My Tasks goes: the Bookings TABLE of the kind of booking the task is about —
 * a block booking opens the Block Booking table (straight to its itinerary's block bookings when known),
 * a normal booking opens the Confirm Booking table, anything else the All Bookings table.
 * (The list page reads ?view=all|confirm|block and ?itinerary=<id>.)
 */
export const taskTableHref = (
  t: Pick<MyTask, 'bookingType' | 'itineraryId' | 'itineraryTitle' | 'bookingItineraryId' | 'bookingItineraryTitle'>,
) => {
  if (t.bookingType === 'block') {
    const itinerary = taskItinerary(t).id;
    return itinerary ? `/bookings?view=block&itinerary=${encodeURIComponent(itinerary)}` : '/bookings?view=block';
  }
  if (t.bookingType === 'standard') return '/bookings?view=confirm';
  return '/bookings?view=all';
};