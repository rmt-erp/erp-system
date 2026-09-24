'use client';

import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckSquare, ChevronDown, Circle, CircleDot, Plus, Trash2, X, XCircle } from 'lucide-react';
import { bookingApi, type BookingTask, type BookingTaskPriority, type BookingTaskStatus } from '@/lib/api/bookingApi';
import { usersApi } from '@/lib/api/leadsApi';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/use-auth';

function timeAgo(iso: string) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diffMs / 60000);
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

function formatDueDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const STATUS_META: Record<BookingTaskStatus, { label: string; icon: typeof Circle; className: string }> = {
  todo: { label: 'To do', icon: Circle, className: 'text-slate-400' },
  in_progress: { label: 'In progress', icon: CircleDot, className: 'text-blue-500' },
  done: { label: 'Done', icon: CheckSquare, className: 'text-emerald-500' },
  cancelled: { label: 'Cancelled', icon: XCircle, className: 'text-slate-300' },
};

const PRIORITY_META: Record<BookingTaskPriority, { label: string; className: string }> = {
  low: { label: 'Low', className: 'bg-slate-100 text-slate-500' },
  medium: { label: 'Medium', className: 'bg-blue-50 text-blue-600' },
  high: { label: 'High', className: 'bg-amber-50 text-amber-700' },
  urgent: { label: 'Urgent', className: 'bg-rose-50 text-rose-600' },
};

const STATUS_ORDER: BookingTaskStatus[] = ['todo', 'in_progress', 'done', 'cancelled'];

/**
 * Task list for a single booking — shown as its own tab (Communication) on
 * the booking detail page, reached by clicking a row in the Department
 * Dashboard. Replaces the old plain discussion/comment thread with a proper
 * to-do list: each task has a title, optional detail, status, priority, an
 * optional due date, and can be assigned to a teammate. Backed by
 * GET/POST/PATCH/DELETE /bookings/:id/tasks (BookingTaskService).
 */
