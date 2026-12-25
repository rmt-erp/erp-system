"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Loader2, RefreshCw, Search, Truck } from "lucide-react";
import { transportPlanningApi, type TransportLineStatus, type TransportPlanningDay, type TransportPlanningRow } from "@/lib/api/transportPlanningApi";

// ─────────────────────────────────────────────────────────────────────────────
// Transport Planning — a VIEW-ONLY allocation sheet, laid out like Guide Planning.
//
// One row per booking and date (grouped by the month of that date), pulled from every booking's
// itinerary through GET /transport-planning. Nothing on this page can be edited: the booked vehicle,
// vehicle number and road captain are chosen on the booking's Itinerary table, and so is each transport's status
// — this page only shows them. Every transport is listed, whatever its status.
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

/** One line of the sheet: one booking on one date. `day` is null for a booking with nothing on any date. */
type SheetRow = { r: TransportPlanningRow; day: TransportPlanningDay | null; key: string };

/** The month a line is listed under: its own date; without days, the month the trip starts. */
const monthKeyOf = ({ r, day }: SheetRow): string => (day ? day.date : r.departureDate)?.slice(0, 7) ?? NO_DATE;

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

const TRANSPORT_STATUS_STYLE: Record<TransportLineStatus, { label: string; bg: string; color: string }> = {
  pending: { label: "Pending", bg: "#FEF3C7", color: "#B45309" },
  booked: { label: "Booked", bg: "#E0F2FE", color: "#0369A1" },
  planned: { label: "Planned", bg: "#EDE9FE", color: "#6D28D9" },
  confirmed: { label: "Confirmed", bg: "#D1FAE5", color: "#047857" },
  cancelled: { label: "Cancelled", bg: "#FEE2E2", color: "#B91C1C" },
};

/** "Day 2", "Days 2–5", "Days 1, 3, 4" */
function daysLabel(days: number[]): string {
  const d = [...days].sort((a, b) => a - b);
  if (d.length === 0) return "";
  if (d.length === 1) return `Day ${d[0]}`;
  const contiguous = d.every((n, i) => i === 0 || n === d[i - 1] + 1);
  return contiguous ? `Days ${d[0]}–${d[d.length - 1]}` : `Days ${d.join(", ")}`;
}

/** True when this line's date is inside the range; a line without days goes by the trip dates. */
function lineInRange({ r, day }: SheetRow, from: string, to: string): boolean {
  if (!day) return tripOverlapsRange(r.departureDate, r.returnDate, from, to);
  return tripOverlapsRange(day.date, day.date, from, to);
}

/** Pax of the bookings listed, each booking counted once however many dates it has. */
const paxTotal = (list: SheetRow[]): number =>
  [...new Map(list.map((l) => [l.r.bookingId, l.r.paxSize || 0])).values()].reduce((a, b) => a + b, 0);

/**
 * Consecutive lines of the same booking, so Trip Code, QT Ref No, Agency and Sales Team can be printed once in a
 * single merged cell instead of being repeated on every date.
 */
function bookingBlocks(list: SheetRow[]): SheetRow[][] {
  const blocks: SheetRow[][] = [];
  for (const line of list) {
    const last = blocks[blocks.length - 1];
    if (last && last[0].r.bookingId === line.r.bookingId) last.push(line);
    else blocks.push([line]);
  }
  return blocks;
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

/** The date of a line, with its itinerary day number(s) underneath. */
function DateCell({ day }: { day: { date: string | null; dayNumbers: number[] } | null }) {
  if (!day) return <span style={{ color: "#9CA3AF" }}>—</span>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      {day.date && <span style={{ fontWeight: 600 }}>{fmtDate(day.date)}</span>}
      <span style={{ fontSize: 10.5, color: "#6B7280" }}>{daysLabel(day.dayNumbers)}</span>
    </div>
  );
}

/** One value of one vehicle (road captain / vehicle / number), or a muted note when nothing is picked. */
function ValueCell({ value, emptyLabel }: { value: string; emptyLabel: string }) {
  return value ? <span style={pillBase}>{value}</span> : <span style={mutedPill}>{emptyLabel}</span>;
}

