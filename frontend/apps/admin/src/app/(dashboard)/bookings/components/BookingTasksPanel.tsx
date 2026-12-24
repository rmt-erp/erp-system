'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban, BadgeCheck, Check, CheckCircle2, CheckSquare, ChevronDown, Circle, CircleDot, Hourglass, MessageSquare,
  Plus, RotateCcw, Search, Send, ShieldCheck, Trash2, X, XCircle,
} from 'lucide-react';
import type { BookingTaskPriority, BookingTaskStatus } from '@/lib/api/bookingApi';
import {
  bookingTasksApi,
  isUnopenedTask,
  type BookingTaskItem,
  type TaskDepartmentOption,
} from '@/lib/api/bookingTasksApi';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/use-auth';
import { useIsSuperAdmin } from '@/hooks/use-is-super-admin';
import { MY_TASKS_SUMMARY_KEY } from '@/hooks/use-my-task-summary';
import { extraSaleAmendHref, extraSaleVerifyHref, isExtraSaleAmendRequestTask, isExtraSaleAmendTask, isExtraSaleVerifyTask } from '@/lib/extra-sales-verification';
import { Can } from '@/components/can';
import { isTaskSection, TASK_SECTION_CHIP, TASK_SECTION_LABEL } from '@/lib/task-sections';
import {
  DEFAULT_TASK_DATE_FILTER, HISTORY_TAB_STATUS_OPTIONS, TASKS_TAB_STATUS_OPTIONS, TASK_DATE_PRESETS,
  isDateFilterActive, isTasksTabStatusFilter, taskDateMatches, taskStatusMatches,
  type TaskDateFilter, type TaskDatePreset, type TaskStatusFilter,
} from '@/lib/task-filters';
import { VendorResponseControl } from './VendorResponseControl';

// ── Small helpers ───────────────────────────────────────────────────────────

