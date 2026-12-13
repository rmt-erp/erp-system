"use client";

import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  CircleDashed,
  Loader2,
  Mail,
  Plane,
  Save,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import {
  bookingTicketingApi,
  isTtlStopped,
  SECTOR_CLASS_CHIP,
  SECTOR_CLASS_LABEL,
  TTL_REMINDER_DAYS,
  type SaveTicketingLinePayload,
  type TicketingLine,
  type TicketingSectorClass,
} from "@/lib/api/bookingTicketingApi";
import { serviceInventoryApi } from "@/lib/api/serviceApi";
import { SectionVendorEmailButton } from "./SectionVendorEmailButton";

/** The flight's booking status from the Itinerary table's Flight column — shown instead of the ticketing state. */
const FLIGHT_STATUS_UI: Record<string, { label: string; chip: string }> = {
  confirmed: { label: "Confirmed", chip: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  issued: { label: "Issued", chip: "border-sky-200 bg-sky-50 text-sky-700" },
  wait_listed: { label: "Waitlisted", chip: "border-amber-200 bg-amber-50 text-amber-700" },
  cancelled: { label: "Cancelled", chip: "border-rose-200 bg-rose-50 text-rose-700" },
  not_available: { label: "Not available", chip: "border-slate-300 bg-slate-100 text-slate-600" },
  pending: { label: "Pending", chip: "border-amber-200 bg-amber-50 text-amber-600" },
};

const CURRENCIES = ["USD", "NPR", "INR", "EUR", "GBP"];

// ── Time-limit helpers ────────────────────────────────────────────────────────
// Ticketing time limits are entered and shown in Nepal time (UTC+05:45), the office's and the reminder's clock.

const NPT_OFFSET = "+05:45";

/** ISO instant → "yyyy-MM-ddTHH:mm" as seen in Kathmandu (for <input type="datetime-local">). */
function toNptInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(+d)) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kathmandu",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** "yyyy-MM-ddTHH:mm" typed as Kathmandu time → ISO instant. */
function fromNptInput(v: string): string | null {
  if (!v) return null;
  const d = new Date(`${v}:00${NPT_OFFSET}`);
  return Number.isNaN(+d) ? null : d.toISOString();
}

function fmtDate(iso: string | null) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-").map(Number);
  return format(new Date(y, m - 1, d), "d MMM yyyy");
}

/**
 * The time-limit countdown. Once the flight is Confirmed / Issued in the Itinerary table the timer is stopped, so the
 * countdown gives way to a "Timer stopped" chip naming the status that stopped it.
 */
