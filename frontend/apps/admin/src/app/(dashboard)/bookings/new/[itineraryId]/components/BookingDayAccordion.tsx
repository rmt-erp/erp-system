"use client";

// ─────────────────────────────────────────────────────────────────────────────
// BookingDayAccordion
//
// Day-by-day accordion for the booking creation page. Day 1 is pinned to the
// selected departure date, the last day is pinned to the selected return
// date, and every day in between is departureDate + (dayNumber - 1) days.
// Each day's header leads with the itinerary day title/name (falling back to
// "Day N" if the day has no title) as the primary bold line, with the
// resolved calendar date shown underneath as supporting detail — falling
// back to a prompt to pick a departure date until one is set. The badge
// still shows the calendar date once known (falls back to the day number).
// Each day lists exactly the items that were selected for that day on the
// itinerary plan page (hotels, transport, flights, guides, permits,
// activities, activity suppliers, and custom activities).
// ─────────────────────────────────────────────────────────────────────────────

import React, { useState } from "react";
import { addDays, format } from "date-fns";
import { dayDateOffset } from "@/lib/booking-nights";
import type { PackageDayInfo } from "@/lib/package-days";
import {
  ChevronDown, ChevronRight, Hotel, Bus, Plane, User,
  FileText, Activity, MapPin, CalendarDays, Package, Trash2,
} from "lucide-react";

const DAY_COLORS = [
  { bg: "#E8F4FD", accent: "#2196F3" },
  { bg: "#FFF3E0", accent: "#FF9800" },
  { bg: "#F3E5F5", accent: "#9C27B0" },
  { bg: "#E8F5E9", accent: "#4CAF50" },
  { bg: "#FCE4EC", accent: "#E91E63" },
  { bg: "#FFF9C4", accent: "#F9A825" },
  { bg: "#E0F2F1", accent: "#009688" },
];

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

const ITEM_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  hotel: { bg: "#F5F3FF", text: "#7C3AED", border: "#EDE9FE" },
  transport: { bg: "#F0F9FF", text: "#0284C7", border: "#E0F2FE" },
  airline: { bg: "#EFF6FF", text: "#2563EB", border: "#DBEAFE" },
  guide: { bg: "#FFFBEB", text: "#D97706", border: "#FEF3C7" },
  permit: { bg: "#FFF1F2", text: "#E11D48", border: "#FFE4E6" },
  activity: { bg: "#ECFDF5", text: "#059669", border: "#D1FAE5" },
  activitySupplier: { bg: "#F0FDFA", text: "#0D9488", border: "#CCFBF1" },
  custom: { bg: "#F8FAFC", text: "#64748B", border: "#F1F5F9" },
};

export interface DisplayItem {
  type: string;
  name: string;
  detail?: string;
  /**
   * Which source package this item came from — set by
   * combineItinerariesForBooking (`_sourcePackageTitle`) whenever the item's
   * itinerary was combined with others. Undefined for a single-itinerary
   * booking, where there's nothing to distinguish.
   */
  sourcePackageTitle?: string;
}

/** Flatten a day's selections into a display list — mirrors the plan page's item types. */
export function getDayItems(day: any): DisplayItem[] {
  const items: DisplayItem[] = [];

  for (const h of day?.hotelSelections ?? []) {
    const rooms = (h.rooms ?? []).map((r: any) => r.roomTypeName).join(", ");
    items.push({ type: "hotel", name: h.vendorName, detail: rooms || undefined, sourcePackageTitle: h._sourcePackageTitle });
  }
  for (const t of day?.transportSelections ?? []) {
    items.push({ type: "transport", name: t.vendorName, detail: t.vehicleTypeName ?? undefined, sourcePackageTitle: t._sourcePackageTitle });
  }
  for (const a of day?.airlineSelections ?? []) {
    items.push({ type: "airline", name: a.vendorName, detail: a.sectorName ?? undefined, sourcePackageTitle: a._sourcePackageTitle });
  }
  for (const g of day?.guideSelections ?? []) {
    items.push({ type: "guide", name: g.serviceName, detail: g.roleName ?? undefined, sourcePackageTitle: g._sourcePackageTitle });
  }
  for (const p of day?.permitSelections ?? []) {
    items.push({ type: "permit", name: p.serviceName, detail: p.permitName ?? undefined, sourcePackageTitle: p._sourcePackageTitle });
  }
  for (const ac of day?.activitySelections ?? []) {
    items.push({ type: "activity", name: ac.activityName, sourcePackageTitle: ac._sourcePackageTitle });
  }
  for (const s of day?.activitySupplierSelections ?? []) {
    items.push({ type: "activitySupplier", name: s.vendorName, detail: s._isPartnerInbound === true ? "Partner Inbound" : (s.activityName ?? undefined), sourcePackageTitle: s._sourcePackageTitle });
  }
  for (const act of day?.activities ?? []) {
    // Hotel-package day activities (see lib/package-days.ts) are listed in
    // their own "Hotel package" block instead of as loose chips, and don't
    // count as added items.
    if (act.type === "custom" && !act._fromPackage) {
      items.push({ type: "custom", name: act.title, sourcePackageTitle: act._sourcePackageTitle });
    }
  }

  return items;
}

