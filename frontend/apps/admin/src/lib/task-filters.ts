import type { BookingTaskStatus } from '@/lib/api/bookingApi';

/**
 * Shared filter logic for the booking Communication tab and the My Tasks page, so both filter the same way.
 *
 * Statuses (BookingTaskStatus): todo, in_progress, confirmed, waitlisted, not_confirmed → UNRESOLVED;
 * done → RESOLVED; cancelled → CANCELLED. "Unresolved" = anything that is neither resolved nor cancelled.
 */

export type TaskStatusFilter =
  | 'all'
  | 'unresolved'
  | 'resolved'
  | 'cancelled'
  | 'todo'
  | 'in_progress'
  | 'confirmed'
  | 'waitlisted'
  | 'not_confirmed';

export interface TaskStatusFilterOption {
  value: TaskStatusFilter;
  label: string;
}

const OPEN_STATUS_OPTIONS: TaskStatusFilterOption[] = [
  { value: 'todo', label: 'To do' },
  { value: 'in_progress', label: 'On going' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'waitlisted', label: 'Waitlisted' },
  { value: 'not_confirmed', label: 'Not able to confirm' },
];

/** Options for the Tasks tab (which only lists unresolved tasks): every unresolved status. */
export const TASKS_TAB_STATUS_OPTIONS: TaskStatusFilterOption[] = [
  { value: 'all', label: 'All statuses' },
  ...OPEN_STATUS_OPTIONS,
];

/** Options for the History tab (which lists every task). */
export const HISTORY_TAB_STATUS_OPTIONS: TaskStatusFilterOption[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'unresolved', label: 'Unresolved (all)' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'cancelled', label: 'Cancelled' },
  ...OPEN_STATUS_OPTIONS,
];

/** Is `filter` offered on the Tasks tab? (If not, it must be reset when the user switches to that tab.) */
export const isTasksTabStatusFilter = (f: TaskStatusFilter): boolean =>
  TASKS_TAB_STATUS_OPTIONS.some((o) => o.value === f);

export function taskStatusMatches(filter: TaskStatusFilter, status: BookingTaskStatus): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'unresolved':
      return status !== 'done' && status !== 'cancelled';
    case 'resolved':
      return status === 'done';
    case 'cancelled':
      return status === 'cancelled';
    default:
      return status === filter;
  }
}

// ── Date ─────────────────────────────────────────────────────────────────────

export type TaskDatePreset = 'any' | 'today' | '7d' | '30d' | 'custom';

export interface TaskDateFilter {
  preset: TaskDatePreset;
  /** yyyy-MM-dd, used when preset is 'custom' */
  from: string;
  /** yyyy-MM-dd, used when preset is 'custom' */
  to: string;
}

export const DEFAULT_TASK_DATE_FILTER: TaskDateFilter = { preset: 'any', from: '', to: '' };

export const TASK_DATE_PRESETS: { value: TaskDatePreset; label: string }[] = [
  { value: 'any', label: 'Any date' },
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'custom', label: 'Custom range…' },
];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** yyyy-MM-dd → local midnight (ms), or null when empty / invalid. */
function parseDay(v: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
}

/** True when the task's creation timestamp falls inside the chosen date range (local time, inclusive). */
export function taskDateMatches(iso: string | null | undefined, f: TaskDateFilter, now = new Date()): boolean {
  if (f.preset === 'any') return true;
  const t = iso ? new Date(iso).getTime() : NaN;
  if (Number.isNaN(t)) return false;
  const DAY = 24 * 60 * 60 * 1000;
  const today = startOfDay(now);
  if (f.preset === 'today') return t >= today && t < today + DAY;
  if (f.preset === '7d') return t >= today - 6 * DAY && t < today + DAY;
  if (f.preset === '30d') return t >= today - 29 * DAY && t < today + DAY;
  // custom — either end may be left open
  const from = parseDay(f.from);
  const to = parseDay(f.to);
  if (from !== null && t < from) return false;
  if (to !== null && t >= to + DAY) return false;
  return true;
}

export const isDateFilterActive = (f: TaskDateFilter): boolean =>
  f.preset !== 'any' && (f.preset !== 'custom' || !!f.from || !!f.to);