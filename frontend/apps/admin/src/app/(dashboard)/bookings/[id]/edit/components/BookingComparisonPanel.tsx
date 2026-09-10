"use client";

// ─────────────────────────────────────────────────────────────────────────────
// BookingComparisonPanel
//
// Shows the booking exactly as it was ORIGINALLY created side by side with
// how it looks now that the office has added extra items on the Edit page
// (see BookingAddedServicesAccordion). Only ever rendered when there's
// something to compare — either items were added in this editing session,
// or the booking already carries added items / a differing originalCosting
// from a previous edit.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useState } from "react";
import {
  GitCompareArrows, ChevronDown, ChevronRight, ArrowRight,
  Hotel, Bus, Plane, User, FileText, Activity,
} from "lucide-react";

export interface ComparisonSide {
  totalsByCurrency: Record<string, number>;
  paxSize: number;
  departureDate: string | null;
  returnDate: string | null;
  itemCount: number;
}

export interface AddedServiceEntry {
  dayNumber: number;
  type: string;
  name: string;
  detail?: string;
}

const ITEM_ICONS: Record<string, React.ReactNode> = {
  hotel: <Hotel size={11} />,
  transport: <Bus size={11} />,
  airline: <Plane size={11} />,
  guide: <User size={11} />,
  permit: <FileText size={11} />,
  activity: <Activity size={11} />,
  activitySupplier: <Activity size={11} />,
  custom: <FileText size={11} />,
};

function fmtUSD(n: number): string {
  if (!n || isNaN(n)) return "$0.00";
  return `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtDate(d: string | null) {
  if (!d) return "—";
  try {
    return new Date(d + "T00:00:00").toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
  } catch {
    return d;
  }
}

// The underlying numbers throughout this app (PricingSheet, buildCostingLinesFromPricing,
// etc.) are always computed in USD — `totalsByCurrency` is only ever multi-keyed because
// whatever the itinerary's `currency` field happened to be at save time got attached as a
// label, even though the dollar figure itself never changed. Summing every key together
// (rather than displaying each key under its own currency code) gives the one correct USD
// total instead of a mislabelled "NPR 931.00" that's actually a dollar amount.
function totalUsd(side: ComparisonSide): number {
  return Object.values(side.totalsByCurrency ?? {}).reduce((sum, v) => sum + (v ?? 0), 0);
}

function SideCard({ title, tone, side }: { title: string; tone: "muted" | "accent"; side: ComparisonSide }) {
  const total = totalUsd(side);
  const hasCosting = Object.keys(side.totalsByCurrency ?? {}).length > 0;
  return (
    <div
      style={{
        flex: 1, minWidth: 0, borderRadius: 12, padding: 14,
        background: tone === "accent" ? "#EFF6FF" : "#F8FAFC",
        border: `1px solid ${tone === "accent" ? "#DBEAFE" : "#F1F5F9"}`,
      }}
    >
      <div style={{ fontSize: 10.5, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em", color: tone === "accent" ? "#1D4ED8" : "#64748B", marginBottom: 8 }}>
        {title}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "#334155" }}>
        <div><strong>{side.paxSize}</strong> pax · <strong>{side.itemCount}</strong> item{side.itemCount !== 1 ? "s" : ""}</div>
        <div style={{ color: "#64748B" }}>{fmtDate(side.departureDate)} → {fmtDate(side.returnDate)}</div>
      </div>
      <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px dashed ${tone === "accent" ? "#BFDBFE" : "#E2E8F0"}` }}>
        {!hasCosting ? (
          <div style={{ fontSize: 12, color: "#CBD5E1" }}>No costing yet</div>
        ) : (
          <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>{fmtUSD(total)}</div>
        )}
      </div>
    </div>
  );
}

interface BookingComparisonPanelProps {
  original: ComparisonSide;
  updated: ComparisonSide;
  addedServices: AddedServiceEntry[];
}

export function BookingComparisonPanel({ original, updated, addedServices }: BookingComparisonPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const originalTotal = totalUsd(original);
  const updatedTotal = totalUsd(updated);
  const delta = updatedTotal - originalTotal;

  return (
    <div style={{ background: "#fff", border: "1px solid #F1F5F9", borderRadius: 16, padding: 20 }}>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", background: "none", border: "none", cursor: "pointer", padding: 0 }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 30, height: 30, borderRadius: 9, background: "#FEF3C7", color: "#B45309", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <GitCompareArrows size={15} />
          </div>
          <div style={{ textAlign: "left" }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>Original vs Updated Booking</div>
            <div style={{ fontSize: 11, color: "#94A3B8" }}>
              {addedServices.length > 0
                ? `${addedServices.length} service${addedServices.length !== 1 ? "s" : ""} added since this booking was created`
                : "This booking has been edited since it was created"}
            </div>
          </div>
        </div>
        {expanded ? <ChevronDown size={16} color="#94A3B8" /> : <ChevronRight size={16} color="#94A3B8" />}
      </button>

      {expanded && (
        <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "flex", alignItems: "stretch", gap: 12, flexWrap: "wrap" }}>
            <SideCard title="Original Booking" tone="muted" side={original} />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", color: "#CBD5E1", flexShrink: 0 }}>
              <ArrowRight size={18} />
            </div>
            <SideCard title="Updated Booking" tone="accent" side={updated} />
          </div>

          {!!delta && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              <div
                style={{
                  fontSize: 11.5, fontWeight: 700, padding: "5px 10px", borderRadius: 8,
                  background: delta > 0 ? "#FEF2F2" : "#F0FDF4", color: delta > 0 ? "#B91C1C" : "#15803D",
                  border: `1px solid ${delta > 0 ? "#FECACA" : "#DCFCE7"}`,
                }}
              >
                {delta > 0 ? "+" : ""}{fmtUSD(delta)} vs original
              </div>
            </div>
          )}

          {addedServices.length > 0 && (
            <div>
              <div style={{ fontSize: 10.5, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.05em", color: "#64748B", marginBottom: 8 }}>
                What's new
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {addedServices.map((s, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "#334155" }}>
                    <span style={{ fontSize: 10, fontWeight: 700, color: "#94A3B8", minWidth: 42 }}>Day {s.dayNumber}</span>
                    <span style={{ color: "#7C3AED", display: "flex", alignItems: "center" }}>{ITEM_ICONS[s.type] ?? ITEM_ICONS.custom}</span>
                    <span style={{ fontWeight: 600 }}>{s.name}</span>
                    {s.detail && <span style={{ color: "#94A3B8" }}>· {s.detail}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}