/**
 * "Hotel package · <name> — Day 2 of 3 (2N/3D)" block listing that package
 * day's own title + activities. Rendered inside a day's accordion body here
 * and under the day editor on the booking Edit page. Renders nothing for a
 * day with no package info.
 */
export function PackageDayInfoBlock({ infos }: { infos?: PackageDayInfo[] | null }) {
  if (!infos?.length) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
      {infos.map((p, i) => (
        <div
          key={`${p.packageId}-${p.dayIndex}-${i}`}
          style={{ border: "1px solid #E0E7FF", background: "#F5F7FF", borderRadius: 10, padding: "8px 10px" }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 11, fontWeight: 700, color: "#4338CA" }}>
            <Package size={12} />
            <span>{p.packageName}</span>
            <span style={{ fontWeight: 600, color: "#6366F1" }}>
              · Day {p.dayIndex} of {p.totalDays}
              {p.duration ? ` (${p.duration})` : ""}
            </span>
            {p.vendorName && <span style={{ fontWeight: 500, color: "#818CF8" }}>· {p.vendorName}</span>}
          </div>
          {p.title && <div style={{ fontSize: 12, fontWeight: 700, color: "#1E1B4B", marginTop: 4 }}>{p.title}</div>}
          {p.activities.length > 0 ? (
            <ul style={{ margin: "4px 0 0", paddingLeft: 18, fontSize: 11.5, color: "#334155", lineHeight: 1.55 }}>
              {p.activities.map((a, k) => (
                <li key={k}>{a}</li>
              ))}
            </ul>
          ) : (
            <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 3 }}>No activities listed for this package day.</div>
          )}
        </div>
      ))}
    </div>
  );
}

interface BookingDayAccordionProps {
  days: any[];
  /** yyyy-MM-dd */
  departureDate: string | null;
  /** yyyy-MM-dd */
  returnDate: string | null;
  /**
   * When provided, a delete button is shown on every day and calls this
   * with the day that was clicked (so the caller can key off whatever
   * identity it needs — e.g. the day's pre-renumbering original day number
   * — rather than just the currently-displayed dayNumber). Omit to render
   * this as the plain read-only recap it always was (e.g. the service-only
   * booking path, which already has its own editable day list).
   */
  onDeleteDay?: (day: any) => void;
}

