"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Loader2, RefreshCw, Search, Truck } from "lucide-react";
import { transportPlanningApi, type TransportPlanningCell, type TransportPlanningRow } from "@/lib/api/transportPlanningApi";

// ─────────────────────────────────────────────────────────────────────────────
// Transport Planning — a VIEW-ONLY allocation sheet, laid out like Guide Planning.
//
// One row per booking (grouped by the month the trip starts), pulled from every booking's
// itinerary through GET /transport-planning. Nothing on this page can be edited: the booked vehicle,
// vehicle number and road captain are chosen on the booking's Itinerary table, the invoice status is
// set on the Bookings list — this page only shows them.
//
// Order: the NEW / UPCOMING trips come first (this month onward, soonest first), then trips that have
// already started (most recent first), then bookings with no travel date.
// ─────────────────────────────────────────────────────────────────────────────

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const NO_DATE = "no-date";

/** "2027-01-03" → "03 Jan 2027" (parsed by hand so the time zone can never shift the day). */
function fmtDate(ymd: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd ?? "");
  if (!m) return "—";
  return `${m[3]} ${MONTHS_SHORT[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

/** "2027-01" for a booking's start date, or NO_DATE. */
const monthKeyOf = (r: TransportPlanningRow): string => (r.departureDate ? r.departureDate.slice(0, 7) : NO_DATE);

function monthTitle(key: string): string {
  if (key === NO_DATE) return "NO TRAVEL DATE";
  const [y, m] = key.split("-");
  return `${(MONTHS[Number(m) - 1] ?? m).toUpperCase()} ${y}`;
}

/** "2027-01" for today (local time), so the sheet can tell upcoming months from past ones. */
function currentMonthKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const INVOICE_LABEL: Record<string, string> = {
  bank: "BANK",
  invoice_prepared: "INVOICE PREPARED",
  invoice_sent: "INVOICE SENT",
  invoice_not_prepared: "INVOICE NOT PREPARED",
  payment_received: "PAYMENT RECEIVED",
  locally_paid: "LOCALLY PAID",
  sent: "INVOICE SENT", // saved before the new options existed
};

/** "Day 2", "Days 2–5", "Days 1, 3, 4" */
function daysLabel(days: number[]): string {
  const d = [...days].sort((a, b) => a - b);
  if (d.length === 0) return "";
  if (d.length === 1) return `Day ${d[0]}`;
  const contiguous = d.every((n, i) => i === 0 || n === d[i - 1] + 1);
  return contiguous ? `Days ${d[0]}–${d[d.length - 1]}` : `Days ${d.join(", ")}`;
}

/** Last day of the month of a yyyy-MM-dd date, e.g. "2027-02-10" → "2027-02-28". */
function endOfMonth(ymd: string): string {
  const [y, m] = ymd.split("-").map(Number);
  const last = new Date(y, m, 0).getDate(); // day 0 of next month = last day of this month
  return `${ymd.slice(0, 7)}-${String(last).padStart(2, "0")}`;
}

/** yyyy-MM-01 of the month of a yyyy-MM-dd date. */
const startOfMonth = (ymd: string): string => `${ymd.slice(0, 7)}-01`;

/**
 * True when the trip runs on at least one day inside the range (both ends inclusive, either end optional).
 * So a trip from 28 Dec to 5 Jan shows when you filter for January as well as for December.
 */
function tripOverlapsRange(departure: string | null, ret: string | null, from: string, to: string): boolean {
  const start = departure ? departure.slice(0, 10) : null;
  if (!start) return false; // no travel date → can't be placed in a range
  let end = ret ? ret.slice(0, 10) : start;
  if (end < start) end = start;
  if (from && end < from) return false;
  if (to && start > to) return false;
  return true;
}

// ── Colours lifted from the planning sheet ───────────────────────────────────
const ORANGE = "#FF9900";
const BLUE = "#CFE2F3";
const GREY = "#D9D9D9";

const pillBase: React.CSSProperties = {
  display: "block",
  background: "#EEF0F3",
  borderRadius: 999,
  padding: "2px 10px",
  fontSize: 11,
  fontWeight: 600,
  letterSpacing: "0.02em",
  textTransform: "uppercase",
  color: "#374151",
  lineHeight: 1.35,
  textAlign: "center",
};

const mutedPill: React.CSSProperties = {
  ...pillBase,
  background: "transparent",
  color: "#9CA3AF",
  fontWeight: 500,
  fontStyle: "italic",
  textTransform: "none",
};

const th: React.CSSProperties = {
  background: GREY,
  border: "1px solid #9CA3AF",
  padding: "8px 6px",
  fontSize: 11.5,
  fontWeight: 700,
  color: "#111827",
  textAlign: "center",
  verticalAlign: "middle",
  whiteSpace: "normal",
  lineHeight: 1.25,
};

const td: React.CSSProperties = {
  border: "1px solid #D1D5DB",
  padding: "5px 6px",
  fontSize: 11.5,
  color: "#1F2937",
  textAlign: "center",
  verticalAlign: "middle",
  background: "#fff",
};

const band = (bg: string): React.CSSProperties => ({
  background: bg,
  border: "1px solid #9CA3AF",
  padding: "6px 6px",
  fontSize: 11.5,
  fontWeight: 700,
  color: "#111827",
  textAlign: "center",
  textTransform: "uppercase",
});

/** One column: the values planned (road captain / vehicle / vehicle number), or a muted note when nothing is picked yet. */
function PlanCellView({ cell, emptyLabel }: { cell: TransportPlanningCell; emptyLabel: string }) {
  if (cell.slots === 0) return <span style={{ color: "#9CA3AF" }}>—</span>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      {cell.items.map((p) => (
        <span key={p.name} style={pillBase} title={daysLabel(p.dayNumbers)}>
          {p.name}
        </span>
      ))}
      {cell.unassigned > 0 && (
        <span style={mutedPill}>
          {cell.items.length === 0 ? emptyLabel : `+${cell.unassigned} ${emptyLabel.toLowerCase()}`}
        </span>
      )}
    </div>
  );
}

/** Lower-case, trimmed and with repeated spaces collapsed, so "Ram  Bahadur " matches "ram bahadur". */
const norm = (v: string | null | undefined): string => (v ?? "").toLowerCase().replace(/\s+/g, " ").trim();

/** True when any of the values contains the (already normalised) query. */
const anyIncludes = (values: (string | null | undefined)[], q: string): boolean =>
  values.some((v) => norm(v).includes(q));

/** Every name shown in a column (road captain / vehicle / vehicle number). */
const namesOf = (cell: TransportPlanningCell): string[] => cell.items.map((p) => p.name);

/** Sorted, de-duplicated, non-empty names — for the filter suggestions. */
function uniqueSorted(values: (string | null | undefined)[]): string[] {
  const seen = new Map<string, string>();
  for (const v of values) {
    const t = (v ?? "").trim();
    if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), t);
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
}

/**
 * Free-text search over the trip code, QT ref, agency, road captain, sales team, vehicle and vehicle number.
 * Each word typed must be found in at least one of those fields, so "ram kathmandu" finds a booking whose
 * road captain is Ram and whose sales team is someone from Kathmandu, and word order does not matter.
 */
function matchesSearch(r: TransportPlanningRow, q: string): boolean {
  if (!q) return true;
  const fields = [
    r.bookingFileName,
    r.bookingNumber,
    r.agencyName,
    r.salesTeam,
    ...namesOf(r.roadCaptain),
    ...namesOf(r.vehicle),
    ...namesOf(r.vehicleNumber),
  ];
  return q.split(" ").every((word) => anyIncludes(fields, word));
}

/** The booking's detail page, opened on the Itinerary tab and scrolled to (and highlighting) the Transport columns. */
const transportSectionHref = (bookingId: string) => `/bookings/${bookingId}?tab=itinerary&section=transport`;

const controlClass =
  "h-9 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-slate-400";

export default function TransportPlanningPage() {
  const router = useRouter();
  const openTransportSection = (bookingId: string, newTab: boolean) => {
    const href = transportSectionHref(bookingId);
    if (newTab) window.open(href, "_blank", "noopener");
    else router.push(href);
  };
  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["transport-planning"],
    queryFn: transportPlanningApi.list,
    staleTime: 30_000,
  });

  const [search, setSearch] = useState("");
  const [year, setYear] = useState("all");
  const [month, setMonth] = useState("all");
  // Trip date range (yyyy-MM-dd, both ends inclusive), trip code and QT ref filters.
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [tripFilter, setTripFilter] = useState("");
  const [qtFilter, setQtFilter] = useState("");
  // Road captain and sales team filters (partial, case-insensitive match).
  const [captainFilter, setCaptainFilter] = useState("");
  const [salesFilter, setSalesFilter] = useState("");
  // "all" = everything, upcoming trips first · "upcoming" = this month onward · "past" = earlier months only
  const [scope, setScope] = useState<"all" | "upcoming" | "past">("all");

  const nowKey = currentMonthKey();

  const rows = data ?? [];

  const years = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => {
      if (r.departureDate) set.add(r.departureDate.slice(0, 4));
    });
    return Array.from(set).sort();
  }, [rows]);

  // Suggestions for the trip code / QT ref boxes (typing still works for anything not listed).
  const tripOptions = useMemo(
    () => Array.from(new Set(rows.map((r) => r.bookingFileName).filter((v): v is string => !!v))).sort(),
    [rows],
  );
  const qtOptions = useMemo(
    () => Array.from(new Set(rows.map((r) => r.bookingNumber).filter((v): v is string => !!v))).sort(),
    [rows],
  );
  // Suggestions for the road captain / sales team boxes.
  const captainOptions = useMemo(() => uniqueSorted(rows.flatMap((r) => namesOf(r.roadCaptain))), [rows]);
  const salesOptions = useMemo(() => uniqueSorted(rows.map((r) => r.salesTeam)), [rows]);

  // The date range, the Year / Month dropdowns and the Upcoming / Past dropdown all narrow the same thing (when the
  // trip runs), so using one resets the other — otherwise e.g. Month = February plus a January date range shows nothing.
  const changeDateFrom = (v: string) => {
    setDateFrom(v);
    // A start after the current end would make an empty range → move the end to the end of that month.
    if (v && dateTo && v > dateTo) setDateTo(endOfMonth(v));
    setYear("all");
    setMonth("all");
    setScope("all");
  };
  const changeDateTo = (v: string) => {
    setDateTo(v);
    // An end before the current start would make an empty range → move the start to the start of that month.
    if (v && dateFrom && v < dateFrom) setDateFrom(startOfMonth(v));
    setYear("all");
    setMonth("all");
    setScope("all");
  };
  const changeYear = (v: string) => {
    setYear(v);
    setDateFrom("");
    setDateTo("");
  };
  const changeMonth = (v: string) => {
    setMonth(v);
    setDateFrom("");
    setDateTo("");
  };

  const hasExtraFilters = !!(
    dateFrom ||
    dateTo ||
    tripFilter.trim() ||
    qtFilter.trim() ||
    captainFilter.trim() ||
    salesFilter.trim()
  );
  const clearExtraFilters = () => {
    setDateFrom("");
    setDateTo("");
    setTripFilter("");
    setQtFilter("");
    setCaptainFilter("");
    setSalesFilter("");
  };

  const filtered = useMemo(() => {
    const q = norm(search);
    const tripFilterQ = norm(tripFilter);
    const qtFilterQ = norm(qtFilter);
    const captainQ = norm(captainFilter);
    const salesQ = norm(salesFilter);
    return rows.filter((r) => {
      if (!matchesSearch(r, q)) return false;
      const key = monthKeyOf(r);
      if (year !== "all" && key.slice(0, 4) !== year) return false;
      if (month !== "all" && key.slice(5, 7) !== month) return false;
      // Date range: any trip that runs on a day inside it (start to end), not only trips that START inside it.
      // A booking with no travel date can't be placed in a range, so it is hidden while one is set.
      if ((dateFrom || dateTo) && !tripOverlapsRange(r.departureDate, r.returnDate, dateFrom, dateTo)) return false;
      if (tripFilterQ && !(r.bookingFileName ?? "").toLowerCase().includes(tripFilterQ)) return false;
      if (qtFilterQ && !(r.bookingNumber ?? "").toLowerCase().includes(qtFilterQ)) return false;
      if (captainQ && !anyIncludes(namesOf(r.roadCaptain), captainQ)) return false;
      if (salesQ && !anyIncludes([r.salesTeam], salesQ)) return false;
      if (scope !== "all") {
        // Bookings with no travel date can't be placed, so they only show under "All".
        if (key === NO_DATE) return false;
        if (scope === "upcoming" && key < nowKey) return false;
        if (scope === "past" && key >= nowKey) return false;
      }
      return true;
    });
  }, [rows, search, year, month, scope, nowKey, dateFrom, dateTo, tripFilter, qtFilter, captainFilter, salesFilter]);

  // Month blocks. Upcoming months (this month onward) come first, soonest first; months already gone follow,
  // most recent first; bookings with no travel date are last. Rows inside a month stay in trip-start order
  // (the API already sends them sorted by departure date).
  const groups = useMemo(() => {
    const map = new Map<string, TransportPlanningRow[]>();
    for (const r of filtered) {
      const key = monthKeyOf(r);
      const list = map.get(key);
      if (list) list.push(r);
      else map.set(key, [r]);
    }
    const rank = (key: string) => (key === NO_DATE ? 2 : key >= nowKey ? 0 : 1);
    return Array.from(map.entries())
      .sort(([a], [b]) => {
        const ra = rank(a);
        const rb = rank(b);
        if (ra !== rb) return ra - rb;
        if (ra === 0) return a.localeCompare(b); // upcoming: soonest first
        if (ra === 1) return b.localeCompare(a); // past: most recent first
        return 0;
      })
      .map(([key, list]) => ({ key, list }));
  }, [filtered, nowKey]);

  const colW = [46, 170, 110, 150, 96, 96, 56, 200, 200, 160, 160, 150];

  return (
    <div className="p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-orange-50 flex items-center justify-center">
            <Truck className="h-5 w-5 text-orange-500" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Transport Planning</h1>
            <p className="text-xs text-slate-500">
              Every booking&apos;s road captain and vehicle by month, upcoming trips first — view only. Vehicles are chosen on each booking&apos;s Itinerary table.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search file, QT, agency, road captain, sales team, vehicle…"
              className={`${controlClass} pl-8 w-80`}
            />
          </div>
          <select value={scope} onChange={(e) => {
              setScope(e.target.value as "all" | "upcoming" | "past");
              setDateFrom("");
              setDateTo("");
            }} className={controlClass} aria-label="Trips">
            <option value="all">Upcoming first</option>
            <option value="upcoming">Upcoming only</option>
            <option value="past">Past only</option>
          </select>
          <select value={year} onChange={(e) => changeYear(e.target.value)} className={controlClass} aria-label="Year">
            <option value="all">All years</option>
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
          <select value={month} onChange={(e) => changeMonth(e.target.value)} className={controlClass} aria-label="Month">
            <option value="all">All months</option>
            {MONTHS.map((m, i) => (
              <option key={m} value={String(i + 1).padStart(2, "0")}>{m}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="h-9 inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Date range / trip / QT filters */}
      <div className="flex flex-wrap items-end gap-3 mb-4">
        <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500">
          Trip dates — from
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => changeDateFrom(e.target.value)}
            className={controlClass}
          />
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500">
          Trip dates — to
          <input
            type="date"
            value={dateTo}
            onChange={(e) => changeDateTo(e.target.value)}
            className={controlClass}
          />
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500">
          Trip code
          <input
            list="planning-trip-options"
            value={tripFilter}
            onChange={(e) => setTripFilter(e.target.value)}
            placeholder="e.g. GPAANEA270103"
            className={`${controlClass} w-52`}
          />
          <datalist id="planning-trip-options">
            {tripOptions.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500">
          QT ref no
          <input
            list="planning-qt-options"
            value={qtFilter}
            onChange={(e) => setQtFilter(e.target.value)}
            placeholder="e.g. 026QT0001"
            className={`${controlClass} w-44`}
          />
          <datalist id="planning-qt-options">
            {qtOptions.map((q) => (
              <option key={q} value={q} />
            ))}
          </datalist>
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500">
          Road captain
          <input
            list="planning-captain-options"
            value={captainFilter}
            onChange={(e) => setCaptainFilter(e.target.value)}
            placeholder="Road captain name"
            className={`${controlClass} w-48`}
          />
          <datalist id="planning-captain-options">
            {captainOptions.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500">
          Sales team
          <input
            list="planning-sales-options"
            value={salesFilter}
            onChange={(e) => setSalesFilter(e.target.value)}
            placeholder="Sales team name"
            className={`${controlClass} w-48`}
          />
          <datalist id="planning-sales-options">
            {salesOptions.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </label>
        {hasExtraFilters && (
          <button
            type="button"
            onClick={clearExtraFilters}
            className="h-9 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50"
          >
            Clear filters
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading transport planning…
        </div>
      ) : isError ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          Could not load the transport planning sheet{error instanceof Error && error.message ? `: ${error.message}` : "."}
        </div>
      ) : groups.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-16 text-center text-sm text-slate-500">
          {rows.length === 0 ? "No bookings to plan yet." : "No bookings match your filters."}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-300 bg-white">
          {/* Row hover / focus highlight (cells carry an inline white background, hence !important). */}
          <style>{`.tp-row{cursor:pointer;outline:none}.tp-row:hover>td,.tp-row:focus-visible>td{background:#FFF7ED !important}`}</style>
          <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 1560, tableLayout: "fixed" }}>
            <colgroup>
              {colW.map((w, i) => (
                <col key={i} style={{ width: w }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th style={th}>S.No</th>
                <th style={th}>Trip Code / Booking File</th>
                <th style={th}>QT Ref No</th>
                <th style={th}>Agency</th>
                <th style={th}>Trip Start Date</th>
                <th style={th}>Trip End Date</th>
                <th style={th}>No of Pax</th>
                <th style={th}>Road Captain</th>
                <th style={th}>Booked Vehicle</th>
                <th style={th}>Vehicle Number</th>
                <th style={th}>Sales Team</th>
                <th style={th}>Invoice Status</th>
              </tr>
            </thead>

            {groups.map(({ key, list }) => {
              const totalPax = list.reduce((sum, r) => sum + (r.paxSize || 0), 0);
              return (
                <tbody key={key}>
                  <tr>
                    <td colSpan={3} style={band(ORANGE)}>Allocation for the Month</td>
                    <td colSpan={3} style={band(BLUE)}>{monthTitle(key)}</td>
                    <td colSpan={5} style={band(ORANGE)}>Allocation Status</td>
                    <td style={band(BLUE)} />
                  </tr>

                  {list.map((r, i) => (
                    <tr
                      key={r.bookingId}
                      role="link"
                      tabIndex={0}
                      title="Open this booking's transport details"
                      className="tp-row"
                      onClick={() => openTransportSection(r.bookingId, false)}
                      onAuxClick={(e) => {
                        // Middle-click opens the booking in a new tab, like a normal link.
                        if (e.button === 1) openTransportSection(r.bookingId, true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") openTransportSection(r.bookingId, e.metaKey || e.ctrlKey);
                      }}
                    >
                      <td style={td}>{i + 1}</td>
                      <td style={td}>{r.bookingFileName || "—"}</td>
                      <td style={td}>{r.bookingNumber || ""}</td>
                      <td style={td}>
                        {r.agencyName ? <span style={pillBase}>{r.agencyName}</span> : "—"}
                      </td>
                      <td style={td}>{fmtDate(r.departureDate)}</td>
                      <td style={td}>{fmtDate(r.returnDate)}</td>
                      <td style={td}>{r.paxSize || "—"}</td>
                      <td style={td}><PlanCellView cell={r.roadCaptain} emptyLabel="Not assigned" /></td>
                      <td style={td}><PlanCellView cell={r.vehicle} emptyLabel="Not set" /></td>
                      <td style={td}><PlanCellView cell={r.vehicleNumber} emptyLabel="Not assigned" /></td>
                      <td style={td}>
                        {r.salesTeam ? <span style={pillBase}>{r.salesTeam}</span> : "—"}
                      </td>
                      <td style={td}>
                        {r.invoiceStatus ? (
                          <span style={pillBase}>{INVOICE_LABEL[r.invoiceStatus] ?? r.invoiceStatus}</span>
                        ) : (
                          <span style={{ color: "#9CA3AF" }}>—</span>
                        )}
                      </td>
                    </tr>
                  ))}

                  <tr>
                    <td colSpan={6} style={{ ...band(GREY), textTransform: "none" }}>Total Pax Operated</td>
                    <td colSpan={1} style={{ ...band(GREY), textTransform: "none" }}>{totalPax}</td>
                    <td colSpan={5} style={band(GREY)} />
                  </tr>
                </tbody>
              );
            })}
          </table>
        </div>
      )}
    </div>
  );
}