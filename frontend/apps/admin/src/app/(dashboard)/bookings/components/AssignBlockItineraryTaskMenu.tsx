"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ClipboardPlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { bookingApi } from "@/lib/api/bookingApi";
import { TASK_SECTION_CHIP, type TaskSection } from "@/lib/task-sections";
import { AssignSectionTaskButton, type BlockTaskTarget } from "./AssignSectionTaskButton";

/**
 * The departments Sales can hand block bookings to. Same list as the All Bookings row menu
 * (AssignBookingTaskMenu): each maps to the Itinerary-table section that department owns, so the request is
 * routed exactly like the "Assign Task" button on a booking's Itinerary tab (the server derives the
 * department from the section). The Operation Team comes first: its task covers the WHOLE block booking and
 * lets Sales name the Operation people who should take it (the dialog's "Only selected people").
 */
const ASSIGN_TARGETS: { section: TaskSection; label: string }[] = [
  { section: "operation", label: "Operation Team" },
  { section: "stay", label: "Reservation" },
  { section: "flight", label: "Ticketing" },
  { section: "transport", label: "Transport" },
  { section: "permit", label: "Permit" },
];

const fmtDay = (ymd?: string | null) => {
  if (!ymd) return "";
  const d = new Date(`${String(ymd).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

interface AssignBlockItineraryTaskMenuProps {
  /** The itinerary the block bookings were grouped under ('none' = block bookings built without an itinerary). */
  itineraryId: string;
  itineraryTitle: string;
}

/**
 * "Assign Task" on an itinerary card of All Bookings → Block Booking.
 *
 * Pick a department, then the SAME dialog the Itinerary table uses opens (instruction, priority, whole
 * department or only selected people). The request goes to the block bookings of this itinerary — all of them
 * or a hand-picked set — one ordinary section task per block booking. Each task opens its own booking's
 * Itinerary tab, scrolled to the section (see sectionTaskHref), and giving a task never changes the block
 * booking's workflow step.
 */
export function AssignBlockItineraryTaskMenu({ itineraryId, itineraryTitle }: AssignBlockItineraryTaskMenuProps) {
  const [section, setSection] = useState<TaskSection | null>(null);
  // The block bookings are only fetched once the menu has been opened (so a page of cards loads nothing extra).
  const [wanted, setWanted] = useState(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["bookings", "block-itinerary-assign", itineraryId],
    queryFn: () => bookingApi.list({ bookingType: "block", itineraryId, limit: 200 }),
    enabled: wanted,
    staleTime: 0,
  });

  // A cancelled departure has nothing left to assign.
  const targets = useMemo<BlockTaskTarget[]>(
    () =>
      (data?.data ?? [])
        .filter((b) => b.status !== "cancelled" && b.blockStage !== "cancelled")
        .map((b) => ({
          id: b.id,
          label: b.bookingNumber || b.bookingFileName || "Block booking",
          sub: [b.agentName, fmtDay(b.departureDate)].filter(Boolean).join(" · ") || null,
          // A block booking built from several itineraries: send the request for THIS itinerary only.
          itineraryId:
            itineraryId !== "none" && (b.packages?.length ?? 0) > 1 && b.packages.some((p) => p.itineraryId === itineraryId)
              ? itineraryId
              : null,
        })),
    [data, itineraryId],
  );

  const close = () => setSection(null);
  const ready = !!section && !isLoading && !isError && targets.length > 0;

  return (
    <>
      <DropdownMenu modal={false} onOpenChange={(o) => o && setWanted(true)}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5 text-slate-600 hover:border-orange-300 hover:bg-orange-50 hover:text-orange-700"
            title="Assign a task to a department for this itinerary's block bookings"
          >
            <ClipboardPlus className="h-3.5 w-3.5" />
            Assign Task
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuLabel className="text-[11px] text-slate-500">Assign task to…</DropdownMenuLabel>
          <DropdownMenuSeparator />
          {ASSIGN_TARGETS.map((t) => (
            <DropdownMenuItem key={t.section} onSelect={() => setSection(t.section)} className="gap-2">
              <span className={`h-2.5 w-2.5 rounded-full border ${TASK_SECTION_CHIP[t.section]}`} />
              {t.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* The real dialog — only mounted once the block bookings are known. */}
      {ready && section && (
        <AssignSectionTaskButton
          bookingId={targets[0].id}
          section={section}
          blockBookings={targets}
          scopeLabel={itineraryTitle}
          hideTrigger
          open
          onOpenChange={(o) => {
            if (!o) close();
          }}
        />
      )}

      {/* Waiting for the list, or nothing to assign to. */}
      {!!section && !ready && (
        <Dialog open onOpenChange={(o) => !o && close()}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Assign Task</DialogTitle>
              <DialogDescription>Itinerary {itineraryTitle}</DialogDescription>
            </DialogHeader>
            {isLoading ? (
              <div className="flex items-center gap-2 py-4 text-sm text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading block bookings…
              </div>
            ) : (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {isError
                    ? "Couldn't load the block bookings of this itinerary. Close this and try again."
                    : "There is no active block booking in this itinerary to assign a task for."}
                </span>
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}