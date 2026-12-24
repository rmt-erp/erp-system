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

import React, { useState, useEffect, useMemo, useSyncExternalStore } from "react";
import { useFinancialPolicy } from "@/lib/api/financial-policy";
import {
  costPerPax,
  buildHotelPricing,
  buildTransportPricing,
  buildPermitPricing,
  buildGuidePricing,
  buildSelectionPricing,
  buildActivitySupplierRatePricing,
  buildSingleSupplementBreakdown,
  hotelCostParts,
  computeTourLeaderHotelCosting,
  computeTourLeaderItemsCosting,
  hasPricedActivityPackages,
  activitySupplierPackageParts,
  isPorterSelection,
  GitFitType,
  SelectionPricing,
  SingleSupplementBreakdownRow,
  TourLeaderHotelLine,
  TourLeaderItemLine,
  PackageBasisLite,
} from "./ResolvePricing";
import { createMarkupRateResolver, type MarkupPackage } from "@/lib/booking-markup";
import {
  fetchLivePricing,
  fetchLiveTransport,
  buildSingleSupplementVerifyEntries,
  explainTransportCost,
  clearVerifyCache,
  classify,
  maxDelta,
  PRICE_MISMATCH_TOLERANCE_USD,
  RETRYABLE_REASONS,
  UNAVAILABLE_REASON_SHORT,
  UNAVAILABLE_REASON_TEXT,
  VerifyUnavailableError,
  type UnavailableReason,
  type TransportWorkings,
  type VerifyEntry,
  type VerifyResult,
  type VerifyStatus,
  type LiveBuilders,
} from "./PriceVerify";
import { CommentPopover } from "../components/CommentPopover";
import type { ItineraryCommentItemType } from "@/lib/api/itineraryCommentApi";
import { buildCostBreakdown, buildHotelPartBreakdown } from "./PricingBreakdown";
import { getPriceOverrideForPax } from "../plan/[id]/components/PartnerInbound";
import { useAuthStore } from "@/store/auth.store";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Scale, AlertTriangle, CheckCircle2, HelpCircle, Loader2, Pencil, Trash2 } from "lucide-react";

// Re-exported so existing importers of PricingSheet keep working unchanged.
export type { VerifyEntry, VerifyResult, VerifyStatus } from "./PriceVerify";

/**
 * The pricing builders handed to PriceVerify so it can recompute a selection
 * against freshly-fetched rate data using the exact same maths the sheet uses.
 */
const LIVE_BUILDERS: LiveBuilders = {
  buildTransportPricing,
  buildGuidePricing,
  buildPermitPricing,
  buildSelectionPricing,
  buildActivitySupplierRatePricing,
};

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
const LAYOUT: { labelW: number; actionCols: number } = { labelW: LABEL_W_MIN, actionCols: 0 };

/** Width of the admin-only "Action" column (see PricingSheet's `showActionCol`). */
const ACTION_W = 64;

// Admin-tier roles — MUST match ADMIN_TIER_ROLE_KEYS in store/auth.store.ts
// (Super Admin / Admin, however the role name is spelled or cased).
const ADMIN_TIER_ROLE_KEYS = new Set(["superadmin", "superadministrator", "admin", "administrator"]);

/** True for Super Admin / Admin users only — false until the auth cookie has hydrated. */
function useIsAdminTier(): boolean {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const roles = useAuthStore((s) => s.user?.roles);
  return (
    hasHydrated &&
    (roles ?? []).some((r) => ADMIN_TIER_ROLE_KEYS.has((r ?? "").toLowerCase().replace(/[^a-z0-9]/g, "")))
  );
}

/** True for Super Admin ONLY (not plain Admin) — false until the auth cookie has hydrated. */
function useIsSuperAdmin(): boolean {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const roles = useAuthStore((s) => s.user?.roles);
  return (
    hasHydrated &&
    (roles ?? []).some((r) => (r ?? "").toLowerCase().replace(/[^a-z0-9]/g, "") === "superadmin")
  );
}

/**
 * A guide selection is a "guide transport" when its service was flagged so in
 * Services → Guide / Staff (the flag is stored on the service's guideStaffRates
 * and copied onto the selection along with them).
 */
function isGuideTransportSelection(g: any): boolean {
  return Array.isArray(g?.guideStaffRates) && g.guideStaffRates.some((r: any) => !!r?.isGuideTransport);
}

const CHAR_WIDTH_PX = 6.5; // rough average glyph width for 11px Calibri/Arial
const LABEL_CELL_PADDING_PX = 90; // left/right padding + indent + comment-icon + verify-icon allowance + safety margin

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
  /** Parallel to `costs`: markup amount per column. Only set when the booking's itineraries have different markups. */
  markupCosts?: number[];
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
  /** Guide rows only: this guide's service is flagged "guide transport" → cells are editable (see PricingSheet). */
  _guideTransport?: boolean;
  /**
   * Guide rows only: this selection is a porter (see isPorterSelection). Porters
   * are merged into one "× N (N Days)" row by consolidateGuides() even within a
   * single day; other guides merge across days but not within the same day.
   */
  _isPorter?: boolean;
  /** Guide-transport rows only: parallel to `costs` — true where that column holds a manual price override. */
  _editedCols?: boolean[];
  /**
   * Transportation rows only: this row is a Local Transport group service
   * (LOCAL_VEHICLE) → every pax cell is click-to-edit, same as guide
   * transport. `_editedCols` (above) flags the columns holding an override.
   */
  _localTransport?: boolean;
  /**
   * Partner Inbound rows only: this row is a single Partner Inbound day item
   * (never merged with another). A Super Admin can click any pax cell to
   * set that column's price; `_editedCols` flags the columns holding an
   * override and `_dayIndex` / `_selIndex` locate the selection to update.
   */
  _partnerInbound?: boolean;
  // Optional identity key used by consolidateItems() to decide what counts as
  // "the same item" for merging/×N purposes. When omitted, the display label
  // itself is used (existing behavior for hotels/transport/permits/etc).
  // Airlines set this to a group-aware key (partner group + vendor/service id
  // + sector) so that two DIFFERENT airline services that merely happen to
  // share a display name — e.g. "Group A → Item 1" and "Group B → Item 1" —
  // are never collapsed into one row, while the SAME service added twice
  // still merges correctly.
  _mergeKey?: string;
  /**
   * Marks a row that is an add-on to the row above it rather than a
   * standalone item — e.g. a hotel's meal/extra or package, shown on its own
   * row under the hotel. Purely presentational: it indents the label further.
   */
  _addOn?: boolean;
  /**
   * Optional: lets the row show a "Verify Pricing" popover comparing the
   * price actually being used for costing against the system's own
   * rate-card ("real") price for the same item — see VerifyEntry. Currently
   * only set for international-airline selections, the one place in this
   * sheet where a manually-typed fare can silently drift from the vendor's
   * stored selling price. One entry per contributing instance, so a merged
   * "× N" row can still show each instance's own comparison.
   */
  verify?: VerifyEntry[];
}

/**
 * Builds the `verify` entry attached to a line item. Every costing row gets
 * one: `usedCosts` is what the sheet is charging, and `fetchReal` recomputes
 * the same selection against the item's CURRENT vendor/service rates (see
 * PriceVerify.fetchLivePricing). Kept as a closure so nothing is fetched
 * unless the office actually asks to verify.
 */
function makeVerify(opts: {
  key: string;
  label: string;
  type: Parameters<typeof fetchLivePricing>[0];
  sel: any;
  usedCosts: number[];
  paxList: number[];
  isManual?: boolean;
  sourceNote: string;
  nprPerUsd: number;
  vatPercentage: number;
  /**
   * Turns a freshly-built pricing object into per-pax-column costs. `sel` is
   * the selection the pricing was built for — the original one, except for
   * transport where it's the refreshed one (current rates, capacities and
   * agent pricing), because the cost formula reads those off the selection.
   */
  toCosts: (pricing: SelectionPricing, sel: any) => number[];
  /** Transport only: the working behind each of the sheet's own pax columns. */
  usedWorkings?: TransportWorkings[];
  /** Transport only: the same working, run against the refreshed pricing/selection. */
  explainReal?: (pricing: SelectionPricing, sel: any) => TransportWorkings[];
}): VerifyEntry {
  return {
    key: opts.key,
    label: opts.label,
    usedCosts: opts.usedCosts,
    paxList: opts.paxList,
    isManual: !!opts.isManual,
    sourceNote: opts.sourceNote,
    // A verdict is only valid for the exact figures/rates it was computed
    // against — see VerifyResult.fp.
    fingerprint: `${opts.nprPerUsd}|${opts.vatPercentage}|${opts.usedCosts.map((c) => (Number.isFinite(c) ? c.toFixed(4) : "nan")).join(",")}`,
    usedWorkings: opts.usedWorkings,
    fetchReal: async () => {
      // Transport isn't a stored price — each pax column picks a vehicle and
      // divides its price by the pax. Re-run that calculation on the vendor's
      // current rates (and capacities) and hand back the working too.
      if (opts.type === "transport") {
        const live = await fetchLiveTransport(opts.sel, opts.nprPerUsd, LIVE_BUILDERS);
        try {
          return {
            costs: opts.toCosts(live.pricing, live.sel),
            workings: opts.explainReal?.(live.pricing, live.sel),
          };
        } catch (e) {
          throw new VerifyUnavailableError("calc-error", e instanceof Error ? e.message : undefined);
        }
      }
      const fresh = await fetchLivePricing(
        opts.type,
        opts.sel,
        opts.nprPerUsd,
        opts.vatPercentage,
        LIVE_BUILDERS,
      );
      if (!fresh) throw new VerifyUnavailableError("calc-error");
      try {
        return opts.toCosts(fresh, opts.sel);
      } catch (e) {
        throw new VerifyUnavailableError("calc-error", e instanceof Error ? e.message : undefined);
      }
    },
  };
}

