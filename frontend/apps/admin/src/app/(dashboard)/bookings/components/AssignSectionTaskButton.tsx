"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ClipboardPlus, Layers, ListChecks, Loader2, Users } from "lucide-react";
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
import { bookingApi, type BookingTaskPriority } from "@/lib/api/bookingApi";
import { bookingTasksApi } from "@/lib/api/bookingTasksApi";
import { departmentHandlesAllVendors, departmentOwnsSection, ITINERARY_SCOPE_LABEL, TASK_SECTION_LABEL, type ItineraryScope, type TaskSection } from "@/lib/task-sections";
import { SectionTasksView } from "./SectionTasksView";

const PRIORITIES: { value: BookingTaskPriority; label: string; active: string }[] = [
  { value: "low", label: "Low", active: "border-slate-400 bg-slate-100 text-slate-700" },
  { value: "medium", label: "Medium", active: "border-blue-400 bg-blue-50 text-blue-700" },
  { value: "high", label: "High", active: "border-amber-400 bg-amber-50 text-amber-700" },
  { value: "urgent", label: "Urgent", active: "border-rose-400 bg-rose-50 text-rose-700" },
];

/** Stay only: which department(s) the "Who should be notified?" dropdown targets. */
type StayAudience = "operation" | "reservation" | "both";

/** One block booking an itinerary-level request can be sent for (see `blockBookings`). */
export interface BlockTaskTarget {
  id: string;
  /** Chip text, e.g. the block booking's file name. */
  label: string;
  /** Tooltip, e.g. agent and dates. */
  sub?: string | null;
  /** Set when the block booking holds several itineraries: the request is then sent for just this one. */
  itineraryId?: string | null;
}

interface AssignSectionTaskButtonProps {
  bookingId: string;
  /** Shown in the dialog and the confirmation toast, e.g. "027QT00123". */
  bookingNumber?: string | null;
  section: TaskSection;
  /** Open tasks already assigned from this section (shown as a small count on the button). */
  openCount?: number;
  /**
   * Optional controlled mode — lets another component (e.g. the All Bookings list's row menu) open this
   * dialog itself. Leave all three unset (as the Itinerary table does) and the button behaves exactly as before.
   */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Don't render the coloured-band pill; only the dialog (use together with `open` / `onOpenChange`). */
  hideTrigger?: boolean;
  /**
   * Itinerary-level mode (All Bookings → Block Booking → itinerary): the request is for block bookings, not
   * for one booking. Same form; the "Which itinerary…" picker becomes "Which block bookings…", and one
   * request is created per block booking picked (each is tracked and resolved on its own). `bookingId` is then
   * only used to load the department / people lists — pass the first block booking's id.
   */
  blockBookings?: BlockTaskTarget[];
  /** Block mode: the itinerary's title, shown in the dialog description. */
  scopeLabel?: string;
  /**
   * View-only mode: the button is a "Tasks" pill and the dialog only lists the tasks assigned from this band
   * (with their conversations) — no "new task" form. Used on bands the user can't assign from (their own
   * department's band, or no edit permission) so the people a task was sent TO can still see it in the table.
   */
  viewOnly?: boolean;
  /**
   * Which half of the booking's Itinerary tab this button sits on: the "main" itinerary (default) or the
   * "additional" booking itinerary. Tasks are created for, listed under and opened on THAT half only.
   */
  itineraryScope?: ItineraryScope;
}

/**
 * The "Assign Task" button that sits on every coloured header band of the
 * booking's Itinerary table (Stay, Transport, Flight, Guide, Permit,
 * Activities, Activity Suppliers).
 *
 * Pressing it opens a small dialog; submitting creates a request (a task)
 * routed to the department that owns the section. That department receives it
 * in its dashboard (the Reservation dashboard lists ONLY bookings Sales has
 * sent a request for) and its My Tasks page — "You have a new task for
 * booking file …" — and clicking it reopens this exact section of the
 * Itinerary tab. The department is never chosen here: the server derives it
 * from the section, so a request can't be sent to the wrong team.
 *
 * The dialog has two tabs: "New task" (the form) and "Assigned tasks" — every task already assigned from
 * this band, with its status, who it went to and its conversation (see SectionTasksView).
 *
 * Multi-package bookings: the request can be for the whole booking or for one
 * or more of its itineraries (one request is created per itinerary picked, so
 * each can be tracked and resolved on its own). The package list comes from
 * the booking query the Itinerary table already runs (shared cache entry).
 */
