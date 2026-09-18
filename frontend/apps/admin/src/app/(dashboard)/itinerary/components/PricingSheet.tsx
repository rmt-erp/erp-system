"use client";

// ─────────────────────────────────────────────────────────────────────────────
// PricingSheet
//
// The exact per-pax pricing/quote sheet used on the Itinerary Pricing page.
// Extracted into a standalone, reusable component so it can be rendered
// verbatim (same markup, same styling, same math) anywhere pricing needs to
// be shown — the pricing page itself, the "Proceed to Booking" flow, and the
// booking PDF/print view.
// ─────────────────────────────────────────────────────────────────────────────

import React, { useState, useEffect } from "react";
import {
  costPerPax,
  buildHotelPricing,
  buildTransportPricing,
  buildPermitPricing,
  buildGuidePricing,
  computeSingleSupplement,
  computeTourLeaderHotelCosting,
  computeTourLeaderItemsCosting,
  GitFitType,
  SelectionPricing,
  TourLeaderHotelLine,
  TourLeaderItemLine,
  PackageBasisLite,
} from "./ResolvePricing";
import { CommentPopover } from "../components/CommentPopover";
import type { ItineraryCommentItemType } from "@/lib/api/itineraryCommentApi";
import { buildCostBreakdown } from "./PricingBreakdown";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

const LABEL_W_MIN = 280;
const LABEL_W_MAX = 640;
/**
 * Width of the item-name column. The table uses `table-layout: fixed` (see
 * the <colgroup> below), which means every row must agree on one shared
 * column width — it can't be "auto" per row. So instead of a fixed guess,
 * PricingSheet recomputes this once per render from the actual longest
 * label about to be shown (see estimateLabelWidth / computeLabelColumnWidth)
 * and every place that used to reference a fixed LABEL_W constant now reads
 * LAYOUT.labelW, so a long item name (a lengthy airline sector, a merged
 * "× N" row, a Tour Leader line, etc.) is never clipped, and the column
 * doesn't stay artificially wide when every label is short.
 */
const LAYOUT: { labelW: number } = { labelW: LABEL_W_MIN };

const CHAR_WIDTH_PX = 6.5; // rough average glyph width for 11px Calibri/Arial
const LABEL_CELL_PADDING_PX = 70; // left/right padding + indent + comment-icon allowance + safety margin

function estimateLabelWidth(text: string): number {
  return Math.ceil((text?.length ?? 0) * CHAR_WIDTH_PX) + LABEL_CELL_PADDING_PX;
}

/**
 * Widest of `labels` (clamped to [LABEL_W_MIN, LABEL_W_MAX]) — the width the
 * item-name column should be so every one of these labels fits without
 * being cut off.
 */
function computeLabelColumnWidth(labels: string[]): number {
  const widest = labels.reduce((max, l) => Math.max(max, estimateLabelWidth(l)), LABEL_W_MIN);
  return Math.min(Math.max(widest, LABEL_W_MIN), LABEL_W_MAX);
}

const CELL_W = 70;
const ROW_H = 21;

// ── "Looks like a real spreadsheet" padding ─────────────────────────────────
// A 1- or 2-pax booking only produces 1-2 pax columns and a handful of rows,
// which reads as a broken/half-rendered table rather than a costing sheet.
// To keep the sheet visually consistent regardless of pax size, we always
// pad out to a minimum column count and always append a handful of blank
// trailing rows — exactly like the unused cells you'd see scrolling past the
// data in an actual Excel sheet. This is purely cosmetic: padded columns/rows
// carry no data and are never counted in any total.
const MIN_DISPLAY_COLS = 6;
const FILLER_ROW_COUNT = 6;
const FILLER_CELL = { bg: "#FFFFFF", border: "#D9D9D9" };

/** Blank filler <td> cells appended after a row's real pax columns, purely for visual padding. */
function FillerCells({ count, h = ROW_H, w = CELL_W }: { count: number; h?: number; w?: number }) {
  if (count <= 0) return null;
  return (
    <>
      {Array.from({ length: count }).map((_, i) => (
        <td
          key={`filler-cell-${i}`}
          style={{
            width: w, minWidth: w, height: h, minHeight: h,
            border: `1px solid ${FILLER_CELL.border}`,
            background: FILLER_CELL.bg,
            boxSizing: "border-box",
          }}
        />
      ))}
    </>
  );
}

/** A fully blank row spanning every displayed column (label + pax + filler), for padding out short sheets. */
function FillerRow({ totalCols }: { totalCols: number }) {
  return (
    <tr>
      {Array.from({ length: totalCols }).map((_, i) => (
        <td
          key={i}
          style={{
            height: ROW_H, minHeight: ROW_H,
            border: `1px solid ${FILLER_CELL.border}`,
            background: FILLER_CELL.bg,
            boxSizing: "border-box",
          }}
        />
      ))}
    </tr>
  );
}

export interface LineItem {
  label: string;
  costs: number[];
  // Parallel to `costs` — for each pax column, the plain-English lines
  // explaining how that column's number was reached (which price basis —
  // agent vs selling — was pulled, which vehicle/room/rate tier was chosen,
  // and what it was divided by). Shown in a hover tooltip on the cost cell.
  // Optional so line items that don't go through buildPricing() (e.g. any
  // future direct constructions of LineItem) degrade gracefully to "no
  // tooltip" instead of breaking.
  breakdowns?: string[][];
  // tracks which guide selection in which day this item came from
  _dayIndex?: number;
  _selIndex?: number;
  // for merged guide rows: all contributing day/sel pairs
  _sources?: Array<{ _dayIndex: number; _selIndex: number }>;
  // Optional identity key used by consolidateItems() to decide what counts as
  // "the same item" for merging/×N purposes. When omitted, the display label
  // itself is used (existing behavior for hotels/transport/permits/etc).
  // Airlines set this to a group-aware key (partner group + vendor/service id
  // + sector) so that two DIFFERENT airline services that merely happen to
  // share a display name — e.g. "Group A → Item 1" and "Group B → Item 1" —
  // are never collapsed into one row, while the SAME service added twice
  // still merges correctly.
  _mergeKey?: string;
}

export interface PricingData {
  transport: LineItem[];
  hotels: LineItem[];
  guides: LineItem[];
  permits: LineItem[];
  airlines: LineItem[];
  /**
   * International-airline-type selections only. Kept out of `airlines` (and
   * therefore out of Sub Total / QUOTE / grandTotals) entirely — these are
   * shown in their own "Additional Costing" block just above Single
   * Supplement instead of the normal Flights section, same treatment as the
   * "Additional Cost" block on the PDF (see itinerary-pdf.service.ts).
   */
  internationalAirlines: LineItem[];
  activities: LineItem[];
  activitySuppliers: LineItem[];
  paxList: number[];
}

// Stable identity for a costing row's comment thread — must exactly match
// costingItemCommentKey()'s expectations on the frontend comment API side.
// Uses the same _mergeKey (falling back to label) that consolidateItems()
// below already uses to decide what counts as "the same row", so a row's
// comment thread survives re-renders/re-merges as long as the underlying
// selection doesn't change.
function buildCommentItemKey(item: LineItem): string {
  return item._mergeKey ?? item.label;
}

// Merges items considered "the same" (by item._mergeKey when present, else
// by the display label — unchanged default behavior for every section that
// doesn't set _mergeKey) into a single row with summed costs and a "× N"
// suffix. Keeping the map keyed by _mergeKey (rather than label) lets a
// section distinguish two items that share a display name but are not
// actually the same underlying selection — see airlines below.
function consolidateItems(items: LineItem[]): LineItem[] {
  const map = new Map<
    string,
    { label: string; costs: number[]; blocksPerPax: string[][][]; count: number; _dayIndex?: number; _selIndex?: number }
  >();
  for (const item of items) {
    const key = item._mergeKey ?? item.label;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
      existing.costs = existing.costs.map((c, i) => c + (item.costs[i] ?? 0));
      existing.blocksPerPax = existing.blocksPerPax.map((blocks, i) => [...blocks, item.breakdowns?.[i] ?? []]);
    } else {
      map.set(key, {
        label: item.label,
        costs: [...item.costs],
        blocksPerPax: item.costs.map((_, i) => [item.breakdowns?.[i] ?? []]),
        count: 1,
        _dayIndex: item._dayIndex,
        _selIndex: item._selIndex,
      });
    }
  }
  return Array.from(map.values()).map(({ label, costs, blocksPerPax, count, _dayIndex, _selIndex }) => ({
    label: count > 1 ? `${label} × ${count}` : label,
    costs,
    // When multiple identical selections were merged into one "× N" row,
    // number each contributing instance's lines so the tooltip still shows
    // exactly how each one was priced rather than one instance silently
    // standing in for the sum.
    breakdowns: blocksPerPax.map((blocks) =>
      count > 1
        ? blocks.flatMap((lines, bi) => (lines.length ? [`Instance ${bi + 1} of ${count}:`, ...lines.map((l) => `  ${l}`)] : []))
        : (blocks[0] ?? []),
    ),
    _dayIndex,
    _selIndex,
  }));
}

