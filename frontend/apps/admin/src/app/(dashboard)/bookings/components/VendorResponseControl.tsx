"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { bookingTasksApi } from "@/lib/api/bookingTasksApi";
import { VENDOR_RESPONSES, isVendorResponse, type VendorResponseStatus } from "@/lib/task-status";

/**
 * "What did the vendor answer?" — Confirmed / Waitlisted / Not able to confirm — on a request Sales
 * sent to the department (Reservation for hotels). Shown to members of that department only; the
 * API enforces the same rule. Sales is notified and decides when to mark the request resolved.
 *
 *  • variant "buttons": three buttons, then an optional note (e.g. the confirmation number).
 *  • variant "select":  one compact dropdown for table cells — changes straight away.
 */
export function VendorResponseControl({
  bookingId,
  taskId,
  status,
  variant = "buttons",
  onChanged,
}: {
  bookingId: string;
  taskId: string;
  status: string;
  variant?: "buttons" | "select";
  onChanged?: () => void;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [pending, setPending] = useState<VendorResponseStatus | null>(null);
  const [note, setNote] = useState("");

  const save = useMutation({
    mutationFn: (v: { next: VendorResponseStatus; note?: string }) =>
      bookingTasksApi.setVendorResponse(bookingId, taskId, v.next, v.note),
    onSuccess: () => {
      toast({ title: "Vendor’s answer saved", description: "The person who sent the request has been told." });
      setPending(null);
      setNote("");
      qc.invalidateQueries({ queryKey: ["booking-task", bookingId, taskId] });
      qc.invalidateQueries({ queryKey: ["booking-tasks", bookingId] });
      qc.invalidateQueries({ queryKey: ["my-tasks"] });
      onChanged?.();
    },
    onError: (e: any) =>
      toast({
        title: "Could not save the vendor’s answer",
        description: e?.response?.data?.message ?? e?.message,
        variant: "destructive",
      }),
  });

  const current = isVendorResponse(status) ? status : null;

  if (variant === "select") {
    return (
      <span onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1">
        <select
          value={current ?? ""}
          disabled={save.isPending}
          onChange={(e) => {
            const next = e.target.value;
            if (isVendorResponse(next)) save.mutate({ next });
          }}
          className="h-7 rounded-md border border-slate-200 bg-white px-1.5 text-[11px] font-semibold text-slate-700 outline-none focus:border-blue-300 disabled:opacity-50"
          aria-label="Vendor’s answer"
        >
          <option value="" disabled>
            Vendor’s answer…
          </option>
          {VENDOR_RESPONSES.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
        {save.isPending && <Loader2 className="h-3 w-3 animate-spin text-slate-400" />}
      </span>
    );
  }

  const pendingMeta = VENDOR_RESPONSES.find((r) => r.value === pending);

  return (
    <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2.5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Vendor’s answer</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {VENDOR_RESPONSES.map((r) => {
          const on = current === r.value;
          return (
            <button
              key={r.value}
              type="button"
              disabled={save.isPending}
              onClick={() => {
                if (on) return;
                setPending(r.value);
                setNote("");
              }}
              className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                on
                  ? r.active
                  : pending === r.value
                    ? "border-blue-300 bg-blue-50 text-blue-700"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {r.label}
            </button>
          );
        })}
      </div>

      {pending && pendingMeta && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            autoFocus
            value={note}
            maxLength={1000}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") save.mutate({ next: pending, note });
              if (e.key === "Escape") setPending(null);
            }}
            placeholder={pendingMeta.notePlaceholder}
            className="h-8 min-w-[200px] flex-1 rounded-lg border border-slate-200 px-2.5 text-xs outline-none focus:border-blue-300"
          />
          <button
            type="button"
            disabled={save.isPending}
            onClick={() => save.mutate({ next: pending, note })}
            className="h-8 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white disabled:opacity-50"
          >
            {save.isPending ? "Saving…" : `Mark ${pendingMeta.label.toLowerCase()}`}
          </button>
          <button
            type="button"
            onClick={() => setPending(null)}
            className="h-8 rounded-lg px-2 text-xs font-semibold text-slate-500 hover:bg-slate-50"
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