export interface PricingData {
  transport: LineItem[];
  hotels: LineItem[];
  guides: LineItem[];
  permits: LineItem[];
  airlines: LineItem[];
  /**
   * International (USD), Charter, AND Foreigner-group airline selections.
   * All three are quoted apart from the land package as a flat, already-
   * computed per-person USD figure (see buildAirlinePricing in
   * ResolvePricing.ts — Foreigner sectors now resolve to their real
   * economySellingUSD fare, rounded up with Math.ceil, instead of $0).
   * All three are kept out of `airlines` (and therefore out of Sub Total /
   * QUOTE / grandTotals) entirely — these are shown in their own "Additional
   * Costing" block just above Single Supplement instead of the normal
   * Flights section, same treatment as the "Additional Cost" block on the
   * PDF (see itinerary-pdf.service.ts).
   * `airlines` now holds ONLY domestic (local, NPR) selections — the
   * domestic fare is a rate-card total divided evenly across pax, so it
   * belongs in the normal per-pax Flights rows, showing the correctly
   * divided figure in every pax column.
   */
  additionalAirlines: LineItem[];
  activities: LineItem[];
  activitySuppliers: LineItem[];
  /**
   * Partner Inbound day items. They are stored in `activitySupplierSelections`
   * (flagged `_isPartnerInbound`) but get their own section / rows here so
   * they no longer show up under Activity Suppliers. One row per day item.
   */
  partnerInbound: LineItem[];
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
function addMarkupCosts(a?: number[], b?: number[]): number[] | undefined {
  if (!a || !b) return a ?? b;
  return a.map((v, i) => v + (b[i] ?? 0));
}

function consolidateItems(items: LineItem[]): LineItem[] {
  const map = new Map<
    string,
    { label: string; costs: number[]; blocksPerPax: string[][][]; count: number; _dayIndex?: number; _selIndex?: number; _addOn?: boolean; verify: VerifyEntry[];
      markupCosts?: number[];
      // Local Transport rows only (see LineItem._localTransport)
      local?: boolean; edited?: boolean[]; sources?: Array<{ _dayIndex: number; _selIndex: number }> }
  >();
  for (const item of items) {
    const key = item._mergeKey ?? item.label;
    const existing = map.get(key);
    if (existing) {
      existing.count += 1;
      existing.costs = existing.costs.map((c, i) => c + (item.costs[i] ?? 0));
      existing.markupCosts = addMarkupCosts(existing.markupCosts, item.markupCosts);
      existing.blocksPerPax = existing.blocksPerPax.map((blocks, i) => [...blocks, item.breakdowns?.[i] ?? []]);
      existing.verify.push(...(item.verify ?? []));
      if (item._localTransport) {
        existing.local = true;
        existing.edited = (existing.edited ?? existing.costs.map(() => false)).map((e, i) => e || !!item._editedCols?.[i]);
        if (item._dayIndex !== undefined && item._selIndex !== undefined) {
          (existing.sources ??= []).push({ _dayIndex: item._dayIndex, _selIndex: item._selIndex });
        }
      }
    } else {
      map.set(key, {
        label: item.label,
        costs: [...item.costs],
        markupCosts: item.markupCosts,
        blocksPerPax: item.costs.map((_, i) => [item.breakdowns?.[i] ?? []]),
        count: 1,
        _dayIndex: item._dayIndex,
        _selIndex: item._selIndex,
        _addOn: item._addOn,
        verify: [...(item.verify ?? [])],
        ...(item._localTransport
          ? {
              local: true,
              edited: item.costs.map((_, i) => !!item._editedCols?.[i]),
              sources:
                item._dayIndex !== undefined && item._selIndex !== undefined
                  ? [{ _dayIndex: item._dayIndex, _selIndex: item._selIndex }]
                  : [],
            }
          : {}),
      });
    }
  }
  return Array.from(map.values()).map(({ label, costs, blocksPerPax, count, _dayIndex, _selIndex, _addOn, verify, local, edited, sources, markupCosts }) => ({
    label: count > 1 ? `${label} × ${count}` : label,
    costs,
    markupCosts,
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
    _addOn,
    verify: verify.length ? verify : undefined,
    // Local Transport rows only — absent (not even `undefined`) keys for every
    // other row, so nothing else changes shape.
    ...(local
      ? {
          _localTransport: true as const,
          _editedCols: edited,
          // Only set when several days were merged (same convention as guides).
          _sources: sources && sources.length > 1 ? sources : undefined,
        }
      : {}),
  }));
}

// Consolidates guide rows.
//  • The SAME guide/staff service on DIFFERENT days is merged into a single row
//    with summed costs and a "× N (N Days)" suffix (same as porters always were).
//  • The SAME guide added more than once within ONE day is NOT merged: the 1st
//    copy of it on each day goes into one row, the 2nd copy on each day into a
//    second row, and so on — so a guide added twice in a single day shows as two
//    rows, while the same guide across 5 days (once a day) shows as one "× 5" row.
//  • PORTERS keep their original behaviour: every porter of the same name is
//    merged into one row, regardless of day.
//  All source day/sel pairs are preserved in _sources so zero-overrides / price
//  edits / removal are applied to each underlying day entry individually.
function consolidateGuides(items: LineItem[]): LineItem[] {
  type Group = {
    porter: boolean;
    baseLabel: string;
    /** Comment-thread key — undefined for the first row of a label (keeps existing comment threads) and for porters. */
    mergeKey?: string;
    first: LineItem;
    costs: number[];
    markupCosts?: number[];
    blocksPerPax: string[][][];
    sources: Array<{ _dayIndex: number; _selIndex: number }>;
    dayNumbers: number[];
    verify: VerifyEntry[];
    transport: boolean;
    edited: boolean[];
  };
  // Output slots in first-seen order, so merged rows stay where their first
  // occurrence was and separate rows keep the order they were added in.
  const groups = new Map<string, Group>();
  const order: Group[] = [];
  // How many times a label has already appeared on a given day (→ which "lane" the next copy goes in).
  const perDayCount = new Map<string, number>();

  for (const item of items) {
    let key: string;
    let porter = false;
    let lane = 1;
    if (item._isPorter) {
      porter = true;
      key = `porter::${item.label}`;
    } else {
      const dayKey = `${item._dayIndex ?? "?"}::${item.label}`;
      lane = (perDayCount.get(dayKey) ?? 0) + 1;
      perDayCount.set(dayKey, lane);
      key = `guide::${item.label}::${lane}`;
    }

    const existing = groups.get(key);
    if (existing) {
      existing.costs = existing.costs.map((c, i) => c + (item.costs[i] ?? 0));
      existing.markupCosts = addMarkupCosts(existing.markupCosts, item.markupCosts);
      existing.blocksPerPax = existing.blocksPerPax.map((blocks, i) => [...blocks, item.breakdowns?.[i] ?? []]);
      existing.verify.push(...(item.verify ?? []));
      existing.transport = existing.transport || !!item._guideTransport;
      existing.edited = existing.edited.map((e, i) => e || !!item._editedCols?.[i]);
      if (item._dayIndex !== undefined && item._selIndex !== undefined) {
        existing.sources.push({ _dayIndex: item._dayIndex, _selIndex: item._selIndex });
        existing.dayNumbers.push(item._dayIndex + 1);
      }
    } else {
      const g: Group = {
        porter,
        baseLabel: item.label,
        mergeKey: !porter && lane > 1 ? `${item.label}#${lane}` : undefined,
        first: item,
        costs: [...item.costs],
        markupCosts: item.markupCosts,
        blocksPerPax: item.costs.map((_, i) => [item.breakdowns?.[i] ?? []]),
        verify: [...(item.verify ?? [])],
        transport: !!item._guideTransport,
        edited: item.costs.map((_, i) => !!item._editedCols?.[i]),
        sources:
          item._dayIndex !== undefined && item._selIndex !== undefined
            ? [{ _dayIndex: item._dayIndex, _selIndex: item._selIndex }]
            : [],
        dayNumbers: item._dayIndex !== undefined ? [item._dayIndex + 1] : [],
      };
      groups.set(key, g);
      order.push(g);
    }
  }

  return order.map((g): LineItem => {
    const count = g.sources.length;

    // Not merged (a single selection) — identical to the previous per-selection output.
    if (!g.porter && count <= 1) {
      const item = g.first;
      return {
        ...item,
        _guideTransport: item._guideTransport || undefined,
        _editedCols: item._guideTransport ? item._editedCols : undefined,
        verify: item.verify && item.verify.length ? item.verify : undefined,
        _mergeKey: g.mergeKey,
      };
    }

    const mergedLabel = count > 1 ? `${g.baseLabel} × ${count} (${count} Days)` : g.baseLabel;
    return {
      ...(g.porter ? {} : { _mergeKey: g.mergeKey ?? g.baseLabel }),
      label: mergedLabel,
      costs: g.costs,
      markupCosts: g.markupCosts,
      // Same guide merged across multiple days — number each day's
      // contribution so the tooltip explains every day's charge instead of
      // only showing one day's math for a summed total.
      breakdowns: g.blocksPerPax.map((blocks) =>
        count > 1
          ? blocks.flatMap((lines, bi) =>
              lines.length
                ? [g.porter ? `Day ${bi + 1} of ${count}:` : `Day ${g.dayNumbers[bi] ?? bi + 1}:`, ...lines.map((l) => `  ${l}`)]
                : [],
            )
          : (blocks[0] ?? []),
      ),
      // keep first source for single-day backward compat
      _dayIndex: g.sources[0]?._dayIndex,
      _selIndex: g.sources[0]?._selIndex,
      // only set _sources when there are multiple entries to merge
      _sources: count > 1 ? g.sources : undefined,
      _guideTransport: g.transport || undefined,
      _editedCols: g.transport ? g.edited : undefined,
      _isPorter: g.porter,
      verify: g.verify.length ? g.verify : undefined,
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

/**
 * A mountain flight whose base rate is in USD (foreigner / international / charter fare) is left out of the costing
 * altogether: not listed and not added to any price. An NPR (local) mountain flight is costed as usual. Mountain
 * flights are recognised by the word "mountain" in the service, sector or partner group name.
 * Keep in step with backend .../utils/land-package-pricing.util.ts.
 */
function isUsdMountainFlight(sel: any, pricing: SelectionPricing): boolean {
  if (pricing.type !== 'airline' || !pricing.airlineType || pricing.airlineType === 'local') return false;
  return /\bmountain\b/i.test(`${sel.vendorName ?? ''} ${sel.sectorName ?? ''} ${sel.partnerGroupName ?? ''}`);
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
  /**
   * Live "guide transport" flag per guide service id (from Services → Guide / Staff).
   * When a service id is present here it WINS over the rate snapshot copied onto
   * the selection at add-time — so turning the toggle on/off in Services takes
   * effect on itineraries that already contain that guide. Omitted / id missing
   * → falls back to the snapshot.
   */
  guideTransportById?: Record<string, boolean>,
): PricingData {
  const groupSize = forcePax ?? (itinerary.groupSize ?? 1);
  // Honor an explicitly stored GIT/FIT/NETT override the same way every
  // other gitFitType calc in this file does (see PricingSheet's own render,
  // grandTotalForPax, and buildCostingLinesFromPricing below) — otherwise
  // this function (the one that actually prices every transport/hotel/
  // guide/permit/activity line) silently falls back to the >6-pax heuristic
  // even when the itinerary has a manual override set, and — worse — a
  // forcePax call (e.g. the booking table re-pricing a booking's own pax
  // size) can cross the 6-pax threshold differently than the itinerary's
  // real design capacity does, flipping GIT<->FIT and pricing the same
  // "N pax" column at a different tariff than the itinerary's own Pricing
  // Sheet shows for it.
  const storedGitFit = (itinerary as any).gitFitType?.toLowerCase();
  const gitFitType: GitFitType =
    storedGitFit === "git" || storedGitFit === "fit" || storedGitFit === "nett"
      ? (storedGitFit as GitFitType)
      : ((groupSize > 6 ? "git" : "fit") as GitFitType);
  const selectedAgentIds: string[] = itinerary.selectedAgentIds ?? [];
  const resolvedAgentNames: string[] = agentNames.length > 0 ? agentNames : selectedAgentIds;
  // NOTE: Transport rows below are costed for the paying pax ONLY (no tour
  // leader seats). No extra tour-leader vehicle cost is charged anywhere.

  const days: any[] = itinerary.days ?? [];
  const paxList = Array.from({ length: groupSize }, (_, i) => i + 1);

  const transport: LineItem[] = [];
  const hotels: LineItem[] = [];
  const guides: LineItem[] = [];
  const permits: LineItem[] = [];
  const airlines: LineItem[] = [];
  const additionalAirlines: LineItem[] = [];
  const domesticTicketCount = new Map<string, number>();
  const activities: LineItem[] = [];
  const activitySuppliers: LineItem[] = [];
  const partnerInbound: LineItem[] = [];

  const markupRate = createMarkupRateResolver(itinerary);
  /** The markup fields of one row; empty when one markup (or none) covers the whole sheet. */
  const markupOf = (dayIndex: number, key: string, selIndex: number, costs: number[]) => {
    if (!markupRate) return {};
    const rate = markupRate(dayIndex, key, selIndex);
    return { markupCosts: costs.map((c) => c * rate) };
  };

  days.forEach((day, dayIndex) => {
    (day.transportSelections ?? []).forEach((t: any, selIndex: number) => {
      if (!t.vendorId) return;
      // Rebuild fresh with the live nprPerUsd (same pattern as hotels below) instead
      // of trusting the stale t._pricing snapshot captured at add/edit time — the
      // agent nett calculation depends on the current exchange rate, and reusing an
      // old snapshot is how this page and the Service Detail → Agent tab could drift.
      const pricing = buildTransportPricing({ ...t, _nprPerUsd: nprPerUsd }, t, nprPerUsd);
      // Local Transport group (LOCAL_VEHICLE): rates are often unconfirmed, so
      // every pax column is editable on this sheet — same mechanism as guide
      // transport (`_pricingOverrides`, parallel to paxList). A column override
      // always wins; otherwise the price+pax typed in the Day Accordion, and
      // after that the stored rate, are used (see transportCostPerPax).
      // Every other transport type is completely unaffected.
      const isLocalTransport = pricing.partnerType === "LOCAL_VEHICLE";
      const transportOverrides: (number | null)[] = isLocalTransport ? (t._pricingOverrides ?? []) : [];
      const hasTransportOverride = (paxIdx: number) =>
        transportOverrides[paxIdx] !== undefined && transportOverrides[paxIdx] !== null;
      const usedCosts = paxList.map((pax, paxIdx) =>
        hasTransportOverride(paxIdx)
          ? (transportOverrides[paxIdx] as number)
          : costPerPax(pricing, t, pax, gitFitType, resolvedAgentNames)
      );
      transport.push({
        label: t.vendorName,
        costs: usedCosts,
        ...markupOf(dayIndex, "transportSelections", selIndex, usedCosts),
        breakdowns: paxList.map((pax, paxIdx) =>
          hasTransportOverride(paxIdx)
            ? [`Manually overridden to ${fmtUSD(transportOverrides[paxIdx] as number)} — replaces the calculated rate for this column`]
            : buildCostBreakdown(pricing, t, pax, gitFitType, resolvedAgentNames)
        ),
        ...(isLocalTransport
          ? {
              _dayIndex: dayIndex,
              _selIndex: selIndex,
              _localTransport: true,
              _editedCols: paxList.map((_, paxIdx) => hasTransportOverride(paxIdx)),
            }
          : {}),
        // Transport rates are frozen onto the selection as a rate-table
        // snapshot (t.allVehicleRates) taken when this vehicle was picked. If
        // the vendor's rate for it has changed since, this row is still
        // costing off the old table — re-fetch to find out.
        //
        // The check re-runs the same auto-fit calculation the sheet uses —
        // pick the smallest vehicle that seats the pax, take its
        // price, divide by pax — on the vendor's CURRENT rates and vehicle
        // capacities, and shows both workings side by side.
        verify: [makeVerify({
          key: `transport-${dayIndex}-${selIndex}`,
          label: `Day ${dayIndex + 1} — ${t.vendorName}${t.vehicleTypeName ? ` (${t.vehicleTypeName})` : ""}`,
          type: "transport",
          sel: t,
          usedCosts,
          paxList,
          isManual: paxList.some((_, paxIdx) => hasTransportOverride(paxIdx)),
          sourceNote: "Vendor's current vehicle prices + Inventory vehicle capacities, run through the sheet's own vehicle-pick ÷ pax formula",
          nprPerUsd,
          vatPercentage,
          toCosts: (fresh, freshSel) => paxList.map(pax => costPerPax(fresh, freshSel, pax, gitFitType, resolvedAgentNames)),
          usedWorkings: paxList.map((pax, paxIdx) =>
            hasTransportOverride(paxIdx)
              ? {
                  seats: pax, pax,
                  vehicles: [{
                    name: "Manual price (Pricing Sheet)", cap: null, qty: 1,
                    unitPrice: (transportOverrides[paxIdx] as number) * pax,
                    basis: "Manually overridden for this column",
                  }],
                  total: (transportOverrides[paxIdx] as number) * pax,
                  divisor: pax,
                  perPax: transportOverrides[paxIdx] as number,
                }
              : explainTransportCost(pricing as Extract<SelectionPricing, { type: "transport" }>, t, pax, resolvedAgentNames)
          ),
          explainReal: (fresh, freshSel) => paxList.map(pax => explainTransportCost(fresh as Extract<SelectionPricing, { type: "transport" }>, freshSel, pax, resolvedAgentNames)),
        })],
      });
    });

    (day.airlineSelections ?? []).forEach((a: any, selIndex: number) => {
      if (!a.vendorId || !a._pricing) return;
      const pricing = a._pricing as SelectionPricing;
      if (isUsdMountainFlight(a, pricing)) return;
      // Per-column manual overrides (the ✕ button on a Flights cost — sets
      // that pax column to $0, same mechanism as the Guide/Staff rows).
      const airlineOverrides: (number | null)[] = a._pricingOverrides ?? [];
      const hasAirlineOverride = (paxIdx: number) =>
        airlineOverrides[paxIdx] !== undefined && airlineOverrides[paxIdx] !== null;
      const line: LineItem = {
        label: `${a.vendorName}${a.sectorName ? ` – ${a.sectorName}` : ""}`,
        costs: paxList.map((pax, paxIdx) =>
          hasAirlineOverride(paxIdx)
            ? (airlineOverrides[paxIdx] as number)
            : costPerPax(pricing, a, pax, gitFitType, resolvedAgentNames)
        ),
        breakdowns: paxList.map((pax, paxIdx) =>
          hasAirlineOverride(paxIdx)
            ? [`Manually removed/overridden to ${fmtUSD(airlineOverrides[paxIdx] as number)} — replaces the calculated fare for this column`]
            : buildCostBreakdown(pricing, a, pax, gitFitType, resolvedAgentNames)
        ),
        _dayIndex: dayIndex,
        _selIndex: selIndex,
        // Identity for merging: same partner group + same service (vendorId
        // is the Service's own id) + same sector. Two airline services from
        // DIFFERENT partner groups that happen to share a display name will
        // therefore get different keys and stay as separate rows, while
        // re-adding the exact same service still merges into one "× N" row.
        _mergeKey: `${a.partnerGroupId ?? "no-group"}::${a.vendorId}::${a.sectorId ?? "no-sector"}`,
      };
      // International (USD), Charter, and Foreigner-group selections are all
      // priced/shown completely apart from the land-package costing (see
      // PricingData.additionalAirlines) — they never land in the normal
      // Flights rows or its Sub Total. Only Domestic (local, NPR) selections
      // stay in `airlines` — its fare is a rate-card TOTAL that
      // airlineCostPerPax() already divides across the group, so it belongs
      // in the normal per-pax Flights rows just like every other costed
      // line, showing the correct divided figure in every pax column. A
      // legacy snapshot with no airlineType is costed as domestic (see
      // airlineCostPerPax), so it is treated as domestic here too.
      const airlinePricing = pricing as Extract<SelectionPricing, { type: "airline" }>;
      // International + Charter share the same flat, hand-editable USD fare model.
      const isIntl = airlinePricing.airlineType === "international" || airlinePricing.airlineType === "charter";
      const isForeigner = airlinePricing.airlineType === "foreigner";
      const isAdditionalCost = isIntl || isForeigner;

      Object.assign(line, markupOf(dayIndex, "airlineSelections", selIndex, line.costs));

      line.verify = [makeVerify({
        key: `airline-${dayIndex}-${selIndex}`,
        label: `Day ${dayIndex + 1} — ${line.label}`,
        type: "airline",
        sel: a,
        usedCosts: line.costs,
        paxList,
        // Only international / charter fares support a hand-typed override; a local
        // sector's fare always comes from the rate card.
        isManual: (isIntl && !!airlinePricing.isManualPrice) || airlineOverrides.some((o) => o !== undefined && o !== null),
        sourceNote: isIntl
          ? "Airline's current rate-card fare (ignoring any manual fare)"
          : "Sector's current selling fare in Services",
        nprPerUsd,
        vatPercentage,
        toCosts: (fresh) => paxList.map(pax => costPerPax(fresh, a, pax, gitFitType, resolvedAgentNames)),
      })];

      // International: the rate-card figure is already kept on the pricing
      // object alongside the manual one, so this comparison needs no network
      // call at all and can resolve the moment the sheet renders. The
      // margin is an intentional office-added markup, not drift, so it's
      // added to the rate-card figure on both sides of the comparison —
      // otherwise every row with a margin would always show as "mismatched"
      // even when the underlying fare hasn't actually moved.
      if (isIntl && airlinePricing.indicativePricePerPerson != null) {
        const margin = airlinePricing.marginPerPerson ?? 0;
        line.verify[0].realCosts = line.costs.map(
          () => (airlinePricing.indicativePricePerPerson ?? airlinePricing.pricePerPerson) + margin,
        );
      }

      // International/Charter (USD) + Foreigner (real per-person USD fare) →
      // "Additional Costing" block; domestic (NPR) → normal Flights rows,
      // divided per pax.
      //
      // Tickets are ALWAYS kept as SEPARATE rows (never merged into "× 2"),
      // in both blocks — e.g. the guide's and the assistant guide's ticket on
      // the same sector — so each has its own cost that can be told apart and
      // removed individually. The first ticket keeps the original merge key
      // (so existing comment threads still attach to it); later identical
      // tickets get a numbered key so consolidateItems() leaves them alone.
      {
        const baseKey = line._mergeKey as string;
        const n = (domesticTicketCount.get(baseKey) ?? 0) + 1;
        domesticTicketCount.set(baseKey, n);
        if (n > 1) line._mergeKey = `${baseKey}#${n}`;
      }
      if (isAdditionalCost) additionalAirlines.push(line);
      else airlines.push(line);
    });

    (day.hotelSelections ?? []).forEach((h: any, selIndex: number) => {
      if (!h.vendorId) return;
      const pricing: SelectionPricing = buildHotelPricing(
        { ...h, _nprPerUsd: nprPerUsd },
        nprPerUsd,
      );
      const hotelPricing = pricing as Extract<SelectionPricing, { type: "hotel" }>;
      // Surface which price basis each row is actually charged at — agent
      // markup, or the plain FIT/GIT/nett selling price — right next to the
      // accommodation name, so it's visible on the sheet itself rather than
      // only inferable from which agent is selected elsewhere on the page.
      const basisSuffix = hotelUsesAgentPrice(h, resolvedAgentNames) ? "Agent Price" : "Selling Price";

      // A hotel selection is no longer shown as ONE summed row. hotelCostPerPax()
      // still gives the exact total, but hotelCostParts() splits that same
      // total into its components so each selected item gets its own row:
      //   • the room (or, for a package-priced hotel, each assigned package)
      //   • each selected meal / extra
      // The parts always add up to the old single-row figure, so section
      // totals, Sub Total and booking totals are unchanged.
      const partsByPax = paxList.map(pax =>
        hotelCostParts(hotelPricing, h, pax, gitFitType, resolvedAgentNames, packageBases),
      );
      const partCostAt = (paxIdx: number, key: string) =>
        partsByPax[paxIdx]?.find(x => x.key === key)?.cost ?? 0;
      // Which parts exist doesn't depend on pax — only their amounts do.
      const templateParts = partsByPax[0] ?? [];

      // Room row: skip it when rooms were deliberately deselected (meals/
      // extras-only) or the hotel is package-priced — it would just be a
      // $0 line. If that leaves nothing at all, still show the hotel itself.
      const visibleParts = templateParts.filter(part => {
        if (part.kind !== "room") return true;
        const hasAmount = paxList.some((_, paxIdx) => Math.abs(partCostAt(paxIdx, part.key)) > 1e-9);
        return hasAmount || templateParts.length === 1;
      });

      const roomTypeLabel = hotelRoomTypeLabel(h, hotelPricing);
      // Selected inventory slot (e.g. "Sun 1") the room type belongs to.
      const inventoryLabel: string | null = h.selectedInventoryName ?? h.hotelInventory?.[0]?.name ?? null;
      let firstPricedPart = true;
      visibleParts.forEach(part => {
        let label: string;
        if (part.kind === "package") {
          label = `${h.vendorName} – Package: ${part.label} · ${basisSuffix}`;
        } else if (part.kind === "meal") {
          label = `${h.vendorName} – ${part.label} (Meal/Extra) · ${basisSuffix}`;
        } else {
          label = `${h.vendorName}${roomTypeLabel ? ` – ${inventoryLabel ? `${inventoryLabel} / ` : ""}${roomTypeLabel}` : ""} · ${basisSuffix}`;
        }
        const usedCosts = paxList.map((_, paxIdx) => partCostAt(paxIdx, part.key));

        // Verify Pricing compares the room/package figure against the hotel's
        // current rate card. Meals/extras aren't part of that rate card, so
        // they get no verify icon. The first priced row keeps the original
        // key (`hotel-day-sel`) so nothing that already refers to it changes.
        let verify: VerifyEntry[] | undefined;
        if (part.kind !== "meal") {
          const verifyKey = firstPricedPart
            ? `hotel-${dayIndex}-${selIndex}`
            : `hotel-${dayIndex}-${selIndex}-${part.key.replace(":", "-")}`;
          firstPricedPart = false;
          // The room rates this row prices off were copied onto the selection
          // when the hotel was added (h.hotelInventory). If the hotel's rate
          // card has been edited since, the sheet is quoting the old season
          // prices — re-derive the inventory from the vendor to check.
          verify = [makeVerify({
            key: verifyKey,
            label: `Day ${dayIndex + 1} — ${label}`,
            type: "hotel",
            sel: h,
            usedCosts,
            paxList,
            sourceNote: "Hotel's current room rate card",
            nprPerUsd,
            vatPercentage,
            toCosts: (fresh) => paxList.map(pax =>
              hotelCostParts(fresh as Extract<SelectionPricing, { type: "hotel" }>, h, pax, gitFitType, resolvedAgentNames, packageBases)
                .find(x => x.key === part.key)?.cost ?? 0,
            ),
          })];
        }

        hotels.push({
          label,
          costs: usedCosts,
          ...markupOf(dayIndex, "hotelSelections", selIndex, usedCosts),
          breakdowns: paxList.map((pax, paxIdx) =>
            buildHotelPartBreakdown(
              hotelPricing, h, pax, gitFitType, resolvedAgentNames,
              { ...part, cost: usedCosts[paxIdx] }, packageBases,
            ),
          ),
          // Meals/extras hang off the room/package row above, so indent them.
          _addOn: part.kind === "meal",
          verify,
        });
      });
    });

    // Collect raw per-day guide entries; consolidateGuides() below will merge
    // same-name guides across days into a single row with summed costs.
    (day.guideSelections ?? []).forEach((g: any, selIndex: number) => {
      if (!g.serviceId) return;
      const pricing: SelectionPricing | undefined = g.guideStaffRates
        ? buildGuidePricing(g, nprPerUsd, vatPercentage)
        : (g._pricing as SelectionPricing | undefined);
      if (!pricing) return;
      const overrides: (number | null)[] = g._pricingOverrides ?? [];
      const usedCosts = paxList.map((pax, paxIdx) =>
        overrides[paxIdx] !== undefined && overrides[paxIdx] !== null
          ? (overrides[paxIdx] as number)
          : costPerPax(pricing, g, pax, gitFitType, resolvedAgentNames)
      );
      guides.push({
        label: `${g.serviceName}${g.roleName ? ` – ${g.roleName}` : ""}`,
        costs: usedCosts,
        ...markupOf(dayIndex, "guideSelections", selIndex, usedCosts),
        breakdowns: paxList.map((pax, paxIdx) =>
          overrides[paxIdx] !== undefined && overrides[paxIdx] !== null
            ? [`Manually overridden to ${fmtUSD(overrides[paxIdx] as number)} — replaces the calculated rate for this column`]
            : buildCostBreakdown(pricing, g, pax, gitFitType, resolvedAgentNames)
        ),
        _dayIndex: dayIndex,
        _selIndex: selIndex,
        _isPorter: isPorterSelection(g),
        _guideTransport:
          guideTransportById && g.serviceId in guideTransportById
            ? !!guideTransportById[g.serviceId]
            : isGuideTransportSelection(g),
        _editedCols: paxList.map((_, paxIdx) => overrides[paxIdx] !== undefined && overrides[paxIdx] !== null),
        // Compares what's shown (including any per-column manual override)
        // against the guide/staff service's CURRENT rate table — catches
        // both a mistyped override and a rate that changed since this row
        // was last priced.
        verify: [makeVerify({
          key: `guide-${dayIndex}-${selIndex}`,
          label: `Day ${dayIndex + 1} — ${g.serviceName}${g.roleName ? ` – ${g.roleName}` : ""}`,
          type: "guide",
          sel: g,
          usedCosts,
          paxList,
          isManual: overrides.some((o) => o !== undefined && o !== null),
          sourceNote: "Service's current staff day rate (incl. markup + VAT)",
          nprPerUsd,
          vatPercentage,
          toCosts: (fresh) => paxList.map(pax => costPerPax(fresh, g, pax, gitFitType, resolvedAgentNames)),
        })],
      });
    });

    (day.permitSelections ?? []).forEach((p: any, selIndex: number) => {
      if (!p.serviceId) return;
      // Rebuild fresh with the live nprPerUsd (same reasoning as transport above):
      // the agent price depends on the current exchange rate and must match the
      // Service Detail → Agent tab's formula exactly — see resolvePermitAgentNettUsd.
      const pricing = p.permitRates
        ? buildPermitPricing(p, nprPerUsd)
        : (p._pricing as SelectionPricing | undefined);
      if (!pricing) return;
      const label = p.permitName ? `${p.serviceName} – ${p.permitName}` : p.serviceName;
      const usedCosts = paxList.map(pax => costPerPax(pricing, p, pax, gitFitType, resolvedAgentNames));
      permits.push({
        label,
        costs: usedCosts,
        ...markupOf(dayIndex, "permitSelections", selIndex, usedCosts),
        breakdowns: paxList.map(pax => buildCostBreakdown(pricing, p, pax, gitFitType, resolvedAgentNames)),
        // Permit fees are copied onto the selection (p.permitRates) at
        // add-time; a fee revision in Services won't reach this row on its
        // own, so compare against the service's current permit rate.
        verify: [makeVerify({
          key: `permit-${dayIndex}-${selIndex}`,
          label: `Day ${dayIndex + 1} — ${label}`,
          type: "permit",
          sel: p,
          usedCosts,
          paxList,
          sourceNote: "Service's current permit fee",
          nprPerUsd,
          vatPercentage,
          toCosts: (fresh) => paxList.map(pax => costPerPax(fresh, p, pax, gitFitType, resolvedAgentNames)),
        })],
      });
    });

    (day.activitySelections ?? []).forEach((ac: any, selIndex: number) => {
      if (!ac.activityId || !ac._pricing) return;
      const pricing = ac._pricing as SelectionPricing;
      const usedCosts = paxList.map(pax => costPerPax(pricing, ac, pax, gitFitType, resolvedAgentNames));
      activities.push({
        label: ac.activityName,
        costs: usedCosts,
        ...markupOf(dayIndex, "activitySelections", selIndex, usedCosts),
        breakdowns: paxList.map(pax => buildCostBreakdown(pricing, ac, pax, gitFitType, resolvedAgentNames)),
        // Activities price off ac._pricing, a snapshot of the service's
        // selling price at add-time. Selections added before `_serviceId`
        // was recorded may not be resolvable — those report "unavailable"
        // rather than guessing.
        verify: [makeVerify({
          key: `activity-${dayIndex}-${selIndex}`,
          label: `Day ${dayIndex + 1} — ${ac.activityName}`,
          type: "activity",
          sel: ac,
          usedCosts,
          paxList,
          sourceNote: "Activity's current selling price in Services",
          nprPerUsd,
          vatPercentage,
          toCosts: (fresh) => paxList.map(pax => costPerPax(fresh, ac, pax, gitFitType, resolvedAgentNames)),
        })],
      });
    });

    (day.activitySupplierSelections ?? []).forEach((sup: any, selIndex: number) => {
      if (!sup.vendorId || !sup._pricing) return;

      // Supplier with packages ticked on the plan page: each selected package
      // gets its OWN row (like a hotel's packages), priced per pax column from
      // the package's selected rate row — instead of the single activity rate.
      if (hasPricedActivityPackages(sup)) {
        const partsByPax = paxList.map(pax =>
          activitySupplierPackageParts(sup, pax, resolvedAgentNames, packageBases, nprPerUsd),
        );
        (partsByPax[0] ?? []).forEach(part => {
          const partCosts = partsByPax.map(ps => ps.find(x => x.key === part.key)?.cost ?? 0);
          activitySuppliers.push({
            label: `${sup.vendorName} – Package: ${part.label}`,
            costs: partCosts,
            ...markupOf(dayIndex, "activitySupplierSelections", selIndex, partCosts),
            breakdowns: partsByPax.map(ps => ps.find(x => x.key === part.key)?.lines ?? []),
            // No Verify icon: packages are priced from the rate rows frozen
            // on the selection (same as package-priced hotels) and have no
            // single activity rate on the vendor to compare against.
          });
        });
        return;
      }

      const pricing = sup._pricing as SelectionPricing;
      // Partner Inbound: one price per pax column (entered price + margin %).
      // No Verify icon — there is no vendor rate card to compare against.
      // Shown in its own "Partner Inbound" section (not under Activity
      // Suppliers). One row per day item — never merged — so a Super Admin's
      // per-column price edit maps to exactly one selection. costPerPax()
      // already honours the `_pricingOverrides` a Super Admin typed here.
      if (sup._isPartnerInbound === true) {
        const inboundCosts = paxList.map(pax => costPerPax(pricing, sup, pax, gitFitType, resolvedAgentNames));
        partnerInbound.push({
          label: `${sup.vendorName} – Partner Inbound`,
          costs: inboundCosts,
          ...markupOf(dayIndex, "activitySupplierSelections", selIndex, inboundCosts),
          breakdowns: paxList.map(pax => buildCostBreakdown(pricing, sup, pax, gitFitType, resolvedAgentNames)),
          _dayIndex: dayIndex,
          _selIndex: selIndex,
          _partnerInbound: true,
          _editedCols: paxList.map(pax => getPriceOverrideForPax(sup, pax) !== null),
        });
        return;
      }
      const label = sup.activityName ? `${sup.vendorName} – ${sup.activityName}` : sup.vendorName;
      const usedCosts = paxList.map(pax => costPerPax(pricing, sup, pax, gitFitType, resolvedAgentNames));
      activitySuppliers.push({
        label,
        costs: usedCosts,
        ...markupOf(dayIndex, "activitySupplierSelections", selIndex, usedCosts),
        breakdowns: paxList.map(pax => buildCostBreakdown(pricing, sup, pax, gitFitType, resolvedAgentNames)),
        // Supplier rates are frozen onto the selection at add-time; compare
        // against the vendor's current rate for this same named activity.
        verify: [makeVerify({
          key: `activitySupplier-${dayIndex}-${selIndex}`,
          label: `Day ${dayIndex + 1} — ${label}`,
          type: "activitySupplier",
          sel: sup,
          usedCosts,
          paxList,
          sourceNote: "Supplier's current rate for this activity",
          nprPerUsd,
          vatPercentage,
          toCosts: (fresh) => paxList.map(pax => costPerPax(fresh, sup, pax, gitFitType, resolvedAgentNames)),
        })],
      });
    });
  });

  // Identical domestic tickets are no longer merged, so give repeated ones a
  // numbered label ("… (1)", "… (2)") — otherwise two rows would read the same.
  // Same numbering for the Additional Costing (international / charter /
  // foreigner) tickets, which used to be merged into a single "× 2" row.
  const numberDuplicateLabels = (list: LineItem[]): LineItem[] => {
    const totals = new Map<string, number>();
    for (const l of list) totals.set(l.label, (totals.get(l.label) ?? 0) + 1);
    const seen = new Map<string, number>();
    return list.map((l) => {
      if ((totals.get(l.label) ?? 0) <= 1) return l;
      const n = (seen.get(l.label) ?? 0) + 1;
      seen.set(l.label, n);
      return { ...l, label: `${l.label} (${n})` };
    });
  };
  const numberedAirlines = numberDuplicateLabels(airlines);
  const numberedAdditionalAirlines = numberDuplicateLabels(additionalAirlines);
  const numberedPartnerInbound = numberDuplicateLabels(partnerInbound);

  return {
    transport: consolidateItems(transport),
    hotels: consolidateItems(hotels),
    guides: consolidateGuides(guides),
    permits: consolidateItems(permits),
    airlines: consolidateItems(numberedAirlines),
    additionalAirlines: consolidateItems(numberedAdditionalAirlines),
    activities: consolidateItems(activities),
    activitySuppliers: consolidateItems(activitySuppliers),
    partnerInbound: numberedPartnerInbound,
    paxList,
  };
}

/** A comparison narrowed to one pax column (for a sheet that shows only that column). */
function pickVerifyColumn(entry: VerifyEntry, col: number): VerifyEntry {
  const pick = <T,>(list: T[]): T[] => [list[col]];
  const { fetchReal } = entry;
  return {
    ...entry,
    paxList: pick(entry.paxList),
    usedCosts: pick(entry.usedCosts),
    usedWorkings: entry.usedWorkings && pick(entry.usedWorkings),
    realCosts: entry.realCosts && pick(entry.realCosts),
    fingerprint: `${entry.fingerprint ?? ""}|column ${col}`,
    fetchReal: fetchReal && (async () => {
      const real = await fetchReal();
      if (!real) return real;
      if (Array.isArray(real)) return pick(real);
      return { costs: pick(real.costs), workings: real.workings && pick(real.workings) };
    }),
  };
}

/** The same sheet with only pax column `col`: every figure is taken as it is, nothing is recalculated. */
function pickPaxColumn(data: PricingData, col: number): PricingData {
  const rows = (list: LineItem[]): LineItem[] =>
    list.map((item) => ({
      ...item,
      costs: [item.costs[col] ?? 0],
      markupCosts: item.markupCosts && [item.markupCosts[col] ?? 0],
      breakdowns: item.breakdowns && [item.breakdowns[col] ?? []],
      _editedCols: item._editedCols && [!!item._editedCols[col]],
      verify: item.verify?.map((v) => pickVerifyColumn(v, col)),
    }));
  return {
    transport: rows(data.transport),
    hotels: rows(data.hotels),
    guides: rows(data.guides),
    permits: rows(data.permits),
    airlines: rows(data.airlines),
    additionalAirlines: rows(data.additionalAirlines),
    activities: rows(data.activities),
    activitySuppliers: rows(data.activitySuppliers),
    partnerInbound: rows(data.partnerInbound),
    paxList: [data.paxList[col]],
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

// ─────────────────────────────────────────────────────────────────────────────
// Price verification UI
//
// "Is this row costing off the item's REAL price?"
//
// Every costing row carries one or more VerifyEntry objects (built in
// buildPricing above). Each holds the per-pax-column costs the sheet is
// actually charging, plus a way to recompute the same selection against the
// item's CURRENT vendor/service rates. Resolving that comparison needs a
// network call for most item types, so it is deliberately lazy: nothing is
// fetched until either the office opens a row's popover, or presses "Check
// Pricing" in the title bar to sweep the whole sheet at once.
//
// Results are held in one shared store (VerifyStoreContext) keyed by
// VerifyEntry.key, so a row's icon can turn red from the sheet-wide sweep
// just as well as from someone opening that row, and the same comparison is
// never fetched twice.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The verification store lives OUTSIDE React state on purpose.
 *
 * It used to be `useState` inside PricingSheet, so every lookup (pending →
 * resolved → not pending: three updates per row) re-rendered the ENTIRE sheet —
 * and each of those renders re-ran buildPricing() over every row and pax
 * column. Sweeping a 60-row sheet meant 180+ full re-computations of the whole
 * costing sheet, which is what froze and crashed the page.
 *
 * Now the store is a plain object and only the tiny components that show a
 * verdict (a row's icon, an open popover, the title-bar summary) subscribe to
 * it, via useSyncExternalStore. Change notifications are also coalesced
 * (one per ~40ms) so a burst of results is a single re-render of those bits.
 */
interface VerifyStoreApi {
  getResult(entry: VerifyEntry): VerifyResult | undefined;
  isPending(key: string): boolean;
  isBusy(): boolean;
  getVersion(): number;
  subscribe(listener: () => void): () => void;
  /** Resolves these entries (skipping any already resolved or in flight). */
  resolve(entries: VerifyEntry[]): void;
  /** Sweeps every entry. `fresh` discards previous verdicts first (an explicit re-check). */
  resolveAll(entries: VerifyEntry[], fresh?: boolean): Promise<void>;
  /** Forgets these entries' verdicts and the cached records behind them, then looks them up again. */
  recheck(entries: VerifyEntry[]): void;
}

function createVerifyStore(): VerifyStoreApi {
  const results: Record<string, VerifyResult> = {};
  const pending = new Set<string>();
  const inFlight = new Map<string, Promise<void>>();
  const listeners = new Set<() => void>();
  let version = 0;
  let busy = false;
  let flushTimer: ReturnType<typeof setTimeout> | null = null;

  const emit = () => {
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
      flushTimer = null;
      version++;
      listeners.forEach((l) => l());
    }, 40);
  };

  const getResult = (entry: VerifyEntry): VerifyResult | undefined => {
    const r = results[entry.key];
    if (!r) return undefined;
    // The sheet's figures / exchange rate moved on since this was computed —
    // the verdict no longer describes what's on screen, so it doesn't count.
    if (entry.fingerprint !== undefined && r.fp !== entry.fingerprint) return undefined;
    return r;
  };

  const resolveOne = (entry: VerifyEntry): Promise<void> => {
    if (getResult(entry)) return Promise.resolve();
    const existing = inFlight.get(entry.key);
    if (existing) return existing;

    pending.add(entry.key);
    emit();

    const run = (async () => {
      let result: VerifyResult;
      try {
        // International airline fares carry their rate-card figure inline, so
        // those resolve with no request at all.
        const raw =
          entry.realCosts != null ? entry.realCosts : entry.fetchReal ? await entry.fetchReal() : null;
        // fetchReal may hand back bare costs, or costs plus the workings behind them (transport).
        const real = Array.isArray(raw) ? raw : raw?.costs ?? null;
        const workings = Array.isArray(raw) ? undefined : raw?.workings;
        result = classify(entry.usedCosts, real, entry.fingerprint, workings);
      } catch (e) {
        result = {
          status: "unavailable",
          realCosts: null,
          reason: e instanceof VerifyUnavailableError ? e.reason : "calc-error",
          fp: entry.fingerprint,
        };
      }
      results[entry.key] = result;
    })().finally(() => {
      // Must be released once settled, or a re-check would find every key
      // still marked in-flight and silently resolve nothing.
      pending.delete(entry.key);
      inFlight.delete(entry.key);
      emit();
    });

    inFlight.set(entry.key, run);
    return run;
  };

  return {
    getResult,
    isPending: (key) => pending.has(key),
    isBusy: () => busy,
    getVersion: () => version,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    resolve: (entries) => {
      for (const e of entries) void resolveOne(e);
    },
    resolveAll: async (entries, fresh = false) => {
      // Drop repeats up front: merged rows can hand us the same entry twice.
      const seen = new Set<string>();
      const todo = entries.filter((e) => {
        if (seen.has(e.key)) return false;
        seen.add(e.key);
        return true;
      });
      busy = true;
      // On an explicit re-check, clear the previous verdicts first so a row
      // never shows a stale tick while its new lookup is still running.
      if (fresh) for (const e of todo) delete results[e.key];
      emit();
      try {
        // Network concurrency is capped inside PriceVerify (max 4 requests
        // at a time, with retry), so it's safe to start every row at once.
        await Promise.all(todo.map(resolveOne));
      } finally {
        busy = false;
        emit();
      }
    },
    recheck: (entries) => {
      clearVerifyCache();
      for (const e of entries) delete results[e.key];
      emit();
      for (const e of entries) void resolveOne(e);
    },
  };
}

const VerifyStoreContext = React.createContext<VerifyStoreApi | null>(null);

const NOOP_SUBSCRIBE = () => () => {};
const ZERO = () => 0;

/** Re-renders the calling component whenever any verdict changes. Use only in small components. */
function useVerifyVersion(store: VerifyStoreApi | null): number {
  return useSyncExternalStore(store ? store.subscribe : NOOP_SUBSCRIBE, store ? store.getVersion : ZERO, ZERO);
}

/** Worst status across a row's entries — what the row's icon should show. */
function rowStatusOf(entries: VerifyEntry[], store: VerifyStoreApi): VerifyStatus {
  if (entries.some((e) => store.isPending(e.key))) return "loading";
  const seen = entries.map((e) => store.getResult(e)?.status).filter(Boolean) as VerifyStatus[];
  if (seen.length === 0) return "idle";
  if (seen.includes("mismatch")) return "mismatch";
  if (seen.length < entries.length) return "idle"; // some still unchecked
  if (seen.includes("unavailable")) return "unavailable";
  return "match";
}

const STATUS_UI: Record<VerifyStatus, { color: string; title: string }> = {
  idle: { color: "#94A3B8", title: "Compare this row against the item's current price" },
  loading: { color: "#94A3B8", title: "Checking the item's current price…" },
  match: { color: "#16A34A", title: "Matches the item's current price" },
  mismatch: { color: "#DC2626", title: "Differs from the item's current price — click to compare" },
  unavailable: { color: "#CA8A04", title: "Current price could not be read — click for details" },
};

function VerifyIcon({ status }: { status: VerifyStatus }) {
  const { color } = STATUS_UI[status];
  const size = 14;
  if (status === "loading") return <Loader2 size={size} style={{ color, animation: "spin 1s linear infinite" }} />;
  if (status === "mismatch") return <AlertTriangle size={size} style={{ color }} />;
  if (status === "match") return <CheckCircle2 size={size} style={{ color }} />;
  if (status === "unavailable") return <HelpCircle size={size} style={{ color }} />;
  return <Scale size={size} style={{ color }} />;
}

/** "2 × Van (cap 10) @ $90.00 + Car (cap 4) @ $40.00" */
function describeVehicles(w: TransportWorkings): string {
  if (w.vehicles.length === 0) return "No vehicle";
  return w.vehicles
    .map((v) => `${v.qty > 1 ? `${v.qty} × ` : ""}${v.name}${v.cap ? ` (cap ${v.cap})` : ""} @ ${fmtUSD(v.unitPrice)}`)
    .join(" + ");
}

/** One side of a transport comparison for a single pax column: vehicle → price → ÷ pax → result. */
function WorkingsCell({ w, authoritative }: { w?: TransportWorkings; authoritative: number }) {
  if (!w) return <span style={{ color: "#94A3B8" }}>{fmtUSD(authoritative)}</span>;
  // The workings are a re-statement of the sheet's formula; the figure the
  // sheet actually charges is costPerPax(). If they ever disagree, say so
  // rather than quietly showing two different numbers.
  const inSync = Math.abs(w.perPax - authoritative) <= 0.01;
  // divisor 1 with more than one pax = a per-person local rate (already per head).
  const math = w.divisor === 1 && w.pax !== 1
    ? `${fmtUSD(w.total)} per person (not divided)`
    : `${fmtUSD(w.total)} ÷ ${w.divisor} pax`;
  return (
    <div style={{ lineHeight: 1.35 }}>
      <div style={{ fontWeight: 600, color: "#0F172A" }}>{describeVehicles(w)}</div>
      <div style={{ color: "#475569" }}>
        {w.seats !== w.pax && <span>{w.seats} seats · </span>}
        {math} = <strong style={{ color: "#0F172A" }}>{fmtUSD(authoritative)}</strong>
      </div>
      <div style={{ color: "#94A3B8", fontSize: 9.5 }}>{w.vehicles[0]?.basis}</div>
      {!inSync && (
        <div style={{ color: "#B45309", fontSize: 9.5 }}>
          ⚠ workings give {fmtUSD(w.perPax)} — shown figure is what the sheet's formula returns
        </div>
      )}
      {w.note && <div style={{ color: "#94A3B8", fontSize: 9.5 }}>{w.note}</div>}
    </div>
  );
}

/**
 * Transport comparison: for each pax column, which vehicle the sheet chose and
 * what it costs ÷ pax, next to the same working on the vendor's current rates.
 */
function TransportWorkingsTable({
  entry, real, realWorkings,
}: { entry: VerifyEntry; real: number[]; realWorkings?: TransportWorkings[] }) {
  return (
    <div style={{ maxHeight: 260, overflowY: "auto", overflowX: "auto" }}>
      <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 10.5 }}>
        <thead>
          <tr>
            {["Pax", "In sheet", "Current rate", "Diff"].map((h, i) => (
              <th
                key={h}
                style={{
                  textAlign: i === 3 ? "right" : "left", padding: "2px 6px", borderBottom: "1px solid #CBD5E1",
                  color: "#475569", fontWeight: 700, whiteSpace: "nowrap",
                }}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {entry.paxList.map((pax, i) => {
            const used = entry.usedCosts[i] ?? 0;
            const r = real[i] ?? 0;
            const diff = used - r;
            const off = Math.abs(diff) > PRICE_MISMATCH_TOLERANCE_USD;
            return (
              <tr key={pax} style={{ background: off ? "#FEE2E2" : "transparent", verticalAlign: "top" }}>
                <td style={{ padding: "3px 6px", color: "#475569", whiteSpace: "nowrap" }}>{pax} pax</td>
                <td style={{ padding: "3px 6px", minWidth: 150 }}>
                  <WorkingsCell w={entry.usedWorkings?.[i]} authoritative={used} />
                </td>
                <td style={{ padding: "3px 6px", minWidth: 150 }}>
                  <WorkingsCell w={realWorkings?.[i]} authoritative={r} />
                </td>
                <td
                  style={{
                    padding: "3px 6px", textAlign: "right", fontWeight: 700, whiteSpace: "nowrap",
                    color: off ? "#DC2626" : "#94A3B8",
                  }}
                >
                  {off ? `${diff > 0 ? "+" : "−"}${fmtUSD(Math.abs(diff))}` : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The comparison itself: one block per contributing selection, each a small
 * table of pax column → used price / real price / difference.
 */
function VerifyEntryBlock({ entry, result, loading, onRetry }: { entry: VerifyEntry; result?: VerifyResult; loading: boolean; onRetry?: () => void }) {
  const real = result?.realCosts ?? null;
  const status: VerifyStatus = loading ? "loading" : (result?.status ?? "idle");
  const mismatch = status === "mismatch";

  return (
    <div
      style={{
        border: `1px solid ${mismatch ? "#FCA5A5" : status === "unavailable" ? "#FDE68A" : "#E2E8F0"}`,
        borderRadius: 8,
        background: mismatch ? "#FEF2F2" : status === "unavailable" ? "#FFFBEB" : "#F8FAFC",
        padding: 8,
      }}
    >
      <div style={{ fontSize: 10.5, fontWeight: 700, color: "#334155", marginBottom: 2 }}>
        {entry.label}
        {entry.isManual && (
          <span style={{ marginLeft: 6, fontWeight: 600, color: "#B45309" }}>manual override</span>
        )}
      </div>
      <div style={{ fontSize: 9.5, color: "#64748B", marginBottom: 6 }}>
        Real price source: {entry.sourceNote}
      </div>

      {status === "loading" && (
        <div style={{ fontSize: 11, color: "#64748B", display: "flex", alignItems: "center", gap: 6 }}>
          <Loader2 size={12} style={{ animation: "spin 1s linear infinite" }} />
          Reading the item's current price…
        </div>
      )}

      {status === "unavailable" && (
        <div style={{ fontSize: 10.5, color: "#92400E" }}>
          <div>
            <strong>Couldn't compare:</strong>{" "}
            {UNAVAILABLE_REASON_TEXT[result?.reason ?? "calc-error"]}
          </div>
          <div style={{ marginTop: 4 }}>
            This is <strong>not</strong> a mismatch — the sheet's own figure is unchanged.
          </div>
          {onRetry && RETRYABLE_REASONS.has(result?.reason ?? "calc-error") && (
            <button
              type="button"
              onClick={onRetry}
              style={{
                marginTop: 6, fontSize: 10.5, fontWeight: 700, color: "#1D4ED8",
                background: "none", border: "none", padding: 0, cursor: "pointer", textDecoration: "underline",
              }}
            >
              Try again
            </button>
          )}
        </div>
      )}

      {(status === "match" || status === "mismatch") && real && entry.usedWorkings && (
        <TransportWorkingsTable entry={entry} real={real} realWorkings={result?.realWorkings} />
      )}

      {(status === "match" || status === "mismatch") && real && !entry.usedWorkings && (
        <div style={{ maxHeight: 190, overflowY: "auto", overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 10.5 }}>
            <thead>
              <tr>
                {["Pax", "Used in Sheet", "Real Price", "Diff"].map((h, i) => (
                  <th
                    key={h}
                    style={{
                      textAlign: i === 0 ? "left" : "right",
                      padding: "2px 6px",
                      borderBottom: "1px solid #CBD5E1",
                      color: "#475569",
                      fontWeight: 700,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {entry.paxList.map((pax, i) => {
                const used = entry.usedCosts[i] ?? 0;
                const r = real[i] ?? 0;
                const diff = used - r;
                const off = Math.abs(diff) > PRICE_MISMATCH_TOLERANCE_USD;
                return (
                  <tr key={pax} style={{ background: off ? "#FEE2E2" : "transparent" }}>
                    <td style={{ padding: "2px 6px", color: "#475569", whiteSpace: "nowrap" }}>{pax} pax</td>
                    <td style={{ padding: "2px 6px", textAlign: "right", fontWeight: 700, color: "#0F172A", whiteSpace: "nowrap" }}>
                      {fmtUSD(used)}
                    </td>
                    <td style={{ padding: "2px 6px", textAlign: "right", color: "#0F172A", whiteSpace: "nowrap" }}>
                      {fmtUSD(r)}
                    </td>
                    <td
                      style={{
                        padding: "2px 6px",
                        textAlign: "right",
                        fontWeight: 700,
                        whiteSpace: "nowrap",
                        color: off ? "#DC2626" : "#94A3B8",
                      }}
                    >
                      {off ? `${diff > 0 ? "+" : "−"}${fmtUSD(Math.abs(diff))}` : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {(status === "match" || status === "mismatch") && real && (
        <div
          style={{
            marginTop: 6,
            fontSize: 10.5,
            fontWeight: 600,
            color: mismatch ? "#DC2626" : "#16A34A",
            display: "flex",
            alignItems: "center",
            gap: 4,
          }}
        >
          {mismatch ? (
            <>
              <AlertTriangle size={12} />
              Off by up to {fmtUSD(maxDelta(entry.usedCosts, real))} per person
            </>
          ) : (
            <>
              <CheckCircle2 size={12} />
              Matches the item's current price
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** The popover's contents — only mounted while the popover is open, so only then does it listen for results. */
function PriceVerifyBody({ entries, store }: { entries: VerifyEntry[]; store: VerifyStoreApi | null }) {
  useVerifyVersion(store);
  return (
    <>
      <div style={{ fontSize: 12, fontWeight: 700, color: "#0F172A", marginBottom: 2 }}>
        Verify Pricing
      </div>
      <div style={{ fontSize: 10.5, color: "#64748B", marginBottom: 8 }}>
        What this row charges, against the item's price as it stands right now.
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {entries.map((e) => (
          <VerifyEntryBlock
            key={e.key}
            entry={e}
            result={store?.getResult(e)}
            loading={!!store?.isPending(e.key)}
            onRetry={store ? () => store.recheck([e]) : undefined}
          />
        ))}
      </div>
    </>
  );
}

/**
 * The icon shown on a row's label cell, and the popover behind it.
 * Opening the popover triggers the lookup for that row only.
 */
function PriceVerifyPopover({ entries }: { entries: VerifyEntry[] }) {
  const store = React.useContext(VerifyStoreContext);
  const [open, setOpen] = useState(false);

  // The snapshot is a primitive string, so this icon only re-renders when ITS
  // status actually changes — not on every result elsewhere in the sheet.
  const status = useSyncExternalStore<VerifyStatus>(
    store ? store.subscribe : NOOP_SUBSCRIBE,
    () => (store ? rowStatusOf(entries, store) : "idle"),
    () => "idle",
  );

  // Resolve on open rather than on mount — otherwise simply rendering the
  // sheet would fire a request for every row on the page.
  useEffect(() => {
    if (open && store) store.resolve(entries);
  }, [open, store, entries]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={STATUS_UI[status].title}
          style={{
            background: "none", border: "none", cursor: "pointer", padding: 0,
            display: "inline-flex", alignItems: "center", flexShrink: 0,
          }}
        >
          <VerifyIcon status={status} />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        style={{
          // Transport shows two side-by-side workings per pax column, so it needs more room.
          width: entries.some((e) => e.usedWorkings) ? 600 : 360,
          maxWidth: "94vw", padding: 12, maxHeight: 460, overflowY: "auto",
        }}
      >
        <PriceVerifyBody entries={entries} store={store} />
      </PopoverContent>
    </Popover>
  );
}

/**
 * The Single Supplement row's Verify icon + popover.
 *
 * Not PriceVerifyPopover: that popover's body (VerifyEntryBlock) renders a
 * per-pax-column table ("Pax" / "1 pax" / "2 pax" …), which fits a row whose
 * cost scales with group size. Single Supplement isn't that — it's one flat
 * contribution per hotel — so this renders "Used" vs. "Current rate" per
 * hotel directly, plus the hotels that were left out and why. It still shares
 * the same VerifyStoreContext (cache, concurrency limit, retry, "Check
 * Pricing" sweep) as every other row — only the rendering differs.
 */
function SingleSupplementVerifyPopover({
  entries, excludedRows,
}: { entries: VerifyEntry[]; excludedRows: SingleSupplementBreakdownRow[] }) {
  const store = React.useContext(VerifyStoreContext);
  const [open, setOpen] = useState(false);

  const status = useSyncExternalStore<VerifyStatus>(
    store ? store.subscribe : NOOP_SUBSCRIBE,
    () => (store ? rowStatusOf(entries, store) : "idle"),
    () => "idle",
  );

  // Resolve on open rather than on mount — see PriceVerifyPopover.
  useEffect(() => {
    if (open && store) store.resolve(entries);
  }, [open, store, entries]);

  const hasAnything = entries.length > 0 || excludedRows.length > 0;
  if (!hasAnything) return null;

  const title =
    entries.length === 0
      ? "No hotel currently contributes to the Single Supplement — click for details"
      : STATUS_UI[status].title;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={title}
          style={{
            background: "none", border: "none", cursor: "pointer", padding: 0,
            display: "inline-flex", alignItems: "center", flexShrink: 0,
          }}
        >
          <VerifyIcon status={entries.length > 0 ? status : "unavailable"} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" style={{ width: 420, maxWidth: "94vw", padding: 12, maxHeight: 460, overflowY: "auto" }}>
        <SingleSupplementVerifyBody entries={entries} excludedRows={excludedRows} store={store} />
      </PopoverContent>
    </Popover>
  );
}

/** The popover's contents — only mounted while open, so only then does it subscribe to results. */
function SingleSupplementVerifyBody({
  entries, excludedRows, store,
}: { entries: VerifyEntry[]; excludedRows: SingleSupplementBreakdownRow[]; store: VerifyStoreApi | null }) {
  useVerifyVersion(store);

  return (
    <>
      <div style={{ fontSize: 12, fontWeight: 700, color: "#0F172A", marginBottom: 2 }}>
        Verify Single Supplement
      </div>
      <div style={{ fontSize: 10.5, color: "#64748B", marginBottom: 8 }}>
        Each contributing hotel's supplement, against that hotel's rate card as it stands right now.
      </div>

      {entries.length === 0 && (
        <div style={{ fontSize: 11, color: "#64748B", marginBottom: excludedRows.length > 0 ? 10 : 0 }}>
          No hotel currently contributes to the Single Supplement.
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {entries.map((e) => {
          const result = store?.getResult(e);
          const loading = !!store?.isPending(e.key);
          const status: VerifyStatus = loading ? "loading" : result?.status ?? "idle";
          const mismatch = status === "mismatch";
          const used = e.usedCosts[0] ?? 0;
          const real = result?.realCosts?.[0] ?? null;

          return (
            <div
              key={e.key}
              style={{
                border: `1px solid ${mismatch ? "#FCA5A5" : status === "unavailable" ? "#FDE68A" : "#E2E8F0"}`,
                borderRadius: 8,
                background: mismatch ? "#FEF2F2" : status === "unavailable" ? "#FFFBEB" : "#F8FAFC",
                padding: 8,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                <div style={{ fontSize: 10.5, fontWeight: 700, color: "#334155" }}>{e.label}</div>
                <VerifyIcon status={status} />
              </div>
              <div style={{ fontSize: 9.5, color: "#64748B", marginTop: 2, marginBottom: 6 }}>
                {e.sourceNote}
              </div>

              {status === "loading" && (
                <div style={{ fontSize: 11, color: "#64748B", display: "flex", alignItems: "center", gap: 6 }}>
                  <Loader2 size={12} style={{ animation: "spin 1s linear infinite" }} />
                  Reading this hotel's current rate…
                </div>
              )}

              {status === "unavailable" && (
                <div style={{ fontSize: 10.5, color: "#92400E" }}>
                  <div>
                    <strong>Couldn't compare:</strong> {UNAVAILABLE_REASON_TEXT[result?.reason ?? "calc-error"]}
                  </div>
                  <div style={{ marginTop: 4 }}>
                    This is <strong>not</strong> a mismatch — the sheet's own figure is unchanged.
                  </div>
                  {result && RETRYABLE_REASONS.has(result.reason ?? "calc-error") && (
                    <button
                      type="button"
                      onClick={() => store?.recheck([e])}
                      style={{
                        marginTop: 6, fontSize: 10.5, fontWeight: 700, color: "#1D4ED8",
                        background: "none", border: "none", padding: 0, cursor: "pointer", textDecoration: "underline",
                      }}
                    >
                      Try again
                    </button>
                  )}
                </div>
              )}

              {(status === "match" || status === "mismatch") && real != null && (
                <div style={{ display: "flex", alignItems: "baseline", gap: 12, fontSize: 11, flexWrap: "wrap" }}>
                  <span>Used: <strong style={{ color: "#0F172A" }}>{fmtUSD(used)}</strong></span>
                  <span>Current rate: <strong style={{ color: "#0F172A" }}>{fmtUSD(real)}</strong></span>
                  <span style={{ fontWeight: 700, color: mismatch ? "#DC2626" : "#16A34A", display: "inline-flex", alignItems: "center", gap: 4 }}>
                    {mismatch ? (
                      <>
                        <AlertTriangle size={12} />
                        Off by {fmtUSD(Math.abs(used - real))}
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={12} />
                        Matches
                      </>
                    )}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {excludedRows.length > 0 && (
        <>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#0F172A", marginTop: entries.length > 0 ? 10 : 0, marginBottom: 4 }}>
            Left out ({excludedRows.length})
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {excludedRows.map((r) => (
              <div key={`${r._dayIndex}-${r._selIndex}`} style={{ fontSize: 10.5, color: "#64748B" }}>
                <strong style={{ color: "#0F172A" }}>Day {r.dayNumber} — {r.vendorName}:</strong> {r.reason}
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

/**
 * The Tour Leader Hotel row's "manual Nepalese Tour Leader room price"
 * control (pencil icon + popover). Some properties charge a fixed,
 * separately negotiated rate for a Nepalese Tour Leader instead of the
 * group's own room-price tiers — this lets someone type that rate in for a
 * specific hotel/day, overriding computeTourLeaderHotelCosting's normal
 * room-tier lookup for that one row (see ResolvePricing.ts). Clearing it
 * reverts to the auto calculation.
 */
function TourLeaderPriceOverridePopover({
  value, onSave, variant = "hotel",
}: { value: number | null; onSave: (value: number | null) => void; variant?: "hotel" | "item" }) {
  const [open, setOpen] = useState(false);
  const isItem = variant === "item";
  const [draft, setDraft] = useState<string>(value != null ? String(value) : "");
  const isOverridden = value != null;

  // Re-seed the draft from the current value every time the popover opens,
  // so a previous unsaved edit never leaks into the next time it's opened.
  useEffect(() => {
    if (open) setDraft(value != null ? String(value) : "");
  }, [open, value]);

  const parsed = draft.trim() === "" ? null : Number(draft);
  const canSave = draft.trim() === "" ? false : Number.isFinite(parsed) && (parsed as number) >= 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={
            isItem
              ? (isOverridden
                  ? `Tour Leader price manually set to ${fmtUSD(value!)} per leader — click to change or clear`
                  : "Set a custom Tour Leader price for this item (overrides the auto-assigned price)")
              : (isOverridden
                  ? `Nepalese Tour Leader room price manually set to ${fmtUSD(value!)} — click to change or clear`
                  : "Set a fixed Nepalese Tour Leader room price for this hotel (overrides the auto room-price calculation)")
          }
          style={{
            background: "none", border: "none", cursor: "pointer", padding: 0,
            display: "inline-flex", alignItems: "center", flexShrink: 0,
          }}
        >
          <Pencil size={12} style={{ color: isOverridden ? "#B45309" : "#94A3B8" }} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" style={{ width: 270, maxWidth: "94vw", padding: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: "#0F172A", marginBottom: 4 }}>
          {isItem ? "Tour Leader Price (per leader)" : "Nepalese Tour Leader Room Price"}
        </div>
        <div style={{ fontSize: 10.5, color: "#64748B", marginBottom: 8, lineHeight: 1.4 }}>
          {isItem
            ? "Set a custom price per tour leader to override the auto-assigned price for this item. It is multiplied by the number of tour leaders and still split across the group's pax columns the same way."
            : "Some properties charge a fixed rate for a Nepalese Tour Leader instead of the group's own room rate. Set it here to override the auto-calculated price for this hotel — it's still split across the group's pax columns the same way."}
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 12, color: "#475569" }}>$</span>
          <input
            type="number"
            min={0}
            step="0.01"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={isItem ? "Auto (assigned price)" : "Auto (room price)"}
            style={{ flex: 1, fontSize: 12, padding: "4px 6px", border: "1px solid #CBD5E1", borderRadius: 4 }}
          />
        </label>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 10 }}>
          {isOverridden && (
            <button
              type="button"
              onClick={() => { onSave(null); setOpen(false); }}
              style={{ fontSize: 11, fontWeight: 600, color: "#64748B", background: "none", border: "none", cursor: "pointer" }}
            >
              Clear (use auto)
            </button>
          )}
          <button
            type="button"
            onClick={() => { if (canSave) { onSave(parsed as number); setOpen(false); } }}
            disabled={!canSave}
            style={{
              fontSize: 11, fontWeight: 700, color: "#fff",
              background: canSave ? "#2563EB" : "#94A3B8",
              border: "none", borderRadius: 4, padding: "4px 12px",
              cursor: canSave ? "pointer" : "default",
            }}
          >
            Save
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Title-bar "Check Pricing" button + summary. A component of its own so the
 * sweep's progress re-renders THIS and nothing else on the sheet.
 */
function VerifyToolbar({ store, entries }: { store: VerifyStoreApi; entries: VerifyEntry[] }) {
  useVerifyVersion(store);
  if (entries.length === 0) return null;

  let checkedCount = 0;
  let mismatchCount = 0;
  let unavailableCount = 0;
  const reasons: Partial<Record<UnavailableReason, number>> = {};
  for (const e of entries) {
    const r = store.getResult(e);
    if (!r) continue;
    checkedCount++;
    if (r.status === "mismatch") mismatchCount++;
    if (r.status === "unavailable") {
      unavailableCount++;
      const reason = r.reason ?? "calc-error";
      reasons[reason] = (reasons[reason] ?? 0) + 1;
    }
  }
  const unavailableDetail = (Object.entries(reasons) as [UnavailableReason, number][])
    .map(([reason, n]) => `${n} ${UNAVAILABLE_REASON_SHORT[reason]}`)
    .join(" · ");
  const busy = store.isBusy();

  return (
    <span style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 400, letterSpacing: "normal" }}>
      {checkedCount > 0 && (
        <span style={{ fontSize: 11, display: "flex", alignItems: "center", gap: 8 }}>
          {mismatchCount > 0 ? (
            <span style={{ color: "#FCA5A5", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 4 }}>
              <AlertTriangle size={12} />
              {mismatchCount} row{mismatchCount === 1 ? "" : "s"} differ from current pricing
            </span>
          ) : unavailableCount < checkedCount ? (
            <span style={{ color: "#86EFAC", fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 4 }}>
              <CheckCircle2 size={12} />
              All checked rows match
            </span>
          ) : null}
          {unavailableCount > 0 && (
            <span
              style={{ color: "#FDE68A", display: "inline-flex", alignItems: "center", gap: 4 }}
              title={`Not a mismatch — these could not be compared. ${unavailableDetail}. Open a row's icon for the reason.`}
            >
              <HelpCircle size={12} />
              {unavailableCount} couldn't be checked ({unavailableDetail})
            </span>
          )}
        </span>
      )}
      <button
        type="button"
        onClick={() => {
          // Re-checking should actually re-read the server, not replay
          // whatever was cached from the last sweep.
          const isRecheck = checkedCount > 0;
          if (isRecheck) clearVerifyCache();
          void store.resolveAll(entries, isRecheck);
        }}
        disabled={busy}
        title="Compare every row against each item's current vendor/service price"
        style={{
          background: busy ? "#334155" : "#2563EB",
          color: "#fff", border: "none", borderRadius: 4,
          padding: "3px 10px", fontSize: 11, fontWeight: 700,
          fontFamily: "Calibri, Arial, sans-serif",
          cursor: busy ? "default" : "pointer",
          display: "inline-flex", alignItems: "center", gap: 5,
          whiteSpace: "nowrap",
        }}
      >
        {busy ? (
          <>
            <Loader2 size={12} style={{ animation: "spin 1s linear infinite" }} />
            Checking…
          </>
        ) : (
          <>
            <Scale size={12} />
            {checkedCount > 0 ? "Re-check Pricing" : "Check Pricing"}
          </>
        )}
      </button>
    </span>
  );
}

/**
 * One editable price cell — used for "guide transport" rows. Click the amount
 * to type a new per-person price for THIS pax column (saved as a manual
 * override, same mechanism as the guide/flight cell overrides). "Reset" clears
 * the override so the column goes back to the calculated price.
 */
function EditableCostCell({
  value, paxLabel, edited, breakdown, onSave, noun = "Guide transport",
}: {
  value: number;
  paxLabel: number;
  edited: boolean;
  breakdown?: string[];
  onSave: (value: number | null) => void;
  /** What kind of row this is — shown in the popover text. Defaults to the original guide-transport wording. */
  noun?: string;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string>(String(value ?? 0));

  // Re-seed from the current value each time the popover opens so an
  // abandoned edit never leaks into the next one.
  useEffect(() => {
    if (open) setDraft(String(Number.isFinite(value) ? Math.round(value * 100) / 100 : 0));
  }, [open, value]);

  const parsed = draft.trim() === "" ? NaN : Number(draft);
  const canSave = Number.isFinite(parsed) && parsed >= 0;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          title={edited ? "Manually edited — click to change or reset" : "Click to edit this price"}
          style={{
            background: edited ? "#FEF3C7" : "transparent",
            border: "none",
            borderBottom: `1px dashed ${edited ? "#B45309" : "#94A3B8"}`,
            borderRadius: 2,
            color: "inherit",
            cursor: "pointer",
            font: "inherit",
            padding: "0 2px",
            width: "100%",
            textAlign: "right",
          }}
        >
          {fmtUSD(value ?? 0)}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" style={{ width: 260, maxWidth: "94vw", padding: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: "#0F172A", marginBottom: 4 }}>
          Edit price — {paxLabel} pax
        </div>
        <div style={{ fontSize: 10.5, color: "#64748B", marginBottom: 8, lineHeight: 1.4 }}>
          {noun} price per person for the {paxLabel}-pax column. This replaces the calculated rate for this column only.
        </div>
        {breakdown && breakdown.length > 0 && (
          <div style={{ fontSize: 10, color: "#64748B", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 4, padding: "4px 6px", marginBottom: 8, lineHeight: 1.4 }}>
            {breakdown.map((line, li) => <div key={li}>{line}</div>)}
          </div>
        )}
        <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ fontSize: 12, color: "#475569" }}>$</span>
          <input
            type="number"
            min={0}
            step="0.01"
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && canSave) { onSave(parsed); setOpen(false); } }}
            style={{ flex: 1, fontSize: 12, padding: "4px 6px", border: "1px solid #CBD5E1", borderRadius: 4 }}
          />
        </label>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 10 }}>
          {edited && (
            <button
              type="button"
              onClick={() => { onSave(null); setOpen(false); }}
              style={{ fontSize: 11, fontWeight: 600, color: "#64748B", background: "none", border: "none", cursor: "pointer" }}
            >
              Reset (use calculated)
            </button>
          )}
          <button
            type="button"
            onClick={() => { if (canSave) { onSave(parsed); setOpen(false); } }}
            disabled={!canSave}
            style={{
              fontSize: 11, fontWeight: 700, color: "#fff",
              background: canSave ? "#2563EB" : "#94A3B8",
              border: "none", borderRadius: 4, padding: "4px 12px",
              cursor: canSave ? "pointer" : "default",
            }}
          >
            Save
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function DataRow({
  label, costs, paxList, alt, indent,
  onDeleteCell, hoveredCellIdx, onHoverCell,
  onRemoveRow, rowHovered, onRowHover,
  comment, extraCols = 0, breakdowns, verify,
  soloFirstColumn, priceOverride, subIndent, actionSlot,
  onEditCell, editedCols, editNoun,
}: {
  label: string;
  costs: number[];
  paxList: number[];
  alt?: boolean;
  indent?: boolean;
  /** Indents the label one level further — for a row that is an add-on to the row above it (a hotel's meal/extra). */
  subIndent?: boolean;
  /**
   * Admin-only "Action" column. `undefined` = this row has no action cell
   * (the column isn't shown, or the row isn't editable); anything else
   * (including `null`) renders the trailing cell, with `null` leaving it empty.
   */
  actionSlot?: React.ReactNode;
  onDeleteCell?: (paxIdx: number) => void;
  /**
   * Optional: makes every pax cell of this row click-to-edit (guide-transport
   * rows). `value` is the new per-person price for that column, or `null` to
   * clear the manual override and fall back to the calculated price.
   */
  onEditCell?: (paxIdx: number, value: number | null) => void;
  /** Parallel to `costs`: true where the column currently holds a manual override (highlighted in the editable cell). */
  editedCols?: boolean[];
  /** Wording for the editable-row hint/popover. Defaults to "Guide transport" (the original use). */
  editNoun?: string;
  hoveredCellIdx?: number | null;
  onHoverCell?: (paxIdx: number | null) => void;
  /** Optional: shows a trash button on the label cell that removes the whole row (affects every column). */
  onRemoveRow?: () => void;
  rowHovered?: boolean;
  onRowHover?: (v: boolean) => void;
  /** Number of blank cosmetic columns to pad out after the real pax columns (see MIN_DISPLAY_COLS). */
  extraCols?: number;
  /**
   * Optional: this row's cost is the SAME per-person figure regardless of
   * group size (e.g. a flat airline fare — it isn't divided by pax like
   * transport or hotel rows are), so `costs` holds the identical number
   * repeated across every pax column. Rather than showing that same number
   * in every column (misleading — it reads as if the price scales with
   * group size), only the 1-pax column renders a value; the rest are left
   * blank.
   */
  soloFirstColumn?: boolean;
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
  /** Optional: shows the "Verify Pricing" icon/popover on this row — see PriceVerifyPopover. */
  verify?: VerifyEntry[];
  /**
   * Optional: shows the Tour Leader manual room-price override control
   * (pencil icon) on this row's label cell — see TourLeaderPriceOverridePopover.
   * `onSave` present = editable popover; `onSave` omitted (read-only sheet) =
   * a static, non-interactive indicator shown only when `value` is set, so a
   * read-only viewer can still see a hotel has a manual price without being
   * able to change it.
   */
  priceOverride?: { value: number | null; onSave?: (value: number | null) => void; variant?: "hotel" | "item" };
}) {
  const s = alt ? STYLE.alt : STYLE.white;

  return (
    <tr>
      <td
        onMouseEnter={() => onRemoveRow && onRowHover?.(true)}
        onMouseLeave={() => onRemoveRow && onRowHover?.(false)}
        style={{
          width: LAYOUT.labelW, minWidth: LAYOUT.labelW, height: ROW_H, minHeight: ROW_H,
          padding: `0 5px 0 ${5 + (subIndent ? 32 : indent ? 16 : 4)}px`,
          border: `1px solid ${s.border}`,
          background: s.bg, color: s.text,
          fontSize: 11, fontFamily: "Calibri, Arial, sans-serif",
          textAlign: "left", whiteSpace: "nowrap", overflow: "hidden",
          verticalAlign: "middle", boxSizing: "border-box",
        }}
      >
        {/* The flex layout lives on this inner div, never on the <td> itself:
            the table is `table-layout: fixed` with a <colgroup>, and a cell set
            to `display: flex` leaves the table formatting context entirely, so
            the label column stops lining up with the header and every other
            row. Keep the <td> a real table-cell. */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, width: "100%", minWidth: 0 }}>
        <span title={label} style={{ flex: "1 1 auto", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
          {onEditCell && (
            <span
              title={`${editNoun ?? "Guide transport"} — click any price in this row to edit it`}
              style={{ display: "inline-flex", alignItems: "center", color: "#2563EB" }}
            >
              <Pencil size={12} />
            </span>
          )}
          {verify && verify.length > 0 && <PriceVerifyPopover entries={verify} />}
          {priceOverride && (
            priceOverride.onSave ? (
              <TourLeaderPriceOverridePopover value={priceOverride.value} onSave={priceOverride.onSave} variant={priceOverride.variant} />
            ) : priceOverride.value != null ? (
              <span
                title={priceOverride.variant === "item"
                  ? `Tour Leader price manually set to ${fmtUSD(priceOverride.value)} per leader`
                  : `Nepalese Tour Leader room price manually set to ${fmtUSD(priceOverride.value)}`}
                style={{ display: "inline-flex", alignItems: "center" }}
              >
                <Pencil size={12} style={{ color: "#B45309" }} />
              </span>
            ) : null
          )}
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
          {soloFirstColumn && i !== 0 ? null : onEditCell ? (
            <EditableCostCell
              value={costs[i] ?? 0}
              paxLabel={paxList[i]}
              edited={!!editedCols?.[i]}
              breakdown={breakdowns?.[i]}
              onSave={(v) => onEditCell(i, v)}
              noun={editNoun}
            />
          ) : hoveredCellIdx === i && onDeleteCell ? (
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
      {actionSlot !== undefined && (
        <td
          className="print:hidden"
          style={{
            width: ACTION_W, minWidth: ACTION_W, height: ROW_H, minHeight: ROW_H,
            padding: "0 4px", border: `1px solid ${s.border}`, background: s.bg,
            textAlign: "center", verticalAlign: "middle", boxSizing: "border-box",
          }}
        >
          {actionSlot}
        </td>
      )}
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
  comment?: { itineraryId: string; itemType: ItineraryCommentItemType; itemLabel: string; readOnly?: boolean; itemKey?: string };
}) {
  return (
    <tr>
      <td
        colSpan={colCount + 1 + extraCols + LAYOUT.actionCols}
        style={{
          height: ROW_H + 2, padding: "0 8px",
          background: STYLE.section.bg, color: STYLE.section.text,
          fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700,
          border: `1px solid ${STYLE.section.border}`,
          verticalAlign: "middle", textTransform: "uppercase", letterSpacing: "0.04em",
        }}
      >
        {/* Flex goes on an inner div, not the <td> — see DataRow above. On a
            colSpan cell a flex display also breaks the span itself, so the
            section bar stopped reaching across the sheet. */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, width: "100%" }}>
        <span>{label}</span>
        {comment && (
          <span style={{ textTransform: "none", letterSpacing: "normal" }}>
            <CommentPopover
              itineraryId={comment.itineraryId}
              disabled={comment.readOnly}
              target={{
                targetType: "costing_item",
                itemType: comment.itemType,
                itemKey: comment.itemKey ?? SECTION_COMMENT_KEY,
                itemLabel: comment.itemLabel,
              }}
            />
          </span>
        )}
        </div>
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
  /**
   * With `forcePax`: show only that pax size's column (4 pax → just the "4" column). The figures are the same as on the
   * full sheet. Read-only sheets only — ignored when the sheet is editable, as its edits are by column position.
   */
  onlyForcePaxColumn?: boolean;
  onDeleteGuideCell?: (item: LineItem, paxIdx: number) => void;
  /**
   * Guide-transport rows: set (or, with `null`, clear) the manual price of one pax column.
   * Only offered on an editable (non-readOnly) sheet.
   */
  onSetGuideCellPrice?: (item: LineItem, paxIdx: number, value: number | null) => void;
  /** Guide-transport rows: remove the whole guide from the itinerary. Only offered to Super Admin on an editable sheet. */
  onRemoveGuide?: (item: LineItem) => void;
  /**
   * Local Transport rows (Transportation section): set (or, with `null`, clear) the manual
   * price of one pax column. Only offered on an editable (non-readOnly) sheet.
   */
  onSetTransportCellPrice?: (item: LineItem, paxIdx: number, value: number | null) => void;
  /**
   * Partner Inbound rows: set (or, with `null`, clear) the manual price of one pax column.
   * Only offered to Super Admin on an editable (non-readOnly) sheet.
   */
  onSetPartnerInboundCellPrice?: (item: LineItem, paxIdx: number, value: number | null) => void;
  /** Live guide-transport flag per guide service id — see buildPricing's `guideTransportById`. */
  guideTransportById?: Record<string, boolean>;
  /** Flights: hover a cost and click ✕ to set that pax column to $0 (persisted as `_pricingOverrides` on the airline selection). */
  onDeleteAirlineCell?: (item: LineItem, paxIdx: number) => void;
  /**
   * Flights: removes one flight ticket (one row) from the itinerary entirely.
   * Only offered to Super Admin / Admin users on an editable sheet — it adds
   * an "Action" column next to the Flights / Additional Costing rows. Omit to
   * hide the column for everyone.
   */
  onRemoveAirline?: (item: LineItem) => void;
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
  /**
   * Sets (or, passed `null`, clears) a manual Nepalese Tour Leader room price
   * for the hotel behind a Tour Leader Hotel row, overriding the auto
   * room-price calculation for that hotel/day — see
   * TourLeaderPriceOverridePopover and computeTourLeaderHotelCosting's
   * `_tourLeaderManualRoomPrice`. Omit (or pass nothing) to render the
   * control read-only.
   */
  onSetTourLeaderRoomPrice?: (line: TourLeaderHotelLine, value: number | null) => void;
  /**
   * Sets (or, passed `null`, clears) a custom per-tour-leader price for a
   * Tour Leader Permit / Airline / Activity Supplier row, overriding the
   * auto-assigned unit price — see computeTourLeaderItemsCosting's
   * `_tourLeaderManualUnitPrice`. Omit to render the control read-only.
   */
  onSetTourLeaderItemPrice?: (line: TourLeaderItemLine, value: number | null) => void;
}

export function PricingSheet({ itinerary, nprPerUsd, agentNames, readOnly = false, forcePax, onDeleteGuideCell, onSetGuideCellPrice, onRemoveGuide, onSetTransportCellPrice, onSetPartnerInboundCellPrice, guideTransportById, onDeleteAirlineCell, onRemoveAirline, onDeleteTourLeaderLine, onDeleteTourLeaderCell, onSetTourLeaderRoomPrice, onSetTourLeaderItemPrice, onlyForcePaxColumn = false }: PricingSheetProps) {
  const isAdminTier = useIsAdminTier();
  const isSuperAdmin = useIsSuperAdmin();
  const [hoveredGuideCell, setHoveredGuideCell] = useState<[number, number] | null>(null);
  const [hoveredGuideRowRemove, setHoveredGuideRowRemove] = useState<number | null>(null);
  const [hoveredAirlineCell, setHoveredAirlineCell] = useState<[number, number] | null>(null);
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
  //
  // Was previously `fetch('/api/settings/financial-policy')` — a route
  // that doesn't exist on this Next.js app (there is no /api directory
  // here at all; the real backend lives at NEXT_PUBLIC_API_URL). That
  // fetch always 404'd, was silently swallowed by the empty .catch(), and
  // vatRate stayed null forever — meaning every Guide/Staff line on this
  // sheet has always been priced off the hardcoded 13% fallback below,
  // never the real Settings → Financial Policy value. useFinancialPolicy()
  // is the same hook the rest of the app already uses correctly (it goes
  // through apiClient to the real backend), so this makes the sheet agree
  // with everywhere else VAT is read from.
  const { data: financialPolicy } = useFinancialPolicy();
  const vatRate = financialPolicy?.vatRate ?? null;

  // buildPricing() walks every selection and computes every pax column plus its
  // cost-breakdown text, so it must NOT run on every render — hovering a cell
  // (hoveredGuideCell etc.) re-renders this component on every mouse move.
  // `agentNames` is compared by content so a fresh-but-equal array from the
  // parent doesn't rebuild the sheet either. Parents replace `itinerary`
  // immutably on every edit, so its identity is a safe cache key.
  const agentKey = agentNames.join("\u0001");
  const fullPricing = useMemo(
    () => buildPricing(itinerary, nprPerUsd, agentNames, undefined, vatRate ?? 13, forcePax, guideTransportById),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itinerary, nprPerUsd, agentKey, vatRate, forcePax, guideTransportById],
  );
  // The one column to show (the booking's own pax size), or null for every column.
  const onlyColumn = onlyForcePaxColumn && readOnly && forcePax ? fullPricing.paxList.length - 1 : null;
  const pricing = useMemo(
    () => (onlyColumn === null ? fullPricing : pickPaxColumn(fullPricing, onlyColumn)),
    [fullPricing, onlyColumn],
  );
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
    sectionTotal(pricing.activitySuppliers, i) +
    sectionTotal(pricing.partnerInbound, i)
  );

  const storedGitFit = (itinerary as any).gitFitType?.toLowerCase();
  const gitFitType: GitFitType =
    storedGitFit === "git" || storedGitFit === "fit" || storedGitFit === "nett"
      ? (storedGitFit as GitFitType)
      : (groupSize > 6 ? "git" : "fit");
  // buildSingleSupplementBreakdown() is the itemized version of the old
  // computeSingleSupplement() — same `.total`, plus one row per hotel
  // selection (included or not, with why) so the row's Verify icon can show
  // exactly which hotels were used, compare each against its current rate,
  // and list what was left out.
  const singleSupBreakdown = useMemo(
    () => buildSingleSupplementBreakdown(itinerary.days ?? [], nprPerUsd, gitFitType, agentNames),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itinerary, nprPerUsd, gitFitType, agentKey],
  );
  const singleSup = singleSupBreakdown.total;
  // Partner Inbound day items carry their own single supplement (entered in the
  // item's dropdown). `singleSup` is the GRAND total (hotels + Partner Inbound) —
  // the same figure the invoice / PDF use. The sheet shows it as three rows:
  //   Single Supplement                    → hotels only
  //   Partner Inbound Single Supplement    → sum of the Partner Inbound items
  //   Total Single Supplement              → the two added together
  // The two extra rows only appear when a Partner Inbound item contributes.
  const partnerInboundSingleSup = Math.round((singleSupBreakdown.partnerInboundTotal || 0) * 100) / 100;
  const hotelSingleSup = Math.round((singleSup - partnerInboundSingleSup) * 100) / 100;
  const hasPartnerInboundSingleSup = partnerInboundSingleSup > 0;
  const singleSupVerifyEntries = useMemo(
    () => buildSingleSupplementVerifyEntries(itinerary.days ?? [], singleSupBreakdown, nprPerUsd, gitFitType, agentNames),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itinerary, singleSupBreakdown, nprPerUsd, gitFitType, agentKey],
  );
  const singleSupExcludedRows = useMemo(
    () => singleSupBreakdown.rows.filter((r) => !r.included),
    [singleSupBreakdown],
  );

  // ── Markup → Final Quotes ────────────────────────────────────────────────
  // When enabled, the markup % is applied on top of each column's Total
  // (Sub Total + Tour Leader Cost) to derive that column's Final Quotes row.
  // e.g. markup 10%, Total col 1 = 100 → Final Quotes = 110; Total col 2 = 200 → Final Quotes = 220.
  // Rendered directly above Single Supplement, near the bottom of the sheet.
  // When the booking's itineraries have different markups, only each marked-up
  // itinerary's own items are marked up (see lib/booking-markup.ts).
  const markupRate = useMemo(() => createMarkupRateResolver(itinerary), [itinerary]);
  const hasMarkup: boolean = !!markupRate || (!!itinerary.hasMarkup && Number(itinerary.markupPercent) > 0);
  const markupPercent: number = !markupRate && hasMarkup ? Number(itinerary.markupPercent) : 0;
  const markupAppliedText: string = markupRate
    ? (itinerary.markupPackages as MarkupPackage[])
        .filter((p) => p.percent > 0)
        .map((p) => `${p.percent}% on ${p.title} only`)
        .join(", ")
    : `${markupPercent}%`;

  // ── Tour Leader hotel costing ───────────────────────────────────────────────
  const hasTourLeader: boolean = !!itinerary.hasTourLeader && (itinerary.tourLeaderRooms?.length ?? 0) > 0;
  const tourLeaderHotelLines: TourLeaderHotelLine[] = useMemo(
    () => hasTourLeader
      ? computeTourLeaderHotelCosting(itinerary.days ?? [], itinerary.tourLeaderRooms ?? [], nprPerUsd, gitFitType, agentNames, fullPricing.paxList)
          .map((l) => (onlyColumn === null ? l : { ...l, costs: [l.costs[onlyColumn] ?? 0] }))
      : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itinerary, hasTourLeader, nprPerUsd, gitFitType, agentKey, fullPricing, onlyColumn],
  );
  const tourLeaderHotelTotal = tourLeaderHotelLines.reduce((sum, l) => sum + l.totalUsd, 0);

  const hasTourLeaderCount: boolean = !!itinerary.hasTourLeader && (itinerary.tourLeaderCount ?? 0) > 0;
  const tourLeaderItemLines: TourLeaderItemLine[] = useMemo(
    () => hasTourLeaderCount
      ? computeTourLeaderItemsCosting(itinerary.days ?? [], itinerary.tourLeaderCount ?? 0, agentNames, fullPricing.paxList)
          .map((l) => (onlyColumn === null ? l : { ...l, costs: [l.costs[onlyColumn] ?? 0] }))
      : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [itinerary, hasTourLeaderCount, agentKey, fullPricing, onlyColumn],
  );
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

  // Markup amount per person in each column, on top of the green Total.
  const markupAmountByCol = paxList.map((_, i) => {
    if (!markupRate) return (grandTotals[i] + tourLeaderTotalPerPaxByCol[i]) * (markupPercent / 100);
    const rows = [
      pricing.transport, pricing.airlines, pricing.hotels, pricing.guides, pricing.permits,
      pricing.activities, pricing.activitySuppliers, pricing.partnerInbound,
    ].flat();
    return (
      rows.reduce((sum, r) => sum + (r.markupCosts?.[i] ?? 0), 0) +
      tourLeaderHotelLines.reduce((sum, l) => sum + (l.costs[i] ?? 0) * markupRate(l._dayIndex, "hotelSelections", l._selIndex), 0) +
      tourLeaderItemLines.reduce((sum, l) => sum + (l.costs[i] ?? 0) * markupRate(l._dayIndex, `${l._selectionType}Selections`, l._selIndex), 0)
    );
  });
  const finalQuoteByCol = paxList.map((_, i) =>
    markupRate
      ? grandTotals[i] + tourLeaderTotalPerPaxByCol[i] + markupAmountByCol[i]
      : (grandTotals[i] + tourLeaderTotalPerPaxByCol[i]) * (1 + markupPercent / 100),
  );

  // ── Price verification ────────────────────────────────────────────────
  // One store per rendered sheet, shared by every row's icon and by the
  // "Check Pricing" sweep, so a comparison resolved either way is visible
  // to the other and is never fetched twice.
  const [verifyStore] = useState(createVerifyStore);
  const allVerifyEntries = useMemo(
    () =>
      [
        ...pricing.transport,
        ...pricing.airlines,
        ...pricing.additionalAirlines,
        ...pricing.hotels,
        ...pricing.guides,
        ...pricing.permits,
        ...pricing.activities,
        ...pricing.activitySuppliers,
        ...pricing.partnerInbound,
      ].flatMap((item) => item.verify ?? []).concat(singleSupVerifyEntries),
    [pricing, singleSupVerifyEntries],
  );

  const hasTransport = pricing.transport.length > 0;
  const hasAirlines = pricing.airlines.length > 0;
  const hasAdditionalAirlines = pricing.additionalAirlines.length > 0;
  const hasHotels = pricing.hotels.length > 0;
  const hasGuides = pricing.guides.length > 0;
  const hasPermits = pricing.permits.length > 0;
  const hasActivities = pricing.activities.length > 0;
  const hasActivitySuppliers = pricing.activitySuppliers.length > 0;
  const hasPartnerInbound = pricing.partnerInbound.length > 0;
  const hasAny = hasTransport || hasAirlines || hasAdditionalAirlines || hasHotels || hasGuides || hasPermits || hasActivities || hasActivitySuppliers || hasPartnerInbound;

  // Admin-only "Action" column (remove a flight ticket). Never shown on a
  // read-only sheet (booking pages, locked itineraries) or to non-admins, and
  // hidden when printing.
  const canRemoveFlights = !readOnly && isAdminTier && !!onRemoveAirline;
  const showActionCol = canRemoveFlights && (hasAirlines || hasAdditionalAirlines);
  LAYOUT.actionCols = showActionCol ? 1 : 0;
  const flightActionSlot = (item: LineItem): React.ReactNode =>
    !showActionCol ? undefined : (
      <button
        type="button"
        onClick={() => {
          if (window.confirm(`Remove this flight from the itinerary?\n\n${item.label}\n\nThis deletes the ticket from the plan itself, not just from this sheet.`)) {
            onRemoveAirline?.(item);
          }
        }}
        title="Remove this flight (Super Admin / Admin only)"
        style={{
          background: "#FEE2E2", border: "1px solid #FCA5A5", borderRadius: 4, color: "#B91C1C",
          cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center",
          gap: 3, padding: "1px 6px", fontSize: 10, fontWeight: 700, fontFamily: "Calibri, Arial, sans-serif",
        }}
      >
        <Trash2 size={10} />
        Delete
      </button>
    );

  // Recompute the item-name column's width from every label this render is
  // about to show (see LAYOUT/computeLabelColumnWidth above) — must happen
  // before the JSX below, which reads LAYOUT.labelW for the <colgroup>/<th>
  // and (via DataRow/TotalRow) every row's label cell.
  LAYOUT.labelW = computeLabelColumnWidth([
    ...pricing.transport.map(i => i.label),
    ...pricing.airlines.map(i => i.label),
    ...pricing.additionalAirlines.map(i => i.label),
    ...pricing.hotels.map(i => i.label),
    ...pricing.guides.map(i => i.label),
    ...pricing.permits.map(i => i.label),
    ...pricing.activities.map(i => i.label),
    ...pricing.activitySuppliers.map(i => i.label),
    ...pricing.partnerInbound.map(i => i.label),
    ...tourLeaderHotelLines.map(l => `Day ${l.dayNumber} — ${l.vendorName}`),
    ...tourLeaderItemLines.map(l => `Day ${l.dayNumber} — [${l.category}] ${l.label} (${fmtUSD(l.unitPrice)} × ${itinerary.tourLeaderCount ?? 0})`),
    "Sub Total",
    "Total",
    "Markup",
    "Final Quotes",
    "Trip Total (All Pax)",
    "Total Tour Leader Cost (Per Person)",
    "Single Supplement",
    "Partner Inbound Single Supplement",
    "Total Single Supplement",
    "Total Transportation Charge – Per Person",
    "Total Flight Charge – Per Person",
    "Total Accommodation Charge – Per Person",
    "Total Staff Charge – Per Person",
    "Total Permits – Per Person",
    "Total Activities Charge – Per Person",
    "Total Activity Suppliers – Per Person",
    "Total Partner Inbound – Per Person",
  ]);

  return (
    <TooltipProvider delayDuration={150}>
    <VerifyStoreContext.Provider value={verifyStore}>
    {/* Keyframes for the in-flight spinner on the verify icons. */}
    <style>{"@keyframes spin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}"}</style>
    <div style={{ overflowX: "auto" }}>
      <div style={{ background: "#fff", boxShadow: "0 2px 12px rgba(0,0,0,0.18)", minWidth: "fit-content" }}>

        {/* Title bar */}
        <div style={{ background: STYLE.header.bg, color: STYLE.header.text, padding: "8px 14px", fontSize: 13, fontWeight: 700, letterSpacing: "0.04em", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <span>{itinerary.title.toUpperCase()} — PRICING QUOTE {year}{forcePax ? (onlyColumn === null ? ` — UP TO ${forcePax} PAX` : ` — ${forcePax} PAX`) : ""}</span>

          {/* ── Check Pricing ──────────────────────────────────────────────
              Each row can be verified on its own by clicking its icon, but a
              mistake nobody suspects is one nobody clicks. This sweeps every
              row at once so the icons light up across the whole sheet, and
              reports the count inline. */}
          <VerifyToolbar store={verifyStore} entries={allVerifyEntries} />
        </div>

        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", tableLayout: "fixed" }}>
            <colgroup>
              <col style={{ width: LAYOUT.labelW }} />
              {paxList.map(p => <col key={p} style={{ width: CELL_W }} />)}
              {Array.from({ length: extraCols }).map((_, i) => <col key={`extra-col-${i}`} style={{ width: CELL_W }} />)}
              {showActionCol && <col className="print:hidden" style={{ width: ACTION_W }} />}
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
                {showActionCol && (
                  <th className="print:hidden" style={{ width: ACTION_W, height: ROW_H + 4, background: STYLE.header.bg, color: STYLE.header.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.header.border}`, textAlign: "center", verticalAlign: "middle" }}>
                    Action
                  </th>
                )}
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
                {showActionCol && (
                  <td className="print:hidden" style={{ height: ROW_H - 2, background: STYLE.section.bg, border: `1px solid ${STYLE.section.border}` }} />
                )}
              </tr>
            </thead>

            <tbody>
              {!hasAny && (
                <tr>
                  <td colSpan={colCount + 1 + extraCols + LAYOUT.actionCols} style={{ padding: "24px 16px", textAlign: "center", color: "#888", fontFamily: "Calibri, Arial, sans-serif", fontSize: 12 }}>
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
                  {pricing.transport.map((item, i) => {
                    // Local Transport group rows: every pax column is
                    // click-to-edit (same as guide transport). All other
                    // transport rows render exactly as before.
                    const canEditLocal = !!item._localTransport && !readOnly && !!onSetTransportCellPrice;
                    return (
                      <DataRow
                        key={i}
                        label={item.label}
                        costs={item.costs}
                        breakdowns={item.breakdowns}
                        paxList={paxList}
                        alt={i % 2 === 1}
                        indent
                        extraCols={extraCols}
                        onEditCell={canEditLocal ? (paxIdx, value) => onSetTransportCellPrice!(item, paxIdx, value) : undefined}
                        editedCols={item._localTransport ? item._editedCols : undefined}
                        editNoun="Local transport"
                        comment={{ itineraryId: itinerary.id, itemType: "transport", itemKey: buildCommentItemKey(item), itemLabel: item.label }}
                        verify={item.verify}
                      />
                    );
                  })}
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
                      hoveredCellIdx={!readOnly && hoveredAirlineCell?.[0] === i ? hoveredAirlineCell[1] : null}
                      onHoverCell={readOnly ? undefined : (paxIdx) => setHoveredAirlineCell(paxIdx === null ? null : [i, paxIdx])}
                      onDeleteCell={readOnly || !onDeleteAirlineCell ? undefined : (paxIdx) => onDeleteAirlineCell(item, paxIdx)}
                      comment={{ itineraryId: itinerary.id, itemType: "airline", itemKey: buildCommentItemKey(item), itemLabel: item.label }}
                      verify={item.verify}
                      actionSlot={flightActionSlot(item)}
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
                      subIndent={item._addOn}
                      comment={{ itineraryId: itinerary.id, itemType: "hotel", itemKey: buildCommentItemKey(item), itemLabel: item.label }}
                      verify={item.verify}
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
                  {pricing.guides.map((item, i) => {
                    // "Guide transport" rows (flagged in Services → Guide / Staff):
                    // every pax column is click-to-edit, and only a Super Admin
                    // can delete the row. Every other guide row keeps the
                    // original hover-✕ "set to $0" behaviour, untouched.
                    const isTransport = !!item._guideTransport;
                    const canEditTransport = isTransport && !readOnly && !!onSetGuideCellPrice;
                    const canRemoveTransport = isTransport && !readOnly && isSuperAdmin && !!onRemoveGuide;
                    return (
                      <DataRow
                        key={i}
                        label={item.label}
                        costs={item.costs}
                        breakdowns={item.breakdowns}
                        paxList={paxList}
                        alt={i % 2 === 1}
                        indent
                        extraCols={extraCols}
                        hoveredCellIdx={!readOnly && !isTransport && hoveredGuideCell?.[0] === i ? hoveredGuideCell[1] : null}
                        onHoverCell={readOnly || isTransport ? undefined : (paxIdx) => setHoveredGuideCell(paxIdx === null ? null : [i, paxIdx])}
                        onDeleteCell={readOnly || isTransport || !onDeleteGuideCell ? undefined : (paxIdx) => onDeleteGuideCell(item, paxIdx)}
                        onEditCell={canEditTransport ? (paxIdx, value) => onSetGuideCellPrice!(item, paxIdx, value) : undefined}
                        editedCols={item._editedCols}
                        rowHovered={canRemoveTransport && hoveredGuideRowRemove === i}
                        onRowHover={(v) => setHoveredGuideRowRemove(v ? i : null)}
                        onRemoveRow={canRemoveTransport ? () => onRemoveGuide!(item) : undefined}
                        comment={{ itineraryId: itinerary.id, itemType: "guide", itemKey: buildCommentItemKey(item), itemLabel: item.label }}
                        verify={item.verify}
                      />
                    );
                  })}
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
                      verify={item.verify}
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
                      verify={item.verify}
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
                      verify={item.verify}
                    />
                  ))}
                  <TotalRow label="Total Activity Suppliers – Per Person" items={pricing.activitySuppliers} paxList={paxList} extraCols={extraCols} />
                </>
              )}

              {hasPartnerInbound && (
                <>
                  {/* The comment API has no dedicated item type for Partner
                      Inbound, so this reuses "activity_supplier" with its own
                      itemKey — a separate thread from the Activity Suppliers
                      header. Row comments below use the same type. */}
                  <SectionHeader
                    label="Partner Inbound"
                    colCount={colCount}
                    extraCols={extraCols}
                    comment={{ itineraryId: itinerary.id, itemType: "activity_supplier", itemLabel: "Partner Inbound", itemKey: "__section_total__:partner_inbound" }}
                  />
                  {pricing.partnerInbound.map((item, i) => {
                    // Super Admin only: every pax cell is click-to-edit (final
                    // price per person for that column). Everyone else sees the
                    // normal read-only cell with its breakdown tooltip.
                    const canEditPartnerInbound = !readOnly && isSuperAdmin && !!onSetPartnerInboundCellPrice;
                    return (
                      <DataRow
                        key={i}
                        label={item.label}
                        costs={item.costs}
                        breakdowns={item.breakdowns}
                        paxList={paxList}
                        alt={i % 2 === 1}
                        indent
                        extraCols={extraCols}
                        onEditCell={canEditPartnerInbound ? (paxIdx, value) => onSetPartnerInboundCellPrice!(item, paxIdx, value) : undefined}
                        editedCols={item._editedCols}
                        editNoun="Partner Inbound"
                        comment={{ itineraryId: itinerary.id, itemType: "activity_supplier", itemKey: buildCommentItemKey(item), itemLabel: item.label }}
                      />
                    );
                  })}
                  <TotalRow label="Total Partner Inbound – Per Person" items={pricing.partnerInbound} paxList={paxList} extraCols={extraCols} />
                </>
              )}

              {hasAny && (
                <tr style={{ height: 5 }}>
                  <td colSpan={colCount + 1 + extraCols + LAYOUT.actionCols} style={{ background: "#EBEBEB", border: "none" }} />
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
                    <td colSpan={colCount + 1 + extraCols + LAYOUT.actionCols} style={{ height: ROW_H + 2, padding: "0 8px", background: STYLE.section.bg, color: STYLE.section.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.section.border}`, verticalAlign: "middle", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                      Tour Leader Costing — {itinerary.tourLeaderCount ?? 0} Leader{(itinerary.tourLeaderCount ?? 0) !== 1 ? "s" : ""} (Split Per Column)
                    </td>
                  </tr>
                  {tourLeaderHotelLines.map((line, i) => {
                    const rowKey = `hotel-${i}`;
                    // Tour Leader hotel cost is a flat operator cost (room + meals
                    // for however many tour leaders stay there, or a manually
                    // entered Nepalese Tour Leader rate — see isManualPrice),
                    // then apportioned into each pax column below — unless that
                    // column's own value was manually zeroed/overridden (in
                    // which case costs[paxIdx] already reflects that and this
                    // note wouldn't match, so we only show the plain division here).
                    const tlBreakdowns = paxList.map((pax) => [
                      line.isManualPrice
                        ? `Manual Nepalese Tour Leader room price for this day: ${fmtUSD(line.totalUsd)}`
                        : `Flat operator cost for this day's Tour Leader room(s): ${fmtUSD(line.totalUsd)}`,
                      `÷ ${pax} pax in this column = ${fmtUSD(pax > 0 ? line.totalUsd / pax : 0)}`,
                      "(Unless this column was individually zeroed — hover the ✕ button to change it.)",
                    ]);
                    const currentManualPrice: number | null =
                      itinerary.days?.[line._dayIndex]?.hotelSelections?.[line._selIndex]?._tourLeaderManualRoomPrice ?? null;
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
                        priceOverride={{
                          value: currentManualPrice,
                          onSave: readOnly || !onSetTourLeaderRoomPrice
                            ? undefined
                            : (value) => onSetTourLeaderRoomPrice(line, value),
                        }}
                      />
                    );
                  })}
                  {tourLeaderItemLines.map((line, i) => {
                    const rowKey = `item-${i}`;
                    const tlCount = itinerary.tourLeaderCount ?? 0;
                    const tlBreakdowns = paxList.map((pax) => [
                      `[${line.category}] ${line.isManualPrice ? "manual " : ""}unit price ${fmtUSD(line.unitPrice)} × ${tlCount} tour leader(s) = ${fmtUSD(line.totalUsd)}`,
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
                        priceOverride={{
                          value: line.isManualPrice ? line.unitPrice : null,
                          variant: "item",
                          onSave: readOnly || !onSetTourLeaderItemPrice
                            ? undefined
                            : (value) => onSetTourLeaderItemPrice(line, value),
                        }}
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
                    Total
                  </td>
                  {paxList.map((_, i) => (
                    <td key={i} style={{ height: ROW_H + 2, padding: "0 5px", background: STYLE.green.bg, color: STYLE.green.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.green.border}`, textAlign: "right", verticalAlign: "middle" }}>
                      {/* Total = Sub Total + Tour Leader Cost, each divided by this column's own pax size */}
                      ${Math.round(grandTotals[i] + tourLeaderTotalPerPaxByCol[i])}
                    </td>
                  ))}
                  <FillerCells count={extraCols} h={ROW_H + 2} />
                </tr>
              )}

              {/* ── TRIP TOTAL PER COLUMN (booking pages only — shows what the whole group pays, not just per person) ── */}
              {hasAny && forcePax && (
                <tr>
                  <td style={{ height: ROW_H + 2, padding: "0 8px", background: "#0F172A", color: "#fff", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: "1px solid #0F172A", verticalAlign: "middle" }}>
                    Trip Total (All Pax)
                  </td>
                  {paxList.map((pax, i) => {
                    const perPax = finalQuoteByCol[i];
                    return (
                      <td key={i} style={{ height: ROW_H + 2, padding: "0 5px", background: "#0F172A", color: "#fff", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: "1px solid #0F172A", textAlign: "right", verticalAlign: "middle" }}>
                        ${Math.round(perPax * pax)}
                      </td>
                    );
                  })}
                  <FillerCells count={extraCols} h={ROW_H + 2} />
                </tr>
              )}


              {/* ── ADDITIONAL COSTING (international/charter USD + foreigner-group airline selections) ──
                   Domestic (NPR) fares now live in the normal Flights rows
                   above instead of here — see PricingData.additionalAirlines.
                   Shown here, separate from the normal Flights rows above and
                   excluded from Sub Total/QUOTE (see PricingData.additionalAirlines),
                   same treatment as the PDF's "Additional Cost" block. */}
              {hasAdditionalAirlines && (
                <>
                  <SectionHeader
                    label="Additional Costing"
                    colCount={colCount}
                    extraCols={extraCols}
                    comment={{ itineraryId: itinerary.id, itemType: "airline", itemLabel: "Additional Costing" }}
                  />
                  {pricing.additionalAirlines.map((item, i) => (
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
                      verify={item.verify}
                      // International/charter USD fares and foreigner-group
                      // fares are all a flat per-person figure, not divided
                      // by group size, so the same number sits in every pax
                      // column — only show it once, in the 1-pax column,
                      // rather than repeating it across the whole row.
                      soloFirstColumn
                      actionSlot={flightActionSlot(item)}
                    />
                  ))}
                </>
              )}

              {/* Markup → Final Quotes sits directly above Single Supplement —
                  the last two rows of the sheet are "what the client is
                  actually quoted" (Final Quotes) immediately followed by the
                  single-traveler surcharge, rather than being separated by
                  Trip Total / Additional Costing above. */}
              {hasAny && hasMarkup && (
                <>
                  <tr>
                    <td style={{ height: ROW_H, padding: "0 8px", background: STYLE.section.bg, color: STYLE.section.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.section.border}`, verticalAlign: "middle" }}>
                      Markup
                    </td>
                    {paxList.map((_, i) => (
                      <td key={i} style={{ height: ROW_H, padding: "0 5px", background: STYLE.section.bg, color: STYLE.section.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.section.border}`, textAlign: "right", verticalAlign: "middle" }}>
                        {markupRate ? fmtUSD(markupAmountByCol[i]) : `${markupPercent}%`}
                      </td>
                    ))}
                    <FillerCells count={extraCols} />
                  </tr>
                  <tr>
                    <td style={{ height: ROW_H + 2, padding: "0 8px", background: STYLE.gold.bg, color: STYLE.gold.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.gold.border}`, verticalAlign: "middle" }}>
                      Final Quotes
                    </td>
                    {paxList.map((_, i) => (
                      <td key={i} style={{ height: ROW_H + 2, padding: "0 5px", background: STYLE.gold.bg, color: STYLE.gold.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.gold.border}`, textAlign: "right", verticalAlign: "middle" }}>
                        ${Math.round(finalQuoteByCol[i])}
                      </td>
                    ))}
                    <FillerCells count={extraCols} h={ROW_H + 2} />
                  </tr>
                </>
              )}

              <tr>
                <td style={{ height: ROW_H, padding: "0 8px 0 20px", background: "#fff", color: "#000", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, border: "1px solid #D0D0D0", verticalAlign: "middle" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, width: "100%", minWidth: 0 }}>
                    <span style={{ flex: "1 1 auto", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>Single Supplement</span>
                    <SingleSupplementVerifyPopover entries={singleSupVerifyEntries} excludedRows={singleSupExcludedRows} />
                  </div>
                </td>
                <td style={{ height: ROW_H, padding: "0 5px", background: "#fff", color: "#000", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: "1px solid #D0D0D0", textAlign: "right", verticalAlign: "middle" }}>
                  ${hotelSingleSup.toFixed(2)}
                </td>
                <td colSpan={Math.max(colCount - 1 + extraCols, 1)} style={{ height: ROW_H, padding: "0 8px", background: "#F8F8F8", color: "#888", fontFamily: "Calibri, Arial, sans-serif", fontSize: 10, border: "1px solid #D0D0D0", verticalAlign: "middle" }}>
                </td>
              </tr>

              {/* Partner Inbound single supplement(s) — entered per day item in the item's dropdown —
                  followed by the total single supplement (hotels + Partner Inbound). */}
              {hasPartnerInboundSingleSup && (
                <>
                  <tr>
                    <td style={{ height: ROW_H, padding: "0 8px 0 20px", background: "#fff", color: "#000", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, border: "1px solid #D0D0D0", verticalAlign: "middle" }}>
                      <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Partner Inbound Single Supplement</span>
                    </td>
                    <td style={{ height: ROW_H, padding: "0 5px", background: "#fff", color: "#000", fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: "1px solid #D0D0D0", textAlign: "right", verticalAlign: "middle" }}>
                      ${partnerInboundSingleSup.toFixed(2)}
                    </td>
                    <td colSpan={Math.max(colCount - 1 + extraCols, 1)} style={{ height: ROW_H, padding: "0 8px", background: "#F8F8F8", color: "#888", fontFamily: "Calibri, Arial, sans-serif", fontSize: 10, border: "1px solid #D0D0D0", verticalAlign: "middle" }}>
                    </td>
                  </tr>
                  <tr>
                    <td style={{ height: ROW_H, padding: "0 8px 0 20px", background: STYLE.section.bg, color: STYLE.section.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.section.border}`, verticalAlign: "middle" }}>
                      <span style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Total Single Supplement</span>
                    </td>
                    <td style={{ height: ROW_H, padding: "0 5px", background: STYLE.section.bg, color: STYLE.section.text, fontFamily: "Calibri, Arial, sans-serif", fontSize: 11, fontWeight: 700, border: `1px solid ${STYLE.section.border}`, textAlign: "right", verticalAlign: "middle" }}>
                      ${singleSup.toFixed(2)}
                    </td>
                    <td colSpan={Math.max(colCount - 1 + extraCols, 1)} style={{ height: ROW_H, padding: "0 8px", background: "#F8F8F8", color: "#888", fontFamily: "Calibri, Arial, sans-serif", fontSize: 10, border: "1px solid #D0D0D0", verticalAlign: "middle" }}>
                    </td>
                  </tr>
                </>
              )}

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
                  ["Single Supplement", `$${hotelSingleSup.toFixed(2)}`],
                  ...(hasPartnerInboundSingleSup
                    ? [
                        ["Partner Inbound Single Supplement", `$${partnerInboundSingleSup.toFixed(2)}`],
                        ["Total Single Supplement", `$${singleSup.toFixed(2)}`],
                      ]
                    : []),
                  ...(hasTourLeader || hasTourLeaderCount
                    ? [
                        ["Tour Leaders", `${itinerary.tourLeaderCount ?? 0}`],
                        ["Tour Leader Hotel Cost", `$${tourLeaderHotelTotal.toFixed(2)}`],
                        ["Tour Leader Permit/Airline/Activity Supplier Cost", `$${tourLeaderItemsTotal.toFixed(2)}`],
                        ["Total Tour Leader Cost (Per Person)", `$${tourLeaderTotalPerPax.toFixed(2)}`],
                      ]
                    : []),
                  ...(hasMarkup ? [["Markup Applied", markupAppliedText]] : []),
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
    </VerifyStoreContext.Provider>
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
  // buildPricing(forcePax=N) builds columns for paxList [1, 2, ..., N] (see
  // its own forcePax doc), not a single one-element column — so "the column
  // for N pax" is index N-1 (the LAST column), not index 0 (which is the
  // "1 pax travelling solo" column and is priced much higher per person for
  // anything with shared costs like a private vehicle or guide). Using 0
  // here was a bug: it silently priced every forced-pax booking off the
  // solo-traveller rate instead of its own group-size rate.
  const effectivePaxIdx = forcePax ? Math.max(0, forcePax - 1) : paxIdx;
  const subTotal =
    sectionTotal(pricing.transport, effectivePaxIdx) +
    sectionTotal(pricing.airlines, effectivePaxIdx) +
    sectionTotal(pricing.hotels, effectivePaxIdx) +
    sectionTotal(pricing.guides, effectivePaxIdx) +
    sectionTotal(pricing.permits, effectivePaxIdx) +
    sectionTotal(pricing.activities, effectivePaxIdx) +
    sectionTotal(pricing.activitySuppliers, effectivePaxIdx) +
    sectionTotal(pricing.partnerInbound, effectivePaxIdx);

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
  /** Per-person markup on this line, only when itineraries differ. Removed by scaleCostingLinesToGroupTotal. */
  markupAmount?: number;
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
  // Same fix as grandTotalForPax above: index N-1 is "the N-pax column",
  // index 0 is "the 1-pax (solo) column" — not the same thing.
  const effectivePaxIdx = forcePax ? Math.max(0, forcePax - 1) : paxIdx;
  const lines: FlatCostingLine[] = [];

  const addSection = (items: LineItem[], category: FlatCostingLine['category']) => {
    for (const item of items) {
      const total = item.costs[effectivePaxIdx] ?? 0;
      if (!total) continue;
      const markupAmount = item.markupCosts?.[effectivePaxIdx];
      lines.push({ category, label: item.label, currency, unitPrice: total, quantity: 1, total, ...(markupAmount ? { markupAmount } : {}) });
    }
  };

  addSection(pricing.hotels, 'hotel');
  addSection(pricing.transport, 'transport');
  addSection(pricing.airlines, 'airline');
  addSection(pricing.additionalAirlines, 'airline');
  addSection(pricing.guides, 'guide');
  addSection(pricing.permits, 'permit');
  addSection(pricing.activities, 'activity');
  addSection(pricing.activitySuppliers, 'activity');
  addSection(pricing.partnerInbound, 'activity');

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

  const markupRate = createMarkupRateResolver(itinerary);

  for (const l of tourLeaderHotelLines) {
    const total = l.costs[effectivePaxIdx] ?? 0;
    if (!total) continue;
    const markupAmount = total * (markupRate?.(l._dayIndex, 'hotelSelections', l._selIndex) ?? 0);
    lines.push({ category: 'custom', label: `Tour Leader — ${l.vendorName}`, currency, unitPrice: total, quantity: 1, total, ...(markupAmount ? { markupAmount } : {}) });
  }
  for (const l of tourLeaderItemLines) {
    const total = l.costs[effectivePaxIdx] ?? 0;
    if (!total) continue;
    const markupAmount = total * (markupRate?.(l._dayIndex, `${l._selectionType}Selections`, l._selIndex) ?? 0);
    lines.push({ category: 'custom', label: `Tour Leader — ${l.label}`, currency, unitPrice: total, quantity: 1, total, ...(markupAmount ? { markupAmount } : {}) });
  }

  return lines;
}

/**
 * Scales the flat per-person, pre-markup lines from buildCostingLinesFromPricing
 * up to the actual amount the group is being charged for the whole trip —
 * i.e. the same figure the sheet's own "Trip Total (All Pax)" row shows
 * (Math.round(perPax * pax), where perPax already has markup folded in — see
 * the "Markup → Final Quotes" block above).
 *
 * Without this, a booking's stored costing/totalAmount is left as a single
 * traveller's pre-markup rate — correct for nobody's actual invoice once
 * there's more than one pax and/or a markup configured, which is exactly
 * the "515 shown, 606 actually owed" class of bug this fixes. Markup is
 * folded into each line's unit price (rather than added as its own line)
 * since a customer-facing invoice shouldn't expose the office's margin as
 * a separate figure, and quantity is set to the group size so "Qty / Pax"
 * on the invoice reads correctly.
 */
export function scaleCostingLinesToGroupTotal(
  lines: FlatCostingLine[],
  itinerary: any,
  paxSize: number,
): FlatCostingLine[] {
  const hasMarkup = !!itinerary?.hasMarkup && Number(itinerary?.markupPercent) > 0;
  const markupMultiplier = hasMarkup ? 1 + Number(itinerary.markupPercent) / 100 : 1;
  const groupSize = Math.max(1, paxSize || 1);

  return lines.map(({ markupAmount = 0, ...l }) => {
    // `markupAmount` is only set when itineraries differ, where `markupMultiplier` is 1.
    const unitPrice = Math.round((l.unitPrice * markupMultiplier + markupAmount) * 100) / 100;
    const quantity = l.quantity * groupSize;
    return { ...l, unitPrice, quantity, total: Math.round(unitPrice * quantity * 100) / 100 };
  });
}