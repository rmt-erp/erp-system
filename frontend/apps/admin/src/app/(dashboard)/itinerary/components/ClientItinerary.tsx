"use client";

import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { Itinerary, ItineraryDay } from "@/lib/api/itineraryApi";

interface ClientItineraryProps {
  itinerary: Itinerary;
}

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function formatDateRange(itinerary: Itinerary): string {
  const start = (itinerary as any).startDate;
  const end   = (itinerary as any).endDate;
  if (start && end) {
    const fmt = (d: string) =>
      new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    return `${fmt(start)} - ${fmt(end)}`;
  }
  return "";
}

function getHotelName(day: ItineraryDay): string | null {
  return day.hotelSelections?.find(h => h.vendorId)?.vendorName ?? null;
}

function getMealsText(day: ItineraryDay): string {
  return day.hotelSelections?.find(h => h.vendorId) ? "Included" : "None";
}

/** Build a rich activity/program string covering ALL selection types */
function getActivityLines(day: ItineraryDay): string[] {
  const lines: string[] = [];

  // Airlines
  for (const a of day.airlineSelections ?? []) {
    if (!a.vendorId) continue;
    const label = a.sectorName
      ? `Flight: ${a.sectorName} (${a.vendorName})`
      : `Flight: ${a.vendorName}`;
    lines.push(label);
  }

  // Transport
  for (const t of day.transportSelections ?? []) {
    if (!t.vendorId) continue;
    const qty   = (t as any)._vehicleQty ?? 1;
    const vtype = t.vehicleTypeName ?? "Vehicle";
    lines.push(`Transfer: ${qty}× ${vtype} (${t.vendorName})`);
  }

  // Activities
  for (const ac of day.activitySelections ?? []) {
    if (!ac.activityId) continue;
    lines.push(`Activity: ${ac.activityName ?? "Activity"}`);
  }

  // Activity Suppliers
  for (const sup of (day as any).activitySupplierSelections ?? []) {
    if (!sup.vendorId) continue;
    const label = sup.activityName
      ? `${sup.activityName} (${sup.vendorName})`
      : sup.vendorName;
    lines.push(`Activity Supplier: ${label}`);
  }

  // Guides
  for (const g of day.guideSelections ?? []) {
    if (!g.serviceId) continue;
    const qty  = (g as any)._guideQty ?? 1;
    const role = g.roleName ? ` (${g.roleName})` : "";
    lines.push(`Guide: ${qty}× ${g.serviceName}${role}`);
  }

  // Permits
  for (const p of day.permitSelections ?? []) {
    if (!p.serviceId) continue;
    const name = p.permitName ?? p.serviceName;
    lines.push(`Permit: ${name}`);
  }

  // If nothing found, fall back to day title
  if (!lines.length && day.title) lines.push(day.title);

  return lines;
}

// ─────────────────────────────────────────────────────────────────────────────
// Accommodation summary table
// ─────────────────────────────────────────────────────────────────────────────

