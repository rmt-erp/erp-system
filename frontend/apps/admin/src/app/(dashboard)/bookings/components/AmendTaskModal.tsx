'use client';

import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ClipboardList, Loader2 } from 'lucide-react';
import type { BookingTaskPriority } from '@/lib/api/bookingApi';
import { bookingTasksApi, type TaskDepartmentOption } from '@/lib/api/bookingTasksApi';
import { Modal } from '@/components/ui/modal';
import { toast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/use-auth';
import {
  countAmendChanges,
  formatAmendChangesText,
  type AmendChangeGroup,
} from '@/lib/booking-amend-changes';
import { MultiSelect, PRIORITY_META, type MultiOption } from './BookingTasksPanel';

// ─────────────────────────────────────────────────────────────────────────────
// "New task" window that opens right after an amendment is saved (Amend →
// Trip details). It is the same form as Communication → New task — Department,
// Assign to, Task details, Priority — with two additions on top: the list of
// everything that was amended, and the name of the person creating the task.
//
// Create task calls the same endpoint as the Communication tab
// (POST /bookings/:id/tasks), so the task appears under Communication → Tasks
// like any other, and the amended details are stored in the task's description.
// ─────────────────────────────────────────────────────────────────────────────

/** The API accepts 4000 characters in a task description. The user's own text is capped so the amended list always fits. */
const DESCRIPTION_LIMIT = 4000;
const NOTE_LIMIT = 800;

const labelCls = 'mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-400';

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

type AmendTaskFormProps = {
  bookingId: string;
  /** Booking ref shown in the heading and in the task text. */
  bookingLabel: string;
  /** The version the amendment was saved as. (Not needed when `defaultDetails` / `descriptionHeading` are given.) */
  versionNumber?: number;
  /** Everything that was amended (plus the reason / impact notes as 'info' groups). */
  groups: AmendChangeGroup[];
  /** Called when the task was created, or the user skipped it. */
  onClose: () => void;
  /** Tells the window around the form that a task is being created (so it cannot be closed half way). */
  onBusyChange?: (busy: boolean) => void;
  /** Optional wording overrides — used by flows other than an amendment (e.g. a saved transport pickup time). */
  /** Starting text of "Task details". */
  defaultDetails?: string;
  /** Heading of the summary box (default "Amended details"). */
  changesHeading?: string;
  /** Right-hand note of the summary box (default "N changes · sent with the task"). */
  changesNote?: string;
  /** Heading put above the summary inside the task description (default "AMENDED DETAILS — version N"). */
  descriptionHeading?: string;
};

/** The form itself, without a window around it — so it can sit inside another modal (see AmendTripDetailsModal). */
export function AmendTaskForm({
  bookingId,
  bookingLabel,
  versionNumber,
  groups,
  onClose,
  onBusyChange,
  defaultDetails,
  changesHeading,
  changesNote,
  descriptionHeading,
}: AmendTaskFormProps) {
  const { user } = useAuth();
  const qc = useQueryClient();

  const [departmentIds, setDepartmentIds] = useState<string[]>([]);
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [details, setDetails] = useState(
    defaultDetails ??
      `${bookingLabel ? `${bookingLabel} was` : 'This booking was'} amended (version ${versionNumber}). Please review the amended details below and update your side.`,
  );
  const [priority, setPriority] = useState<BookingTaskPriority>('medium');
  const [posting, setPosting] = useState(false);

  // Same cache entry the Communication tab uses for its pickers.
  const { data: options } = useQuery({
    queryKey: ['booking-task-options', bookingId],
    queryFn: () => bookingTasksApi.options(bookingId),
    enabled: !!bookingId,
    staleTime: 5 * 60 * 1000,
  });

  const departments: TaskDepartmentOption[] = options?.departments ?? [];
  const deptById = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const departmentOptions: MultiOption[] = departments.map((d) => ({ value: d.id, label: d.name, color: d.color }));

  // Only offer people from the selected department(s); with none selected yet, everyone.
  const visibleUsers = useMemo(() => {
    const all = options?.users ?? [];
    if (departmentIds.length === 0) return all;
    const selected = new Set(departmentIds);
    return all.filter((u) => !!u.departmentId && selected.has(u.departmentId));
  }, [options, departmentIds]);

  const userOptions: MultiOption[] = visibleUsers.map((u) => ({
    value: u.id,
    label: u.name,
    sublabel: [u.departmentId ? deptById.get(u.departmentId)?.name : null, u.email].filter(Boolean).join(' · '),
  }));

  // Changing departments drops any picked assignee who no longer belongs to one of them.
  const handleDepartmentsChange = (next: string[]) => {
    setDepartmentIds(next);
    if (next.length === 0) return;
    const allowed = new Set(next);
    const userDept = new Map((options?.users ?? []).map((u) => [u.id, u.departmentId]));
    setAssigneeIds((prev) =>
      prev.filter((id) => {
        const d = userDept.get(id);
        return !!d && allowed.has(d);
      }),
    );
  };

  const creatorName = user ? `${user.firstName ?? ''} ${user.lastName ?? ''}`.trim() || user.email : '';
  const changeCount = countAmendChanges(groups);

  const handleCreate = async () => {
    const note = details.trim();
    if (posting || departmentIds.length === 0 || !note) return;
    setPosting(true);
    onBusyChange?.(true);
    try {
      const heading = descriptionHeading ?? `AMENDED DETAILS — version ${versionNumber}`;
      const summary = formatAmendChangesText(
        groups,
        DESCRIPTION_LIMIT - note.length - (descriptionHeading ? descriptionHeading.length + 12 : 40),
      );
      const description = `${note}\n\n${heading}\n\n${summary}`.slice(0, DESCRIPTION_LIMIT);
      await bookingTasksApi.create(bookingId, {
        departmentIds,
        description,
        priority,
        assigneeIds: assigneeIds.length ? assigneeIds : undefined,
      });
      qc.invalidateQueries({ queryKey: ['booking-tasks', bookingId] });
      qc.invalidateQueries({ queryKey: ['my-tasks'] });
      toast({
        title: 'Task created',
        description: assigneeIds.length
          ? `${assigneeIds.length} teammate${assigneeIds.length === 1 ? '' : 's'} notified. It is in the Communication tab.`
          : 'It is in the Communication tab.',
      });
      onClose();
    } catch (e: any) {
      toast({
        title: 'Failed to create task',
        description: e?.response?.data?.message ?? e?.message,
        variant: 'destructive',
      });
    } finally {
      setPosting(false);
      onBusyChange?.(false);
    }
  };

  return (
      <div className="max-h-[68vh] space-y-3 overflow-y-auto pr-1 pb-2">
        {/* What was amended */}
        <div className="rounded-xl border border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2">
            <ClipboardList className="h-3.5 w-3.5 text-slate-400" />
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{changesHeading ?? 'Amended details'}</p>
            <span className="ml-auto text-[11px] text-slate-400">
              {changesNote ?? `${changeCount} change${changeCount === 1 ? '' : 's'} · sent with the task`}
            </span>
          </div>
          <div className="max-h-52 space-y-2.5 overflow-y-auto px-3 py-2.5">
            {groups.filter((g) => g.lines.length > 0).length === 0 ? (
              <p className="text-xs text-slate-400">No field changes — this version only generated the booking ref number.</p>
            ) : (
              groups
                .filter((g) => g.lines.length > 0)
                .map((g) => (
                  <div key={g.title}>
                    <p className="mb-1 text-[11px] font-semibold text-slate-700">{g.title}</p>
                    <ul className="space-y-1">
                      {g.lines.map((l, i) => (
                        <li key={`${g.title}-${i}`} className="text-xs text-slate-600">
                          <span className="font-medium text-slate-700">{l.label}</span>
                          {l.from !== undefined && l.to !== undefined ? (
                            <span className="ml-1.5 inline-flex flex-wrap items-center gap-1">
                              <span className="rounded bg-rose-50 px-1.5 py-0.5 text-rose-700 line-through decoration-rose-300">{l.from}</span>
                              <ArrowRight className="h-3 w-3 text-slate-300" />
                              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">{l.to}</span>
                            </span>
                          ) : l.from !== undefined || l.to !== undefined ? (
                            <span className="ml-1.5 text-slate-600">{l.from ?? l.to}</span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
            )}
          </div>
        </div>

        {/* Task creator */}
        <div>
          <label className={labelCls}>Task created by</label>
          <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-100 text-[10px] font-bold text-blue-600">
              {initials(creatorName)}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium text-slate-800">{creatorName || '—'}</span>
              {user?.email && creatorName !== user.email && (
                <span className="block truncate text-[11px] text-slate-400">{user.email}</span>
              )}
            </span>
          </div>
        </div>

        {/* Same fields as Communication → New task */}
        <div>
          <label className={labelCls}>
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
          <label className={labelCls}>Assign to</label>
          <MultiSelect
            options={userOptions}
            selected={assigneeIds}
            onChange={setAssigneeIds}
            placeholder="Select one or more people — they'll all be notified"
            searchPlaceholder="Search people…"
            emptyText={options ? (departmentIds.length > 0 ? 'No users in the selected department(s)' : 'No users found') : 'Loading users…'}
          />
          <p className="mt-1 text-[11px] text-slate-400">
            {assigneeIds.length > 0
              ? 'Only the people picked here are notified and see this task.'
              : 'Nobody picked — everyone in the selected department(s) is notified and sees this task.'}
          </p>
        </div>

        <div>
          <label className={labelCls}>
            Task details <span className="text-rose-500">*</span>
          </label>
          <textarea
            rows={3}
            maxLength={NOTE_LIMIT}
            placeholder="What needs to be done? — e.g. Please reconfirm hotel rooms for the new dates"
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            className="w-full resize-none rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-blue-300"
          />
          <p className="mt-1 text-[11px] text-slate-400">The {(changesHeading ?? 'Amended details').toLowerCase()} above are added under your text automatically.</p>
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
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={posting}
              className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            >
              Skip
            </button>
            <button
              type="button"
              onClick={handleCreate}
              disabled={posting || departmentIds.length === 0 || !details.trim()}
              className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
            >
              {posting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {posting ? 'Creating…' : 'Create task'}
            </button>
          </div>
        </div>
      </div>
  );
}

/** Heading text for the window that holds the form. */
export const amendTaskTitle = 'New task';
export const amendTaskDescription = (bookingLabel: string, versionNumber: number) =>
  `Version ${versionNumber} of ${bookingLabel || 'this booking'} is saved. Send what was amended to the teams who need to act on it.`;

/** Stand-alone window version (own dialog). */
export function AmendTaskModal({ open, ...form }: AmendTaskFormProps & { open: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      isOpen={open}
      onClose={(next) => {
        if (!next && !busy) form.onClose();
      }}
      size="lg"
      title={amendTaskTitle}
      description={amendTaskDescription(form.bookingLabel, form.versionNumber ?? 0)}
    >
      <AmendTaskForm {...form} onBusyChange={setBusy} />
    </Modal>
  );
}