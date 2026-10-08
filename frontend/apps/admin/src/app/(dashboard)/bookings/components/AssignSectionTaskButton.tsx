"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ClipboardPlus, Loader2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import type { BookingTaskPriority } from "@/lib/api/bookingApi";
import { bookingTasksApi } from "@/lib/api/bookingTasksApi";
import { departmentOwnsSection, TASK_SECTION_LABEL, type TaskSection } from "@/lib/task-sections";

const PRIORITIES: { value: BookingTaskPriority; label: string; active: string }[] = [
  { value: "low", label: "Low", active: "border-slate-400 bg-slate-100 text-slate-700" },
  { value: "medium", label: "Medium", active: "border-blue-400 bg-blue-50 text-blue-700" },
  { value: "high", label: "High", active: "border-amber-400 bg-amber-50 text-amber-700" },
  { value: "urgent", label: "Urgent", active: "border-rose-400 bg-rose-50 text-rose-700" },
];

interface AssignSectionTaskButtonProps {
  bookingId: string;
  /** Shown in the dialog and the confirmation toast, e.g. "027QT00123". */
  bookingNumber?: string | null;
  section: TaskSection;
  /** Open tasks already assigned from this section (shown as a small count on the button). */
  openCount?: number;
}

/**
 * The "Assign Task" button that sits on every coloured header band of the
 * booking's Itinerary table (Stay, Transport, Flight, Guide, Permit,
 * Activities, Activity Suppliers).
 *
 * Pressing it opens a small dialog; submitting creates a task routed to the
 * department that owns the section. That department receives it in its
 * dashboard's task panel and its My Tasks page — "You have a new task for
 * booking file …" — and clicking it reopens this exact section of the
 * Itinerary tab. The department is never chosen here: the server derives it
 * from the section, so a task can't be sent to the wrong team.
 */