function AccommodationTable({ itinerary }: { itinerary: Itinerary }) {
  const seen = new Map<string, { destination: string; hotel: string; nights: number }>();

  for (const day of itinerary.days ?? []) {
    const hotel = day.hotelSelections?.find(h => h.vendorId);
    if (!hotel) continue;
    const key  = hotel.vendorName;
    const dest = day.title?.split(" ")[0] ?? `Day ${day.dayNumber}`;
    if (seen.has(key)) {
      seen.get(key)!.nights += 1;
    } else {
      seen.set(key, { destination: dest, hotel: hotel.vendorName, nights: 1 });
    }
  }

  const rows = Array.from(seen.values());
  if (!rows.length) return null;

  return (
    <div style={{ marginBottom: 32 }}>
      <SectionHeading>Accommodation List</SectionHeading>
      <table style={{ width: "100%", borderCollapse: "collapse", border: "1px solid #CBD5E1" }}>
        <thead>
          <tr style={{ background: "#1e3a5f" }}>
            {["Destination", "Accommodation Name", "No of Nights"].map(h => (
              <th key={h} style={{ padding: "10px 14px", fontSize: 12, fontWeight: 700, color: "#fff", textAlign: "center", border: "1px solid #2d5986" }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} style={{ background: i % 2 === 0 ? "#fff" : "#F8FAFC" }}>
              <td style={tdStyle}>{row.destination}</td>
              <td style={tdStyle}>{row.hotel}</td>
              <td style={{ ...tdStyle, fontWeight: 700, color: "#1D4ED8" }}>{row.nights}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p style={{ fontSize: 11, color: "#64748B", fontStyle: "italic", marginTop: 6, marginBottom: 0 }}>
        ** Note — Accommodation details are subject to change without prior notice
      </p>
    </div>
  );
}

const tdStyle: React.CSSProperties = {
  padding: "8px 14px", fontSize: 12, color: "#0F172A",
  textAlign: "center", border: "1px solid #E2E8F0",
};

// ─────────────────────────────────────────────────────────────────────────────
// Section heading
// ─────────────────────────────────────────────────────────────────────────────

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
      <div style={{ width: 3, height: 20, background: "#E8702A", borderRadius: 2 }} />
      <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: "#0F172A", textTransform: "uppercase", letterSpacing: "0.06em" }}>
        {children}
      </h3>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Day card (accordion)
// ─────────────────────────────────────────────────────────────────────────────

const DAY_ACCENT = "#E8702A";

function DayCard({ day }: { day: ItineraryDay }) {
  const [open, setOpen] = useState(false);

  const hotelName    = getHotelName(day);
  const meals        = getMealsText(day);
  const activityLines = getActivityLines(day);
  const titleText    = day.title || `Day ${day.dayNumber}`;

  // Assigned rooms summary
  const assignedRooms: any[] =
    day.hotelSelections?.find(h => h.vendorId)?._assignedRoomTypes ??
    day.hotelSelections?.find(h => h.vendorId)?._assignedRooms ?? [];
  const roomSummary = assignedRooms.length
    ? assignedRooms.map(r => `${r._quantity ?? 1}× ${r.roomTypeName}`).join(", ")
    : null;

  return (
    <div style={{ border: "1px solid #E2E8F0", borderRadius: 8, overflow: "hidden", marginBottom: 0 }}>
      {/* Header */}
      <div
        onClick={() => setOpen(v => !v)}
        style={{ display: "flex", alignItems: "flex-start", cursor: "pointer", userSelect: "none", background: open ? "#FFF7F0" : "#fff", transition: "background 0.15s" }}
      >
        {/* Day badge */}
        <div style={{ flexShrink: 0, width: 70, minHeight: 52, background: DAY_ACCENT, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: "#fff", padding: "8px 0" }}>
          <span style={{ fontSize: 9, fontWeight: 700, opacity: 0.85, letterSpacing: "0.08em", textTransform: "uppercase" }}>DAY</span>
          <span style={{ fontSize: 22, fontWeight: 900, lineHeight: 1 }}>{String(day.dayNumber).padStart(2, "0")}</span>
        </div>

        {/* Title */}
        <div style={{ flex: 1, padding: "14px 16px 14px 14px" }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            {titleText}
          </div>
          {!open && (
            <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 3 }}>
              {[hotelName, meals !== "None" ? `Meals: ${meals}` : null].filter(Boolean).join(" · ")}
            </div>
          )}
        </div>

        {/* Chevron */}
        <div style={{ padding: "16px 14px 0 0", color: "#CBD5E1", flexShrink: 0 }}>
          <ChevronDown size={16} style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 0.2s" }} />
        </div>
      </div>

      {/* Body */}
      {open && (
        <div style={{ borderTop: `2px solid ${DAY_ACCENT}`, background: "#fff" }}>
          {/* Activity of the day — multi-line */}
          <div style={{ display: "grid", gridTemplateColumns: "160px 1fr", borderBottom: "1px solid #F1F5F9" }}>
            <div style={labelCellStyle}>Activity of the day:</div>
            <div style={{ padding: "10px 16px", fontSize: 12, color: "#0F172A" }}>
              {activityLines.length > 0
                ? activityLines.map((line, i) => <div key={i}>{line}</div>)
                : <span style={{ color: "#94A3B8" }}>—</span>}
            </div>
          </div>

          {/* Accommodation */}
          <div style={{ display: "grid", gridTemplateColumns: "160px 1fr", borderBottom: "1px solid #F1F5F9" }}>
            <div style={labelCellStyle}>Accommodation:</div>
            <div style={{ padding: "10px 16px", fontSize: 12, color: "#0F172A" }}>
              {hotelName ?? <span style={{ color: "#94A3B8" }}>No accommodation</span>}
              {roomSummary && <div style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>{roomSummary}</div>}
            </div>
          </div>

          {/* Meals */}
          <div style={{ display: "grid", gridTemplateColumns: "160px 1fr" }}>
            <div style={labelCellStyle}>Meals:</div>
            <div style={{ padding: "10px 16px", fontSize: 12, color: "#0F172A" }}>{meals}</div>
          </div>
        </div>
      )}
    </div>
  );
}

