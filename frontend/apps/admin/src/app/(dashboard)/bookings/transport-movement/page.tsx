"use client";

import { useAuth } from "@/hooks/use-auth";
import { canViewTransportMovement } from "@/hooks/use-filtered-nav";
import React, { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Download, Filter, Loader2, Pencil, Search } from "lucide-react";
import { apiClient } from "@/lib/api/client";

interface Movement {
  id: string;
  bookingId: string;
  bookingNumber: string | null;
  bookingFileName: string | null;
  agencyName: string | null;
  date: string | null;
  time: string | null;
  from: string;
  to: string;
  serviceName: string | null;
  pax: number;
  vehicleType: string;
  vehicleNumber: string;
  vendorName: string;
  salesTeam: string | null;
  count: number;
  status: string;
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const AVATARS = ["bg-purple-500", "bg-amber-400", "bg-lime-700", "bg-rose-600", "bg-sky-600", "bg-stone-500"];

/** Local yyyy-MM-dd, `offset` days from today. */
function day(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const fmtDate = (v: string | null) => (v ? `${v.slice(8)}-${MONTHS[Number(v.slice(5, 7)) - 1]}-${v.slice(0, 4)}` : "No date");
function fmtTime(v: string | null) {
  if (!v) return "";
  const [h, m] = v.split(":");
  return `${Number(h) % 12 || 12}:${m}${Number(h) < 12 ? "AM" : "PM"}`;
}
const vehicleText = (r: Movement) =>
  `${r.vehicleType || "Vehicle"} - ${r.vehicleNumber ? `SELF (${r.vehicleNumber})` : r.vendorName || "Not assigned"}${r.count > 1 ? ` × ${r.count}` : ""}`;
/** "BA 1 KHA 1234" and "ba1kha1234" are the same vehicle. */
const same = (v: string) => v.toLowerCase().replace(/\s+/g, "");
const uniq = (list: string[]) =>
  [...new Map(list.filter(Boolean).map((v) => [same(v), v])).values()].sort((a, b) => a.localeCompare(b));

const control = "h-9 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-slate-400";
const button = `${control} inline-flex items-center gap-1.5 hover:bg-slate-50 disabled:opacity-50`;

export default function TransportMovementPage() {
  const { user, hasHydrated } = useAuth();
  if (!hasHydrated) return <Loader2 className="mx-auto mt-10 h-5 w-5 animate-spin" />;
  if (!canViewTransportMovement(user)) {
    return <p className="p-6 text-sm text-slate-600">Transport Movement is only available to the Transport department.</p>;
  }
  return <TransportMovement />;
}

function TransportMovement() {
  const { data = [], isLoading, isError } = useQuery({
    // Starts with "transport-planning" so booking changes refresh this page too.
    queryKey: ["transport-planning", "movements"],
    queryFn: () => apiClient.get<Movement[]>("/transport-planning/movements").then((r) => r.data),
    staleTime: 0,
    refetchInterval: 60_000,
  });
  // Every inventory vehicle number and transport vendor, including those with no movement yet.
  const { data: options } = useQuery({
    queryKey: ["transport-movement-options"],
    queryFn: () =>
      apiClient.get<{ vehicleNumbers: string[]; vendors: string[] }>("/transport-planning/movements/options").then((r) => r.data),
    staleTime: 0,
  });
  const [search, setSearch] = useState("");
  const [salesTeam, setSalesTeam] = useState("");
  const [showFilter, setShowFilter] = useState(false);
  const [from, setFrom] = useState(() => day());
  const [to, setTo] = useState(() => day(1));
  const [vehicle, setVehicle] = useState(""); // "type:Hiace" | "number:BA 1…" | "vendor:RM Transport"
  const [open, setOpen] = useState<string | null>(null);

  const q = search.trim().toLowerCase();
  const rows = data.filter((r) => {
    if (from && (!r.date || r.date < from)) return false;
    if (to && (!r.date || r.date > to)) return false;
    if (vehicle) {
      const [kind, ...rest] = vehicle.split(":");
      const value = kind === "type" ? r.vehicleType : kind === "number" ? r.vehicleNumber : r.vendorName;
      if (same(value) !== same(rest.join(":"))) return false;
    }
    if (salesTeam && r.salesTeam !== salesTeam) return false;
    return (
      !q ||
      [r.agencyName, r.bookingNumber, r.bookingFileName, r.vendorName, r.vehicleType, r.vehicleNumber, r.salesTeam]
        .some((v) => v?.toLowerCase().includes(q))
    );
  });

  const groups: [string, string, string[]][] = [
    ["Vehicle booked", "type", uniq(data.map((r) => r.vehicleType))],
    ["Vehicle number", "number", uniq([...(options?.vehicleNumbers ?? []), ...data.map((r) => r.vehicleNumber)])],
    ["Transport vendor", "vendor", uniq([...(options?.vendors ?? []), ...data.map((r) => r.vendorName)])],
  ];

  function exportCsv() {
    // Quote every cell; a leading = + - @ is prefixed so Excel never runs it as a formula.
    const cell = (v: unknown) => `"${String(v ?? "").replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const lines = [
      ["Date", "Time", "Agent", "Trip code", "QT", "From", "To", "Service", "Pax", "Vehicle", "Sales Team", "Status"],
      ...rows.map((r) => [fmtDate(r.date), fmtTime(r.time), r.agencyName, r.bookingFileName, r.bookingNumber, r.from, r.to, r.serviceName, r.pax, vehicleText(r), r.salesTeam, r.status]),
    ].map((l) => l.map(cell).join(","));
    const url = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `transport-movement-${from || "all"}-to-${to || "all"}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="p-4 md:p-6">
      <h1 className="mb-3 text-lg font-bold text-slate-900">Transport Movement</h1>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={exportCsv} disabled={!rows.length} className={button}>
          <Download className="h-4 w-4" /> Export
        </button>
        <Link href="/itinerary" className={button}>Add New Itinerary</Link>
        <div className="relative ml-auto w-full max-w-xl">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Agent / QT / Tour code / Transport company / Vehicle / Sales team" className={`${control} w-full pl-8`} />
        </div>
        <button type="button" onClick={() => setShowFilter(!showFilter)} aria-expanded={showFilter} className={button}>
          <Filter className="h-4 w-4" /> Filter
        </button>
      </div>

      {showFilter && (
        <div className="mb-3 flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
          <label className="flex flex-col gap-1">One date
            <input type="date" value={from === to ? from : ""} onChange={(e) => { setFrom(e.target.value); setTo(e.target.value); }} className={control} />
          </label>
          <label className="flex flex-col gap-1">From
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={control} />
          </label>
          <label className="flex flex-col gap-1">To
            <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className={control} />
          </label>
          <label className="flex flex-col gap-1">Vehicle booked / number / vendor
            <select value={vehicle} onChange={(e) => setVehicle(e.target.value)} className={control}>
              <option value="">All</option>
              {groups.map(([label, kind, values]) => (
                <optgroup key={kind} label={label}>
                  {values.map((v) => <option key={v} value={`${kind}:${v}`}>{v}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">Sales team
            <select value={salesTeam} onChange={(e) => setSalesTeam(e.target.value)} className={control}>
              <option value="">All</option>
              {uniq(data.map((r) => r.salesTeam ?? "")).map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => { setFrom(day()); setTo(day(1)); setVehicle(""); setSalesTeam(""); }} className={button}>Reset</button>
          <button type="button" onClick={() => { setFrom(""); setTo(""); }} className={button}>All dates</button>
        </div>
      )}

      <p className="mb-2 text-xs italic text-slate-500">
        Records are filtered from <b>{from ? fmtDate(from) : "the start"}</b> to <b>{to ? fmtDate(to) : "the end"}</b> ({rows.length}).
        Select Filter to modify the search.
      </p>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[1100px] border-collapse text-xs text-slate-700 [&_td]:border [&_td]:border-slate-200 [&_td]:px-3 [&_td]:py-2.5 [&_th]:border [&_th]:border-slate-200 [&_th]:bg-slate-100 [&_th]:px-3 [&_th]:py-2">
          <thead>
            <tr>{["", "Date", "Agent", "QT", "From", "To", "Pax", "Vehicle", "Sales Team", "Status", "Actions"].map((h) => <th key={h}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const agent = r.agencyName || "Direct";
              const initials = agent.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
              return (
                <React.Fragment key={r.id}>
                  <tr className="hover:bg-slate-50">
                    <td className="text-center">
                      <button type="button" aria-label="Show details" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
                        <ChevronDown className={`h-4 w-4 ${open === r.id ? "rotate-180" : ""}`} />
                      </button>
                    </td>
                    <td className="whitespace-nowrap">{fmtDate(r.date)}{r.time && ` @ ${fmtTime(r.time)}`}</td>
                    <td>
                      <div className="flex items-center gap-2">
                        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-semibold text-white ${AVATARS[agent.charCodeAt(0) % AVATARS.length]}`}>{initials}</span>
                        <div><b>{agent}</b><div>{r.bookingFileName}</div></div>
                      </div>
                    </td>
                    <td className="text-center font-semibold">{r.bookingNumber}</td>
                    <td className="text-center">{r.from || "—"}</td>
                    <td className="text-center">{r.to || "—"}<div className="text-[11px] text-slate-400">{r.serviceName}</div></td>
                    <td className="text-center">{r.pax}</td>
                    <td className="text-center">{vehicleText(r)}</td>
                    <td className="text-center">{r.salesTeam ? <span className="rounded-full bg-slate-100 px-2 py-1 font-medium">{r.salesTeam}</span> : "—"}</td>
                    <td className="text-center"><span className="rounded bg-slate-100 px-2 py-1 font-semibold capitalize">{r.status}</span></td>
                    <td className="text-center">
                      <Link href={`/bookings/${r.bookingId}?tab=itinerary&section=transport`} aria-label="Edit transport" className="inline-flex rounded bg-sky-500 p-1.5 text-white hover:bg-sky-600">
                        <Pencil className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                  {open === r.id && (
                    <tr className="bg-slate-50">
                      <td colSpan={11}>
                        Trip code: <b>{r.bookingFileName || "—"}</b>. Service: <b>{r.serviceName || "—"}</b>. Vehicle booked: <b>{r.vehicleType || "—"}</b>.
                        Vehicle number: <b>{r.vehicleNumber || "—"}</b>. Transport vendor: <b>{r.vendorName || "—"}</b>.
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
        {!rows.length && (
          <div className="py-12 text-center text-sm text-slate-500">
            {isLoading ? <Loader2 className="mx-auto h-5 w-5 animate-spin" /> : isError ? "Could not load transport movements. Refresh the page to try again." : "No transport matches these filters. Change the dates in Filter."}
          </div>
        )}
      </div>
    </div>
  );
}