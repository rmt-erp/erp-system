"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2 } from "lucide-react";
import { apiClient } from "@/lib/api/client";
import { useToast } from "@/hooks/use-toast";

/**
 * Tour leader fields of the Itinerary table's GUIDE column.
 *
 * When the booking's itinerary includes a tour leader (Itinerary → "Tour leader" + how many), every day of the table gets
 * one typeable field per tour leader, with a Save button next to it. The field suggests the guides / staff of the Inventory
 * as you type, but whatever is typed is kept — a name that is not in the Inventory is saved as it is.
 * Mirrors BookingTourLeaderService on the API; nothing here touches the booking's guide lines or their statuses.
 */

export interface BookingTourLeaders {
  /** How many tour leaders the itinerary has (0 = none → no fields are shown). */
  count: number;
  /** day number (as text) → one name per tour leader ('' = nobody typed yet). */
  assignments: Record<string, string[]>;
}

const queryKeyFor = (bookingId: string) => ["booking-tour-leaders", bookingId] as const;

const fetchTourLeaders = (bookingId: string) =>
  apiClient.get<BookingTourLeaders>(`/bookings/${bookingId}/tour-leaders`).then((r) => r.data);

/** The booking's tour leader count and the names typed so far. Never throws — a failed load just means "no fields". */
export function useBookingTourLeaders(bookingId: string, enabled: boolean): BookingTourLeaders {
  const { data } = useQuery({
    queryKey: queryKeyFor(bookingId),
    queryFn: () => fetchTourLeaders(bookingId),
    enabled: enabled && !!bookingId,
    staleTime: 60_000,
    retry: false,
  });
  return data ?? { count: 0, assignments: {} };
}

/** Name suggestions for every tour leader field of one table (rendered once; the inputs point at it by id). */
export function tourLeaderDatalistId(bookingId: string): string {
  return `tour-leader-guides-${bookingId}`;
}

export function TourLeaderDatalist({
  bookingId,
  guides,
}: {
  bookingId: string;
  guides: { name: string; roleName: string | null }[];
}) {
  const seen = new Set<string>();
  return (
    <datalist id={tourLeaderDatalistId(bookingId)}>
      {guides.map((g) => {
        const key = g.name.trim().toLowerCase();
        if (!key || seen.has(key)) return null;
        seen.add(key);
        return (
          <option key={key} value={g.name}>
            {g.roleName ?? ""}
          </option>
        );
      })}
    </datalist>
  );
}

/** "Tour Leader" — or "Tour Leader 2" when there are several — in the Guide Role column. */
export function TourLeaderRoleLabel({ slot, count }: { slot: number; count: number }) {
  return (
    <div className="leading-tight">
      <div className="font-medium text-slate-700">{count > 1 ? `Tour Leader ${slot + 1}` : "Tour Leader"}</div>
    </div>
  );
}

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

/** One tour leader field (one day, one tour leader): type or pick a name, then press Save. */
export function TourLeaderInput({
  bookingId,
  dayNumber,
  slot,
  savedName,
  canEdit,
}: {
  bookingId: string;
  dayNumber: number;
  slot: number;
  savedName: string;
  canEdit: boolean;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [value, setValue] = useState(savedName);

  // Follow what is saved (after a save, or when the booking is reloaded).
  useEffect(() => {
    setValue(savedName);
  }, [savedName]);

  const dirty = tidy(value) !== tidy(savedName);

  const save = useMutation({
    mutationFn: () =>
      apiClient
        .patch<BookingTourLeaders>(`/bookings/${bookingId}/itinerary-table/tour-leaders`, {
          dayNumber,
          slot,
          name: tidy(value),
        })
        .then((r) => r.data),
    onSuccess: (data) => {
      qc.setQueryData(queryKeyFor(bookingId), data);
      toast({ title: tidy(value) ? "Tour leader saved" : "Tour leader cleared" });
    },
    onError: (e: any) =>
      toast({
        title: "Could not save the tour leader",
        description: e?.response?.data?.message ?? e?.message,
        variant: "destructive",
      }),
  });

  if (!canEdit) {
    return savedName ? (
      <span className="truncate text-xs font-medium text-slate-700">{savedName}</span>
    ) : (
      <span className="text-slate-300">—</span>
    );
  }

  const submit = () => {
    if (dirty && !save.isPending) save.mutate();
  };

  return (
    <div className="flex w-full min-w-[170px] max-w-[260px] items-center gap-1.5">
      <input
        type="text"
        list={tourLeaderDatalistId(bookingId)}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            submit();
          }
        }}
        maxLength={255}
        autoComplete="off"
        placeholder="Type tour leader name"
        aria-label={`Tour leader ${slot + 1}, day ${dayNumber}`}
        className="h-8 min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700 shadow-xs outline-none placeholder:text-slate-400 hover:border-slate-300 focus-visible:ring-2 focus-visible:ring-slate-300"
      />
      <button
        type="button"
        onClick={submit}
        disabled={!dirty || save.isPending}
        title={dirty ? "Save this tour leader" : savedName ? "Saved" : "Type a name to save"}
        className={`inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-md border px-2 text-xs font-medium transition-colors disabled:cursor-not-allowed ${
          dirty
            ? "border-slate-700 bg-slate-800 text-white hover:bg-slate-700"
            : savedName
              ? "border-emerald-200 bg-emerald-50 text-emerald-600"
              : "border-slate-200 bg-white text-slate-400 opacity-60"
        }`}
      >
        {save.isPending ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : !dirty && savedName ? (
          <Check className="h-3.5 w-3.5" />
        ) : (
          "Save"
        )}
      </button>
    </div>
  );
}