export function AssignSectionTaskButton({
  bookingId,
  bookingNumber,
  section,
  openCount = 0,
  open: openProp,
  onOpenChange,
  hideTrigger = false,
  blockBookings,
  scopeLabel,
  viewOnly = false,
  itineraryScope = "main",
}: AssignSectionTaskButtonProps) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const label = TASK_SECTION_LABEL[section];
  const blockMode = !!blockBookings?.length;

  const [openState, setOpenState] = useState(false);
  const open = openProp ?? openState;
  const setOpen = (v: boolean) => {
    if (openProp === undefined) setOpenState(v);
    onOpenChange?.(v);
    if (!v) setTab(defaultTab);
  };
  // "New task" form or the list of tasks already assigned from this band (view-only mode only has the list).
  const defaultTab = viewOnly ? "tasks" : "new";
  const [tab, setTab] = useState<"new" | "tasks">(defaultTab);
  const showTabs = !blockMode && !viewOnly;
  const tasksTab = viewOnly || (!blockMode && tab === "tasks");
  const [note, setNote] = useState("");
  const [priority, setPriority] = useState<BookingTaskPriority>("medium");
  const [onlySelected, setOnlySelected] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  // Stay section only: notify Reservation (default, as before), Operation, or both departments.
  const [stayAudience, setStayAudience] = useState<StayAudience>("reservation");
  // Multi-package bookings: whole booking (default) or a hand-picked set of itineraries.
  const [wholeBooking, setWholeBooking] = useState(true);
  const [pickedItineraries, setPickedItineraries] = useState<string[]>([]);
  // Block mode: every block booking (default) or a hand-picked set.
  const [wholeBlocks, setWholeBlocks] = useState(true);
  const [pickedBlocks, setPickedBlocks] = useState<string[]>([]);

  // Same query (and cache entry) the Itinerary table runs — gives us the booking's packages.
  const { data: booking } = useQuery({
    queryKey: ["booking", bookingId],
    queryFn: () => bookingApi.getOne(bookingId),
    staleTime: 60_000,
    enabled: !blockMode,
  });
  const packages = booking?.packages ?? [];
  // An Operation Team task is always for the WHOLE package — no per-itinerary picking.
  const isMultiPackage = !blockMode && section !== "operation" && packages.length > 1;

  // Departments + users — same endpoint the Communication tab's "New task" form uses.
  const { data: options, isLoading: optionsLoading, isError: optionsError } = useQuery({
    queryKey: ["booking-task-options", bookingId],
    queryFn: () => bookingTasksApi.options(bookingId),
    enabled: open && !viewOnly,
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
  const isOperation = section === "operation";

  // ── Stay only: Operation / Reservation / Both department picker ──
  const isStay = section === "stay";
  const operationMembers = useMemo(() => {
    const ids = new Set((options?.departments ?? []).filter((d) => departmentHandlesAllVendors(d)).map((d) => d.id));
    return (options?.users ?? []).filter((u) => !!u.departmentId && ids.has(u.departmentId));
  }, [options]);
  const stayMembers = useMemo(() => {
    if (stayAudience === "operation") return operationMembers;
    if (stayAudience === "reservation") return members;
    const seen = new Set<string>();
    return [...members, ...operationMembers].filter((u) => (seen.has(u.id) ? false : (seen.add(u.id), true)));
  }, [stayAudience, members, operationMembers]);
  const bothCount = useMemo(
    () => new Set([...members, ...operationMembers].map((u) => u.id)).size,
    [members, operationMembers],
  );
  const stayAudienceLabel =
    stayAudience === "operation" ? "Operation department" : stayAudience === "both" ? "Operation & Reservation departments" : null;

  function changeStayAudience(next: StayAudience) {
    setStayAudience(next);
    // "Both" selects everybody straight away; the other two start empty so the user picks whom to notify.
    setPicked(
      next === "both"
        ? Array.from(new Set([...members, ...operationMembers].map((u) => u.id)))
        : [],
    );
  }

  function reset() {
    setStayAudience("reservation");
    setNote("");
    setPriority("medium");
    setOnlySelected(false);
    setPicked([]);
    setWholeBooking(true);
    setPickedItineraries([]);
    setWholeBlocks(true);
    setPickedBlocks([]);
  }

  const assign = useMutation({
    mutationFn: async (): Promise<{ created: unknown[]; failed: number; bookingIds: string[] }> => {
      const base = {
        section,
        itineraryScope,
        note: note.trim() || undefined,
        priority,
        assigneeIds: (isStay || onlySelected) && picked.length ? picked : undefined,
      };
      // Itinerary level: one request per block booking (each is tracked and resolved on its own).
      if (blockMode && blockBookings) {
        const targets = wholeBlocks ? blockBookings : blockBookings.filter((b) => pickedBlocks.includes(b.id));
        const results = await Promise.allSettled(
          targets.map((b) =>
            bookingTasksApi.assignSection(b.id, { ...base, itineraryId: b.itineraryId ?? undefined }),
          ),
        );
        const created = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
        // Nothing went through: surface the real reason instead of a vague "0 sent".
        if (created.length === 0) {
          const firstFailure = results.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
          throw firstFailure?.reason ?? new Error("Could not send the request");
        }
        return {
          created,
          failed: results.length - created.length,
          bookingIds: targets.filter((_, i) => results[i].status === "fulfilled").map((b) => b.id),
        };
      }
      // One request per itinerary picked (each is tracked and resolved on its own); otherwise a single whole-booking request.
      if (isMultiPackage && !wholeBooking) {
        const created = await Promise.all(
          pickedItineraries.map((itineraryId) => bookingTasksApi.assignSection(bookingId, { ...base, itineraryId })),
        );
        return { created, failed: 0, bookingIds: [bookingId] };
      }
      return { created: [await bookingTasksApi.assignSection(bookingId, base)], failed: 0, bookingIds: [bookingId] };
    },
    onSuccess: ({ created, failed, bookingIds }) => {
      const n = created.length;
      const noun = blockMode ? (n > 1 ? "block bookings" : "block booking") : null;
      toast({
        title: blockMode
          ? `Request sent to ${stayAudienceLabel || deptNames || label} for ${n} ${noun}`
          : n > 1
            ? `${n} requests sent to ${stayAudienceLabel || deptNames || label}`
            : `Request sent to ${stayAudienceLabel || deptNames || label}`,
        description:
          (blockMode
            ? `They'll see ${n > 1 ? "them" : "it"} on their dashboard and in My Tasks.`
            : bookingNumber
              ? `They'll see ${n > 1 ? "them" : "it"} for booking file ${bookingNumber} on their dashboard and in My Tasks.`
              : `They'll see ${n > 1 ? "them" : "it"} on their dashboard and in My Tasks.`) +
          (failed > 0 ? ` ${failed} could not be sent — please try those again.` : ""),
      });
      for (const id of bookingIds) {
        qc.invalidateQueries({ queryKey: ["booking-tasks", id] });
        if (blockMode) qc.invalidateQueries({ queryKey: ["block-workflow", id] });
      }
      qc.invalidateQueries({ queryKey: ["my-tasks"] });
      setOpen(false);
      reset();
    },
    onError: (e: any) =>
      toast({
        title: "Could not send the request",
        description: e?.response?.data?.message ?? e?.message,
        variant: "destructive",
      }),
  });

  const noDepartment = !optionsLoading && !optionsError && owningDepartments.length === 0;
  // Stay: Operation / Both need at least one person; Reservation with nobody picked notifies the whole department (as before).
  const needsPeople = isStay ? stayAudience !== "reservation" && picked.length === 0 : onlySelected && picked.length === 0;
  const needsItinerary = isMultiPackage && !wholeBooking && pickedItineraries.length === 0;
  const needsBlocks = blockMode && !wholeBlocks && pickedBlocks.length === 0;
  const canSubmit =
    !assign.isPending &&
    !optionsLoading &&
    !optionsError &&
    !noDepartment &&
    !needsPeople &&
    !needsItinerary &&
    !needsBlocks;

  const toggleItinerary = (id: string) => {
    const next = pickedItineraries.includes(id)
      ? pickedItineraries.filter((p) => p !== id)
      : [...pickedItineraries, id];
    setPickedItineraries(next);
    // Un-picking the last itinerary falls back to "whole booking".
    setWholeBooking(next.length === 0);
  };

  const toggleBlock = (id: string) => {
    const next = pickedBlocks.includes(id) ? pickedBlocks.filter((p) => p !== id) : [...pickedBlocks, id];
    setPickedBlocks(next);
    // Un-picking the last block booking falls back to "all".
    setWholeBlocks(next.length === 0);
  };

  const togglePerson = (id: string) =>
    setPicked((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));

  return (
    <>
      {!hideTrigger && (
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={viewOnly ? `See the tasks assigned from the ${label} section` : `Assign a task to the ${label} department`}
        className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-white shadow-sm ring-1 ring-white/30 transition-colors hover:bg-white/35 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        {viewOnly ? <ListChecks className="h-3 w-3" /> : <ClipboardPlus className="h-3 w-3" />}
        {viewOnly ? "Tasks" : "Assign Task"}
        {openCount > 0 && (
          <span className="ml-0.5 rounded-full bg-white px-1.5 text-[9px] font-bold leading-4 text-slate-700">
            {openCount}
          </span>
        )}
      </button>
      )}

      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (assign.isPending) return;
          setOpen(v);
        }}
      >
        <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-lg">
          <DialogHeader className="shrink-0 border-b border-slate-100 px-6 pb-4 pt-6 pr-12">
            <DialogTitle>
              {tasksTab ? `Tasks — ${label}` : `Assign Task — ${label}`}
              {!blockMode && itineraryScope === "additional" ? ` · ${ITINERARY_SCOPE_LABEL.additional}` : ""}
            </DialogTitle>
            <DialogDescription>
              {tasksTab
                ? `${bookingNumber ? `Booking file ${bookingNumber}. ` : ""}Every task assigned from the ${label} section of this itinerary, with its conversation.`
                : blockMode
                ? scopeLabel
                  ? `Itinerary ${scopeLabel}. `
                  : ""
                : bookingNumber
                  ? `Booking file ${bookingNumber}. `
                  : ""}
              {isOperation && !tasksTab && !optionsLoading && !noDepartment
                ? "The Operation Team takes over the whole booking — they add the booking details and then send the requests to Reservation, Transport, Ticketing and Permit. "
                : ""}
              {tasksTab
                ? ""
                : optionsLoading
                  ? "Finding the right department…"
                  : noDepartment
                    ? ""
                    : `This goes straight to the ${deptNames || label} team's dashboard and My Tasks page — it only appears there once you send it.`}
            </DialogDescription>
          </DialogHeader>

          {showTabs && (
            <div className="flex shrink-0 gap-1 border-b border-slate-100 px-6 pt-2" role="tablist">
              {([
                ["new", "New task"],
                ["tasks", openCount > 0 ? `Assigned tasks (${openCount})` : "Assigned tasks"],
              ] as const).map(([key, text]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={`-mb-px border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                    tab === key
                      ? "border-orange-500 text-orange-700"
                      : "border-transparent text-slate-400 hover:text-slate-700"
                  }`}
                >
                  {text}
                </button>
              ))}
            </div>
          )}

          {tasksTab ? (
            <>
              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
                <SectionTasksView bookingId={bookingId} section={section} itineraryScope={itineraryScope} onCreateNew={showTabs ? () => setTab("new") : undefined} />
              </div>
              <DialogFooter className="shrink-0 border-t border-slate-100 px-6 py-4">
                <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                  Close
                </Button>
                {showTabs && (
                  <Button type="button" onClick={() => setTab("new")}>
                    <ClipboardPlus className="h-4 w-4" /> New task
                  </Button>
                )}
              </DialogFooter>
            </>
          ) : (
          <>

          {/* Scrollable body — the dialog is capped to 90% of the screen height, so long content scrolls here */}
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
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
            {blockMode && blockBookings && (
              <div className="space-y-2">
                <span className="text-xs font-semibold text-slate-600">Which block bookings is this request for?</span>
                <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setWholeBlocks(true);
                      setPickedBlocks([]);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
                      wholeBlocks ? "border-orange-400 bg-orange-50 text-orange-700" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
                    }`}
                  >
                    <Layers className="h-3 w-3" />
                    All block bookings ({blockBookings.length})
                  </button>
                  {blockBookings.map((b) => {
                    const on = pickedBlocks.includes(b.id);
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => toggleBlock(b.id)}
                        className={`max-w-full truncate rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
                          on ? "border-orange-400 bg-orange-50 text-orange-700" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
                        }`}
                        title={b.sub ? `${b.label} — ${b.sub}` : b.label}
                      >
                        {b.label}
                        {b.sub ? ` · ${b.sub}` : ""}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-400">
                  {wholeBlocks
                    ? blockBookings.length > 1
                      ? `A separate request is sent for each of the ${blockBookings.length} block bookings, so each can be followed up on its own.`
                      : "One request for this block booking."
                    : pickedBlocks.length > 1
                      ? `A separate request is sent for each of the ${pickedBlocks.length} block bookings you picked, so each can be followed up on its own.`
                      : "Only this block booking's request is sent."}
                </p>
              </div>
            )}

            {isMultiPackage && (
              <div className="space-y-2">
                <span className="text-xs font-semibold text-slate-600">Which itinerary is this request for?</span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setWholeBooking(true);
                      setPickedItineraries([]);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
                      wholeBooking ? "border-orange-400 bg-orange-50 text-orange-700" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
                    }`}
                  >
                    <Layers className="h-3 w-3" />
                    Whole booking ({packages.length} itineraries)
                  </button>
                  {packages.map((pkg) => {
                    const on = pickedItineraries.includes(pkg.itineraryId);
                    return (
                      <button
                        key={pkg.itineraryId}
                        type="button"
                        onClick={() => toggleItinerary(pkg.itineraryId)}
                        className={`max-w-full truncate rounded-full border px-3 py-1 text-[11px] font-semibold transition-colors ${
                          on ? "border-orange-400 bg-orange-50 text-orange-700" : "border-slate-200 bg-white text-slate-500 hover:bg-slate-50"
                        }`}
                        title={pkg.title}
                      >
                        {pkg.title}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-400">
                  {wholeBooking
                    ? "One request covering every itinerary in this booking."
                    : pickedItineraries.length > 1
                      ? `A separate request is sent for each of the ${pickedItineraries.length} itineraries you picked, so each can be followed up on its own.`
                      : "Only this itinerary's rows will show up on their dashboard."}
                </p>
              </div>
            )}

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

            {!noDepartment && !optionsError && (
              <div className="space-y-2">
                <span className="text-xs font-semibold text-slate-600">Who should be notified?</span>
                {isStay && (
                  <>
                    <select
                      value={stayAudience}
                      onChange={(e) => changeStayAudience(e.target.value as StayAudience)}
                      aria-label="Department to notify"
                      className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 shadow-sm focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400"
                    >
                      <option value="reservation">Reservation department{members.length ? ` (${members.length})` : ""}</option>
                      <option value="operation" disabled={operationMembers.length === 0}>
                        Operation department{operationMembers.length ? ` (${operationMembers.length})` : " (no members)"}
                      </option>
                      <option value="both" disabled={operationMembers.length === 0}>
                        Both departments{operationMembers.length ? ` (${bothCount})` : ""}
                      </option>
                    </select>

                    {stayMembers.length > 0 && (
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">
                          {picked.length} of {stayMembers.length} selected
                        </span>
                        <span className="flex gap-3">
                          <button
                            type="button"
                            onClick={() => setPicked(stayMembers.map((u) => u.id))}
                            className="font-semibold text-orange-600 hover:underline"
                          >
                            Select all
                          </button>
                          <button
                            type="button"
                            onClick={() => setPicked([])}
                            className="font-semibold text-slate-500 hover:underline"
                          >
                            Clear
                          </button>
                        </span>
                      </div>
                    )}

                    <div className="max-h-40 space-y-0.5 overflow-y-auto rounded-lg border border-slate-200 p-1.5">
                      {stayMembers.length === 0 && (
                        <p className="px-2 py-1.5 text-xs text-slate-400">No people found in this department.</p>
                      )}
                      {stayMembers.map((u) => {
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
                  </>
                )}
                {!isStay && (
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
                )}

                {!isStay && onlySelected && (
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
                  {isStay
                    ? stayAudience === "reservation"
                      ? "Pick people to notify only them, or leave everyone unticked to notify the whole Reservation department. The whole department can always see the task in My Tasks."
                      : "Only the people ticked are notified and get the task in My Tasks. The Reservation department can still see it in My Tasks."
                    : "The whole department can always see the task in My Tasks — this only controls who gets the notification."}
                </p>
              </div>
            )}
          </div>
          </div>

          <DialogFooter className="shrink-0 border-t border-slate-100 px-6 py-4">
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
                  <ClipboardPlus className="h-4 w-4" /> Assign Task
                </>
              )}
            </Button>
          </DialogFooter>
          </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}