/** The status of the transport line a vehicle belongs to. */
function StatusPill({ status }: { status: TransportLineStatus }) {
  const style = TRANSPORT_STATUS_STYLE[status];
  if (!style) return <span style={{ color: "#9CA3AF" }}>—</span>;
  return <span style={{ ...pillBase, background: style.bg, color: style.color }}>{style.label}</span>;
}

/**
 * Lower-case, accents removed, trimmed and with repeated spaces collapsed, so "Ram  Bahadur " matches "ram bahadur"
 * and "Sâmir" matches "samir".
 */
const norm = (v: string | null | undefined): string =>
  (v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Letters and digits only — so vehicle numbers match however they are typed: "BA 1 KHA 2345", "ba-1-kha-2345", "ba1kha2345". */
const compact = (v: string | null | undefined): string => norm(v).replace(/[^\p{L}\p{N}]/gu, "");

/** True when the field contains the (already normalised) word, as typed or ignoring spaces / dashes / dots. */
function fieldHasWord(field: string | null | undefined, word: string): boolean {
  if (!field) return false;
  if (norm(field).includes(word)) return true;
  const w = compact(word);
  return w.length > 0 && compact(field).includes(w);
}

/**
 * The ONE search box of the page: trip code (booking file), QT ref no, agency, road captain, sales team, booked
 * vehicle and vehicle number.
 * Each word typed must be found in at least one of those fields, so "ram kathmandu" finds a booking whose
 * road captain is Ram and whose sales team is someone from Kathmandu, and word order does not matter.
 * Spaces, dashes and dots are ignored when matching, so a vehicle number is found however it is typed
 * ("ba1kha2345" finds "BA 1 KHA 2345"), and a whole phrase typed with other spacing still finds a single field.
 */
function matchesSearch({ r, day }: SheetRow, q: string): boolean {
  if (!q) return true;
  const fields = [
    r.bookingFileName,
    r.bookingNumber,
    r.agencyName,
    r.salesTeam,
    // Only this date's values, so searching a captain or vehicle lists just the dates they are on.
    ...(day?.vehicles ?? []).flatMap((v) => [v.roadCaptain, v.vehicle, v.vehicleNumber]),
  ];
  if (q.split(" ").every((word) => fields.some((f) => fieldHasWord(f, word)))) return true;
  const whole = compact(q);
  return whole.length > 0 && fields.some((f) => compact(f).includes(whole));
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
  // One day only (yyyy-MM-dd). The server then returns just that day's transports.
  const [onDate, setOnDate] = useState("");

  const allQuery = useQuery({
    queryKey: ["transport-planning"],
    queryFn: () => transportPlanningApi.list(),
    // The sheet mirrors the bookings, so never serve a cached copy: refetch every time the page opens or the tab is
    // focused again, and keep it ticking while it is open. (Changes made in the app also invalidate it — see QueryProvider.)
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });
  const dayQuery = useQuery({
    queryKey: ["transport-planning", "day", onDate],
    queryFn: () => transportPlanningApi.list(onDate),
    enabled: !!onDate,
    // The sheet mirrors the bookings, so never serve a cached copy: refetch every time the page opens or the tab is
    // focused again, and keep it ticking while it is open. (Changes made in the app also invalidate it — see QueryProvider.)
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });
  const { data, isLoading, isError, error, refetch, isFetching } = onDate ? dayQuery : allQuery;

  const [search, setSearch] = useState("");
  const [year, setYear] = useState("all");
  const [month, setMonth] = useState("all");
  // Trip date range (yyyy-MM-dd, both ends inclusive).
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  // "all" = everything, upcoming trips first · "upcoming" = this month onward · "past" = earlier months only
  const [scope, setScope] = useState<"all" | "upcoming" | "past">("all");

  const nowKey = currentMonthKey();

  const rows = data ?? [];

  const years = useMemo(() => {
    const set = new Set<string>();
    (allQuery.data ?? []).forEach((r) => {
      if (r.departureDate) set.add(r.departureDate.slice(0, 4));
      (r.days ?? []).forEach((d) => d.date && set.add(d.date.slice(0, 4)));
    });
    return Array.from(set).sort();
  }, [allQuery.data]);

  // The date range, the Year / Month dropdowns and the Upcoming / Past dropdown all narrow the same thing (when the
  // trip runs), so using one resets the other — otherwise e.g. Month = February plus a January date range shows nothing.
  const changeOnDate = (v: string) => {
    setOnDate(v);
    if (!v) return;
    setDateFrom("");
    setDateTo("");
    setYear("all");
    setMonth("all");
    setScope("all");
  };
  const changeDateFrom = (v: string) => {
    setOnDate("");
    setDateFrom(v);
    // A start after the current end would make an empty range → move the end to the end of that month.
    if (v && dateTo && v > dateTo) setDateTo(endOfMonth(v));
    setYear("all");
    setMonth("all");
    setScope("all");
  };
  const changeDateTo = (v: string) => {
    setOnDate("");
    setDateTo(v);
    // An end before the current start would make an empty range → move the start to the start of that month.
    if (v && dateFrom && v < dateFrom) setDateFrom(startOfMonth(v));
    setYear("all");
    setMonth("all");
    setScope("all");
  };
  const changeYear = (v: string) => {
    setOnDate("");
    setYear(v);
    setDateFrom("");
    setDateTo("");
  };
  const changeMonth = (v: string) => {
    setOnDate("");
    setMonth(v);
    setDateFrom("");
    setDateTo("");
  };

  const hasExtraFilters = !!(onDate || dateFrom || dateTo);
  const clearExtraFilters = () => {
    setOnDate("");
    setDateFrom("");
    setDateTo("");
  };

  const filtered = useMemo(() => {
    const q = norm(search);
    const lines = rows.flatMap((r): SheetRow[] =>
      r.days?.length
        ? r.days.map((day) => ({ r, day, key: `${r.bookingId}:${day.date ?? day.dayNumbers.join('-')}` }))
        : [{ r, day: null, key: r.bookingId }],
    );
    return lines.filter((line) => {
      if (!matchesSearch(line, q)) return false;
      const key = monthKeyOf(line);
      if (year !== "all" && key.slice(0, 4) !== year) return false;
      if (month !== "all" && key.slice(5, 7) !== month) return false;
      // Date range: the line's own date must be inside it. Lines without a date are hidden while one is set.
      if ((dateFrom || dateTo) && !lineInRange(line, dateFrom, dateTo)) return false;
      if (scope !== "all") {
        // Bookings with no travel date can't be placed, so they only show under "All".
        if (key === NO_DATE) return false;
        if (scope === "upcoming" && key < nowKey) return false;
        if (scope === "past" && key >= nowKey) return false;
      }
      return true;
    });
  }, [rows, search, year, month, scope, nowKey, dateFrom, dateTo]);

  // Month blocks. Upcoming months (this month onward) come first, soonest first; months already gone follow,
  // most recent first; bookings with no travel date are last. Rows inside a month stay in trip-start order
  // (the API already sends them sorted by departure date).
  const groups = useMemo(() => {
    const map = new Map<string, SheetRow[]>();
    for (const line of filtered) {
      // With a single day picked, its month is the heading.
      const key = onDate ? onDate.slice(0, 7) : monthKeyOf(line);
      const list = map.get(key);
      if (list) list.push(line);
      else map.set(key, [line]);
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
  }, [filtered, onDate, nowKey]);

  const colW = [46, 170, 110, 150, 180, 56, 200, 200, 160, 160, 150];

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
              Road captain and vehicle of every transport on every booking, by month, upcoming trips first — view only. Vehicles and statuses are set on each booking&apos;s Itinerary table.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search trip code, QT ref no, agency, road captain, sales team, vehicle, vehicle number…"
              className={`${controlClass} pl-8 w-80`}
            />
          </div>
          <select value={scope} onChange={(e) => {
              setScope(e.target.value as "all" | "upcoming" | "past");
              setOnDate("");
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

      {/* Date range filter (everything else is found with the search box above) */}
      <div className="flex flex-wrap items-end gap-3 mb-4">
        <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-500">
          Single date
          <input type="date" value={onDate} onChange={(e) => changeOnDate(e.target.value)} className={controlClass} />
        </label>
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
          {onDate && rows.length === 0
            ? "No transports on this date."
            : rows.length === 0 ? "No bookings to plan yet." : "No bookings match your filters."}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-300 bg-white">
          {/* Row hover / focus highlight (cells carry an inline white background, hence !important). */}
          <style>{`.tp-row{cursor:pointer;outline:none}.tp-row:hover td,.tp-row:focus-visible td{background:#FFF7ED !important}`}</style>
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
                <th style={th}>Transport Date</th>
                <th style={th}>No of Pax</th>
                <th style={th}>Road Captain</th>
                <th style={th}>Booked Vehicle</th>
                <th style={th}>Vehicle Number</th>
                <th style={th}>Sales Team</th>
                <th style={th}>Booking Status</th>
              </tr>
            </thead>

            {groups.map(({ key, list }) => {
              const totalPax = paxTotal(list);
              return (
                <React.Fragment key={key}>
                <tbody>
                  <tr>
                    <td colSpan={3} style={band(ORANGE)}>Allocation for the Month</td>
                    <td colSpan={2} style={band(BLUE)}>{monthTitle(key)}</td>
                    <td colSpan={5} style={band(ORANGE)}>Allocation Status</td>
                    <td style={band(BLUE)} />
                  </tr>

                </tbody>

                {bookingBlocks(list).map((block) => {
                  const { r } = block[0];
                  // One table line per vehicle, so captain, vehicle, number and status stay side by side.
                  const lines = block.map((line) => ({
                    ...line,
                    vehicles: line.day?.vehicles.length ? line.day.vehicles : [null],
                  }));
                  // Height of the merged cells: every table line of every date of this booking.
                  const bookingSpan = lines.reduce((sum, line) => sum + line.vehicles.length, 0);
                  return (
                    <tbody
                      key={block[0].key}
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
                      {lines.map((line, l) => {
                        const { day, vehicles, key: lineKey } = line;
                        const span = vehicles.length;
                        const serial = list.findIndex((x) => x.key === lineKey) + 1;
                        return vehicles.map((v, n) => (
                          <tr key={`${lineKey}:${n}`}>
                            {n === 0 && <td rowSpan={span} style={td}>{serial}</td>}
                            {l === 0 && n === 0 && (
                              <>
                                <td rowSpan={bookingSpan} style={td}>{r.bookingFileName || "—"}</td>
                                <td rowSpan={bookingSpan} style={td}>{r.bookingNumber || ""}</td>
                                <td rowSpan={bookingSpan} style={td}>
                                  {r.agencyName ? <span style={pillBase}>{r.agencyName}</span> : "—"}
                                </td>
                              </>
                            )}
                            {n === 0 && (
                              <>
                                <td rowSpan={span} style={td}><DateCell day={day} /></td>
                                <td rowSpan={span} style={td}>{r.paxSize || "—"}</td>
                              </>
                            )}
                            <td style={td}>{v ? <ValueCell value={v.roadCaptain} emptyLabel="Not assigned" /> : "—"}</td>
                            <td style={td}>{v ? <ValueCell value={v.vehicle} emptyLabel="Not set" /> : "—"}</td>
                            <td style={td}>{v ? <ValueCell value={v.vehicleNumber} emptyLabel="Not assigned" /> : "—"}</td>
                            {l === 0 && n === 0 && (
                              <td rowSpan={bookingSpan} style={td}>
                                {r.salesTeam ? <span style={pillBase}>{r.salesTeam}</span> : "—"}
                              </td>
                            )}
                            <td style={td}>{v ? <StatusPill status={v.status} /> : "—"}</td>
                          </tr>
                        ));
                      })}
                    </tbody>
                  );
                })}

                <tbody>
                  <tr>
                    <td colSpan={5} style={{ ...band(GREY), textTransform: "none" }}>Total Pax Operated</td>
                    <td colSpan={1} style={{ ...band(GREY), textTransform: "none" }}>{totalPax}</td>
                    <td colSpan={5} style={band(GREY)} />
                  </tr>
                </tbody>
                </React.Fragment>
              );
            })}
          </table>
        </div>
      )}
    </div>
  );
}