function TtlBadge({ days, stopped, flightStatus }: { days: number | null; stopped: boolean; flightStatus?: string | null }) {
  if (days == null) return null;
  if (stopped) {
    const by = flightStatus === "confirmed" || flightStatus === "issued" ? FLIGHT_STATUS_UI[flightStatus].label : null;
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
        <CheckCircle2 className="h-2.5 w-2.5" />
        Timer stopped{by ? ` · ${by}` : ""}
      </span>
    );
  }
  const overdue = days < 0;
  const soon = days <= TTL_REMINDER_DAYS;
  const cls = overdue
    ? "border-rose-200 bg-rose-50 text-rose-700"
    : soon
      ? "border-amber-200 bg-amber-50 text-amber-700"
      : "border-slate-200 bg-slate-50 text-slate-500";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${cls}`}>
      {soon && <BellRing className="h-2.5 w-2.5" />}
      {overdue ? `${-days} day${days === -1 ? "" : "s"} overdue` : days === 0 ? "Due today" : `${days} day${days === 1 ? "" : "s"} left`}
    </span>
  );
}

/**
 * Small hint under the Actual fare input. The RMT price itself is loaded INTO the input (see draftOf) until Ticketing
 * saves a fare of their own; this only says so, and explains why there is no RMT price when the fare has none.
 */
function RmtHint({ line, prefilled }: { line: TicketingLine; prefilled: boolean }) {
  const rmt = line.rmt;
  // NPR fares also show the USD equivalent, at the same rate the service page uses.
  const { data: usdRate } = useQuery({
    queryKey: ["ticketing-usd-rate"],
    queryFn: () => serviceInventoryApi.getUSDRate(),
    enabled: !!prefilled && rmt?.currency === "NPR",
    staleTime: 5 * 60_000,
    retry: false,
  });
  if (!rmt) return line.rmtNote ? <p className="mt-1 text-[10px] text-slate-400">{line.rmtNote}</p> : null;
  if (!prefilled) return null;
  return (
    <p className="mt-1 text-[11px] font-semibold text-violet-700">
      Loaded from RMT price
      {rmt.currency === "NPR" && usdRate && usdRate > 0 ? (
        <span className="font-normal text-violet-500"> (≈ ${Math.ceil(rmt.rawAmount / usdRate).toLocaleString("en-US")})</span>
      ) : null}
      <span className="font-normal text-violet-500"> · edit if the ticketed fare differs, then Save</span>
    </p>
  );
}

const AIRLINE_TYPE_UI: Record<string, { label: string; chip: string }> = {
  local: { label: "Local", chip: "border-sky-200 bg-sky-50 text-sky-700" },
  foreigner: { label: "Foreigner", chip: "border-indigo-200 bg-indigo-50 text-indigo-700" },
  international: { label: "International", chip: "border-violet-200 bg-violet-50 text-violet-700" },
  charter: { label: "Charter", chip: "border-orange-200 bg-orange-50 text-orange-700" },
};

/** Which partner group the airline belongs to, e.g. "Group: Buddha Air · Foreigner". */
function AirlineGroupChip({ line }: { line: TicketingLine }) {
  const type = line.airlineType ? AIRLINE_TYPE_UI[line.airlineType] : undefined;
  const label = [line.partnerGroupName ? `Group: ${line.partnerGroupName}` : null, type?.label].filter(Boolean).join(" · ");
  if (!label) return null;
  return (
    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${type?.chip ?? "border-slate-200 bg-white text-slate-600"}`}>
      {label}
    </span>
  );
}

// ── One editable row ──────────────────────────────────────────────────────────

interface Draft {
  pnr: string;
  fare: string;
  currency: string;
  ttl: string;
  sectorClass: TicketingSectorClass;
}

/** What is saved on the server for this line. */
const savedOf = (l: TicketingLine): Draft => ({
  pnr: l.pnr ?? "",
  fare: l.actualFare == null ? "" : String(l.actualFare),
  currency: l.fareCurrency || "USD",
  ttl: toNptInput(l.ticketingTimeLimit),
  sectorClass: l.sectorClass,
});

/** True while no actual fare is saved yet and the airline sector has an RMT price to start from. */
const rmtPrefillOf = (l: TicketingLine) => (l.actualFare == null && l.rmt ? l.rmt : null);

/**
 * What the row's inputs start with: the saved values — except that, until a fare is saved, the Actual fare input
 * (and its currency) is loaded with the sector's RMT price. It stays an unsaved edit (see `dirty`), so Save keeps it.
 */
const draftOf = (l: TicketingLine): Draft => {
  const base = savedOf(l);
  const rmt = rmtPrefillOf(l);
  return rmt ? { ...base, fare: String(rmt.amount), currency: rmt.currency } : base;
};