const labelCellStyle: React.CSSProperties = {
  padding: "10px 16px", fontSize: 12, fontWeight: 700,
  color: "#475569", background: "#FAFAFA", borderRight: "1px solid #F1F5F9",
};

// ─────────────────────────────────────────────────────────────────────────────
// Main component
// ─────────────────────────────────────────────────────────────────────────────

export function ClientItinerary({ itinerary }: ClientItineraryProps) {
  const dateRange = formatDateRange(itinerary);

  return (
    <div style={{ background: "#fff", borderRadius: 16, border: "1px solid #E2E8F0", overflow: "hidden" }}>
      {/* Agency header */}
      <div style={{ padding: "20px 28px", borderBottom: "3px solid #E8702A", display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
        <div>
          <div style={{ fontSize: 26, fontWeight: 900, color: "#E8702A", lineHeight: 1, fontStyle: "italic" }}>Royal Mountain</div>
          <div style={{ fontSize: 26, fontWeight: 900, color: "#1e3a5f", lineHeight: 1, fontStyle: "italic" }}>Travel — Nepal</div>
        </div>
        <div style={{ border: "2px solid #CBD5E1", borderRadius: 8, padding: "8px 14px", textAlign: "center", fontSize: 11, color: "#475569" }}>
          <div style={{ fontWeight: 800, fontSize: 13, color: "#1e3a5f", letterSpacing: "0.05em" }}>Travelife</div>
          <div style={{ fontWeight: 700, fontSize: 9, letterSpacing: "0.1em", color: "#64748B" }}>CERTIFIED</div>
          <div style={{ fontSize: 9, color: "#94A3B8" }}>Excellence in sustainability</div>
        </div>
      </div>

      {/* Meta */}
      <div style={{ padding: "16px 28px", background: "#FAFAFA", borderBottom: "1px solid #E2E8F0", display: "grid", gridTemplateColumns: "140px 1fr", rowGap: 6 }}>
        {[
          ["Agency:",      (itinerary as any).agentName ?? "—"],
          ["Group Name:",  itinerary.title],
          ["Trip Code:",   (itinerary as any).tripCode ?? itinerary.id?.slice(0, 12).toUpperCase()],
          ["Maximum Pax:", String(itinerary.groupSize ?? 0)],
          ...(dateRange ? [["Validity:", dateRange]] : []),
        ].map(([label, value], i) => {
          const highlight = label?.includes("Agency") || label?.includes("Group");
          const s: React.CSSProperties = {
            fontSize: 12, fontWeight: highlight ? 800 : 600, color: "#0F172A",
            background: highlight ? "#FFFE99" : "transparent",
            padding: "1px 4px", borderRadius: 2,
          };
          return (
            <React.Fragment key={i}>
              <div style={s}>{label}</div>
              <div style={{ ...s, fontWeight: highlight ? 700 : 500 }}>{value}</div>
            </React.Fragment>
          );
        })}
      </div>

      {/* Body */}
      <div style={{ padding: "24px 28px" }}>
        <AccommodationTable itinerary={itinerary} />

        <div>
          <SectionHeading>Itinerary</SectionHeading>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {(itinerary.days ?? []).map(day => (
              <DayCard key={day.dayNumber} day={day} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}