function timeAgo(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.max(0, Math.round(diffMs / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

function initials(name: string) {
  return (
    name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join('') || '?'
  );
}

/** Tinted chip style from a department's hex colour; undefined → neutral classes apply. */
function chipStyle(color?: string | null): React.CSSProperties | undefined {
  if (color && /^#[0-9a-fA-F]{6}$/.test(color)) {
    return { backgroundColor: `${color}1A`, color, borderColor: `${color}55` };
  }
  return undefined;
}

const STATUS_META: Record<BookingTaskStatus, { label: string; icon: typeof Circle; className: string; badge: string }> = {
  todo: { label: 'To do', icon: Circle, className: 'text-slate-400', badge: 'bg-slate-100 text-slate-500' },
  in_progress: { label: 'On going', icon: CircleDot, className: 'text-blue-500', badge: 'bg-blue-50 text-blue-600' },
  confirmed: { label: 'Confirmed', icon: BadgeCheck, className: 'text-emerald-500', badge: 'bg-emerald-50 text-emerald-700' },
  waitlisted: { label: 'Waitlisted', icon: Hourglass, className: 'text-amber-500', badge: 'bg-amber-50 text-amber-700' },
  not_confirmed: { label: 'Not able to confirm', icon: Ban, className: 'text-rose-500', badge: 'bg-rose-50 text-rose-700' },
  done: { label: 'Resolved', icon: CheckCircle2, className: 'text-emerald-500', badge: 'bg-emerald-50 text-emerald-600' },
  cancelled: { label: 'Cancelled', icon: XCircle, className: 'text-slate-300', badge: 'bg-slate-100 text-slate-400' },
};

export const PRIORITY_META: Record<BookingTaskPriority, { label: string; className: string }> = {
  low: { label: 'Low', className: 'bg-slate-100 text-slate-500' },
  medium: { label: 'Medium', className: 'bg-blue-50 text-blue-600' },
  high: { label: 'High', className: 'bg-amber-50 text-amber-700' },
  urgent: { label: 'Urgent', className: 'bg-rose-50 text-rose-600' },
};

const isClosed = (s: BookingTaskStatus) => s === 'done' || s === 'cancelled';

// The History tab lists resolved and cancelled tasks only.
const CLOSED_STATUS_OPTIONS = HISTORY_TAB_STATUS_OPTIONS.filter((o) => ['all', 'resolved', 'cancelled'].includes(o.value));

// ── Searchable multi-select (departments / users) ───────────────────────────

export interface MultiOption {
  value: string;
  label: string;
  sublabel?: string;
  color?: string | null;
}

export function MultiSelect({
  options,
  selected,
  onChange,
  placeholder,
  searchPlaceholder,
  emptyText,
}: {
  options: MultiOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
  searchPlaceholder: string;
  emptyText: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const toggle = (value: string) =>
    onChange(selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value]);

  const selectedOptions = options.filter((o) => selected.includes(o.value));
  const q = query.trim().toLowerCase();
  const visible = q
    ? options.filter((o) => `${o.label} ${o.sublabel ?? ''}`.toLowerCase().includes(q))
    : options;

  return (
    <div ref={rootRef} className="relative">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((v) => !v);
          }
        }}
        className="flex min-h-[38px] w-full cursor-pointer flex-wrap items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left text-sm focus:border-blue-300 focus:outline-none"
      >
        {selectedOptions.length === 0 ? (
          <span className="text-slate-400">{placeholder}</span>
        ) : (
          selectedOptions.map((o) => (
            <span
              key={o.value}
              style={chipStyle(o.color)}
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700"
            >
              {o.label}
              <span
                role="button"
                aria-label={`Remove ${o.label}`}
                onClick={(e) => {
                  e.stopPropagation();
                  toggle(o.value);
                }}
                className="cursor-pointer opacity-60 hover:opacity-100"
              >
                <X className="h-3 w-3" />
              </span>
            </span>
          ))
        )}
        <ChevronDown className={`ml-auto h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </div>

      {open && (
        <div className="absolute z-30 mt-1 w-full overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
          <div className="flex items-center gap-2 border-b border-slate-100 px-2.5 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full bg-transparent text-xs outline-none placeholder:text-slate-400"
            />
            {selected.length > 0 && (
              <button
                type="button"
                onClick={() => onChange([])}
                className="shrink-0 text-[11px] font-medium text-slate-400 hover:text-slate-600"
              >
                Clear
              </button>
            )}
          </div>
          <div className="max-h-56 overflow-y-auto py-1">
            {visible.length === 0 ? (
              <p className="px-3 py-3 text-center text-xs text-slate-400">{emptyText}</p>
            ) : (
              visible.map((o) => {
                const on = selected.includes(o.value);
                return (
                  <button
                    key={o.value}
                    type="button"
                    onClick={() => toggle(o.value)}
                    className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left hover:bg-slate-50"
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        on ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white'
                      }`}
                    >
                      {on && <Check className="h-3 w-3" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-slate-800">{o.label}</span>
                      {o.sublabel && <span className="block truncate text-[11px] text-slate-400">{o.sublabel}</span>}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Chat thread on a single task ────────────────────────────────────────────

export function TaskThread({
  bookingId,
  task,
  currentUserId,
  canParticipate,
  onChanged,
  readOnly = false,
}: {
  bookingId: string;
  task: BookingTaskItem;
  currentUserId?: string;
  canParticipate: boolean;
  onChanged: () => void;
  readOnly?: boolean;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const repliesKey = ['booking-task-replies', bookingId, task.id];
  const { data: replies = [], isLoading, isFetchedAfterMount, isSuccess } = useQuery({
    queryKey: repliesKey,
    queryFn: () => bookingTasksApi.listReplies(bookingId, task.id),
    // Fetching the thread is what marks the task opened on the server, so never rely on a cached copy.
    refetchOnMount: 'always',
    // Only mounted while the task is expanded, so this "live chat" poll is scoped to what's open.
    refetchInterval: 5000,
  });

  // Opened: take it off the unopened counters straight away instead of waiting for the next list poll.
  useEffect(() => {
    if (!isFetchedAfterMount || !isSuccess || !task.unseen) return;
    qc.setQueryData<BookingTaskItem[]>(['booking-tasks', bookingId], (list) =>
      list?.map((t) => (t.id === task.id ? { ...t, unseen: false } : t)),
    );
    void qc.invalidateQueries({ queryKey: MY_TASKS_SUMMARY_KEY });
  }, [isFetchedAfterMount, isSuccess, task.unseen, task.id, bookingId, qc]);

  // Keep the newest message in view.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [replies.length]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: repliesKey });
    onChanged();
  };

  const send = async () => {
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    try {
      await bookingTasksApi.addReply(bookingId, task.id, message);
      setText('');
      refresh();
    } catch (e: any) {
      toast({ title: 'Failed to send reply', description: e?.response?.data?.message ?? e?.message, variant: 'destructive' });
    } finally {
      setSending(false);
    }
  };

  const runAction = async (fn: () => Promise<unknown>, failTitle: string) => {
    setBusy(true);
    try {
      await fn();
      refresh();
    } catch (e: any) {
      toast({ title: failTitle, description: e?.response?.data?.message ?? e?.message, variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };

  const closed = isClosed(task.status);
  const isCreator = !!currentUserId && task.authorId === currentUserId;

  return (
    <div className="border-t border-slate-200 bg-white/60 px-3 pb-3 pt-2.5">
      <div ref={scrollRef} className="max-h-72 space-y-2 overflow-y-auto pr-1">
        {isLoading && <div className="h-10 animate-pulse rounded-lg bg-slate-100" />}

        {!isLoading && replies.length === 0 && (
          <p className="py-4 text-center text-xs text-slate-400">No replies yet — start the conversation.</p>
        )}

        {replies.map((r) => {
          if (r.kind === 'system') {
            return (
              <p key={r.id} className="text-center text-[11px] text-slate-400">
                {r.message} · {timeAgo(r.createdAt)}
              </p>
            );
          }
          const mine = !!currentUserId && r.authorId === currentUserId;
          const name = r.authorName || r.authorEmail || 'Someone';
          return (
            <div key={r.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-3 py-2 ${mine ? 'rounded-br-md bg-blue-600 text-white' : 'rounded-bl-md border border-slate-200 bg-white text-slate-800'}`}>
                <p className={`text-[10px] font-semibold ${mine ? 'text-blue-100' : 'text-slate-400'}`}>
                  {mine ? 'You' : name} · {timeAgo(r.createdAt)}
                </p>
                <p className="mt-0.5 whitespace-pre-wrap break-words text-sm">{r.message}</p>
              </div>
            </div>
          );
        })}
      </div>

      {closed ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2">
          <p className="text-xs text-slate-500">
            {task.status === 'done'
              ? `Resolved${task.resolvedByName ? ` by ${task.resolvedByName}` : ''}${task.completedAt ? ` · ${timeAgo(task.completedAt)}` : ''}`
              : 'This task was cancelled'}
          </p>
          {canParticipate && !readOnly && (
            <button
              onClick={() => runAction(() => bookingTasksApi.reopen(bookingId, task.id), 'Failed to reopen task')}
              disabled={busy}
              className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            >
              <RotateCcw className="h-3 w-3" />
              Reopen
            </button>
          )}
        </div>
      ) : readOnly ? (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-400">
          This is a saved version of the booking — the conversation is view-only.
        </p>
      ) : canParticipate ? (
        <div className="mt-3 space-y-2">
          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder="Write a reply… (Enter to send, Shift+Enter for a new line)"
              className="min-h-[40px] flex-1 resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-300"
            />
            <button
              onClick={() => void send()}
              disabled={sending || !text.trim()}
              className="flex h-10 items-center gap-1 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
              {sending ? 'Sending…' : 'Send'}
            </button>
          </div>
          <div className="flex items-center justify-end gap-2">
            {/* Only the person who created the task can close it (the API enforces the same rule). */}
            {isCreator ? (
              <button
                onClick={() => runAction(() => bookingTasksApi.resolve(bookingId, task.id), 'Failed to resolve task')}
                disabled={busy}
                className="flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Mark resolved
              </button>
            ) : (
              <p className="text-[11px] text-slate-400">
                Only {task.authorName || 'the person who created this task'} can mark it resolved.
              </p>
            )}
          </div>
        </div>
      ) : (
        <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-400">
          View-only — you can follow this conversation, but only the person who assigned this task and the people
          it&apos;s assigned to can reply.
        </p>
      )}
    </div>
  );
}

// ── Panel ───────────────────────────────────────────────────────────────────

/**
 * Communication tab of the booking detail page. Each task is routed to one or
 * more departments, assigned to one or more users (all notified in-app — bell
 * and dashboard — and by email on assignment), and works like a small chat:
 * the assigner and assignees reply on the task; only the creator can mark it
 * resolved (anyone on it can reopen it). Backed by /bookings/:id/tasks (BookingTaskService).
 */
export function BookingTasksPanel({ bookingId, readOnly = false }: { bookingId: string; readOnly?: boolean }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const isSuperAdmin = useIsSuperAdmin();
  const qc = useQueryClient();
  const searchParams = useSearchParams();
  const linkedTaskId = searchParams?.get('task') ?? null;

  const [showComposer, setShowComposer] = useState(false);
  const [departmentIds, setDepartmentIds] = useState<string[]>([]);
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<BookingTaskPriority>('medium');
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [posting, setPosting] = useState(false);
  // Communication sub-tabs: "Tasks" = unresolved, "History" = resolved / cancelled. Search applies to the open tab.
  const [view, setView] = useState<'tasks' | 'history'>('tasks');
  const [search, setSearch] = useState('');
  // Filters (apply to whichever tab is open): status, and the date the task was created.
  const [statusFilter, setStatusFilter] = useState<TaskStatusFilter>('all');
  const [dateFilter, setDateFilter] = useState<TaskDateFilter>(DEFAULT_TASK_DATE_FILTER);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const handledLink = useRef<string | null>(null);

  const queryKey = ['booking-tasks', bookingId];

  const { data: tasks = [], isLoading, isError, error: listError, refetch } = useQuery({
    queryKey,
    queryFn: () => bookingTasksApi.list(bookingId),
    enabled: !!bookingId,
    refetchInterval: 20000,
  });

  // Departments (Settings → Departments) and users for the pickers.
  const { data: options } = useQuery({
    queryKey: ['booking-task-options', bookingId],
    queryFn: () => bookingTasksApi.options(bookingId),
    enabled: !!bookingId,
    staleTime: 5 * 60 * 1000,
  });

  const departments: TaskDepartmentOption[] = options?.departments ?? [];
  const deptById = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);

  const departmentOptions: MultiOption[] = departments.map((d) => ({ value: d.id, label: d.name, color: d.color }));
  // Only offer people from the selected department(s). With nothing selected yet
  // the full list is shown, so the picker never looks empty/broken.
  const visibleUsers = useMemo(() => {
    const all = options?.users ?? [];
    if (departmentIds.length === 0) return all;
    const selectedDepts = new Set(departmentIds);
    return all.filter((u) => !!u.departmentId && selectedDepts.has(u.departmentId));
  }, [options, departmentIds]);

  const userOptions: MultiOption[] = visibleUsers.map((u) => ({
    value: u.id,
    label: u.name,
    sublabel: [u.departmentId ? deptById.get(u.departmentId)?.name : null, u.email].filter(Boolean).join(' · '),
  }));

  // Changing departments also drops any already-picked assignee who no longer
  // belongs to one of the selected departments.
  const handleDepartmentsChange = (nextDeptIds: string[]) => {
    setDepartmentIds(nextDeptIds);
    if (nextDeptIds.length === 0) return;
    const allowed = new Set(nextDeptIds);
    const userDept = new Map((options?.users ?? []).map((u) => [u.id, u.departmentId]));
    setAssigneeIds((prev) => prev.filter((id) => {
      const d = userDept.get(id);
      return !!d && allowed.has(d);
    }));
  };

  const { open, history, summary } = useMemo(() => {
    const activity = (t: BookingTaskItem) => t.lastReplyAt ?? t.createdAt;
    const open = tasks.filter((t) => !isClosed(t.status)).sort((a, b) => activity(b).localeCompare(activity(a)));
    const closed = tasks.filter((t) => isClosed(t.status)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    // History: resolved / cancelled tasks, most recently active first.
    const lastTouched = (t: BookingTaskItem) => (t.lastReplyAt && t.lastReplyAt > t.updatedAt ? t.lastReplyAt : t.updatedAt);
    const history = [...closed].sort((a, b) => lastTouched(b).localeCompare(lastTouched(a)));
    return { open, history, summary: { total: tasks.length, done: tasks.filter((t) => t.status === 'done').length } };
  }, [tasks]);

  // Search across what a task shows: departments, details, people, status, priority and section.
  const searchQuery = search.trim().toLowerCase();
  const matchesSearch = (t: BookingTaskItem) => {
    if (!searchQuery) return true;
    const hay = [
      t.title, t.description, t.authorName, t.authorEmail, t.assigneeName, t.itineraryTitle,
      STATUS_META[t.status]?.label, PRIORITY_META[t.priority]?.label,
      isTaskSection(t.section) ? TASK_SECTION_LABEL[t.section] : null,
      ...(t.departmentNames ?? []),
      ...(t.assignees ?? []).map((a) => a.name),
    ].filter(Boolean).join(' ').toLowerCase();
    return hay.includes(searchQuery);
  };
  const matchesFilters = (t: BookingTaskItem) =>
    taskStatusMatches(statusFilter, t.status) && taskDateMatches(t.createdAt, dateFilter);
  const shownOpen = open.filter((t) => matchesSearch(t) && matchesFilters(t));
  const shownHistory = history.filter((t) => matchesSearch(t) && matchesFilters(t));
  const filtersActive = statusFilter !== 'all' || isDateFilterActive(dateFilter);
  const clearFilters = () => {
    setStatusFilter('all');
    setDateFilter(DEFAULT_TASK_DATE_FILTER);
  };
  const unopenedCount = tasks.filter(isUnopenedTask).length;
  // Each tab offers different statuses, so a filter the other tab doesn't have can't carry over to it.
  const changeView = (next: 'tasks' | 'history') => {
    setView(next);
    const offered = next === 'tasks' ? isTasksTabStatusFilter(statusFilter) : CLOSED_STATUS_OPTIONS.some((o) => o.value === statusFilter);
    if (!offered) setStatusFilter('all');
  };

  // Notification deep link (?tab=communication&task=<id>): open that task's chat and scroll to it, once.
  useEffect(() => {
    if (!linkedTaskId || handledLink.current === linkedTaskId) return;
    const target = tasks.find((t) => t.id === linkedTaskId);
    if (!target) return;
    handledLink.current = linkedTaskId;
    setExpanded((prev) => new Set(prev).add(linkedTaskId));
    if (isClosed(target.status)) setView('history');
    setStatusFilter('all');
    setDateFilter(DEFAULT_TASK_DATE_FILTER);
    setSearch('');
    setTimeout(() => {
      document.getElementById(`task-${linkedTaskId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 150);
  }, [linkedTaskId, tasks]);

  const resetComposer = () => {
    setDepartmentIds([]);
    setDescription('');
    setPriority('medium');
    setAssigneeIds([]);
  };

  const handleCreate = async () => {
    if (departmentIds.length === 0 || !description.trim()) return;
    setPosting(true);
    try {
      const created = await bookingTasksApi.create(bookingId, {
        departmentIds,
        description: description.trim(),
        priority,
        assigneeIds: assigneeIds.length ? assigneeIds : undefined,
      });
      resetComposer();
      setShowComposer(false);
      setView('tasks');
      setSearch('');
      setStatusFilter('all');
      setDateFilter(DEFAULT_TASK_DATE_FILTER);
      setExpanded((prev) => new Set(prev).add(created.id));
      qc.invalidateQueries({ queryKey });
      if (assigneeIds.length) {
        toast({ title: 'Task created', description: `${assigneeIds.length} teammate${assigneeIds.length === 1 ? '' : 's'} notified.` });
      }
    } catch (e: any) {
      toast({ title: 'Failed to create task', description: e?.response?.data?.message ?? e?.message, variant: 'destructive' });
    } finally {
      setPosting(false);
    }
  };

  const handleDelete = async (task: BookingTaskItem) => {
    if (!window.confirm('Delete this task and its whole conversation? This can’t be undone.')) return;
    setBusyId(task.id);
    try {
      await bookingTasksApi.remove(bookingId, task.id);
      qc.invalidateQueries({ queryKey });
    } catch (e: any) {
      toast({ title: 'Failed to delete task', description: e?.response?.data?.message ?? e?.message, variant: 'destructive' });
    } finally {
      setBusyId(null);
    }
  };

  const toggleExpanded = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const renderTask = (task: BookingTaskItem) => {
    // Fallbacks keep one row with an unexpected status / priority from breaking the whole tab.
    const meta = STATUS_META[task.status] ?? STATUS_META.todo;
    const priorityMeta = PRIORITY_META[task.priority] ?? PRIORITY_META.medium;
    const StatusIcon = meta.icon;
    const isOpen = expanded.has(task.id);
    const author = task.authorName || task.authorEmail || 'Someone';
    const assignees = task.assignees ?? [];
    // Only the person who created the task and the people it is assigned to may reply / resolve / reopen
    // (the API enforces the same rule). Admins and department heads can SEE every task they oversee and read
    // its conversation, but stay view-only here.
    // "Assign Task" (section) tasks are shared with the whole department they were routed to, so
    // its members may take part too. Only the assigner / named assignees may delete one (isOwner).
    const isOwner =
      !!user && (task.authorId === user.id || assignees.some((a) => a.id === user.id) || task.assigneeId === user.id);
    // A task routed to a department with nobody named is the whole department's too (mirrors the API).
    const hasNoNamedAssignees = assignees.length === 0 && !task.assigneeId;
    const isDepartmentMember =
      !!user &&
      (!!task.section || hasNoNamedAssignees) &&
      !!user.department?.id &&
      (task.departmentIds ?? []).includes(user.department.id);
    const canParticipate = isOwner || isDepartmentMember;

    return (
      <div
        key={task.id}
        id={`task-${task.id}`}
        className={`rounded-xl border bg-slate-50 transition-shadow ${linkedTaskId === task.id ? 'border-blue-300 ring-2 ring-blue-100' : 'border-slate-200'}`}
      >
        <div className="flex items-start gap-2.5 p-3">
          <StatusIcon className={`mt-0.5 h-4 w-4 shrink-0 ${meta.className}`} />

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              {(task.departmentNames?.length ?? 0) > 0 ? (
                task.departmentNames.map((name, i) => (
                  <span
                    key={`${name}-${i}`}
                    style={chipStyle(deptById.get(task.departmentIds?.[i] ?? '')?.color)}
                    className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                  >
                    {name}
                  </span>
                ))
              ) : (
                // Tasks created before departments existed keep their old typed title.
                <p className={`text-sm font-semibold text-slate-800 ${isClosed(task.status) ? 'line-through opacity-60' : ''}`}>{task.title}</p>
              )}
              {isTaskSection(task.section) && (
                <span
                  title="Assigned from the Itinerary table"
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${TASK_SECTION_CHIP[task.section]}`}
                >
                  {TASK_SECTION_LABEL[task.section]} section
                </span>
              )}
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${priorityMeta.className}`}>
                {priorityMeta.label}
              </span>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${meta.badge}`}>{meta.label}</span>
              {isUnopenedTask(task) && (
                <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-semibold text-white">New</span>
              )}
            </div>

            {task.description && (
              <p className={`mt-1.5 whitespace-pre-wrap text-sm text-slate-700 ${isClosed(task.status) ? 'opacity-60' : ''}`}>{task.description}</p>
            )}

            {/* "Verification approval required" task of an extra sale: the Super Admin opens the extra sale from here. */}
            {isExtraSaleVerifyTask(task) && isSuperAdmin && !isClosed(task.status) && (
              <Link
                href={extraSaleVerifyHref(bookingId)}
                className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-600"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Proceed to verify
              </Link>
            )}

            {/* Extra-sale amendment tasks: the Super Admin confirms the request, or checks the amended extra sale, from here. */}
            {isExtraSaleAmendTask(task) && isSuperAdmin && !isClosed(task.status) && (
              <Link
                href={extraSaleAmendHref(bookingId)}
                className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-600"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {isExtraSaleAmendRequestTask(task) ? 'Review request' : 'Review changes'}
              </Link>
            )}

            {/* The department the request was sent to records the vendor's answer (Reservation → hotels). */}
            {!readOnly && isTaskSection(task.section) && isDepartmentMember && !isClosed(task.status) && (
              <VendorResponseControl
                bookingId={bookingId}
                taskId={task.id}
                status={task.status}
                onChanged={() => qc.invalidateQueries({ queryKey })}
              />
            )}

            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-400">
              {assignees.length > 0 ? (
                <span className="flex flex-wrap items-center gap-1">
                  {assignees.map((a) => (
                    <span key={a.id} className="flex items-center gap-1 rounded-full bg-blue-50 py-0.5 pl-0.5 pr-2 text-blue-700">
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-blue-100 text-[9px] font-bold text-blue-600">
                        {initials(a.name)}
                      </span>
                      {a.name}
                    </span>
                  ))}
                </span>
              ) : task.assigneeName ? (
                // Legacy single assignee that pre-dates the multi-assignee field.
                <span className="flex items-center gap-1">
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-blue-100 text-[9px] font-bold text-blue-600">
                    {initials(task.assigneeName)}
                  </span>
                  {task.assigneeName}
                </span>
              ) : (
                // A task with nobody named is the whole department's.
                <span className={task.section || (task.departmentIds ?? []).length > 0 ? 'text-slate-500' : 'italic text-slate-300'}>
                  {task.section || (task.departmentIds ?? []).length > 0 ? 'Whole department' : 'Unassigned'}
                </span>
              )}
              <span>·</span>
              <span>{author} added {timeAgo(task.createdAt)}</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              onClick={() => toggleExpanded(task.id)}
              className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                isOpen ? 'border-blue-200 bg-blue-50 text-blue-600' : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50'
              }`}
              title={isOpen ? 'Hide conversation' : 'Open conversation'}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              {task.replyCount > 0 ? task.replyCount : 'Reply'}
            </button>
            {!readOnly && isOwner && (
            <Can permission="bookings.edit">
              <button
                onClick={() => handleDelete(task)}
                disabled={busyId === task.id}
                className="text-slate-300 transition-colors hover:text-rose-500 disabled:opacity-40"
                title="Delete task"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </Can>
            )}
          </div>
        </div>

        {isOpen && (
          <TaskThread
            bookingId={bookingId}
            task={task}
            currentUserId={user?.id}
            canParticipate={canParticipate}
            readOnly={readOnly}
            onChanged={() => qc.invalidateQueries({ queryKey })}
          />
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <CheckSquare className="h-4 w-4 text-slate-400" />
        <p className="text-sm font-semibold text-slate-800">Tasks</p>
        {summary.total > 0 && (
          <span className="ml-1 text-[11px] text-slate-400">
            {summary.done}/{summary.total} resolved
          </span>
        )}
        {/* Every user who can open the booking may create a task, assign it to other people and (as its creator) resolve it. */}
        {!readOnly && (
          <button
            onClick={() => setShowComposer((v) => !v)}
            className="ml-auto flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
          >
            {showComposer ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {showComposer ? 'Cancel' : 'New task'}
          </button>
        )}
      </div>

      {/* Composer */}
      {showComposer && !readOnly && (
        <div className="space-y-3 rounded-xl border border-slate-200 p-3">
          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              Department <span className="text-rose-500">*</span>
            </label>
            <MultiSelect
              options={departmentOptions}
              selected={departmentIds}
              onChange={handleDepartmentsChange}
              placeholder="Select one or more departments"
              searchPlaceholder="Search departments…"
              emptyText={options ? 'No departments found' : 'Loading departments…'}
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
              Task details <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={3}
              placeholder="What needs to be done? — e.g. Please reconfirm hotel rooms for Day 3"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full resize-none rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-300"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-400">Assign to</label>
            <MultiSelect
              options={userOptions}
              selected={assigneeIds}
              onChange={setAssigneeIds}
              placeholder="Select one or more people — they'll all be notified"
              searchPlaceholder="Search people…"
              emptyText={options ? (departmentIds.length > 0 ? 'No users in the selected department(s)' : 'No users found') : 'Loading users…'}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as BookingTaskPriority)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-blue-300"
            >
              {(['low', 'medium', 'high', 'urgent'] as BookingTaskPriority[]).map((p) => (
                <option key={p} value={p}>
                  {PRIORITY_META[p].label} priority
                </option>
              ))}
            </select>
            <button
              onClick={handleCreate}
              disabled={posting || departmentIds.length === 0 || !description.trim()}
              className="ml-auto rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
            >
              {posting ? 'Creating…' : 'Create task'}
            </button>
          </div>
        </div>
      )}

      {/* List */}
      {isLoading && (
        <div className="space-y-3">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-16 animate-pulse rounded-xl bg-slate-100" />
          ))}
        </div>
      )}

      {/* A failed load must not look like "no tasks" — show why, and let the user retry. */}
      {!isLoading && isError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          <p className="font-semibold">Couldn’t load the tasks for this booking.</p>
          <p className="mt-1 text-xs">
            {(listError as any)?.response?.data?.message ?? (listError as any)?.message ?? 'Something went wrong.'}
          </p>
          <button
            onClick={() => refetch()}
            className="mt-2 rounded-lg border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-700"
          >
            Try again
          </button>
        </div>
      )}

      {!isLoading && !isError && tasks.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-10 text-center">
          <CheckSquare className="h-7 w-7 text-slate-200" />
          <p className="mt-2 text-sm font-medium text-slate-600">No tasks yet</p>
          <p className="mt-1 text-xs text-slate-400">
            {readOnly ? 'No tasks were created on this booking.' : 'Route the first task to a department to get this booking fulfilled.'}
          </p>
        </div>
      )}

      {/* Tasks (unresolved only) / History (every task) + search */}
      {!isLoading && !isError && tasks.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex gap-1 rounded-lg bg-slate-100 p-1 self-start">
              {([
                { key: 'tasks', label: 'Tasks', count: open.length },
                { key: 'history', label: 'History', count: history.length },
              ] as const).map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => changeView(t.key)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                    view === t.key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {t.label}
                  <span className={`ml-1.5 text-[11px] ${view === t.key ? 'text-slate-500' : 'text-slate-400'}`}>{t.count}</span>
                  {t.key === 'tasks' && unopenedCount > 0 && (
                    <span title="Not opened yet" className="ml-1.5 rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">
                      {unopenedCount}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={view === 'tasks' ? 'Search tasks…' : 'Search history…'}
                className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-7 text-xs outline-none focus:border-blue-300"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-300 hover:text-slate-500"
                  title="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Filters: status (correct task statuses) and creation date */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as TaskStatusFilter)}
              aria-label="Filter by status"
              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-300"
            >
              {(view === 'tasks' ? TASKS_TAB_STATUS_OPTIONS : CLOSED_STATUS_OPTIONS).map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
            <select
              value={dateFilter.preset}
              onChange={(e) => setDateFilter((f) => ({ ...f, preset: e.target.value as TaskDatePreset }))}
              aria-label="Filter by created date"
              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-300"
            >
              {TASK_DATE_PRESETS.map((o) => (
                <option key={o.value} value={o.value}>{o.value === 'any' ? 'Created: any date' : o.label}</option>
              ))}
            </select>
            {dateFilter.preset === 'custom' && (
              <>
                <input
                  type="date"
                  value={dateFilter.from}
                  max={dateFilter.to || undefined}
                  onChange={(e) => setDateFilter((f) => ({ ...f, from: e.target.value }))}
                  aria-label="Created from"
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-300"
                />
                <span className="text-[11px] text-slate-400">to</span>
                <input
                  type="date"
                  value={dateFilter.to}
                  min={dateFilter.from || undefined}
                  onChange={(e) => setDateFilter((f) => ({ ...f, to: e.target.value }))}
                  aria-label="Created to"
                  className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700 outline-none focus:border-blue-300"
                />
              </>
            )}
            {filtersActive && (
              <button type="button" onClick={clearFilters} className="text-xs font-medium text-blue-600 hover:underline">
                Clear filters
              </button>
            )}
          </div>

          {view === 'tasks' ? (
            <>
              {shownOpen.length > 0 && <div className="space-y-2">{shownOpen.map(renderTask)}</div>}
              {open.length === 0 && (
                <p className="text-xs text-slate-400">
                  All tasks are resolved. 🎉 Resolved and cancelled tasks are in the History tab.
                </p>
              )}
              {open.length > 0 && shownOpen.length === 0 && (
                <p className="py-4 text-center text-xs text-slate-400">{search.trim() || filtersActive ? 'No unresolved tasks match your search / filters.' : 'No unresolved tasks.'}</p>
              )}
            </>
          ) : (
            <>
              {shownHistory.length > 0 && <div className="space-y-2">{shownHistory.map(renderTask)}</div>}
              {shownHistory.length === 0 && (
                <p className="py-4 text-center text-xs text-slate-400">
                  {history.length === 0 ? 'No resolved tasks yet.' : 'No resolved tasks match your search / filters.'}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}