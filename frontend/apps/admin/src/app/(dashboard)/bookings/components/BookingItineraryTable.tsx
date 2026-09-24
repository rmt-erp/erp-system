"use client";

// ─────────────────────────────────────────────────────────────────────────────
// BookingItineraryTable
//
// Table view of the booking's itinerary for the booking DETAIL page — one row
// per day (Date / Program / Accommodation / Transport / Airline / Guide /
// Permit / Activities / Activity Suppliers), styled after the office's
// existing trip-sheet spreadsheet. Each of the four supplier-backed columns
// (Accommodation, Transport, Airline, Guide) gets its own status dropdown
// (Pending / Confirmed / Cancelled) that the office can change right from the
// cell — backed by the same booking-supplier-status API and cache key the
// "Supplier Booking Status" panel already uses elsewhere on this page
// (bookingApi.listSuppliers/updateSupplier, queryKey ['booking-suppliers',
// bookingId]), so both views always agree and a status changed here shows up
// there too, and vice versa.
//
// Permit / Activities / Activity Suppliers have no status field on the
// backend (BookingSupplierStatus only tracks hotel/transport/guide/flight),
// so those three columns are shown as plain read-only text — exactly the
// data already captured on the itinerary, just laid out as a column.
// ─────────────────────────────────────────────────────────────────────────────

import { useMemo } from "react";
import { addDays, format } from "date-fns";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  bookingApi,
  type BookingSupplierStatus,
  type SupplierBookingStatusValue,
  type SupplierType,
} from "@/lib/api/bookingApi";

// ── Row item shape ──────────────────────────────────────────────────────────

interface RowItem {
  name: string;
  detail?: string;
  /** Key used to positionally pair this item with its seeded supplier-status row. */
  matchKey: string;
}

interface DayRow {
  dayNumber: number;
  title: string;
  date: Date | null;
  accommodation: RowItem[];
  transport: RowItem[];
  airline: RowItem[];
  guide: RowItem[];
  permit: RowItem[];
  activities: RowItem[];
  activitySuppliers: RowItem[];
}

const STATUS_LABEL: Record<SupplierBookingStatusValue, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
};

const STATUS_CLASS: Record<SupplierBookingStatusValue, string> = {
  pending: "bg-amber-50 text-amber-600 border-amber-200",
  confirmed: "bg-emerald-50 text-emerald-600 border-emerald-200",
  cancelled: "bg-rose-50 text-rose-500 border-rose-200",
};

/** Build the flattened per-day rows this table renders, from the raw itinerary days. */
function buildRows(days: any[]): DayRow[] {
  const sorted = [...(days ?? [])].sort((a, b) => a.dayNumber - b.dayNumber);

  return sorted.map((day) => {
    const custom = (day?.activities ?? [])
      .filter((a: any) => a.type === "custom")
      .map((a: any) => a.title)
      .filter(Boolean);

    return {
      dayNumber: day.dayNumber,
      title: [day.title || `Day ${day.dayNumber}`, ...custom].filter(Boolean).join(" — "),
      date: null, // resolved later once departure date is known
      accommodation: (day?.hotelSelections ?? []).map((h: any, i: number) => ({
        name: h.vendorName,
        detail: (h.rooms ?? []).map((r: any) => r.roomTypeName).filter(Boolean).join(", ") || undefined,
        matchKey: `hotel:${day.dayNumber}:${i}`,
      })),
      transport: (day?.transportSelections ?? []).map((t: any, i: number) => ({
        name: t.vendorName,
        detail: t.vehicleTypeName ?? undefined,
        matchKey: `transport:${day.dayNumber}:${i}`,
      })),
      airline: (day?.airlineSelections ?? []).map((a: any, i: number) => ({
        name: a.vendorName,
        detail: [a.sectorName, a.flightNumber].filter(Boolean).join(" · ") || undefined,
        matchKey: `flight:${day.dayNumber}:${i}`,
      })),
      guide: (day?.guideSelections ?? []).map((g: any, i: number) => ({
        name: g.serviceName,
        detail: g.roleName ?? undefined,
        matchKey: `guide:${day.dayNumber}:${i}`,
      })),
      permit: (day?.permitSelections ?? []).map((p: any) => ({
        name: p.serviceName,
        detail: p.permitName ?? undefined,
        matchKey: "",
      })),
      activities: (day?.activitySelections ?? []).map((ac: any) => ({
        name: ac.activityName,
        detail: ac.productName ?? undefined,
        matchKey: "",
      })),
      activitySuppliers: (day?.activitySupplierSelections ?? []).map((s: any) => ({
        name: s.vendorName,
        detail: s.activityName ?? undefined,
        matchKey: "",
      })),
    };
  });
}