export function AssignSectionTaskButton({ bookingId, bookingNumber, section, openCount = 0 }: AssignSectionTaskButtonProps) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const label = TASK_SECTION_LABEL[section];

  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [priority, setPriority] = useState<BookingTaskPriority>("medium");
  const [dueDate, setDueDate] = useState("");
  const [onlySelected, setOnlySelected] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);

  // Departments + users — same endpoint the Communication tab's "New task" form uses.
  const { data: options, isLoading: optionsLoading, isError: optionsError } = useQuery({
    queryKey: ["booking-task-options", bookingId],
    queryFn: () => bookingTasksApi.options(bookingId),
    enabled: open,
    staleTime: 60_000,
  });

  const owningDepartments = useMemo(
    () => (options?.departments ?? []).filter((d) => departmentOwnsSection(d, section)),
    [options, section],
  );
  const members = useMemo(() => {
    const ids = new Set(owningDepartments.map((d) => d.id));
    return (options?.users ?? []).filter((u) => !!u.departmentId && ids.has(u.departmentId));
  }, [options, owningDepartments]);
  const deptNames = owningDepartments.map((d) => d.name).join(" / ");

  function reset() {
    setNote("");
    setPriority("medium");
    setDueDate("");
    setOnlySelected(false);
    setPicked([]);
  }

  const assign = useMutation({
    mutationFn: () =>
      bookingTasksApi.assignSection(bookingId, {
        section,
        note: note.trim() || undefined,
        priority,
        dueDate: dueDate || undefined,
        assigneeIds: onlySelected && picked.length ? picked : undefined,
      }),
    onSuccess: () => {
      toast({
        title: `Task sent to ${deptNames || label}`,
        description: bookingNumber
          ? `They'll see it for booking file ${bookingNumber} in My Tasks and on their dashboard.`
          : "They'll see it in My Tasks and on their dashboard.",
      });
      qc.invalidateQueries({ queryKey: ["booking-tasks", bookingId] });
      qc.invalidateQueries({ queryKey: ["my-tasks"] });
      setOpen(false);
      reset();
    },
    onError: (e: any) =>
      toast({
        title: "Could not assign the task",
        description: e?.response?.data?.message ?? e?.message,
        variant: "destructive",
      }),
  });

  const noDepartment = !optionsLoading && !optionsError && owningDepartments.length === 0;
  const needsPeople = onlySelected && picked.length === 0;
  const canSubmit = !assign.isPending && !optionsLoading && !optionsError && !noDepartment && !needsPeople;

  const togglePerson = (id: string) =>
    setPicked((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={`Assign a task to the ${label} department`}
        className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-white shadow-sm ring-1 ring-white/30 transition-colors hover:bg-white/35 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        <ClipboardPlus className="h-3 w-3" />
        Assign Task
        {openCount > 0 && (
          <span className="ml-0.5 rounded-full bg-white px-1.5 text-[9px] font-bold leading-4 text-slate-700">
            {openCount}
          </span>
        )}
      </button>

      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (assign.isPending) return;
          setOpen(v);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Assign task — {label}</DialogTitle>
            <DialogDescription>
              {bookingNumber ? `Booking file ${bookingNumber}. ` : ""}
              {optionsLoading
                ? "Finding the right department…"
                : noDepartment
                  ? ""
                  : `This goes straight to the ${deptNames || label} team's dashboard and My Tasks page.`}
            </DialogDescription>
          </DialogHeader>

          {noDepartment && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                No active department handles the <strong>{label}</strong> section yet. Add one under Settings →
                Departments, then try again.
              </span>
            </div>
          )}
          {optionsError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Couldn&apos;t load departments. Close this and try again.</span>
            </div>
          )}

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-600" htmlFor={`assign-note-${section}`}>
                Instruction <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <Textarea
                id={`assign-note-${section}`}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={4000}
                rows={3}
                placeholder={`e.g. Please confirm the ${label.toLowerCase()} arrangements for this booking.`}
                className="resize-none"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-slate-600">Priority</span>
                <div className="flex flex-wrap gap-1.5">
                  {PRIORITIES.map((p) => (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => setPriority(p.value)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        priority === p.value ? p.active : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-600" htmlFor={`assign-due-${section}`}>
                  Due date <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <input
                  id={`assign-due-${section}`}
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                />
              </div>
            </div>

            {!noDepartment && !optionsError && (
              <div className="space-y-2">
                <span className="text-xs font-semibold text-slate-600">Who should be notified?</span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setOnlySelected(false)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
                      !onlySelected ? "border-orange-400 bg-orange-50 text-orange-700" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
                    }`}
                  >
                    <Users className="h-3 w-3" />
                    Whole department{members.length ? ` (${members.length})` : ""}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOnlySelected(true)}
                    disabled={members.length === 0}
                    className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                      onlySelected ? "border-orange-400 bg-orange-50 text-orange-700" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
                    }`}
                  >
                    Only selected people
                  </button>
                </div>

                {onlySelected && (
                  <div className="max-h-40 space-y-0.5 overflow-y-auto rounded-lg border border-slate-200 p-1.5">
                    {members.map((u) => {
                      const checked = picked.includes(u.id);
                      return (
                        <label
                          key={u.id}
                          className={`flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-slate-50 ${
                            checked ? "bg-orange-50/60" : ""
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePerson(u.id)}
                            className="h-3.5 w-3.5 accent-orange-500"
                          />
                          <span className="font-medium text-slate-700">{u.name}</span>
                          <span className="truncate text-slate-400">{u.email}</span>
                        </label>
                      );
                    })}
                  </div>
                )}
                <p className="text-[11px] text-slate-400">
                  The whole department can always see the task in My Tasks — this only controls who gets the notification.
                </p>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={assign.isPending}>
              Cancel
            </Button>
            <Button type="button" onClick={() => assign.mutate()} disabled={!canSubmit}>
              {assign.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Sending…
                </>
              ) : (
                <>
                  <ClipboardPlus className="h-4 w-4" /> Assign task
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}