export function BookingTasksPanel({ bookingId }: { bookingId: string }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const qc = useQueryClient();

  const [showComposer, setShowComposer] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<BookingTaskPriority>('medium');
  const [assigneeId, setAssigneeId] = useState('');
  const [posting, setPosting] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const queryKey = ['booking-tasks', bookingId];

  const { data: tasks = [], isLoading } = useQuery({
    queryKey,
    queryFn: () => bookingApi.listTasks(bookingId),
    enabled: !!bookingId,
  });

  const { data: users = [] } = useQuery({
    queryKey: ['users-directory'],
    queryFn: () => usersApi.list(),
    staleTime: 5 * 60 * 1000,
  });

  const { open, closed, summary } = useMemo(() => {
    const open = tasks
      .filter((t) => t.status === 'todo' || t.status === 'in_progress')
      .sort((a, b) => {
        // Overdue/soonest due date first, undated tasks last, then newest first.
        if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        if (a.dueDate) return -1;
        if (b.dueDate) return 1;
        return b.createdAt.localeCompare(a.createdAt);
      });
    const closed = tasks
      .filter((t) => t.status === 'done' || t.status === 'cancelled')
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const summary = {
      total: tasks.length,
      done: tasks.filter((t) => t.status === 'done').length,
    };
    return { open, closed, summary };
  }, [tasks]);

  const resetComposer = () => {
    setTitle('');
    setDescription('');
    setDueDate('');
    setPriority('medium');
    setAssigneeId('');
  };

  const handleCreate = async () => {
    if (!title.trim()) return;
    setPosting(true);
    try {
      await bookingApi.createTask(bookingId, {
        title: title.trim(),
        description: description.trim() || undefined,
        dueDate: dueDate || undefined,
        priority,
        assigneeId: assigneeId || undefined,
      });
      resetComposer();
      setShowComposer(false);
      qc.invalidateQueries({ queryKey });
    } catch (e: any) {
      toast({ title: 'Failed to create task', description: e?.response?.data?.message ?? e?.message, variant: 'destructive' });
    } finally {
      setPosting(false);
    }
  };

  const handleStatusChange = async (task: BookingTask, status: BookingTaskStatus) => {
    setBusyId(task.id);
    try {
      if (status === 'done') {
        await bookingApi.completeTask(bookingId, task.id);
      } else {
        await bookingApi.updateTask(bookingId, task.id, { status });
      }
      qc.invalidateQueries({ queryKey });
    } catch (e: any) {
      toast({ title: 'Failed to update task', description: e?.response?.data?.message ?? e?.message, variant: 'destructive' });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await bookingApi.removeTask(bookingId, id);
      qc.invalidateQueries({ queryKey });
    } catch (e: any) {
      toast({ title: 'Failed to delete task', description: e?.response?.data?.message ?? e?.message, variant: 'destructive' });
    } finally {
      setBusyId(null);
    }
  };

  const renderTask = (task: BookingTask) => {
    const meta = STATUS_META[task.status];
    const StatusIcon = meta.icon;
    const overdue =
      !!task.dueDate && task.status !== 'done' && task.status !== 'cancelled' && new Date(task.dueDate) < new Date(new Date().toDateString());
    const author = task.authorName || task.authorEmail || 'Someone';

    return (
      <div key={task.id} className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <div className="relative mt-0.5 shrink-0">
          <select
            value={task.status}
            disabled={busyId === task.id}
            onChange={(e) => handleStatusChange(task, e.target.value as BookingTaskStatus)}
            className="absolute inset-0 h-4 w-4 cursor-pointer opacity-0"
            title="Change status"
          >
            {STATUS_ORDER.map((s) => (
              <option key={s} value={s}>
                {STATUS_META[s].label}
              </option>
            ))}
          </select>
          <StatusIcon className={`h-4 w-4 ${meta.className}`} />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className={`text-sm font-semibold text-slate-800 ${task.status === 'done' || task.status === 'cancelled' ? 'line-through opacity-60' : ''}`}>
              {task.title}
            </p>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${PRIORITY_META[task.priority].className}`}>
              {PRIORITY_META[task.priority].label}
            </span>
            {task.dueDate && (
              <span className={`text-[11px] font-medium ${overdue ? 'text-rose-600' : 'text-slate-400'}`}>
                {overdue ? 'Overdue · ' : 'Due '}
                {formatDueDate(task.dueDate)}
              </span>
            )}
          </div>

          {task.description && <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600">{task.description}</p>}

          <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-400">
            {task.assigneeName ? (
              <span className="flex items-center gap-1">
                <span className="flex h-4 w-4 items-center justify-center rounded-full bg-blue-100 text-[9px] font-bold text-blue-600">
                  {initials(task.assigneeName)}
                </span>
                {task.assigneeName}
              </span>
            ) : (
              <span className="italic text-slate-300">Unassigned</span>
            )}
            <span>·</span>
            <span>{author} added {timeAgo(task.createdAt)}</span>
          </div>
        </div>

        <button
          onClick={() => handleDelete(task.id)}
          disabled={busyId === task.id}
          className="mt-0.5 shrink-0 text-slate-300 transition-colors hover:text-rose-500 disabled:opacity-40"
          title="Delete task"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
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
            {summary.done}/{summary.total} done
          </span>
        )}
        <button
          onClick={() => setShowComposer((v) => !v)}
          className="ml-auto flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
        >
          {showComposer ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          {showComposer ? 'Cancel' : 'New task'}
        </button>
      </div>

      {/* Composer */}
      {showComposer && (
        <div className="space-y-2.5 rounded-xl border border-slate-200 p-3">
          <input
            autoFocus
            placeholder="Task title — e.g. Reconfirm hotel rooms for Day 3"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-300"
          />
          <textarea
            rows={2}
            placeholder="Add detail or notes (optional)…"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full resize-none rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-300"
          />
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-blue-300"
            />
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
            <select
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-blue-300"
            >
              <option value="">Unassigned</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {[u.firstName, u.lastName].filter(Boolean).join(' ') || u.email}
                </option>
              ))}
            </select>
            <button
              onClick={handleCreate}
              disabled={posting || !title.trim()}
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

      {!isLoading && tasks.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 py-10 text-center">
          <CheckSquare className="h-7 w-7 text-slate-200" />
          <p className="mt-2 text-sm font-medium text-slate-600">No tasks yet</p>
          <p className="mt-1 text-xs text-slate-400">Add the first to-do to get this booking fulfilled.</p>
        </div>
      )}

      {!isLoading && open.length > 0 && <div className="space-y-2">{open.map(renderTask)}</div>}

      {!isLoading && open.length === 0 && closed.length > 0 && (
        <p className="text-xs text-slate-400">All open tasks are done. 🎉</p>
      )}

      {!isLoading && closed.length > 0 && (
        <div>
          <button
            onClick={() => setShowDone((v) => !v)}
            className="flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-slate-600"
          >
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showDone ? 'rotate-180' : ''}`} />
            {showDone ? 'Hide' : 'Show'} {closed.length} completed / cancelled
          </button>
          {showDone && <div className="mt-2 space-y-2">{closed.map(renderTask)}</div>}
        </div>
      )}
    </div>
  );
}
