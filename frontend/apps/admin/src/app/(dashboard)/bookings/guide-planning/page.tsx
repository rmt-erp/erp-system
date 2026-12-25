"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Loader2, RefreshCw, Search, Users } from "lucide-react";
import { guidePlanningApi, type GuidePlanningCell, type GuidePlanningDay, type GuidePlanningRow } from "@/lib/api/guidePlanningApi";

// ─────────────────────────────────────────────────────────────────────────────
// Guide Planning — a VIEW-ONLY monthly allocation sheet.
//
// One row per booking and date (grouped by the month of that date), pulled from every booking's
// itinerary through GET /guide-planning. Nothing on this page can be edited: guides are picked on
// the booking's Itinerary table, the invoice status is set on the Bookings list — this page only
// shows them.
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
type SheetRow = { r: GuidePlanningRow; day: GuidePlanningDay | null; key: string };

/** The month a line is listed under: its own date; without days, the month the trip starts. */
const monthKeyOf = ({ r, day }: SheetRow): string => (day ? day.date : r.departureDate)?.slice(0, 7) ?? NO_DATE;

function monthTitle(key: string): string {
  if (key === NO_DATE) return "NO TRAVEL DATE";
  const [y, m] = key.split("-");
  return `${(MONTHS[Number(m) - 1] ?? m).toUpperCase()} ${y}`;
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

const BUDGET_STATUS: Record<NonNullable<GuidePlanningRow["budgetStatus"]>, { label: string; bg: string; color: string }> = {
  prepared: { label: "Prepared", bg: "#DBEAFE", color: "#1E40AF" },
  approval_request: { label: "Approval Request", bg: "#FEF3C7", color: "#92400E" },
  approved: { label: "Approved", bg: "#D1FAE5", color: "#065F46" },
  denied: { label: "Denied", bg: "#FFE4E6", color: "#9F1239" },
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

/** One guide column: the people planned, or a muted note when nobody is picked / there is no such slot. */
function GuideCellView({ cell }: { cell: GuidePlanningCell | undefined }) {
  if (!cell || cell.slots === 0) return <span style={{ color: "#9CA3AF" }}>—</span>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      {cell.people.map((p) => (
        <span key={p.name} style={pillBase} title={daysLabel(p.dayNumbers)}>
          {p.name}
        </span>
      ))}
      {cell.unassigned > 0 && (
        <span style={mutedPill}>
          {cell.people.length === 0 ? "Not assigned" : `+${cell.unassigned} not assigned`}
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

/**
 * The ONE search box of the page: trip code (booking file), QT ref no, agency, guide, assistant guide and sales team.
 * Each word typed must be found in at least one of those fields, so word order does not matter.
 */
function matchesSearch({ r, day }: SheetRow, q: string): boolean {
  if (!q) return true;
  const fields = [
    r.bookingFileName,
    r.bookingNumber,
    r.agencyName,
    r.salesTeam,
    // Only this date's guides, so searching a guide lists just the dates they are on.
    ...[...(day?.guide.people ?? []), ...(day?.assistantGuide.people ?? [])].map((p) => p.name),
  ];
  return q.split(" ").every((word) => anyIncludes(fields, word));
}

/** The booking's detail page, opened on the Itinerary tab and scrolled to (and highlighting) the Guide columns. */
const guideSectionHref = (bookingId: string) => `/bookings/${bookingId}?tab=itinerary&section=guide`;

const controlClass =
  "h-9 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-slate-400";

export default function GuidePlanningPage() {
  const router = useRouter();
  const openGuideSection = (bookingId: string, newTab: boolean) => {
    const href = guideSectionHref(bookingId);
    if (newTab) window.open(href, "_blank", "noopener");
    else router.push(href);
  };
  // One day only (yyyy-MM-dd). The server then returns just that day's guides.
  const [onDate, setOnDate] = useState("");

  const allQuery = useQuery({
    queryKey: ["guide-planning"],
    queryFn: () => guidePlanningApi.list(),
    staleTime: 30_000,
  });
  const dayQuery = useQuery({
    queryKey: ["guide-planning", "day", onDate],
    queryFn: () => guidePlanningApi.list(onDate),
    enabled: !!onDate,
    staleTime: 30_000,
  });
  const { data, isLoading, isError, error, refetch, isFetching } = onDate ? dayQuery : allQuery;

  const [search, setSearch] = useState("");
  const [year, setYear] = useState("all");
  const [month, setMonth] = useState("all");
  // Trip date range (yyyy-MM-dd, both ends inclusive).
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const rows = data ?? [];

  const years = useMemo(() => {
    const set = new Set<string>();
    (allQuery.data ?? []).forEach((r) => {
      if (r.departureDate) set.add(r.departureDate.slice(0, 4));
      (r.days ?? []).forEach((d) => d.date && set.add(d.date.slice(0, 4)));
    });
    return Array.from(set).sort();
  }, [allQuery.data]);

  // The date range, the Year / Month dropdowns all narrow the same thing (when the
  // trip runs), so using one resets the other — otherwise e.g. Month = February plus a January date range shows nothing.
  const changeOnDate = (v: string) => {
    setOnDate(v);
    if (!v) return;
    setDateFrom("");
    setDateTo("");
    setYear("all");
    setMonth("all");
  };
  const changeDateFrom = (v: string) => {
    setOnDate("");
    setDateFrom(v);
    // A start after the current end would make an empty range → move the end to the end of that month.
    if (v && dateTo && v > dateTo) setDateTo(endOfMonth(v));
    setYear("all");
    setMonth("all");
  };
  const changeDateTo = (v: string) => {
    setOnDate("");
    setDateTo(v);
    // An end before the current start would make an empty range → move the start to the start of that month.
    if (v && dateFrom && v < dateFrom) setDateFrom(startOfMonth(v));
    setYear("all");
    setMonth("all");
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
      return true;
    });
  }, [rows, search, year, month, dateFrom, dateTo]);

  // Month blocks, earliest first (rows already arrive sorted by arrival date from the API).
  const groups = useMemo(() => {
    const map = new Map<string, SheetRow[]>();
    for (const line of filtered) {
      // With a single day picked, its month is the heading.
      const key = onDate ? onDate.slice(0, 7) : monthKeyOf(line);
      const list = map.get(key);
      if (list) list.push(line);
      else map.set(key, [line]);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => (a === NO_DATE ? 1 : b === NO_DATE ? -1 : a.localeCompare(b)))
      .map(([key, list]) => ({ key, list }));
  }, [filtered, onDate]);

  const colW = [46, 170, 110, 150, 180, 56, 230, 190, 160, 150, 140];

  return (
    <div className="p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-orange-50 flex items-center justify-center">
            <Users className="h-5 w-5 text-orange-500" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Guide Planning</h1>
            <p className="text-xs text-slate-500">
              Every booking&apos;s guide allocation by month — view only. Guides are chosen on each booking&apos;s Itinerary table.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search trip code, QT ref no, agency, guide, assistant guide, sales team…"
              className={`${controlClass} pl-8 w-80`}
            />
          </div>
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
          <Loader2 className="h-4 w-4 animate-spin" /> Loading guide planning…
        </div>
      ) : isError ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          Could not load the guide planning sheet{error instanceof Error && error.message ? `: ${error.message}` : "."}
        </div>
      ) : groups.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-16 text-center text-sm text-slate-500">
          {onDate && rows.length === 0
            ? "No guides on this date."
            : rows.length === 0 ? "No bookings to plan yet." : "No bookings match your filters."}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-300 bg-white">
          {/* Row hover / focus highlight (cells carry an inline white background, hence !important). */}
          <style>{`.gp-row{cursor:pointer;outline:none}.gp-row:hover>td,.gp-row:focus-visible>td{background:#FFF7ED !important}`}</style>
          <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 1540, tableLayout: "fixed" }}>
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
                <th style={th}>Guide Date</th>
                <th style={th}>No of Pax</th>
                <th style={th}>CEO / Tourleader / Trekking Guide / City Guide</th>
                <th style={th}>Assistant Guide</th>
                <th style={th}>Sales Team</th>
                <th style={th}>Invoice Status</th>
                <th style={th}>Budget Status</th>
              </tr>
            </thead>

            {groups.map(({ key, list }) => {
              const totalPax = paxTotal(list);
              return (
                <tbody key={key}>
                  <tr>
                    <td colSpan={3} style={band(ORANGE)}>Allocation for the Month</td>
                    <td colSpan={2} style={band(BLUE)}>{monthTitle(key)}</td>
                    <td colSpan={4} style={band(ORANGE)}>Allocation Status</td>
                    <td colSpan={2} style={band(BLUE)} />
                  </tr>

                  {bookingBlocks(list).flatMap((block) => block.map((line, n) => ({ line, n, span: block.length }))).map(({ line: { r, day, key: lineKey }, n, span }, i) => (
                    <tr
                      key={lineKey}
                      role="link"
                      tabIndex={0}
                      title="Open this booking's guide details"
                      className="gp-row"
                      onClick={() => openGuideSection(r.bookingId, false)}
                      onAuxClick={(e) => {
                        // Middle-click opens the booking in a new tab, like a normal link.
                        if (e.button === 1) openGuideSection(r.bookingId, true);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") openGuideSection(r.bookingId, e.metaKey || e.ctrlKey);
                      }}
                    >
                      <td style={td}>{i + 1}</td>
                      {n === 0 && (
                        <>
                          <td rowSpan={span} style={td}>{r.bookingFileName || "—"}</td>
                          <td rowSpan={span} style={td}>{r.bookingNumber || ""}</td>
                          <td rowSpan={span} style={td}>
                            {r.agencyName ? <span style={pillBase}>{r.agencyName}</span> : "—"}
                          </td>
                        </>
                      )}
                      <td style={td}><DateCell day={day} /></td>
                      <td style={td}>{r.paxSize || "—"}</td>
                      <td style={td}><GuideCellView cell={day?.guide} /></td>
                      <td style={td}><GuideCellView cell={day?.assistantGuide} /></td>
                      {n === 0 && (
                        <td rowSpan={span} style={td}>
                          {r.salesTeam ? <span style={pillBase}>{r.salesTeam}</span> : "—"}
                        </td>
                      )}
                      <td style={td}>
                        {r.invoiceStatus ? (
                          <span style={pillBase}>{INVOICE_LABEL[r.invoiceStatus] ?? r.invoiceStatus}</span>
                        ) : (
                          <span style={{ color: "#9CA3AF" }}>—</span>
                        )}
                      </td>
                      <td style={td}>
                        {r.budgetStatus ? (
                          <span style={{ ...pillBase, background: BUDGET_STATUS[r.budgetStatus].bg, color: BUDGET_STATUS[r.budgetStatus].color }}>
                            {BUDGET_STATUS[r.budgetStatus].label}
                          </span>
                        ) : (
                          <span style={{ color: "#9CA3AF" }}>—</span>
                        )}
                      </td>
                    </tr>
                  ))}

                  <tr>
                    <td colSpan={5} style={{ ...band(GREY), textTransform: "none" }}>Total Pax Operated</td>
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