function LineRow({
  line,
  bookingId,
  canEdit,
  selected,
  onToggleSelect,
}: {
  line: TicketingLine;
  bookingId: string;
  canEdit: boolean;
  selected: boolean;
  onToggleSelect: () => void;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => draftOf(line));

  // Re-sync when the server copy changes (after a save, or someone else edited).
  useEffect(() => setDraft(draftOf(line)), [line]);

  const dirty = useMemo(() => {
    const base = savedOf(line);
    return (Object.keys(base) as (keyof Draft)[]).some((k) => base[k] !== draft[k]);
  }, [line, draft]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["booking-ticketing", bookingId] });
    qc.invalidateQueries({ queryKey: ["booking-ticketing-summary"] });
    qc.invalidateQueries({ queryKey: ["ticketing-ttl-due"] });
  };

  const save = useMutation({
    mutationFn: (extra?: Partial<SaveTicketingLinePayload>) => {
      const fare = draft.fare.trim() === "" ? null : Number(draft.fare);
      if (fare != null && (Number.isNaN(fare) || fare < 0)) throw new Error("Enter the fare as a number, e.g. 245.50");
      return bookingTicketingApi.save(bookingId, line.lineKey, {
        pnr: draft.pnr.trim() ? draft.pnr.trim() : null,
        actualFare: fare,
        fareCurrency: draft.currency,
        ticketingTimeLimit: fromNptInput(draft.ttl),
        ...(draft.sectorClass !== line.sectorClass ? { sectorClass: draft.sectorClass } : {}),
        ...extra,
      });
    },
    onSuccess: (_res, extra) => {
      toast({ title: extra?.ticketed === true ? "Marked as ticketed" : extra?.ticketed === false ? "Reopened" : "Ticketing details saved" });
      refresh();
    },
    onError: (e: any) =>
      toast({ title: "Could not save", description: e?.response?.data?.message ?? e?.message, variant: "destructive" }),
  });

  // Older records may still carry a hand-set "ticketed" flag — those rows stay locked and can be reopened.
  const ticketed = !!line.ticketedAt;
  // The time-limit timer stops once the flight is Confirmed / Issued in the Itinerary table (or on that older flag).
  const ttlStopped = isTtlStopped(line);
  const lock = !canEdit || save.isPending;
  const missingForEmail = line.requiresEmail && (!line.pnr || line.actualFare == null || !line.ticketingTimeLimit);

  return (
    <tr className={`border-t border-slate-100 align-top ${ttlStopped ? "bg-emerald-50/30" : ""}`}>
      {/* Select for the airline email (STOL / International only) */}
      <td className="w-8 px-3 py-3">
        {line.requiresEmail ? (
          <input
            type="checkbox"
            checked={selected}
            onChange={onToggleSelect}
            disabled={!canEdit}
            title="Include in the airline email"
            className="h-3.5 w-3.5 accent-primary"
          />
        ) : null}
      </td>

      <td className="px-3 py-3">
        <p className="text-xs font-semibold text-slate-800">{line.sectorName ?? "—"}</p>
        <p className="mt-0.5 text-[11px] text-slate-500">
          Day {line.dayNumber} · {fmtDate(line.travelDate)}
          {line.flightNumber ? ` · ${line.flightNumber}` : ""}
        </p>
        {line.itineraryTitle && <p className="text-[10px] text-slate-400">{line.itineraryTitle}</p>}
        <div className="mt-1.5 flex items-center gap-1.5">
          {canEdit ? (
            <Select value={draft.sectorClass} onValueChange={(v) => setDraft((d) => ({ ...d, sectorClass: v as TicketingSectorClass }))}>
              <SelectTrigger className={`h-6 w-auto gap-1 rounded-full border px-2 text-[10px] font-semibold ${SECTOR_CLASS_CHIP[draft.sectorClass]}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(SECTOR_CLASS_LABEL) as TicketingSectorClass[]).map((c) => (
                  <SelectItem key={c} value={c} className="text-xs">
                    {SECTOR_CLASS_LABEL[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${SECTOR_CLASS_CHIP[line.sectorClass]}`}>
              {SECTOR_CLASS_LABEL[line.sectorClass]}
            </span>
          )}
          {line.sectorClassOverridden && <span className="text-[10px] text-slate-400">changed by hand</span>}
        </div>
      </td>

      <td className="px-3 py-3">
        <Input
          value={draft.pnr}
          onChange={(e) => setDraft((d) => ({ ...d, pnr: e.target.value.toUpperCase() }))}
          disabled={lock || ticketed}
          placeholder="PNR"
          maxLength={40}
          className="h-8 w-28 font-mono text-xs uppercase"
        />
      </td>

      <td className="px-3 py-3">
        <div className="flex items-center gap-1.5">
          <Select value={draft.currency} onValueChange={(v) => setDraft((d) => ({ ...d, currency: v }))} disabled={lock || ticketed}>
            <SelectTrigger className="h-8 w-[68px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CURRENCIES.map((c) => (
                <SelectItem key={c} value={c} className="text-xs">
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            value={draft.fare}
            onChange={(e) => setDraft((d) => ({ ...d, fare: e.target.value }))}
            disabled={lock || ticketed}
            inputMode="decimal"
            placeholder="Actual fare"
            className="h-8 w-28 text-right text-xs"
          />
        </div>
        <p className="mt-1 text-[10px] text-slate-400">Entered by Ticketing · not linked to costing</p>
        <RmtHint line={line} prefilled={!!rmtPrefillOf(line) && draft.fare === draftOf(line).fare} />
      </td>

      <td className="px-3 py-3">
        <Input
          type="datetime-local"
          value={draft.ttl}
          onChange={(e) => setDraft((d) => ({ ...d, ttl: e.target.value }))}
          disabled={lock || ticketed}
          className="h-8 w-[178px] text-xs"
        />
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <TtlBadge days={line.daysToTtl} stopped={ttlStopped} flightStatus={line.flightStatus} />
          {line.ttlReminderSentAt && !ttlStopped && (
            <span className="text-[10px] text-slate-400" title="The automatic reminder has been sent">
              reminded {format(new Date(line.ttlReminderSentAt), "d MMM")}
            </span>
          )}
        </div>
      </td>

      <td className="px-3 py-3">
        {(() => {
          const fs = line.flightStatus ? FLIGHT_STATUS_UI[line.flightStatus] : undefined;
          return fs ? (
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${fs.chip}`}>
              {line.flightStatus === "confirmed" || line.flightStatus === "issued" ? (
                <CheckCircle2 className="h-2.5 w-2.5" />
              ) : (
                <CircleDashed className="h-2.5 w-2.5" />
              )}
              {fs.label}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
              <CircleDashed className="h-2.5 w-2.5" />
              No status
            </span>
          );
        })()}
        {line.requiresEmail && (
          <p className="mt-1 text-[10px] text-slate-500">
            {line.emailSentAt
              ? `Airline emailed ${format(new Date(line.emailSentAt), "d MMM, HH:mm")}${line.emailSentByName ? ` · ${line.emailSentByName}` : ""}`
              : missingForEmail
                ? "Needs PNR, fare and time limit to email"
                : "Ready to email airline"}
          </p>
        )}
      </td>

      <td className="px-3 py-3 text-right">
        {canEdit && (
          <div className="flex flex-col items-end gap-1.5">
            <Button size="sm" className="h-7 gap-1 px-2.5 text-xs" disabled={!dirty || save.isPending || ticketed} onClick={() => save.mutate(undefined)}>
              {save.isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
              Save
            </Button>
            {ticketed && (
              <Button size="sm" variant="outline" className="h-7 gap-1 px-2.5 text-xs" disabled={save.isPending} onClick={() => save.mutate({ ticketed: false })}>
                <Undo2 className="h-3 w-3" />
                Reopen
              </Button>
            )}
          </div>
        )}
      </td>
    </tr>
  );
}

// ── The panel ────────────────────────────────────────────────────────────────

/**
 * "Ticketing" tab of the booking detail page — the workflow Ticketing follows once Sales' task arrives:
 *
 *   1. enter the PNR,
 *   2. enter the ACTUAL ticketed fare of every sector (never linked to the costing portal),
 *   3. enter the ticketing time limit — an automatic reminder goes out 5 days before it,
 *   4. for STOL and International sectors, email the airline,
 *   5. set the flight's status (Itinerary table → Flight band) to Issued / Confirmed — that stops the time-limit timer.
 *
 * The Status column mirrors that flight status; there is no separate "Ticketed" button any more.
 */
export function BookingTicketingPanel({ bookingId, bookingNumber }: { bookingId: string; bookingNumber?: string | null }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [seeded, setSeeded] = useState(false);
  const [dialog, setDialog] = useState<{ airlineName: string; lineKeys: string[] } | null>(null);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["booking-ticketing", bookingId],
    queryFn: () => bookingTicketingApi.list(bookingId),
    retry: false,
  });

  // First load: pre-tick every STOL / International line that has not been emailed yet.
  useEffect(() => {
    if (!data || seeded) return;
    setSelected(new Set(data.lines.filter((l) => l.requiresEmail && !l.emailSentAt).map((l) => l.lineKey)));
    setSeeded(true);
  }, [data, seeded]);

  const lines = data?.lines ?? [];
  const canEdit = !!data?.canEdit;

  // One group per airline, in itinerary order.
  const groups = useMemo(() => {
    const map = new Map<string, { airlineName: string; lines: TicketingLine[] }>();
    for (const l of lines) {
      const key = (l.airlineId ?? l.airlineName).toLowerCase();
      if (!map.has(key)) map.set(key, { airlineName: l.airlineName, lines: [] });
      map.get(key)!.lines.push(l);
    }
    return [...map.values()];
  }, [lines]);

  const toggle = (k: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });

  if (isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        {(error as any)?.response?.data?.message ?? "Couldn't load the ticketing details of this booking."}
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-200 bg-white py-14 text-center">
        <Plane className="mx-auto mb-2 h-6 w-6 text-slate-300" />
        <p className="text-sm font-medium text-slate-600">No flights on this booking</p>
        <p className="mt-1 text-xs text-slate-400">Flights appear here once the itinerary has an airline on any day.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {!canEdit && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          You can view the ticketing details, but only the Ticketing department or an admin can change them.
        </div>
      )}

      <div className="flex items-start gap-2 rounded-xl border border-sky-100 bg-sky-50/60 p-3 text-xs text-sky-900">
        <BellRing className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          Enter the <strong>PNR</strong>, the <strong>actual fare</strong> and the <strong>ticketing time limit</strong> for each sector. Ticketing is
          reminded automatically {TTL_REMINDER_DAYS} days before a time limit, until the flight's status in the Itinerary table is{" "}
          <strong>Confirmed</strong> or <strong>Issued</strong>. <strong>STOL</strong> and <strong>International</strong> sectors are
          emailed to the airline once all three are filled in.
        </span>
      </div>

      {groups.map((g) => {
        const eligible = g.lines.filter((l) => l.requiresEmail);
        const picked = eligible.filter((l) => selected.has(l.lineKey));
        return (
          <div key={g.lines[0].airlineId ?? g.airlineName} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2.5">
              <div className="flex items-center gap-2">
                <Plane className="h-4 w-4 text-amber-700" />
                <span className="text-sm font-semibold text-amber-900">{g.airlineName}</span>
                <AirlineGroupChip line={g.lines[0]} />
                <span className="text-[11px] text-amber-700">
                  {g.lines.length} sector{g.lines.length === 1 ? "" : "s"}
                </span>
              </div>
              {eligible.length > 0 && canEdit && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1.5 border-amber-300 bg-white px-2.5 text-xs"
                  disabled={picked.length === 0}
                  title={picked.length === 0 ? "Tick at least one STOL / International sector" : undefined}
                  onClick={() => setDialog({ airlineName: g.airlineName, lineKeys: picked.map((l) => l.lineKey) })}
                >
                  <Mail className="h-3 w-3" />
                  Email airline ({picked.length})
                </Button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[940px] text-left">
                <thead>
                  <tr className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    <th className="w-8 px-3 py-2" />
                    <th className="px-3 py-2">Sector</th>
                    <th className="px-3 py-2">PNR</th>
                    <th className="px-3 py-2">Actual fare</th>
                    <th className="px-3 py-2">Ticketing time limit (NPT)</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {g.lines.map((l) => (
                    <LineRow
                      key={l.lineKey}
                      line={l}
                      bookingId={bookingId}
                      canEdit={canEdit}
                      selected={selected.has(l.lineKey)}
                      onToggleSelect={() => toggle(l.lineKey)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}

      {/* Same compose dialog as "Email vendor" on the Itinerary table's Flight band, opened on the airline's Final booking email. */}
      <SectionVendorEmailButton
        bookingId={bookingId}
        bookingNumber={bookingNumber}
        section="flight"
        controlled={{
          open: !!dialog,
          onClose: () => setDialog(null),
          kind: "final",
          vendorName: dialog?.airlineName ?? null,
        }}
      />
    </div>
  );
}