export function BookingDayAccordion({ days, departureDate, returnDate, onDeleteDay }: BookingDayAccordionProps) {
  const sortedDays = [...(days ?? [])].sort((a, b) => a.dayNumber - b.dayNumber);
  const [openDays, setOpenDays] = useState<Record<number, boolean>>({ 1: true });

  const dep = departureDate ? new Date(departureDate + "T00:00:00") : null;
  const lastDayNumber = sortedDays.length > 0 ? sortedDays[sortedDays.length - 1].dayNumber : null;
  const ret = returnDate ? new Date(returnDate + "T00:00:00") : null;

  function dateForDay(dayNumber: number): Date | null {
    // A pre night / post night / airport transfer added with "Additional booking" shows EXACTLY the date that was chosen
    // for it, not the date of its place in the trip.
    const raw = (sortedDays.find((d) => d.dayNumber === dayNumber) as any)?._additionalDate;
    const chosen = typeof raw === "string" ? raw.trim().slice(0, 10) : "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(chosen)) {
      const d = new Date(chosen + "T00:00:00");
      if (!Number.isNaN(d.getTime())) return d;
    }
    if (!dep) return null;
    // Last day is pinned to the explicit return date (if set) rather than a
    // pure offset, since trips can end early/late relative to the itinerary length.
    const day = sortedDays.find((d) => d.dayNumber === dayNumber) as any;
    if (ret && dayNumber === lastDayNumber && day?._nightExtension !== "post") return ret;
    return addDays(dep, dayDateOffset(day, dayNumber));
  }

  const toggle = (n: number) => setOpenDays(prev => ({ ...prev, [n]: !prev[n] }));

  if (sortedDays.length === 0) {
    return (
      <div style={{ padding: 24, textAlign: "center", color: "#94A3B8", fontSize: 12 }}>
        No days found on this itinerary.
      </div>
    );
  }

  // Days from a combined (2+ package) booking are tagged with
  // _packageItineraryId/_packageTitle by combineItinerariesForBooking. When
  // more than one distinct package is present, show a small group header
  // above the first day of each package so the office can see at a glance
  // which days belong to, e.g., "Cooking Course" vs "Annapurna Poonhill Trek".
  const distinctPackageIds = new Set(sortedDays.map(d => d._packageItineraryId).filter(Boolean));
  const showPackageHeaders = distinctPackageIds.size > 1;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {sortedDays.map((day, idx) => {
        const colors = DAY_COLORS[(day.dayNumber - 1) % DAY_COLORS.length];
        const items = getDayItems(day);
        // True once this specific day's items actually come from more than
        // one package — e.g. a handover day where one package's transfer/
        // activity items and another package's hotel/permit items now share
        // a single combined day (see combineItinerariesForBooking).
        const showItemSourceTags = new Set(items.map((it) => it.sourcePackageTitle).filter(Boolean)).size > 1;
        const isOpen = !!openDays[day.dayNumber];
        const date = dateForDay(day.dayNumber);
        const isFirst = day.dayNumber === 1;
        const isLast = day.dayNumber === lastDayNumber;
        const startsNewPackage = showPackageHeaders && day._packageItineraryId !== sortedDays[idx - 1]?._packageItineraryId;

        return (
          <React.Fragment key={day.dayNumber}>
          {startsNewPackage && (
            <div style={{
              display: "flex", alignItems: "center", gap: 6, marginTop: idx === 0 ? 0 : 8,
              padding: "4px 2px", fontSize: 10.5, fontWeight: 800, color: "#64748B",
              textTransform: "uppercase", letterSpacing: "0.05em",
            }}>
              <Package size={12} color="#94A3B8" />
              {day._packageTitle || "Package"}
            </div>
          )}
          <div style={{ position: "relative", border: "1px solid #F1F5F9", borderRadius: 12, overflow: "hidden", background: "#fff" }}>
            <button
              type="button"
              onClick={() => toggle(day.dayNumber)}
              style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", background: "none", border: "none", cursor: "pointer", textAlign: "left" }}
            >
              {/* Badge shows the day's actual calendar date (day-of-month over
                  month abbreviation) once a departure date is set, since
                  that's what the office actually needs at a glance here —
                  falls back to the plain day number until then, when there's
                  no date yet to show. */}
              <div style={{ width: 30, height: 30, borderRadius: 9, background: colors.bg, color: colors.accent, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flexShrink: 0, lineHeight: 1 }}>
                {date ? (
                  <>
                    <span style={{ fontSize: 12, fontWeight: 800 }}>{format(date, "d")}</span>
                    <span style={{ fontSize: 7, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.02em" }}>{format(date, "MMM")}</span>
                  </>
                ) : (
                  <span style={{ fontSize: 12, fontWeight: 800 }}>{day.dayNumber}</span>
                )}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                {/* Day title/name first (the primary bold line), date second
                    (subtitle) — the title is what identifies the day at a
                    glance; the resolved calendar date is supporting detail. */}
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: "#0F172A", display: "flex", alignItems: "center", gap: 5 }}>
                    <MapPin size={11} />
                    {day.title || `Day ${day.dayNumber}`}
                  </span>
                  {isFirst && (
                    <span style={{ fontSize: 9, fontWeight: 700, background: "#DCFCE7", color: "#15803D", padding: "2px 6px", borderRadius: 6, textTransform: "uppercase", letterSpacing: "0.04em" }}>Departure</span>
                  )}
                  {isLast && !isFirst && (
                    <span style={{ fontSize: 9, fontWeight: 700, background: "#FEE2E2", color: "#B91C1C", padding: "2px 6px", borderRadius: 6, textTransform: "uppercase", letterSpacing: "0.04em" }}>Return</span>
                  )}
                  {/* Set by combineItinerariesForBooking when this day is a
                      shared handover day — e.g. the previous package's last
                      day IS the next package's arrival night, so both live
                      on this one combined day instead of two. */}
                  {day._overlapPackageTitle && (
                    <span style={{ fontSize: 9, fontWeight: 700, background: "#EEF2FF", color: "#4338CA", padding: "2px 6px", borderRadius: 6 }}>
                      + {day._overlapPackageTitle} starts tonight
                    </span>
                  )}
                  {/* Set by lib/package-days.ts — this day is (part of) a
                      multi-day hotel package, e.g. "Day 2 of 3". */}
                  {(day._packageDays ?? []).map((p: PackageDayInfo, pi: number) => (
                    <span
                      key={`${p.packageId}-${pi}`}
                      style={{ fontSize: 9, fontWeight: 700, background: "#EEF2FF", color: "#4338CA", padding: "2px 6px", borderRadius: 6 }}
                    >
                      Package day {p.dayIndex}/{p.totalDays}
                    </span>
                  ))}
                </div>
                <div style={{ fontSize: 11, color: "#64748B", marginTop: 2, display: "flex", alignItems: "center", gap: 4 }}>
                  <CalendarDays size={10} />
                  {date ? format(date, "EEEE, dd MMM yyyy") : "Select departure date to see dates"}
                  {items.length > 0 && <span style={{ color: "#CBD5E1" }}>· {items.length} item{items.length !== 1 ? "s" : ""}</span>}
                  {(day?.images ?? []).length > 0 && (
                    <span style={{ color: "#CBD5E1" }}>· {day.images.length} photo{day.images.length !== 1 ? "s" : ""}</span>
                  )}
                </div>
              </div>
              {isOpen ? <ChevronDown size={16} color="#94A3B8" /> : <ChevronRight size={16} color="#94A3B8" />}
            </button>

            {onDeleteDay && sortedDays.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  // Stop this from also toggling the accordion open/closed
                  // via the header button it sits on top of.
                  e.stopPropagation();
                  onDeleteDay(day);
                }}
                title={`Delete Day ${day.dayNumber}`}
                style={{
                  position: "absolute", top: 10, right: 40, zIndex: 5,
                  display: "flex", alignItems: "center", justifyContent: "center",
                  width: 26, height: 26, borderRadius: 8, border: "1px solid #FEE2E2",
                  background: "#FFF1F2", color: "#E11D48", cursor: "pointer",
                }}
              >
                <Trash2 size={12} />
              </button>
            )}

            {isOpen && (
              <div style={{ padding: "0 14px 14px" }}>
                {items.length === 0 && !(day._packageDays ?? []).length ? (
                  <div style={{ fontSize: 11, color: "#CBD5E1", padding: "6px 2px" }}>No items selected for this day.</div>
                ) : items.length === 0 ? null : (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {items.map((item, i) => {
                      const c = ITEM_COLORS[item.type] ?? ITEM_COLORS.custom;
                      // Only worth labelling an item's source package once
                      // this day actually mixes more than one package's
                      // items — a plain single-package day would just be
                      // noise. Most relevant on a handover day (see
                      // day._overlapPackageTitle above), where one package's
                      // travel items and another's accommodation now share
                      // a day but should stay visually distinguishable.
                      return (
                        <div
                          key={i}
                          style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 9px", borderRadius: 8, background: c.bg, color: c.text, border: `1px solid ${c.border}`, fontSize: 11, fontWeight: 600 }}
                        >
                          {ITEM_ICONS[item.type] ?? ITEM_ICONS.custom}
                          <span>{item.name}</span>
                          {item.detail && <span style={{ opacity: 0.65, fontWeight: 500 }}>· {item.detail}</span>}
                          {showItemSourceTags && item.sourcePackageTitle && (
                            <span style={{
                              marginLeft: 2, padding: "1px 5px", borderRadius: 5, fontSize: 9, fontWeight: 700,
                              background: "rgba(255,255,255,0.65)", color: c.text, opacity: 0.85,
                            }}>
                              {item.sourcePackageTitle}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <PackageDayInfoBlock infos={day._packageDays} />

                {(day?.images ?? []).length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                    {(day.images as Array<{ id: string; url: string; caption?: string | null }>).map((img) => (
                      <div
                        key={img.id}
                        style={{ width: 60, height: 60, borderRadius: 8, overflow: "hidden", border: "1px solid #F1F5F9", flexShrink: 0 }}
                      >
                        <img
                          src={img.url}
                          alt={img.caption ?? "Day photo"}
                          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          </React.Fragment>
        );
      })}
    </div>
  );
}