// Consolidates guide rows by name: same guide across multiple days is merged
// into a single row with summed costs and a "× N (N Days)" suffix.
// All source day/sel pairs are preserved in _sources so zero-overrides
// can be applied to each underlying day entry individually.
function consolidateGuides(items: LineItem[]): LineItem[] {
  const map = new Map<
    string,
    { costs: number[]; blocksPerPax: string[][][]; sources: Array<{ _dayIndex: number; _selIndex: number }> }
  >();

  for (const item of items) {
    const existing = map.get(item.label);
    if (existing) {
      existing.costs = existing.costs.map((c, i) => c + (item.costs[i] ?? 0));
      existing.blocksPerPax = existing.blocksPerPax.map((blocks, i) => [...blocks, item.breakdowns?.[i] ?? []]);
      if (item._dayIndex !== undefined && item._selIndex !== undefined) {
        existing.sources.push({ _dayIndex: item._dayIndex, _selIndex: item._selIndex });
      }
    } else {
      map.set(item.label, {
        costs: [...item.costs],
        blocksPerPax: item.costs.map((_, i) => [item.breakdowns?.[i] ?? []]),
        sources:
          item._dayIndex !== undefined && item._selIndex !== undefined
            ? [{ _dayIndex: item._dayIndex, _selIndex: item._selIndex }]
            : [],
      });
    }
  }

  return Array.from(map.entries()).map(([label, { costs, blocksPerPax, sources }]) => {
    const count = sources.length;
    const mergedLabel = count > 1 ? `${label} × ${count} (${count} Days)` : label;
    return {
      label: mergedLabel,
      costs,
      // Same-name guide merged across multiple days — number each day's
      // contribution so the tooltip explains every day's charge instead of
      // only showing one day's math for a summed total.
      breakdowns: blocksPerPax.map((blocks) =>
        count > 1
          ? blocks.flatMap((lines, bi) => (lines.length ? [`Day ${bi + 1} of ${count}:`, ...lines.map((l) => `  ${l}`)] : []))
          : (blocks[0] ?? []),
      ),
      // keep first source for single-day backward compat
      _dayIndex: sources[0]?._dayIndex,
      _selIndex: sources[0]?._selIndex,
      // only set _sources when there are multiple entries to merge
      _sources: count > 1 ? sources : undefined,
    };
  });
}

// ── Hotel label: which room type + agent vs selling price ──────────────────
// The Cost Breakdown previously showed only the vendor (accommodation) name,
// which left the office guessing which room type was actually charged and
// whether the agent markup or the plain FIT/GIT/nett selling price applied.
// Both are derived here using the exact same inputs hotelCostPerPax() uses,
// so the label always matches what the row's numbers actually reflect.

/** Which room type(s) are actually being charged for this hotel selection. */
function hotelRoomTypeLabel(h: any, pricing: Extract<SelectionPricing, { type: "hotel" }>): string | null {
  // _assignedRoomTypes / _assignedRooms is the authoritative "what did the
  // office pick" list — same field hotelCostPerPax() reads from. An empty
  // array means rooms were deliberately deselected (meals/extras-only), as
  // opposed to undefined/null which means no assignment was ever made.
  const explicit: Array<{ roomTypeName: string }> | null | undefined = h._assignedRoomTypes ?? h._assignedRooms;
  if (Array.isArray(explicit)) {
    if (explicit.length === 0) return null;
    const names = Array.from(new Set(explicit.map((r) => r?.roomTypeName).filter(Boolean)));
    return names.length ? names.join(", ") : null;
  }
  // Never explicitly assigned — hotelCostPerPax() still falls back to a
  // default room line, so show that same default here rather than leaving
  // the room type blank.
  const fallbackNames = Object.keys(pricing.roomPrices ?? {});
  return fallbackNames.length ? fallbackNames[0] : null;
}

/** Agent markup price vs plain FIT/GIT/nett selling price — same check as hotelCostPerPax(). */
function hotelUsesAgentPrice(h: any, selectedAgentNames?: string[] | null): boolean {
  if (!selectedAgentNames?.length) return false;
  const agentPricingArr = h.agentPricing as Array<{ agent: string; markup: number }> | null | undefined;
  return !!agentPricingArr?.some((ap) => selectedAgentNames.includes(ap.agent));
}

export function buildPricing(
  itinerary: any,
  nprPerUsd: number,
  agentNames: string[],
  packageBases: PackageBasisLite[] = [],
  /** Guide/staff only — current VAT % from Settings → Financial Policy. */
  vatPercentage: number = 0,
  /**
   * When set, builds the sheet for pax 1 through this number — the full
   * column range matches the booking's actual Pax Size (e.g. paxSize=10
   * shows 10 columns, 1..10) instead of the itinerary's original design
   * capacity. Used by the booking pages so the Cost Breakdown always spans
   * exactly the booking's own headcount.
   */
  forcePax?: number,
): PricingData {
  const groupSize = forcePax ?? (itinerary.groupSize ?? 1);
  const gitFitType = (groupSize > 6 ? "git" : "fit") as GitFitType;
  const selectedAgentIds: string[] = itinerary.selectedAgentIds ?? [];
  const resolvedAgentNames: string[] = agentNames.length > 0 ? agentNames : selectedAgentIds;
  // Tour leader(s) always travel with the group — bump the pax considered when
  // auto-selecting which vehicle fits everyone (does NOT change per-pax division
  // or add extra columns to the sheet — see transportCostPerPax for details).
  const tourLeaderCount: number = itinerary.hasTourLeader ? (itinerary.tourLeaderCount ?? 0) : 0;

  const days: any[] = itinerary.days ?? [];
  const paxList = Array.from({ length: groupSize }, (_, i) => i + 1);

  const transport: LineItem[] = [];
  const hotels: LineItem[] = [];
  const guides: LineItem[] = [];
  const permits: LineItem[] = [];
  const airlines: LineItem[] = [];
  const internationalAirlines: LineItem[] = [];
  const activities: LineItem[] = [];
  const activitySuppliers: LineItem[] = [];

  days.forEach((day, dayIndex) => {
    for (const t of day.transportSelections ?? []) {
      if (!t.vendorId) continue;
      // Rebuild fresh with the live nprPerUsd (same pattern as hotels below) instead
      // of trusting the stale t._pricing snapshot captured at add/edit time — the
      // agent nett calculation depends on the current exchange rate, and reusing an
      // old snapshot is how this page and the Service Detail → Agent tab could drift.
      const pricing = buildTransportPricing({ ...t, _nprPerUsd: nprPerUsd }, t, nprPerUsd);
      transport.push({
        label: t.vendorName,
        costs: paxList.map(pax => costPerPax(pricing, t, pax, gitFitType, resolvedAgentNames, tourLeaderCount)),
        breakdowns: paxList.map(pax => buildCostBreakdown(pricing, t, pax, gitFitType, resolvedAgentNames, tourLeaderCount)),
      });
    }

    for (const a of day.airlineSelections ?? []) {
      if (!a.vendorId || !a._pricing) continue;
      const pricing = a._pricing as SelectionPricing;
      const line: LineItem = {
        label: `${a.vendorName}${a.sectorName ? ` – ${a.sectorName}` : ""}`,
        costs: paxList.map(pax => costPerPax(pricing, a, pax, gitFitType, resolvedAgentNames)),
        breakdowns: paxList.map(pax => buildCostBreakdown(pricing, a, pax, gitFitType, resolvedAgentNames)),
        // Identity for merging: same partner group + same service (vendorId
        // is the Service's own id) + same sector. Two airline services from
        // DIFFERENT partner groups that happen to share a display name will
        // therefore get different keys and stay as separate rows, while
        // re-adding the exact same service still merges into one "× N" row.
        _mergeKey: `${a.partnerGroupId ?? "no-group"}::${a.vendorId}::${a.sectorId ?? "no-sector"}`,
      };
      // International-type selections are priced/shown completely apart
      // from every other airline (see PricingData.internationalAirlines) —
      // they never land in the normal Flights rows or its Sub Total.
      if ((pricing as Extract<SelectionPricing, { type: "airline" }>).airlineType === "international") {
        internationalAirlines.push(line);
      } else {
        airlines.push(line);
      }
    }

    for (const h of day.hotelSelections ?? []) {
      if (!h.vendorId) continue;
      const pricing: SelectionPricing = buildHotelPricing(
        { ...h, _nprPerUsd: nprPerUsd },
        nprPerUsd,
      );
      let label = h.vendorName;
      if (h._usePackagePricing && Array.isArray(h._assignedPackages) && h._assignedPackages.length > 0) {
        const pkgNames = (h._assignedPackages as Array<{ packageName: string }>)
          .map(p => p.packageName)
          .join(", ");
        label = `${h.vendorName} – ${pkgNames}`;
      } else {
        const roomTypeLabel = hotelRoomTypeLabel(h, pricing as Extract<SelectionPricing, { type: "hotel" }>);
        if (roomTypeLabel) label = `${h.vendorName} – ${roomTypeLabel}`;
      }
      // Surface which price basis this row is actually charged at — agent
      // markup, or the plain FIT/GIT/nett selling price — right next to the
      // accommodation name, so it's visible on the sheet itself rather than
      // only inferable from which agent is selected elsewhere on the page.
      label = `${label} · ${hotelUsesAgentPrice(h, resolvedAgentNames) ? "Agent Price" : "Selling Price"}`;
      hotels.push({
        label,
        costs: paxList.map(pax => costPerPax(pricing, h, pax, gitFitType, resolvedAgentNames, undefined, packageBases)),
        breakdowns: paxList.map(pax => buildCostBreakdown(pricing, h, pax, gitFitType, resolvedAgentNames)),
      });
    }

    // Collect raw per-day guide entries; consolidateGuides() below will merge
    // same-name guides across days into a single row with summed costs.
    (day.guideSelections ?? []).forEach((g: any, selIndex: number) => {
      if (!g.serviceId) return;
      const pricing: SelectionPricing | undefined = g.guideStaffRates
        ? buildGuidePricing(g, nprPerUsd, vatPercentage)
        : (g._pricing as SelectionPricing | undefined);
      if (!pricing) return;
      const overrides: (number | null)[] = g._pricingOverrides ?? [];
      guides.push({
        label: `${g.serviceName}${g.roleName ? ` – ${g.roleName}` : ""}`,
        costs: paxList.map((pax, paxIdx) =>
          overrides[paxIdx] !== undefined && overrides[paxIdx] !== null
            ? (overrides[paxIdx] as number)
            : costPerPax(pricing, g, pax, gitFitType, resolvedAgentNames)
        ),
        breakdowns: paxList.map((pax, paxIdx) =>
          overrides[paxIdx] !== undefined && overrides[paxIdx] !== null
            ? [`Manually overridden to ${fmtUSD(overrides[paxIdx] as number)} — replaces the calculated rate for this column`]
            : buildCostBreakdown(pricing, g, pax, gitFitType, resolvedAgentNames)
        ),
        _dayIndex: dayIndex,
        _selIndex: selIndex,
      });
    });

    for (const p of day.permitSelections ?? []) {
      if (!p.serviceId) continue;
      // Rebuild fresh with the live nprPerUsd (same reasoning as transport above):
      // the agent price depends on the current exchange rate and must match the
      // Service Detail → Agent tab's formula exactly — see resolvePermitAgentNettUsd.
      const pricing = p.permitRates
        ? buildPermitPricing(p, nprPerUsd)
        : (p._pricing as SelectionPricing | undefined);
      if (!pricing) continue;
      permits.push({
        label: p.permitName ? `${p.serviceName} – ${p.permitName}` : p.serviceName,
        costs: paxList.map(pax => costPerPax(pricing, p, pax, gitFitType, resolvedAgentNames)),
        breakdowns: paxList.map(pax => buildCostBreakdown(pricing, p, pax, gitFitType, resolvedAgentNames)),
      });
    }

    for (const ac of day.activitySelections ?? []) {
      if (!ac.activityId || !ac._pricing) continue;
      const pricing = ac._pricing as SelectionPricing;
      activities.push({
        label: ac.activityName,
        costs: paxList.map(pax => costPerPax(pricing, ac, pax, gitFitType, resolvedAgentNames)),
        breakdowns: paxList.map(pax => buildCostBreakdown(pricing, ac, pax, gitFitType, resolvedAgentNames)),
      });
    }

    for (const sup of day.activitySupplierSelections ?? []) {
      if (!sup.vendorId || !sup._pricing) continue;
      const pricing = sup._pricing as SelectionPricing;
      activitySuppliers.push({
        label: sup.activityName ? `${sup.vendorName} – ${sup.activityName}` : sup.vendorName,
        costs: paxList.map(pax => costPerPax(pricing, sup, pax, gitFitType, resolvedAgentNames)),
        breakdowns: paxList.map(pax => buildCostBreakdown(pricing, sup, pax, gitFitType, resolvedAgentNames)),
      });
    }
  });

  return {
    transport: consolidateItems(transport),
    hotels: consolidateItems(hotels),
    guides: consolidateGuides(guides),
    permits: consolidateItems(permits),
    airlines: consolidateItems(airlines),
    internationalAirlines: consolidateItems(internationalAirlines),
    activities: consolidateItems(activities),
    activitySuppliers: consolidateItems(activitySuppliers),
    paxList,
  };
}