/**
 * Group the booking's seeded supplier-status rows by `type:dayNumber` and
 * hand them out in the same order they were seeded in (createdAt ASC, same
 * order BookingSupplierStatusService#autoSeedFromItinerary walked the day's
 * selections in) — so the Nth hotel selection on a day pairs with the Nth
 * seeded hotel status row for that day, matching them positionally the same
 * way `matchKey` above enumerates items positionally.
 */
function groupSuppliersByTypeAndDay(suppliers: BookingSupplierStatus[]) {
  const map = new Map<string, BookingSupplierStatus[]>();
  for (const s of suppliers) {
    const key = `${s.supplierType}:${s.dayNumber ?? ""}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(s);
  }
  return map;
}

function StatusCell({
  supplier,
  onChange,
  disabled,
}: {
  supplier: BookingSupplierStatus | undefined;
  onChange: (id: string, status: SupplierBookingStatusValue) => void;
  disabled: boolean;
}) {
  if (!supplier) {
    return <span className="text-[10px] text-slate-300 italic">Not synced</span>;
  }
  return (
    <Select
      value={supplier.status}
      onValueChange={(v) => onChange(supplier.id, v as SupplierBookingStatusValue)}
      disabled={disabled}
    >
      <SelectTrigger
        size="sm"
        className={`h-7 px-2 text-[11px] font-semibold rounded-full border ${STATUS_CLASS[supplier.status]}`}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {(Object.keys(STATUS_LABEL) as SupplierBookingStatusValue[]).map((s) => (
          <SelectItem key={s} value={s} className="text-xs">
            {STATUS_LABEL[s]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function ItemCell({ items }: { items: RowItem[] }) {
  if (items.length === 0) return <span className="text-slate-300">—</span>;
  return (
    <div className="flex flex-col gap-2">
      {items.map((it, i) => (
        <div key={i} className="leading-tight">
          <div className="font-medium text-slate-700">{it.name}</div>
          {it.detail && <div className="text-[11px] text-slate-400">{it.detail}</div>}
        </div>
      ))}
    </div>
  );
}

interface BookingItineraryTableProps {
  bookingId: string;
  days: any[];
  departureDate: string | null;
  returnDate: string | null;
}

export function BookingItineraryTable({ bookingId, days, departureDate, returnDate }: BookingItineraryTableProps) {
  const { toast } = useToast();
  const qc = useQueryClient();

  const { data: suppliers = [], isLoading } = useQuery({
    queryKey: ["booking-suppliers", bookingId],
    queryFn: () => bookingApi.listSuppliers(bookingId),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["booking-suppliers", bookingId] });

  const seedMutation = useMutation({
    mutationFn: () => bookingApi.autoSeedSuppliers(bookingId),
    onSuccess: () => {
      toast({ title: "Statuses synced from itinerary" });
      invalidate();
    },
    onError: (e: any) =>
      toast({ title: "Could not sync statuses", description: e?.message, variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: SupplierBookingStatusValue }) =>
      bookingApi.updateSupplier(bookingId, id, { status }),
    onSuccess: invalidate,
    onError: (e: any) =>
      toast({ title: "Could not update status", description: e?.message, variant: "destructive" }),
  });

  const rows = useMemo(() => buildRows(days), [days]);
  const suppliersByTypeDay = useMemo(() => groupSuppliersByTypeAndDay(suppliers), [suppliers]);

  const dep = departureDate ? new Date(departureDate + "T00:00:00") : null;
  const ret = returnDate ? new Date(returnDate + "T00:00:00") : null;
  const lastDayNumber = rows.length > 0 ? rows[rows.length - 1].dayNumber : null;

  function dateForDay(dayNumber: number): Date | null {
    if (!dep) return null;
    if (ret && dayNumber === lastDayNumber) return ret;
    return addDays(dep, dayNumber - 1);
  }

  /** Nth item of `type` on a given day <-> Nth seeded supplier-status row of that type/day. */
  function supplierFor(type: SupplierType, dayNumber: number, index: number): BookingSupplierStatus | undefined {
    return suppliersByTypeDay.get(`${type}:${dayNumber}`)?.[index];
  }

  const hasAnyTrackableItems = rows.some(
    (r) => r.accommodation.length || r.transport.length || r.airline.length || r.guide.length,
  );
  const confirmedCount = suppliers.filter((s) => s.status === "confirmed").length;

  if (rows.length === 0) {
    return (
      <div className="py-10 text-center text-sm text-slate-400">No days found on this itinerary.</div>
    );
  }

  const thClass = "px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap border-b border-slate-200";
  const tdClass = "px-3 py-3 text-xs align-top border-b border-slate-100";

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs text-slate-400">
          <CalendarClock className="w-3.5 h-3.5" />
          {rows.length} day{rows.length !== 1 ? "s" : ""}
          {suppliers.length > 0 && <span>· {confirmedCount}/{suppliers.length} confirmed</span>}
        </div>
        {hasAnyTrackableItems && (
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1.5 text-xs"
            disabled={seedMutation.isPending}
            onClick={() => seedMutation.mutate()}
          >
            <RefreshCw className={`w-3 h-3 ${seedMutation.isPending ? "animate-spin" : ""}`} />
            {suppliers.length === 0 ? "Sync statuses from itinerary" : "Re-sync"}
          </Button>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full border-collapse min-w-[1400px]">
          <thead>
            <tr className="bg-slate-50">
              <th className={thClass}>Date</th>
              <th className={thClass}>Program / Activity of the Day</th>
              <th className={thClass}>Accommodation</th>
              <th className={thClass}>Accommodation Status</th>
              <th className={thClass}>Transport</th>
              <th className={thClass}>Transport Status</th>
              <th className={thClass}>Airline</th>
              <th className={thClass}>Flight Status</th>
              <th className={thClass}>Guide</th>
              <th className={thClass}>Guide Status</th>
              <th className={thClass}>Permit</th>
              <th className={thClass}>Activities</th>
              <th className={thClass}>Activity Suppliers</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => {
              const date = dateForDay(row.dayNumber);
              return (
                <tr key={row.dayNumber} className={idx % 2 === 1 ? "bg-slate-50/40" : "bg-white"}>
                  <td className={`${tdClass} font-medium text-slate-700 whitespace-nowrap`}>
                    {date ? format(date, "d MMMM yyyy") : `Day ${row.dayNumber}`}
                  </td>
                  <td className={`${tdClass} min-w-[220px] text-slate-600`}>{row.title}</td>

                  <td className={`${tdClass} min-w-[160px]`}><ItemCell items={row.accommodation} /></td>
                  <td className={tdClass}>
                    <div className="flex flex-col gap-2">
                      {row.accommodation.length === 0 ? (
                        <span className="text-slate-300">—</span>
                      ) : (
                        row.accommodation.map((_, i) => (
                          <StatusCell
                            key={i}
                            supplier={supplierFor("hotel" as SupplierType, row.dayNumber, i)}
                            onChange={(id, status) => updateMutation.mutate({ id, status })}
                            disabled={updateMutation.isPending}
                          />
                        ))
                      )}
                    </div>
                  </td>

                  <td className={`${tdClass} min-w-[150px]`}><ItemCell items={row.transport} /></td>
                  <td className={tdClass}>
                    <div className="flex flex-col gap-2">
                      {row.transport.length === 0 ? (
                        <span className="text-slate-300">—</span>
                      ) : (
                        row.transport.map((_, i) => (
                          <StatusCell
                            key={i}
                            supplier={supplierFor("transport" as SupplierType, row.dayNumber, i)}
                            onChange={(id, status) => updateMutation.mutate({ id, status })}
                            disabled={updateMutation.isPending}
                          />
                        ))
                      )}
                    </div>
                  </td>

                  <td className={`${tdClass} min-w-[150px]`}><ItemCell items={row.airline} /></td>
                  <td className={tdClass}>
                    <div className="flex flex-col gap-2">
                      {row.airline.length === 0 ? (
                        <span className="text-slate-300">—</span>
                      ) : (
                        row.airline.map((_, i) => (
                          <StatusCell
                            key={i}
                            supplier={supplierFor("flight" as SupplierType, row.dayNumber, i)}
                            onChange={(id, status) => updateMutation.mutate({ id, status })}
                            disabled={updateMutation.isPending}
                          />
                        ))
                      )}
                    </div>
                  </td>

                  <td className={`${tdClass} min-w-[150px]`}><ItemCell items={row.guide} /></td>
                  <td className={tdClass}>
                    <div className="flex flex-col gap-2">
                      {row.guide.length === 0 ? (
                        <span className="text-slate-300">—</span>
                      ) : (
                        row.guide.map((_, i) => (
                          <StatusCell
                            key={i}
                            supplier={supplierFor("guide" as SupplierType, row.dayNumber, i)}
                            onChange={(id, status) => updateMutation.mutate({ id, status })}
                            disabled={updateMutation.isPending}
                          />
                        ))
                      )}
                    </div>
                  </td>

                  <td className={`${tdClass} min-w-[140px]`}><ItemCell items={row.permit} /></td>
                  <td className={`${tdClass} min-w-[150px]`}><ItemCell items={row.activities} /></td>
                  <td className={`${tdClass} min-w-[160px]`}><ItemCell items={row.activitySuppliers} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {isLoading && <div className="text-center text-xs text-slate-400 py-1">Loading statuses…</div>}
    </div>
  );
}