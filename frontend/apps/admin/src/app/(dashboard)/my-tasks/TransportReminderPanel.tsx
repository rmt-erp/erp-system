"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, CheckCircle2, Truck } from "lucide-react";
import { myTasksApi, TRANSPORT_REMINDERS_KEY, type TransportReminder } from "@/lib/api/myTaskApi";
import { useToast } from "@/hooks/use-toast";

// ─────────────────────────────────────────────────────────────────────────────
// The Transport department's monthly "Transport allocation reminder", shown at the top of My Tasks.
//
// The API creates one on the 10th of every month (Jan 10, Feb 10 …) and only returns it to members of
// the Transport department. Any of them can mark it resolved, which resolves it for the whole
// department. Renders nothing when there is nothing open (or if the request fails), so My Tasks looks
// exactly as before for everyone else.
// ─────────────────────────────────────────────────────────────────────────────

function timeAgo(iso: string) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

function ReminderCard({ reminder }: { reminder: TransportReminder }) {
  const qc = useQueryClient();
  const { toast } = useToast();

  const resolve = useMutation({
    mutationFn: () => myTasksApi.resolveReminder(reminder.id),
    onSuccess: () => {
      // Refresh this card and the navbar count (both live under the ["my-tasks"] key).
      qc.invalidateQueries({ queryKey: ["my-tasks"] });
    },
    onError: (e: any) =>
      toast({
        title: "Couldn't resolve the reminder",
        description: e?.response?.data?.message ?? e?.message,
        variant: "destructive",
      }),
  });

  return (
    <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50/50 p-4">
      <Truck className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-foreground">{reminder.title}</p>
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
            {reminder.periodLabel}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-500 ring-1 ring-slate-200">
            <BellRing className="h-3 w-3" />
            Monthly · 10th
          </span>
        </div>
        {reminder.message && <p className="mt-1 text-sm text-muted-foreground">{reminder.message}</p>}
        <p className="mt-1 text-[11px] text-muted-foreground">Sent {timeAgo(reminder.createdAt)} to the Transport team</p>
      </div>
      <button
        type="button"
        onClick={() => resolve.mutate()}
        disabled={resolve.isPending}
        className="flex shrink-0 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40"
      >
        <CheckCircle2 className="h-3.5 w-3.5" />
        {resolve.isPending ? "Resolving…" : "Mark resolved"}
      </button>
    </div>
  );
}

export function TransportReminderPanel() {
  const { data: reminders = [] } = useQuery({
    queryKey: TRANSPORT_REMINDERS_KEY,
    queryFn: () => myTasksApi.reminders(),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    // A failed lookup must never break My Tasks — it just shows nothing.
    retry: false,
  });

  if (reminders.length === 0) return null;

  return (
    <div className="space-y-2">
      {reminders.map((r) => (
        <ReminderCard key={r.id} reminder={r} />
      ))}
    </div>
  );
}