export function sectionTotal(items: LineItem[], paxIdx: number): number {
  return items.reduce((s, item) => s + (item.costs[paxIdx] ?? 0), 0);
}

const STYLE = {
  white: { bg: "#FFFFFF", text: "#000000", border: "#D0D0D0" },
  alt: { bg: "#F5F5F5", text: "#000000", border: "#D0D0D0" },
  cyan: { bg: "#B8E8E8", text: "#003333", border: "#5FB0B0" },
  green: { bg: "#92D050", text: "#1A3300", border: "#5BA03A" },
  section: { bg: "#D6E4F0", text: "#1F4E79", border: "#9DC3E6" },
  header: { bg: "#1F4E79", text: "#FFFFFF", border: "#17375E" },
  paxRow: { bg: "#4472C4", text: "#FFFFFF", border: "#2F5496" },
  gold: { bg: "#FFE699", text: "#7F6000", border: "#E8C468" },
};

export function fmtUSD(val: number): string {
  if (!val || isNaN(val)) return "$0.00";
  return `$${val.toFixed(2)}`;
}

function XCell({
  children, w = CELL_W, h = ROW_H, bg, color, border = "#D0D0D0",
  align = "right", bold = false, fontSize = 11, indent = 0, colSpan,
}: {
  children?: React.ReactNode;
  w?: number; h?: number;
  bg: string; color: string; border?: string;
  align?: "left" | "right" | "center";
  bold?: boolean; fontSize?: number; indent?: number;
  colSpan?: number;
}) {
  return (
    <td
      colSpan={colSpan}
      style={{
        width: colSpan ? undefined : w,
        minWidth: colSpan ? undefined : w,
        height: h, minHeight: h,
        padding: `0 5px 0 ${5 + indent}px`,
        border: `1px solid ${border}`,
        background: bg, color,
        fontSize, fontFamily: "Calibri, Arial, sans-serif",
        fontWeight: bold ? 700 : 400,
        textAlign: align,
        whiteSpace: "nowrap", overflow: "hidden",
        verticalAlign: "middle", boxSizing: "border-box",
      }}
    >
      {children}
    </td>
  );
}

function DataRow({
  label, costs, paxList, alt, indent,
  onDeleteCell, hoveredCellIdx, onHoverCell,
  onRemoveRow, rowHovered, onRowHover,
  comment, extraCols = 0, breakdowns,
}: {
  label: string;
  costs: number[];
  paxList: number[];
  alt?: boolean;
  indent?: boolean;
  onDeleteCell?: (paxIdx: number) => void;
  hoveredCellIdx?: number | null;
  onHoverCell?: (paxIdx: number | null) => void;
  /** Optional: shows a trash button on the label cell that removes the whole row (affects every column). */
  onRemoveRow?: () => void;
  rowHovered?: boolean;
  onRowHover?: (v: boolean) => void;
  /** Number of blank cosmetic columns to pad out after the real pax columns (see MIN_DISPLAY_COLS). */
  extraCols?: number;
  /**
   * Optional: parallel to `costs` — one array of plain-English lines per pax
   * column explaining how that column's number was reached (price basis
   * pulled, what it was divided by, etc). When present, hovering the cell
   * shows these lines in a tooltip. Cells with no breakdown for their index
   * (or when this prop is omitted entirely) render with no tooltip at all.
   */
  breakdowns?: string[][];
  /**
   * Optional: shows the comment icon (red = unresolved issue, green = resolved) on this row's label cell.
   * Note: whether the composer/resolve actions are actually usable is decided entirely by
   * CommentPopover's own itinerary.edit permission check — NOT by this row's pricing `readOnly`
   * state. Locking the *numbers* (booking pages always pass readOnly so costing can't be edited
   * from a booking) must never lock out the *conversation* about those numbers, so this field is
   * intentionally left unset by every call site below. `readOnly` here only exists as an explicit
   * escape hatch for a future caller that really does want to hide the composer outright.
   */
  comment?: { itineraryId: string; itemType: ItineraryCommentItemType; itemKey: string; itemLabel: string; readOnly?: boolean };
}) {
  const s = alt ? STYLE.alt : STYLE.white;

  return (
    <tr>
      <td
        onMouseEnter={() => onRemoveRow && onRowHover?.(true)}
        onMouseLeave={() => onRemoveRow && onRowHover?.(false)}
        style={{
          width: LAYOUT.labelW, minWidth: LAYOUT.labelW, height: ROW_H, minHeight: ROW_H,
          padding: `0 5px 0 ${5 + (indent ? 16 : 4)}px`,
          border: `1px solid ${s.border}`,
          background: s.bg, color: s.text,
          fontSize: 11, fontFamily: "Calibri, Arial, sans-serif",
          textAlign: "left", whiteSpace: "nowrap", overflow: "hidden",
          verticalAlign: "middle", boxSizing: "border-box",
          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6,
        }}
      >
        <span title={label} style={{ flex: "1 1 auto", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
        <div style={{ display: "flex", alignItems: "center", gap: 2, flexShrink: 0 }}>
          {comment && (
            <CommentPopover
              itineraryId={comment.itineraryId}
              disabled={comment.readOnly}
              target={{
                targetType: "costing_item",
                itemType: comment.itemType,
                itemKey: comment.itemKey,
                itemLabel: comment.itemLabel,
              }}
            />
          )}
          {rowHovered && onRemoveRow && (
            <button
              onClick={() => { onRemoveRow(); onRowHover?.(false); }}
              title="Remove this row (affects every column)"
              style={{
                background: "#EF4444", border: "none", borderRadius: 4, color: "#fff",
                cursor: "pointer", display: "flex", alignItems: "center", gap: 4,
                padding: "2px 6px", fontSize: 9, fontWeight: 700, fontFamily: "Calibri, Arial, sans-serif",
                flexShrink: 0,
              }}
            >
              <svg width="8" height="8" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
              </svg>
              Remove row
            </button>
          )}
        </div>
      </td>
      {paxList.map((_, i) => (
        <td
          key={i}
          onMouseEnter={() => onHoverCell?.(i)}
          onMouseLeave={() => onHoverCell?.(null)}
          style={{
            width: CELL_W,
            minWidth: CELL_W,
            height: ROW_H,
            minHeight: ROW_H,
            padding: "0 5px",
            border: `1px solid ${s.border}`,
            background: hoveredCellIdx === i && onDeleteCell ? "#FFF0F0" : s.bg,
            color: s.text,
            fontSize: 11,
            fontFamily: "Calibri, Arial, sans-serif",
            textAlign: "right" as const,
            whiteSpace: "nowrap" as const,
            verticalAlign: "middle" as const,
            boxSizing: "border-box" as const,
            position: "relative" as const,
            cursor: onDeleteCell ? "pointer" : "default",
            transition: "background 0.1s",
          }}
        >
          {hoveredCellIdx === i && onDeleteCell ? (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 4 }}>
              <span style={{ fontSize: 11, color: "#999" }}>{fmtUSD(costs[i] ?? 0)}</span>
              <button
                onClick={() => {
                  onDeleteCell(i);
                  onHoverCell?.(null);
                }}
                title="Set to $0"
                style={{
                  background: "#EF4444",
                  border: "none",
                  borderRadius: 3,
                  color: "#fff",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 16,
                  height: 16,
                  padding: 0,
                  flexShrink: 0,
                }}
              >
                <svg width="8" height="8" viewBox="0 0 8 8" fill="none">
                  <path d="M1 1l6 6M7 1L1 7" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          ) : breakdowns?.[i]?.length ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span style={{ display: "inline-block", width: "100%", cursor: "help" }}>{fmtUSD(costs[i] ?? 0)}</span>
              </TooltipTrigger>
              <TooltipContent side="top" className="max-w-sm whitespace-normal text-left">
                <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  {breakdowns[i].map((line, li) => (
                    <div key={li}>{line}</div>
                  ))}
                </div>
              </TooltipContent>
            </Tooltip>
          ) : (
            fmtUSD(costs[i] ?? 0)
          )}
        </td>
      ))}
      <FillerCells count={extraCols} />
    </tr>
  );
}

