"use client";

import { useState } from "react";
import { ClipboardPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TASK_SECTION_CHIP, type TaskSection } from "@/lib/task-sections";
import { AssignSectionTaskButton } from "./AssignSectionTaskButton";

/**
 * The departments Sales can hand a booking to straight from the All Bookings list. Each entry maps to the
 * Itinerary-table section that department owns, so the request is routed exactly like the "Assign Task"
 * button on the booking's Itinerary tab (the server derives the department from the section).
 *   Reservation → Stay · Transport → Transport · Permit → Permit · Ticketing → Flight
 */
const ASSIGN_TARGETS: { section: TaskSection; label: string }[] = [
  { section: "stay", label: "Reservation" },
  { section: "transport", label: "Transport" },
  { section: "permit", label: "Permit" },
  { section: "flight", label: "Ticketing" },
];

interface AssignBookingTaskMenuProps {
  bookingId: string;
  bookingNumber?: string | null;
}

/**
 * "Assign Task" icon button for one row of the All Bookings table. Opens a small menu of departments;
 * picking one opens the same assign dialog used on the Itinerary tab (instruction, priority, who to notify).
 * The dialog is only mounted once a department is picked, so rows don't each load booking data up front.
 */
export function AssignBookingTaskMenu({ bookingId, bookingNumber }: AssignBookingTaskMenuProps) {
  const [section, setSection] = useState<TaskSection | null>(null);

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-slate-400 hover:text-orange-600 hover:bg-orange-50"
            title="Assign task to a department"
          >
            <ClipboardPlus className="w-4 h-4" />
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

      {section && (
        <AssignSectionTaskButton
          bookingId={bookingId}
          bookingNumber={bookingNumber}
          section={section}
          hideTrigger
          open
          onOpenChange={(o) => {
            if (!o) setSection(null);
          }}
        />
      )}
    </>
  );
}