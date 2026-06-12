"use client";

import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { Itinerary, ItineraryDay } from "@/lib/api/itineraryApi";

interface OfficeItineraryProps {
  itinerary: Itinerary;
}

type RoomType      = "SINGLE" | "DOUBLE" | "TWIN" | "TRIPLE" | "FOC";
type MealPlan      = "BB BASIS" | "HB BASIS" | "FB BASIS" | "EP BASIS" | "AI BASIS";
type BookingStatus = "Confirmed" | "Pending" | "Cancelled" | "";
type TransportType = "HIGER BUS" | "COASTER" | "HIACE" | "JEEP" | "FLIGHT" | "";

interface RowData {
  date:          string;
  program:       string;
  accommodation: string;
  roomType:      RoomType | "";
  mealPlan:      MealPlan | "";
  bookingStatus: BookingStatus;
  transport:     TransportType;
  // extra columns for missing types
  guide:         string;
  airline:       string;
  permits:       string;
  activitySupplier: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function formatDate(dayNumber: number, startDate?: string): string {
  if (!startDate) return `Day ${dayNumber}`;
  const d = new Date(startDate);
  d.setDate(d.getDate() + dayNumber - 1);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

function getAccommodation(day: ItineraryDay): string {
  return day.hotelSelections?.find(h => h.vendorId)?.vendorName ?? "Basic Tea House";
}

/** Full program string: title + all types, each on own line joined with " | " for the table cell */
function getProgram(day: ItineraryDay): string {
  const parts: string[] = [];

  if (day.title) parts.push(day.title);

  for (const a of day.airlineSelections ?? []) {
    if (!a.vendorId) continue;
    parts.push(a.sectorName ? `Flight: ${a.sectorName}` : `Flight: ${a.vendorName}`);
  }

  for (const t of day.transportSelections ?? []) {
    if (!t.vendorId) continue;
    const qty   = (t as any)._vehicleQty ?? 1;
    const vtype = t.vehicleTypeName ?? "Vehicle";
    parts.push(`Transfer: ${qty}× ${vtype}`);
  }

  for (const ac of day.activitySelections ?? []) {
    if (!ac.activityId) continue;
    parts.push(ac.activityName ?? "Activity");
  }

  for (const sup of (day as any).activitySupplierSelections ?? []) {
    if (!sup.vendorId) continue;
    parts.push(sup.activityName ? `${sup.activityName} (${sup.vendorName})` : sup.vendorName);
  }

  return parts.join(" | ") || `Day ${day.dayNumber}`;
}

function getGuideText(day: ItineraryDay): string {
  const guides = (day.guideSelections ?? []).filter(g => g.serviceId);
  if (!guides.length) return "";
  return guides
    .map(g => {
      const qty  = (g as any)._guideQty ?? 1;
      const role = g.roleName ? ` (${g.roleName})` : "";
      return `${qty}× ${g.serviceName}${role}`;
    })
    .join(", ");
}

function getAirlineText(day: ItineraryDay): string {
  const airlines = (day.airlineSelections ?? []).filter(a => a.vendorId);
  if (!airlines.length) return "";
  return airlines.map(a => a.sectorName ?? a.vendorName).join(", ");
}

function getPermitText(day: ItineraryDay): string {
  const permits = (day.permitSelections ?? []).filter(p => p.serviceId);
  if (!permits.length) return "";
  return permits.map(p => p.permitName ?? p.serviceName).join(", ");
}

function getActivitySupplierText(day: ItineraryDay): string {
  const suppliers = ((day as any).activitySupplierSelections ?? []).filter((s: any) => s.vendorId);
  if (!suppliers.length) return "";
  return suppliers
    .map((s: any) => (s.activityName ? `${s.activityName} (${s.vendorName})` : s.vendorName))
    .join(", ");
}

function getTransportType(day: ItineraryDay): TransportType {
  if ((day.airlineSelections ?? []).some(a => a.vendorId)) return "FLIGHT";
  const t = (day.transportSelections ?? []).find(tr => tr.vendorId);
  if (!t) return "";
  const name = (t.vehicleTypeName ?? t.vendorName ?? "").toLowerCase();
  if (name.includes("higer") || name.includes("bus")) return "HIGER BUS";
  if (name.includes("coaster"))                        return "COASTER";
  if (name.includes("hiace"))                          return "HIACE";
  if (name.includes("jeep"))                           return "JEEP";
  return "HIGER BUS";
}

function getRoomType(day: ItineraryDay): RoomType | "" {
  const hotel = (day.hotelSelections ?? []).find(h => h.vendorId);
  if (!hotel) return "";
  const assigned: any[] =
    (hotel as any)._assignedRoomTypes ?? (hotel as any)._assignedRooms ?? [];
  const name = (assigned[0]?.roomTypeName ?? "").toLowerCase();
  if (name.includes("single")) return "SINGLE";
  if (name.includes("double")) return "DOUBLE";
  if (name.includes("twin"))   return "TWIN";
  if (name.includes("triple")) return "TRIPLE";
  return "DOUBLE";
}

function buildRows(itinerary: Itinerary): RowData[] {
  return (itinerary.days ?? []).map(day => ({
    date:          formatDate(day.dayNumber, (itinerary as any).startDate),
    program:       getProgram(day),
    accommodation: getAccommodation(day),
    roomType:      getRoomType(day),
    mealPlan:      day.hotelSelections?.find(h => h.vendorId) ? "BB BASIS" : "EP BASIS",
    bookingStatus: day.hotelSelections?.find(h => h.vendorId) ? "Confirmed" : "",
    transport:     getTransportType(day),
    guide:         getGuideText(day),
    airline:       getAirlineText(day),
    permits:       getPermitText(day),
    activitySupplier: getActivitySupplierText(day),
  }));
}

// ─────────────────────────────────────────────────────────────────────────────
// Dropdown cell
// ─────────────────────────────────────────────────────────────────────────────

function DropdownCell<T extends string>({
  value, options, onChange, width,
}: {
  value: T | "";
  options: (T | "")[];
  onChange: (v: T | "") => void;
  width?: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ position: "relative", width: width ?? 120 }}>
      <div
        onClick={() => setOpen(v => !v)}
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "3px 8px", borderRadius: 4, cursor: "pointer", background: value ? "#F0F9FF" : "#F8FAFC", border: `1px solid ${value ? "#BAE6FD" : "#E2E8F0"}`, fontSize: 11, fontWeight: value ? 600 : 400, color: value ? "#0369A1" : "#94A3B8", minHeight: 26, userSelect: "none" }}
      >
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>
          {value || "—"}
        </span>
        <ChevronDown size={10} style={{ flexShrink: 0, marginLeft: 4, opacity: 0.5, transform: open ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
      </div>
      {open && (
        <>
          <div onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 50 }} />
          <div style={{ position: "absolute", top: "calc(100% + 2px)", left: 0, zIndex: 51, background: "#fff", border: "1px solid #E2E8F0", borderRadius: 8, boxShadow: "0 4px 20px rgba(0,0,0,0.12)", overflow: "hidden", minWidth: "100%", maxHeight: 200, overflowY: "auto" }}>
            {options.map((opt, i) => (
              <div
                key={i}
                onClick={() => { onChange(opt); setOpen(false); }}
                style={{ padding: "7px 12px", fontSize: 11, fontWeight: opt === value ? 700 : 400, color: opt === value ? "#0369A1" : "#334155", background: opt === value ? "#F0F9FF" : "none", cursor: "pointer" }}
                onMouseEnter={e => { if (opt !== value) (e.currentTarget as HTMLElement).style.background = "#F8FAFC"; }}
                onMouseLeave={e => { if (opt !== value) (e.currentTarget as HTMLElement).style.background = "none"; }}
              >
                {opt || "—"}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Room summary bar
// ─────────────────────────────────────────────────────────────────────────────

function RoomSummaryBar({ itinerary }: { itinerary: Itinerary }) {
  const days     = itinerary.days ?? [];
  const hotels   = days.flatMap(d => (d.hotelSelections ?? []).filter(h => h.vendorId));
  const assigned = hotels.flatMap(h => (h as any)._assignedRoomTypes ?? (h as any)._assignedRooms ?? []);

  let single = 0, dbl = 0, twin = 0;
  for (const r of assigned) {
    const name = (r.roomTypeName ?? "").toLowerCase();
    const qty  = r._quantity ?? 1;
    if (name.includes("single")) single += qty;
    else if (name.includes("twin")) twin += qty;
    else dbl += qty;
  }

  const totalPax = itinerary.groupSize ?? 0;
  const foc      = itinerary.hasAgentPricing ? 1 : 0;

  const box = (label: string, value: number) => (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", background: "#fff", border: "1px solid #E2E8F0", borderRadius: 6, padding: "6px 14px", minWidth: 70 }}>
      <span style={{ fontSize: 18, fontWeight: 800, color: "#0F172A" }}>{value}</span>
      <span style={{ fontSize: 10, fontWeight: 600, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.05em" }}>{label}</span>
    </div>
  );

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: "#64748B", marginRight: 4 }}>TOTAL ROOM REQUIRED</div>
      {box("SINGLE", single)}
      {box("DOUBLE", dbl)}
      {box("TWIN", twin)}
      {foc > 0 && (
        <div style={{ background: "#4ADE80", border: "1px solid #E2E8F0", borderRadius: 6, padding: "6px 14px" }}>
          <span style={{ fontSize: 10, fontWeight: 700, color: "#0F172A" }}>FOC FOR TL</span>
        </div>
      )}
      <div style={{ marginLeft: "auto", fontSize: 12, color: "#64748B" }}>
        <strong>TOTAL PAX BOOKED</strong>: {totalPax}{foc ? ` + ${foc} FTL` : ""}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Status badge for cells
// ─────────────────────────────────────────────────────────────────────────────

const STATUS_COLOR: Record<string, { bg: string; color: string }> = {
  Confirmed: { bg: "#DCFCE7", color: "#16A34A" },
  Pending:   { bg: "#FEF3C7", color: "#D97706" },
  Cancelled: { bg: "#FEE2E2", color: "#DC2626" },
};

function StatusBadge({ value }: { value: string }) {
  const style = STATUS_COLOR[value];
  if (!style) return <span style={{ fontSize: 11, color: "#94A3B8" }}>—</span>;
  return (
    <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: style.bg, color: style.color }}>
      {value}
    </span>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main component
// ─────────────────────────────────────────────────────────────────────────────

export function OfficeItinerary({ itinerary }: OfficeItineraryProps) {
  const [rows, setRows] = useState<RowData[]>(() => buildRows(itinerary));

  React.useEffect(() => { setRows(buildRows(itinerary)); }, [itinerary]);

  const updateRow = (idx: number, patch: Partial<RowData>) =>
    setRows(prev => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));

  const ROOM_TYPES:  (RoomType | "")[]      = ["", "SINGLE", "DOUBLE", "TWIN", "TRIPLE", "FOC"];
  const MEAL_PLANS:  (MealPlan | "")[]      = ["", "BB BASIS", "HB BASIS", "FB BASIS", "EP BASIS", "AI BASIS"];
  const STATUSES:    BookingStatus[]         = ["", "Confirmed", "Pending", "Cancelled"];
  const TRANSPORTS:  (TransportType | "")[] = ["", "HIGER BUS", "COASTER", "HIACE", "JEEP", "FLIGHT"];

  const thStyle: React.CSSProperties = {
    padding: "10px 10px", fontSize: 10, fontWeight: 700, color: "#0F172A",
    textAlign: "left", whiteSpace: "nowrap", letterSpacing: "0.04em",
    borderRight: "1px solid rgba(0,0,0,0.08)",
  };

  const tdBase: React.CSSProperties = {
    padding: "7px 9px", fontSize: 11, color: "#0F172A",
    borderBottom: "1px solid #F1F5F9", borderRight: "1px solid #F1F5F9",
    verticalAlign: "top",
  };

  return (
    <div style={{ background: "#fff", borderRadius: 16, border: "1px solid #E2E8F0", overflow: "hidden" }}>
      {/* Header */}
      <div style={{ background: "linear-gradient(135deg, #1e3a5f 0%, #2d5986 60%, #1a4a7a 100%)", padding: "20px 24px", borderBottom: "3px solid #4ADE80" }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: "#fff", letterSpacing: "0.02em", textTransform: "uppercase", marginBottom: 16 }}>
          ROYAL HIGH MOUNTAIN TREK NEPAL PVT LTD
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "220px 1fr", gap: "6px 0", marginBottom: 16 }}>
          {[
            ["NAME OF THE SUPPLIER AGENT", (itinerary as any).agentName ?? itinerary.title],
            ["TRIP CODE",                  (itinerary as any).tripCode ?? itinerary.id?.slice(0, 8).toUpperCase()],
            ["QT REFERENCE NUMBER",        (itinerary as any).qtRef ?? `QT${itinerary.id?.slice(-6).toUpperCase()}`],
            ["TOTAL PAX BOOKED",           `${itinerary.groupSize}${itinerary.hasAgentPricing ? " + 1 FTL" : ""}`],
          ].map(([label, value]) => (
            <React.Fragment key={label}>
              <div style={{ fontSize: 10, fontWeight: 700, color: "rgba(255,255,255,0.7)", textTransform: "uppercase", letterSpacing: "0.04em", padding: "4px 0", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
                {label}
              </div>
              <div style={{ fontSize: 12, fontWeight: 600, color: "#fff", padding: "4px 12px", borderBottom: "1px solid rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.08)", borderRadius: 4 }}>
                {value}
              </div>
            </React.Fragment>
          ))}
          <div style={{ fontSize: 10, fontWeight: 700, color: "rgba(255,255,255,0.7)", textTransform: "uppercase", letterSpacing: "0.04em", padding: "4px 0", borderBottom: "1px solid rgba(255,255,255,0.08)", gridColumn: "1 / -1" }}>
            NAME OF THE GUIDE / TREKKING GUIDE / TOUR LEADER
          </div>
          <div style={{ fontSize: 12, fontWeight: 600, color: "#fff", padding: "4px 12px", borderBottom: "1px solid rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.08)", borderRadius: 4, gridColumn: "2 / -1" }}>
            {(itinerary as any).guideName ?? "—"}
          </div>
          <div style={{ fontSize: 10, fontWeight: 700, color: "rgba(255,255,255,0.7)", textTransform: "uppercase", letterSpacing: "0.04em", padding: "4px 0", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
            SALES PERSON
          </div>
          <div style={{ fontSize: 12, fontWeight: 600, color: "#fff", padding: "4px 12px", borderBottom: "1px solid rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.08)", borderRadius: 4 }}>
            {(itinerary as any).salesPerson ?? "—"}
          </div>
        </div>

        <RoomSummaryBar itinerary={itinerary} />
      </div>

      {/* Table */}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "auto" }}>
          <thead>
            <tr style={{ background: "#4ADE80" }}>
              {[
                "DATE",
                "PROGRAM / ACTIVITY",
                "ACCOMMODATION",
                "ROOM TYPE",
                "MEAL PLAN",
                "BOOKING STATUS",
                "TRANSPORT",
                "GUIDE / STAFF",
                "FLIGHT / AIRLINE",
                "PERMITS",
                "ACTIVITY SUPPLIER",
              ].map(h => (
                <th key={h} style={thStyle}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => (
              <tr
                key={idx}
                style={{ background: idx % 2 === 0 ? "#fff" : "#F8FAFC" }}
                onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = "#EFF6FF"}
                onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = idx % 2 === 0 ? "#fff" : "#F8FAFC"}
              >
                {/* Date */}
                <td style={{ ...tdBase, fontWeight: 700, color: "#1D4ED8", whiteSpace: "nowrap", fontSize: 10 }}>
                  {row.date}
                </td>

                {/* Program */}
                <td style={{ ...tdBase, maxWidth: 220 }}>
                  <input
                    value={row.program}
                    onChange={e => updateRow(idx, { program: e.target.value })}
                    style={{ width: "100%", border: "none", background: "transparent", fontSize: 11, color: "#0F172A", outline: "none", fontFamily: "inherit" }}
                  />
                </td>

                {/* Accommodation */}
                <td style={{ ...tdBase, maxWidth: 160 }}>
                  <input
                    value={row.accommodation}
                    onChange={e => updateRow(idx, { accommodation: e.target.value })}
                    style={{ width: "100%", border: "none", background: "transparent", fontSize: 11, color: "#0F172A", outline: "none", fontFamily: "inherit" }}
                  />
                </td>

                {/* Room type */}
                <td style={tdBase}>
                  <DropdownCell value={row.roomType} options={ROOM_TYPES} onChange={v => updateRow(idx, { roomType: v as RoomType })} width={86} />
                </td>

                {/* Meal plan */}
                <td style={tdBase}>
                  <DropdownCell value={row.mealPlan} options={MEAL_PLANS} onChange={v => updateRow(idx, { mealPlan: v as MealPlan })} width={96} />
                </td>

                {/* Booking status */}
                <td style={{ ...tdBase, textAlign: "center" }}>
                  {row.bookingStatus
                    ? <StatusBadge value={row.bookingStatus} />
                    : <DropdownCell value={row.bookingStatus} options={STATUSES} onChange={v => updateRow(idx, { bookingStatus: v as BookingStatus })} width={96} />}
                </td>

                {/* Transport */}
                <td style={tdBase}>
                  <DropdownCell value={row.transport} options={TRANSPORTS} onChange={v => updateRow(idx, { transport: v as TransportType })} width={100} />
                </td>

                {/* Guide */}
                <td style={{ ...tdBase, maxWidth: 160 }}>
                  {row.guide
                    ? <span style={{ fontSize: 11, color: "#16A34A", fontWeight: 600 }}>{row.guide}</span>
                    : <span style={{ fontSize: 11, color: "#CBD5E1" }}>—</span>}
                </td>

                {/* Airline */}
                <td style={{ ...tdBase, maxWidth: 140 }}>
                  {row.airline
                    ? <span style={{ fontSize: 11, color: "#0891B2", fontWeight: 600 }}>{row.airline}</span>
                    : <span style={{ fontSize: 11, color: "#CBD5E1" }}>—</span>}
                </td>

                {/* Permits */}
                <td style={{ ...tdBase, maxWidth: 140 }}>
                  {row.permits
                    ? <span style={{ fontSize: 11, color: "#7C3AED", fontWeight: 600 }}>{row.permits}</span>
                    : <span style={{ fontSize: 11, color: "#CBD5E1" }}>—</span>}
                </td>

                {/* Activity Supplier */}
                <td style={{ ...tdBase, maxWidth: 160 }}>
                  {row.activitySupplier
                    ? <span style={{ fontSize: 11, color: "#EA580C", fontWeight: 600 }}>{row.activitySupplier}</span>
                    : <span style={{ fontSize: 11, color: "#CBD5E1" }}>—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Footer */}
      <div style={{ padding: "12px 20px", background: "#F8FAFC", borderTop: "1px solid #E2E8F0", fontSize: 11, color: "#64748B", fontStyle: "italic" }}>
        ** Note — Accommodation and transport details are subject to change without prior notice
      </div>
    </div>
  );
}