function TotalRow({ label, items, paxList, extraCols = 0 }: { label: string; items: LineItem[]; paxList: number[]; extraCols?: number }) {
  const s = STYLE.cyan;
  return (
    <tr>
      <XCell w={LAYOUT.labelW} bg={s.bg} color={s.text} border={s.border} align="left" bold indent={4}>
        {label}
      </XCell>
      {paxList.map((_, i) => (
        <XCell key={i} bg={s.bg} color={s.text} border={s.border} bold>
          {fmtUSD(sectionTotal(items, i))}
        </XCell>
      ))}
      {/* Filler columns stay plain/blank rather than cyan — they're unused space, not part of the total. */}
      <FillerCells count={extraCols} />
    </tr>
  );
}

// Reserved itemKey for a section-level comment thread — distinct from any
// real row's key (buildCommentItemKey() always resolves to a _mergeKey or a
// vendor/service display label, neither of which can equal this sentinel),
// so "comment on the whole Accommodation section" and "comment on this one
// hotel row" never collide into the same thread.
const SECTION_COMMENT_KEY = "__section_total__";

function SectionHeader({
  label, colCount, extraCols = 0, comment,
}: {
  label: string;
  colCount: number;
  extraCols?: number;
  /**
   * Optional: shows the comment icon on the section head row itself (e.g.
   * "Accommodation", "Transportation"), same red/green-dot CommentPopover
   * used on every data row below it — so a reviewer can raise/discuss an
   * issue with the section as a whole, not just one line item in it.
   */
  comment?: { itineraryId: string; itemType: ItineraryCommentItemType; itemLabel: string; readOnly?: boolean };
}) {
  return (
    <tr>
      <td
        colSpan={colCount + 1 + extraCols}
        style={{
          height: ROW_H + 2, padding: "0 8px",
          background: STYLE.section.bg, color: STYLE.section.text,
          fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700,
          border: `1px solid ${STYLE.section.border}`,
          verticalAlign: "middle", textTransform: "uppercase", letterSpacing: "0.04em",
          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6,
        }}
      >
        <span>{label}</span>
        {comment && (
          <span style={{ textTransform: "none", letterSpacing: "normal" }}>
            <CommentPopover
              itineraryId={comment.itineraryId}
              disabled={comment.readOnly}
              target={{
                targetType: "costing_item",
                itemType: comment.itemType,
                itemKey: SECTION_COMMENT_KEY,
                itemLabel: comment.itemLabel,
              }}
            />
          </span>
        )}
      </td>
    </tr>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// PricingSheet — the exact quote sheet
// ─────────────────────────────────────────────────────────────────────────────

export interface PricingSheetProps {
  itinerary: any;
  nprPerUsd: number;
  agentNames: string[];
  /** When false (default), guide cells can be hovered + zeroed out via onDeleteGuideCell. */
  readOnly?: boolean;
  /**
   * When set, renders columns for pax 1 through this number — tiered
   * (GIT/FIT) exactly as if that many people booked — instead of the full
   * 1..groupSize quote-sheet grid. Pass the booking's pax size on booking
   * pages so the Cost Breakdown always spans exactly this booking's own
   * headcount, not the itinerary's original design capacity.
   */
  forcePax?: number;
  onDeleteGuideCell?: (item: LineItem, paxIdx: number) => void;
  /**
   * Tour Leader rows (hotel + permit/airline/activity-supplier) are now
   * shown per-pax-column, same as every other cost row. `mode: "remove"`
   * removes the whole row from the Tour Leader costing breakdown, which
   * affects every column's total. (`mode: "zero"` is kept for backward
   * compatibility but is no longer triggered from this component — use
   * `onDeleteTourLeaderCell` for single-column zeroing instead.)
   */
  onDeleteTourLeaderLine?: (
    kind: "hotel" | "item",
    line: TourLeaderHotelLine | TourLeaderItemLine,
    mode: "zero" | "remove",
  ) => void;
  /**
   * Zeroes a single column's value for one Tour Leader line — affects only
   * that column's total, leaving every other column (and the row's other
   * columns) unchanged.
   */
  onDeleteTourLeaderCell?: (
    kind: "hotel" | "item",
    line: TourLeaderHotelLine | TourLeaderItemLine,
    paxIdx: number,
  ) => void;
}

export function PricingSheet({ itinerary, nprPerUsd, agentNames, readOnly = false, forcePax, onDeleteGuideCell, onDeleteTourLeaderLine, onDeleteTourLeaderCell }: PricingSheetProps) {
  const [hoveredGuideCell, setHoveredGuideCell] = useState<[number, number] | null>(null);
  // Tour Leader rows now behave like every other cost row: hovering a single
  // column shows a "0" button that only zeroes that column (hoveredTourLeaderCell),
  // while hovering the row label shows a "Remove row" trash button that drops
  // the line from every column at once (hoveredTourLeaderRowRemove).
  const [hoveredTourLeaderCell, setHoveredTourLeaderCell] = useState<[string, number] | null>(null);
  const [hoveredTourLeaderRowRemove, setHoveredTourLeaderRowRemove] = useState<string | null>(null);

  // Self-fetched (not a prop) so all three PricingSheet call sites — the
  // Itinerary Pricing page, the Proceed-to-Booking flow, and the Booking
  // detail Cost Breakdown tab — pick up the current VAT rate without
  // needing any changes on their end. Only used for the Guide/Staff rows.
  const [vatRate, setVatRate] = useState<number | null>(null);
  useEffect(() => {
    fetch('/api/settings/financial-policy')
      .then(r => r.json())
      .then(fp => { if (fp?.vatRate) setVatRate(Number(fp.vatRate)); })
      .catch(() => {});
  }, []);

  const pricing = buildPricing(itinerary, nprPerUsd, agentNames, undefined, vatRate ?? 13, forcePax);
  const groupSize = forcePax ?? (itinerary.groupSize ?? 1);
  const { paxList } = pricing;
  const colCount = paxList.length;
  // Cosmetic-only padding so a 1- or 2-pax booking still renders a full-looking
  // spreadsheet grid — see MIN_DISPLAY_COLS/FILLER_ROW_COUNT above.
  const extraCols = Math.max(0, MIN_DISPLAY_COLS - colCount);
  const totalDisplayCols = 1 + colCount + extraCols; // label column + real pax columns + blank filler columns
  const year = new Date().getFullYear();

  const grandTotals = paxList.map((_, i) =>
    sectionTotal(pricing.transport, i) +
    sectionTotal(pricing.airlines, i) +
    sectionTotal(pricing.hotels, i) +
    sectionTotal(pricing.guides, i) +
    sectionTotal(pricing.permits, i) +
    sectionTotal(pricing.activities, i) +
    sectionTotal(pricing.activitySuppliers, i)
  );

  const storedGitFit = (itinerary as any).gitFitType?.toLowerCase();
  const gitFitType: GitFitType =
    storedGitFit === "git" || storedGitFit === "fit" || storedGitFit === "nett"
      ? (storedGitFit as GitFitType)
      : (groupSize > 6 ? "git" : "fit");
  const singleSup = computeSingleSupplement(itinerary.days ?? [], nprPerUsd, gitFitType, agentNames);

  // ── Markup → Selling Price ──────────────────────────────────────────────────
  // When enabled, the markup % is applied on top of each column's Quote
  // (Sub Total + Tour Leader Cost) to derive that column's Selling Price.
  // e.g. markup 10%, quote col 1 = 100 → selling price = 110; quote col 2 = 200 → selling price = 220.
  const hasMarkup: boolean = !!itinerary.hasMarkup && Number(itinerary.markupPercent) > 0;
  const markupPercent: number = hasMarkup ? Number(itinerary.markupPercent) : 0;

  // ── Tour Leader hotel costing ───────────────────────────────────────────────
  const hasTourLeader: boolean = !!itinerary.hasTourLeader && (itinerary.tourLeaderRooms?.length ?? 0) > 0;
  const tourLeaderHotelLines: TourLeaderHotelLine[] = hasTourLeader
    ? computeTourLeaderHotelCosting(itinerary.days ?? [], itinerary.tourLeaderRooms ?? [], nprPerUsd, gitFitType, agentNames, paxList)
    : [];
  const tourLeaderHotelTotal = tourLeaderHotelLines.reduce((sum, l) => sum + l.totalUsd, 0);

  const hasTourLeaderCount: boolean = !!itinerary.hasTourLeader && (itinerary.tourLeaderCount ?? 0) > 0;
  const tourLeaderItemLines: TourLeaderItemLine[] = hasTourLeaderCount
    ? computeTourLeaderItemsCosting(itinerary.days ?? [], itinerary.tourLeaderCount ?? 0, agentNames, paxList)
    : [];
  const tourLeaderItemsTotal = tourLeaderItemLines.reduce((sum, l) => sum + l.totalUsd, 0);
  const tourLeaderTotalCost = tourLeaderHotelTotal + tourLeaderItemsTotal;
  // "Total Tour Leader Cost" is shown split across the group, per pax.
  // Each column represents a different pax-size scenario (1, 2, 3, ... up to
  // groupSize). Rather than re-dividing the flat total, this sums each
  // line's own per-column value (line.costs[i]) — so a single-column zero
  // on one line only pulls that line out of that column's total, while a
  // whole-row removal (line dropped from the array entirely) pulls it out
  // of every column's total. This has no bearing on Single Supplement,
  // which is computed independently.
  const tourLeaderTotalPerPaxByCol = paxList.map((_, i) =>
    tourLeaderHotelLines.reduce((sum, l) => sum + (l.costs[i] ?? 0), 0) +
    tourLeaderItemLines.reduce((sum, l) => sum + (l.costs[i] ?? 0), 0)
  );
  // Kept for the info panel below, which reflects the actual group-size scenario
  // (the last column represents the full groupSize pax count).
  const tourLeaderTotalPerPax = tourLeaderTotalPerPaxByCol[tourLeaderTotalPerPaxByCol.length - 1] ?? 0;

  const hasTransport = pricing.transport.length > 0;
  const hasAirlines = pricing.airlines.length > 0;
  const hasInternationalAirlines = pricing.internationalAirlines.length > 0;
  const hasHotels = pricing.hotels.length > 0;
  const hasGuides = pricing.guides.length > 0;
  const hasPermits = pricing.permits.length > 0;
  const hasActivities = pricing.activities.length > 0;
  const hasActivitySuppliers = pricing.activitySuppliers.length > 0;
  const hasAny = hasTransport || hasAirlines || hasInternationalAirlines || hasHotels || hasGuides || hasPermits || hasActivities || hasActivitySuppliers;

  // Recompute the item-name column's width from every label this render is
  // about to show (see LAYOUT/computeLabelColumnWidth above) — must happen
  // before the JSX below, which reads LAYOUT.labelW for the <colgroup>/<th>
  // and (via DataRow/TotalRow) every row's label cell.
  LAYOUT.labelW = computeLabelColumnWidth([
    ...pricing.transport.map(i => i.label),
    ...pricing.airlines.map(i => i.label),
    ...pricing.internationalAirlines.map(i => i.label),
    ...pricing.hotels.map(i => i.label),
    ...pricing.guides.map(i => i.label),
    ...pricing.permits.map(i => i.label),
    ...pricing.activities.map(i => i.label),
    ...pricing.activitySuppliers.map(i => i.label),
    ...tourLeaderHotelLines.map(l => `Day ${l.dayNumber} — ${l.vendorName}`),
    ...tourLeaderItemLines.map(l => `Day ${l.dayNumber} — [${l.category}] ${l.label} (${fmtUSD(l.unitPrice)} × ${itinerary.tourLeaderCount ?? 0})`),
    "Sub Total",
    `QUOTE ${year}`,
    "Markup",
    "Selling Price",
    "Trip Total (All Pax)",
    "Total Tour Leader Cost (Per Person)",
    "Single Supplement",
    "Total Transportation Charge – Per Person",
    "Total Flight Charge – Per Person",
    "Total Accommodation Charge – Per Person",
    "Total Staff Charge – Per Person",
    "Total Permits – Per Person",
    "Total Activities Charge – Per Person",
    "Total Activity Suppliers – Per Person",
  ]);

  return (
    <TooltipProvider delayDuration={150}>
    <div style={{ overflowX: "auto" }}>
      <div style={{ background: "#fff", boxShadow: "0 2px 12px rgba(0,0,0,0.18)", minWidth: "fit-content" }}>

        {/* Title bar */}
        <div style={{ background: STYLE.header.bg, color: STYLE.header.text, padding: "8px 14px", fontSize: 13, fontWeight: 700, letterSpacing: "0.04em" }}>
          {itinerary.title.toUpperCase()} — PRICING QUOTE {year}{forcePax ? ` — UP TO ${forcePax} PAX` : ""}
        </div>

        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", tableLayout: "fixed" }}>
            <colgroup>
              <col style={{ width: LAYOUT.labelW }} />
              {paxList.map(p => <col key={p} style={{ width: CELL_W }} />)}
              {Array.from({ length: extraCols }).map((_, i) => <col key={`extra-col-${i}`} style={{ width: CELL_W }} />)}
            </colgroup>

            <thead>
              <tr>
                <th style={{ width: LAYOUT.labelW, height: ROW_H + 4, background: STYLE.header.bg, color: STYLE.header.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.header.border}`, textAlign: "left", padding: "0 8px", verticalAlign: "middle" }}>
                  Description
                </th>
                {paxList.map(pax => (
                  <th key={pax} style={{ width: CELL_W, height: ROW_H + 4, background: STYLE.paxRow.bg, color: STYLE.paxRow.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.paxRow.border}`, textAlign: "center", verticalAlign: "middle" }}>
                    {pax}
                  </th>
                ))}
                {/* Blank cosmetic columns beyond the real pax count — same idea as the unused columns to the right of the data in a real spreadsheet. */}
                <FillerCells count={extraCols} h={ROW_H + 4} />
              </tr>
              <tr>
                <td style={{ height: ROW_H - 2, padding: "0 8px", background: STYLE.section.bg, color: STYLE.section.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 10, fontWeight: 600, border: `1px solid ${STYLE.section.border}`, verticalAlign: "middle" }}>
                  No of Pax
                </td>
                {paxList.map(pax => (
                  <td key={pax} style={{ height: ROW_H - 2, background: STYLE.section.bg, color: STYLE.section.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 10, fontWeight: 600, border: `1px solid ${STYLE.section.border}`, textAlign: "center", verticalAlign: "middle" }}>
                    {pax}
                  </td>
                ))}
                <FillerCells count={extraCols} h={ROW_H - 2} />
              </tr>
            </thead>

            <tbody>
              {!hasAny && (
                <tr>
                  <td colSpan={colCount + 1 + extraCols} style={{ padding: "24px 16px", textAlign: "center", color: "#888", fontFamily: "Calibri, Arial, sans-serif", fontSize: 12 }}>
                    No items with pricing data found. Make sure items were added after the pricing fix was deployed.
                  </td>
                </tr>
              )}

              {hasTransport && (
                <>
                  <SectionHeader
                    label="Transportation"
                    colCount={colCount}
                    extraCols={extraCols}
                    comment={{ itineraryId: itinerary.id, itemType: "transport", itemLabel: "Transportation" }}
                  />
                  {pricing.transport.map((item, i) => (
                    <DataRow
                      key={i}
                      label={item.label}
                      costs={item.costs}
                      breakdowns={item.breakdowns}
                      paxList={paxList}
                      alt={i % 2 === 1}
                      indent
                      extraCols={extraCols}
                      comment={{ itineraryId: itinerary.id, itemType: "transport", itemKey: buildCommentItemKey(item), itemLabel: item.label }}
                    />
                  ))}
                  <TotalRow label="Total Transportation Charge – Per Person" items={pricing.transport} paxList={paxList} extraCols={extraCols} />
                </>
              )}

              {hasAirlines && (
                <>
                  <SectionHeader
                    label="Flights"
                    colCount={colCount}
                    extraCols={extraCols}
                    comment={{ itineraryId: itinerary.id, itemType: "airline", itemLabel: "Flights" }}
                  />
                  {pricing.airlines.map((item, i) => (
                    <DataRow
                      key={i}
                      label={item.label}
                      costs={item.costs}
                      breakdowns={item.breakdowns}
                      paxList={paxList}
                      alt={i % 2 === 1}
                      indent
                      extraCols={extraCols}
                      comment={{ itineraryId: itinerary.id, itemType: "airline", itemKey: buildCommentItemKey(item), itemLabel: item.label }}
                    />
                  ))}
                  <TotalRow label="Total Flight Charge – Per Person" items={pricing.airlines} paxList={paxList} extraCols={extraCols} />
                </>
              )}

              {hasHotels && (
                <>
                  <SectionHeader
                    label="Accommodation"
                    colCount={colCount}
                    extraCols={extraCols}
                    comment={{ itineraryId: itinerary.id, itemType: "hotel", itemLabel: "Accommodation" }}
                  />
                  {pricing.hotels.map((item, i) => (
                    <DataRow
                      key={i}
                      label={item.label}
                      costs={item.costs}
                      breakdowns={item.breakdowns}
                      paxList={paxList}
                      alt={i % 2 === 1}
                      indent
                      extraCols={extraCols}
                      comment={{ itineraryId: itinerary.id, itemType: "hotel", itemKey: buildCommentItemKey(item), itemLabel: item.label }}
                    />
                  ))}
                  <TotalRow label="Total Accommodation Charge – Per Person" items={pricing.hotels} paxList={paxList} extraCols={extraCols} />
                </>
              )}

              {hasGuides && (
                <>
                  <SectionHeader
                    label="Guide &amp; Staff"
                    colCount={colCount}
                    extraCols={extraCols}
                    comment={{ itineraryId: itinerary.id, itemType: "guide", itemLabel: "Guide & Staff" }}
                  />
                  {pricing.guides.map((item, i) => (
                    <DataRow
                      key={i}
                      label={item.label}
                      costs={item.costs}
                      breakdowns={item.breakdowns}
                      paxList={paxList}
                      alt={i % 2 === 1}
                      indent
                      extraCols={extraCols}
                      hoveredCellIdx={!readOnly && hoveredGuideCell?.[0] === i ? hoveredGuideCell[1] : null}
                      onHoverCell={readOnly ? undefined : (paxIdx) => setHoveredGuideCell(paxIdx === null ? null : [i, paxIdx])}
                      onDeleteCell={readOnly || !onDeleteGuideCell ? undefined : (paxIdx) => onDeleteGuideCell(item, paxIdx)}
                      comment={{ itineraryId: itinerary.id, itemType: "guide", itemKey: buildCommentItemKey(item), itemLabel: item.label }}
                    />
                  ))}
                  <TotalRow label="Total Staff Charge – Per Person" items={pricing.guides} paxList={paxList} extraCols={extraCols} />
                </>
              )}

              {hasPermits && (
                <>
                  <SectionHeader
                    label="Permits &amp; Fees"
                    colCount={colCount}
                    extraCols={extraCols}
                    comment={{ itineraryId: itinerary.id, itemType: "permit", itemLabel: "Permits & Fees" }}
                  />
                  {pricing.permits.map((item, i) => (
                    <DataRow
                      key={i}
                      label={item.label}
                      costs={item.costs}
                      breakdowns={item.breakdowns}
                      paxList={paxList}
                      alt={i % 2 === 1}
                      indent
                      extraCols={extraCols}
                      comment={{ itineraryId: itinerary.id, itemType: "permit", itemKey: buildCommentItemKey(item), itemLabel: item.label }}
                    />
                  ))}
                  <TotalRow label="Total Permits – Per Person" items={pricing.permits} paxList={paxList} extraCols={extraCols} />
                </>
              )}

              {hasActivities && (
                <>
                  <SectionHeader
                    label="Activities"
                    colCount={colCount}
                    extraCols={extraCols}
                    comment={{ itineraryId: itinerary.id, itemType: "activity", itemLabel: "Activities" }}
                  />
                  {pricing.activities.map((item, i) => (
                    <DataRow
                      key={i}
                      label={item.label}
                      costs={item.costs}
                      breakdowns={item.breakdowns}
                      paxList={paxList}
                      alt={i % 2 === 1}
                      indent
                      extraCols={extraCols}
                      comment={{ itineraryId: itinerary.id, itemType: "activity", itemKey: buildCommentItemKey(item), itemLabel: item.label }}
                    />
                  ))}
                  <TotalRow label="Total Activities Charge – Per Person" items={pricing.activities} paxList={paxList} extraCols={extraCols} />
                </>
              )}

              {hasActivitySuppliers && (
                <>
                  <SectionHeader
                    label="Activity Suppliers"
                    colCount={colCount}
                    extraCols={extraCols}
                    comment={{ itineraryId: itinerary.id, itemType: "activity_supplier", itemLabel: "Activity Suppliers" }}
                  />
                  {pricing.activitySuppliers.map((item, i) => (
                    <DataRow
                      key={i}
                      label={item.label}
                      costs={item.costs}
                      breakdowns={item.breakdowns}
                      paxList={paxList}
                      alt={i % 2 === 1}
                      indent
                      extraCols={extraCols}
                      comment={{ itineraryId: itinerary.id, itemType: "activity_supplier", itemKey: buildCommentItemKey(item), itemLabel: item.label }}
                    />
                  ))}
                  <TotalRow label="Total Activity Suppliers – Per Person" items={pricing.activitySuppliers} paxList={paxList} extraCols={extraCols} />
                </>
              )}

              {hasAny && (
                <tr style={{ height: 5 }}>
                  <td colSpan={colCount + 1 + extraCols} style={{ background: "#EBEBEB", border: "none" }} />
                </tr>
              )}

              {hasAny && (
                <tr>
                  <td style={{ height: ROW_H, padding: "0 8px", background: "#fff", color: "#000", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: "1px solid #D0D0D0", verticalAlign: "middle" }}>
                    Sub Total
                  </td>
                  {paxList.map((_, i) => (
                    <td key={i} style={{ height: ROW_H, padding: "0 5px", background: "#fff", color: "#000", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: "1px solid #D0D0D0", textAlign: "right", verticalAlign: "middle" }}>
                      {fmtUSD(grandTotals[i])}
                    </td>
                  ))}
                  <FillerCells count={extraCols} />
                </tr>
              )}

              {/* ── TOUR LEADER COSTING (Hotel + Permit / Airline / Activity Supplier) ── */}
              {(hasTourLeader || hasTourLeaderCount) && (tourLeaderHotelLines.length > 0 || tourLeaderItemLines.length > 0) && (
                <>
                  <tr>
                    <td colSpan={colCount + 1 + extraCols} style={{ height: ROW_H + 2, padding: "0 8px", background: STYLE.section.bg, color: STYLE.section.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.section.border}`, verticalAlign: "middle", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                      Tour Leader Costing — {itinerary.tourLeaderCount ?? 0} Leader{(itinerary.tourLeaderCount ?? 0) !== 1 ? "s" : ""} (Split Per Column)
                    </td>
                  </tr>
                  {tourLeaderHotelLines.map((line, i) => {
                    const rowKey = `hotel-${i}`;
                    // Tour Leader hotel cost is a flat operator cost (room + meals
                    // for however many tour leaders stay there), then apportioned
                    // into each pax column below — unless that column's own value
                    // was manually zeroed/overridden (in which case costs[paxIdx]
                    // already reflects that and this note wouldn't match, so we
                    // only show the plain division here).
                    const tlBreakdowns = paxList.map((pax) => [
                      `Flat operator cost for this day's Tour Leader room(s): ${fmtUSD(line.totalUsd)}`,
                      `÷ ${pax} pax in this column = ${fmtUSD(pax > 0 ? line.totalUsd / pax : 0)}`,
                      "(Unless this column was individually zeroed — hover the ✕ button to change it.)",
                    ]);
                    return (
                      <DataRow
                        key={`tl-hotel-${i}`}
                        label={`Day ${line.dayNumber} — ${line.vendorName}`}
                        costs={line.costs}
                        breakdowns={tlBreakdowns}
                        paxList={paxList}
                        alt={i % 2 === 1}
                        indent
                        extraCols={extraCols}
                        hoveredCellIdx={!readOnly && hoveredTourLeaderCell?.[0] === rowKey ? hoveredTourLeaderCell[1] : null}
                        onHoverCell={(paxIdx) => setHoveredTourLeaderCell(paxIdx === null ? null : [rowKey, paxIdx])}
                        onDeleteCell={readOnly || !onDeleteTourLeaderCell ? undefined : (paxIdx) => onDeleteTourLeaderCell("hotel", line, paxIdx)}
                        rowHovered={!readOnly && hoveredTourLeaderRowRemove === rowKey}
                        onRowHover={(v) => setHoveredTourLeaderRowRemove(v ? rowKey : null)}
                        onRemoveRow={readOnly || !onDeleteTourLeaderLine ? undefined : () => onDeleteTourLeaderLine("hotel", line, "remove")}
                      />
                    );
                  })}
                  {tourLeaderItemLines.map((line, i) => {
                    const rowKey = `item-${i}`;
                    const tlCount = itinerary.tourLeaderCount ?? 0;
                    const tlBreakdowns = paxList.map((pax) => [
                      `[${line.category}] unit price ${fmtUSD(line.unitPrice)} × ${tlCount} tour leader(s) = ${fmtUSD(line.totalUsd)}`,
                      `÷ ${pax} pax in this column = ${fmtUSD(pax > 0 ? line.totalUsd / pax : 0)}`,
                      "(Unless this column was individually zeroed — hover the ✕ button to change it.)",
                    ]);
                    return (
                      <DataRow
                        key={`tl-item-${i}`}
                        label={`Day ${line.dayNumber} — [${line.category}] ${line.label} (${fmtUSD(line.unitPrice)} × ${tlCount})`}
                        costs={line.costs}
                        breakdowns={tlBreakdowns}
                        paxList={paxList}
                        alt={(tourLeaderHotelLines.length + i) % 2 === 1}
                        indent
                        extraCols={extraCols}
                        hoveredCellIdx={!readOnly && hoveredTourLeaderCell?.[0] === rowKey ? hoveredTourLeaderCell[1] : null}
                        onHoverCell={(paxIdx) => setHoveredTourLeaderCell(paxIdx === null ? null : [rowKey, paxIdx])}
                        onDeleteCell={readOnly || !onDeleteTourLeaderCell ? undefined : (paxIdx) => onDeleteTourLeaderCell("item", line, paxIdx)}
                        rowHovered={!readOnly && hoveredTourLeaderRowRemove === rowKey}
                        onRowHover={(v) => setHoveredTourLeaderRowRemove(v ? rowKey : null)}
                        onRemoveRow={readOnly || !onDeleteTourLeaderLine ? undefined : () => onDeleteTourLeaderLine("item", line, "remove")}
                      />
                    );
                  })}
                  <tr>
                    <td style={{ height: ROW_H, padding: "0 8px", background: STYLE.cyan.bg, color: STYLE.cyan.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.cyan.border}`, verticalAlign: "middle" }}>
                      Total Tour Leader Cost (Per Person)
                    </td>
                    {paxList.map((_, i) => (
                      <td key={i} style={{ height: ROW_H, padding: "0 5px", background: STYLE.cyan.bg, color: STYLE.cyan.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.cyan.border}`, textAlign: "right", verticalAlign: "middle" }}>
                        {fmtUSD(tourLeaderTotalPerPaxByCol[i])}
                      </td>
                    ))}
                    <FillerCells count={extraCols} />
                  </tr>
                </>
              )}

              {hasAny && (
                <tr>
                  <td style={{ height: ROW_H + 2, padding: "0 8px", background: STYLE.green.bg, color: STYLE.green.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.green.border}`, verticalAlign: "middle" }}>
                    QUOTE {year}
                  </td>
                  {paxList.map((_, i) => (
                    <td key={i} style={{ height: ROW_H + 2, padding: "0 5px", background: STYLE.green.bg, color: STYLE.green.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.green.border}`, textAlign: "right", verticalAlign: "middle" }}>
                      {/* QUOTE = Sub Total + Tour Leader Cost, each divided by this column's own pax size */}
                      ${Math.round(grandTotals[i] + tourLeaderTotalPerPaxByCol[i])}
                    </td>
                  ))}
                  <FillerCells count={extraCols} h={ROW_H + 2} />
                </tr>
              )}

              {hasAny && hasMarkup && (
                <>
                  <tr>
                    <td style={{ height: ROW_H, padding: "0 8px", background: STYLE.section.bg, color: STYLE.section.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.section.border}`, verticalAlign: "middle" }}>
                      Markup
                    </td>
                    {paxList.map((_, i) => (
                      <td key={i} style={{ height: ROW_H, padding: "0 5px", background: STYLE.section.bg, color: STYLE.section.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.section.border}`, textAlign: "right", verticalAlign: "middle" }}>
                        {markupPercent}%
                      </td>
                    ))}
                    <FillerCells count={extraCols} />
                  </tr>
                  <tr>
                    <td style={{ height: ROW_H + 2, padding: "0 8px", background: STYLE.gold.bg, color: STYLE.gold.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.gold.border}`, verticalAlign: "middle" }}>
                      Selling Price
                    </td>
                    {paxList.map((_, i) => (
                      <td key={i} style={{ height: ROW_H + 2, padding: "0 5px", background: STYLE.gold.bg, color: STYLE.gold.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.gold.border}`, textAlign: "right", verticalAlign: "middle" }}>
                        ${Math.round((grandTotals[i] + tourLeaderTotalPerPaxByCol[i]) * (1 + markupPercent / 100))}
                      </td>
                    ))}
                    <FillerCells count={extraCols} h={ROW_H + 2} />
                  </tr>
                </>
              )}

              {/* ── TRIP TOTAL PER COLUMN (booking pages only — shows what the whole group pays, not just per person) ── */}
              {hasAny && forcePax && (
                <tr>
                  <td style={{ height: ROW_H + 2, padding: "0 8px", background: "#0F172A", color: "#fff", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: "1px solid #0F172A", verticalAlign: "middle" }}>
                    Trip Total (All Pax)
                  </td>
                  {paxList.map((pax, i) => {
                    const perPax = hasMarkup
                      ? (grandTotals[i] + tourLeaderTotalPerPaxByCol[i]) * (1 + markupPercent / 100)
                      : grandTotals[i] + tourLeaderTotalPerPaxByCol[i];
                    return (
                      <td key={i} style={{ height: ROW_H + 2, padding: "0 5px", background: "#0F172A", color: "#fff", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: "1px solid #0F172A", textAlign: "right", verticalAlign: "middle" }}>
                        ${Math.round(perPax * pax)}
                      </td>
                    );
                  })}
                  <FillerCells count={extraCols} h={ROW_H + 2} />
                </tr>
              )}


              {/* ── ADDITIONAL COSTING (international-airline-type selections) ──
                   Shown here, separate from the normal Flights rows above and
                   excluded from Sub Total/QUOTE (see PricingData.internationalAirlines),
                   same treatment as the PDF's "Additional Cost" block. */}
              {hasInternationalAirlines && (
                <>
                  <SectionHeader
                    label="Additional Costing"
                    colCount={colCount}
                    extraCols={extraCols}
                    comment={{ itineraryId: itinerary.id, itemType: "airline", itemLabel: "Additional Costing" }}
                  />
                  {pricing.internationalAirlines.map((item, i) => (
                    <DataRow
                      key={i}
                      label={item.label}
                      costs={item.costs}
                      breakdowns={item.breakdowns}
                      paxList={paxList}
                      alt={i % 2 === 1}
                      indent
                      extraCols={extraCols}
                      comment={{ itineraryId: itinerary.id, itemType: "airline", itemKey: buildCommentItemKey(item), itemLabel: item.label }}
                    />
                  ))}
                </>
              )}

              <tr>
                <td style={{ height: ROW_H, padding: "0 8px 0 20px", background: "#fff", color: "#000", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, border: "1px solid #D0D0D0", verticalAlign: "middle" }}>
                  Single Supplement
                </td>
                <td style={{ height: ROW_H, padding: "0 5px", background: "#fff", color: "#000", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: "1px solid #D0D0D0", textAlign: "right", verticalAlign: "middle" }}>
                  ${singleSup.toFixed(2)}
                </td>
                <td colSpan={Math.max(colCount - 1, 1) + extraCols} style={{ height: ROW_H, padding: "0 8px", background: "#F8F8F8", color: "#888", fontFamily: "Calibri, Arial, sans-serif", fontSize: 10, border: "1px solid #D0D0D0", verticalAlign: "middle" }}>
                </td>
              </tr>

              {/* Blank trailing rows so the sheet always fills out to a normal-looking spreadsheet, no matter how few cost lines this itinerary has. */}
              {Array.from({ length: FILLER_ROW_COUNT }).map((_, i) => (
                <FillerRow key={`filler-row-${i}`} totalCols={totalDisplayCols} />
              ))}
            </tbody>
          </table>
        </div>

        {/* ── INFO PANEL ─────────────────────────────────────────────── */}
        <div style={{ padding: "14px 16px 18px", background: "#F5F5F5", borderTop: "2px solid #D0D0D0", display: "flex", gap: 28, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, color: "#1F4E79", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>Legend</div>
            <table style={{ borderCollapse: "collapse", fontSize: 11, fontFamily: "Calibri, Arial, sans-serif" }}>
              <tbody>
                <tr>
                  <td style={{ padding: "2px 10px 2px 6px", border: "1px solid #D0D0D0", background: STYLE.cyan.bg, color: STYLE.cyan.text, fontWeight: 700 }}>Cyan rows</td>
                  <td style={{ padding: "2px 10px", border: "1px solid #D0D0D0", background: "#fff" }}>Section subtotals (per person)</td>
                </tr>
                <tr>
                  <td style={{ padding: "2px 10px 2px 6px", border: "1px solid #D0D0D0", background: STYLE.green.bg, color: STYLE.green.text, fontWeight: 700 }}>Green row</td>
                  <td style={{ padding: "2px 10px", border: "1px solid #D0D0D0", background: "#fff" }}>Final quote per person</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div>
            <div style={{ fontSize: 10, fontWeight: 700, color: "#1F4E79", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 6 }}>Pricing Info</div>
            <table style={{ borderCollapse: "collapse", fontSize: 11, fontFamily: "Calibri, Arial, sans-serif" }}>
              <tbody>
                {[
                  ["Pricing Type", groupSize > 6 ? "GIT" : "FIT"],
                  ["Group Size", `${groupSize} PAX`],
                  ["Duration", `${itinerary.numberOfDays} day${itinerary.numberOfDays !== 1 ? "s" : ""}`],
                  ["Single Supplement", `$${singleSup.toFixed(2)}`],
                  ...(hasTourLeader || hasTourLeaderCount
                    ? [
                        ["Tour Leaders", `${itinerary.tourLeaderCount ?? 0}`],
                        ["Tour Leader Hotel Cost", `$${tourLeaderHotelTotal.toFixed(2)}`],
                        ["Tour Leader Permit/Airline/Activity Supplier Cost", `$${tourLeaderItemsTotal.toFixed(2)}`],
                        ["Total Tour Leader Cost (Per Person)", `$${tourLeaderTotalPerPax.toFixed(2)}`],
                      ]
                    : []),
                  ...(hasMarkup ? [["Markup Applied", `${markupPercent}%`]] : []),
                ].map(([k, v]) => (
                  <tr key={k}>
                    <td style={{ padding: "2px 12px 2px 6px", border: "1px solid #D0D0D0", background: "#F0F0F0", fontWeight: 600 }}>{k}</td>
                    <td style={{ padding: "2px 10px", border: "1px solid #D0D0D0", background: "#fff" }}>{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

      </div>
    </div>
    </TooltipProvider>
  );
}

/** Grand total (all sections + tour leader cost, split across group size) for a given pax index — handy for summary cards. */
export function grandTotalForPax(
  itinerary: any,
  nprPerUsd: number,
  agentNames: string[],
  paxIdx: number,
  vatPercentage: number = 0,
  /** See buildCostingLinesFromPricing's forcePax doc — same meaning here. */
  forcePax?: number,
): number {
  const pricing = buildPricing(itinerary, nprPerUsd, agentNames, undefined, vatPercentage, forcePax);
  const effectivePaxIdx = forcePax ? 0 : paxIdx;
  const subTotal =
    sectionTotal(pricing.transport, effectivePaxIdx) +
    sectionTotal(pricing.airlines, effectivePaxIdx) +
    sectionTotal(pricing.hotels, effectivePaxIdx) +
    sectionTotal(pricing.guides, effectivePaxIdx) +
    sectionTotal(pricing.permits, effectivePaxIdx) +
    sectionTotal(pricing.activities, effectivePaxIdx) +
    sectionTotal(pricing.activitySuppliers, effectivePaxIdx);

  const storedGitFit = (itinerary as any).gitFitType?.toLowerCase();
  const gitFitType: GitFitType =
    storedGitFit === "git" || storedGitFit === "fit" || storedGitFit === "nett"
      ? (storedGitFit as GitFitType)
      : ((forcePax ?? itinerary.groupSize) > 6 ? "git" : "fit");

  // paxList is [1, 2, 3, ... groupSize] (or just [forcePax] when forcing a
  // single column), so column effectivePaxIdx represents the right pax-size
  // scenario — pass the same paxList used by PricingSheet so per-column
  // overrides/exclusions on Tour Leader lines are respected.
  const paxListForTL = pricing.paxList;

  const hasTourLeader: boolean = !!itinerary.hasTourLeader && (itinerary.tourLeaderRooms?.length ?? 0) > 0;
  const tourLeaderHotelLines = hasTourLeader
    ? computeTourLeaderHotelCosting(itinerary.days ?? [], itinerary.tourLeaderRooms ?? [], nprPerUsd, gitFitType, agentNames, paxListForTL)
    : [];

  const hasTourLeaderCount: boolean = !!itinerary.hasTourLeader && (itinerary.tourLeaderCount ?? 0) > 0;
  const tourLeaderItemLines = hasTourLeaderCount
    ? computeTourLeaderItemsCosting(itinerary.days ?? [], itinerary.tourLeaderCount ?? 0, agentNames, paxListForTL)
    : [];

  const tourLeaderTotalPerPax =
    tourLeaderHotelLines.reduce((sum, l) => sum + (l.costs[effectivePaxIdx] ?? 0), 0) +
    tourLeaderItemLines.reduce((sum, l) => sum + (l.costs[effectivePaxIdx] ?? 0), 0);

  return subTotal + tourLeaderTotalPerPax;
}

/**
 * Flattens the exact same numbers shown in the quote sheet (buildPricing +
 * sectionTotal + tour leader costing — the same building blocks
 * grandTotalForPax uses) into a flat line-item list, for the given pax
 * column. This is what the booking's "Cost Breakdown" costing summary
 * should be built from at booking-creation time, instead of an independent
 * recalculation — otherwise the two views can drift apart.
 *
 * category values line up with BookingCostingLine['category'] on the
 * backend/booking API ('hotel' | 'transport' | 'airline' | 'guide' |
 * 'permit' | 'activity' | 'custom'); activitySuppliers and tour-leader
 * lines are folded into 'activity' / 'custom' respectively since the
 * booking costing schema has no dedicated slot for them.
 */
export interface FlatCostingLine {
  category: 'hotel' | 'transport' | 'airline' | 'guide' | 'permit' | 'activity' | 'custom';
  label: string;
  currency: string;
  unitPrice: number;
  quantity: number;
  total: number;
}

export function buildCostingLinesFromPricing(
  itinerary: any,
  nprPerUsd: number,
  agentNames: string[],
  paxIdx: number,
  currency = 'USD',
  /** Guide/staff only — current VAT % from Settings → Financial Policy. */
  vatPercentage: number = 0,
  /**
   * When set, costing is computed for exactly this many pax — a single
   * tiered (GIT/FIT) column, matching the actual booking pax size — and
   * `paxIdx` is ignored (the single column is always used). Pass the
   * booking's pax size here at booking create/edit time.
   */
  forcePax?: number,
): FlatCostingLine[] {
  const pricing = buildPricing(itinerary, nprPerUsd, agentNames, undefined, vatPercentage, forcePax);
  const effectivePaxIdx = forcePax ? 0 : paxIdx;
  const lines: FlatCostingLine[] = [];

  const addSection = (items: LineItem[], category: FlatCostingLine['category']) => {
    for (const item of items) {
      const total = item.costs[effectivePaxIdx] ?? 0;
      if (!total) continue;
      lines.push({ category, label: item.label, currency, unitPrice: total, quantity: 1, total });
    }
  };

  addSection(pricing.hotels, 'hotel');
  addSection(pricing.transport, 'transport');
  addSection(pricing.airlines, 'airline');
  addSection(pricing.internationalAirlines, 'airline');
  addSection(pricing.guides, 'guide');
  addSection(pricing.permits, 'permit');
  addSection(pricing.activities, 'activity');
  addSection(pricing.activitySuppliers, 'activity');

  // Tour Leader costing (hotel + item lines) — same source grandTotalForPax
  // adds on top of the section subtotal — folded in as 'custom' lines so the
  // grand total reconciles exactly with what the quote sheet displays.
  const storedGitFit = (itinerary as any).gitFitType?.toLowerCase();
  const gitFitType: GitFitType =
    storedGitFit === "git" || storedGitFit === "fit" || storedGitFit === "nett"
      ? (storedGitFit as GitFitType)
      : ((forcePax ?? itinerary.groupSize) > 6 ? "git" : "fit");
  const paxListForTL = pricing.paxList;

  const hasTourLeader: boolean = !!itinerary.hasTourLeader && (itinerary.tourLeaderRooms?.length ?? 0) > 0;
  const tourLeaderHotelLines = hasTourLeader
    ? computeTourLeaderHotelCosting(itinerary.days ?? [], itinerary.tourLeaderRooms ?? [], nprPerUsd, gitFitType, agentNames, paxListForTL)
    : [];

  const hasTourLeaderCount: boolean = !!itinerary.hasTourLeader && (itinerary.tourLeaderCount ?? 0) > 0;
  const tourLeaderItemLines = hasTourLeaderCount
    ? computeTourLeaderItemsCosting(itinerary.days ?? [], itinerary.tourLeaderCount ?? 0, agentNames, paxListForTL)
    : [];

  for (const l of tourLeaderHotelLines) {
    const total = l.costs[effectivePaxIdx] ?? 0;
    if (!total) continue;
    lines.push({ category: 'custom', label: `Tour Leader — ${l.vendorName}`, currency, unitPrice: total, quantity: 1, total });
  }
  for (const l of tourLeaderItemLines) {
    const total = l.costs[effectivePaxIdx] ?? 0;
    if (!total) continue;
    lines.push({ category: 'custom', label: `Tour Leader — ${l.label}`, currency, unitPrice: total, quantity: 1, total });
  }

  return lines;
}