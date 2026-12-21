"use client";

import React, { useState } from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import {
  VendorPackage,
  PackagePricingRow,
  AssignedPackage,
} from "./types";
import { autoSelectPackagePricingRows, packageRoomLabel, packageRoomNights } from "./planHelpers";
import { activityPackageRowUsd, extractPaxRangeFromLabel } from "../../../components/ResolvePricing";

// ─────────────────────────────────────────────────────────────────────────────
// PackageSelectionEditor
//
// Shown when a hotel has `packages` instead of (or in addition to) room rates.
// - Lists ALL packages
// - User can select multiple packages
// - For each selected package, all pricing rows are shown; user can toggle
//   which rows apply (default auto-selects "single" for 1 pax, "twin/double"
//   for 2+ pax using a case-insensitive `includes` check on the label)
//
// `variant="activity"` reuses the same picker for Activity Supplier packages
// (one selling price per row, shown as the per-person USD actually charged:
// agent price if the itinerary's agent matches, else the selling price).
// Hotels render exactly as before — every new prop is optional.
// ─────────────────────────────────────────────────────────────────────────────

interface PackageSelectionEditorProps {
  packages: VendorPackage[];
  assignedPackages: AssignedPackage[];
  groupSize: number;
  gitFitType: "GIT" | "FIT";
  onUpdate: (assigned: AssignedPackage[]) => void;
  /** The vendor hotel's agent pricing entries (from vendor.agentPricing) */
  vendorAgentPricing?: Array<{ agent: string; currency: string; markup: number }> | null;
  /** Agent names selected on the itinerary (resolved from selectedAgentIds) */
  selectedAgentNames?: string[] | null;
  /** "hotel" (default) or "activity" (Activity Supplier packages). */
  variant?: "hotel" | "activity";
  /** Activity variant: the vendor's currency (rates are converted to USD for display). */
  vendorCurrency?: string | null;
  /** Activity variant: NPR per USD used for the conversion. */
  nprPerUsd?: number | null;
}

// Activity packages priced "per pax group" (e.g. "05 - 09 pax") only price
// correctly per pax column when EVERY range row is ticked, so default to all
// of them; otherwise fall back to the usual single / twin-double default.
function autoSelectActivityPackageRows(
  rows: { id: string; label: string }[],
  groupSize: number,
): string[] {
  const ranged = rows.filter((r) => extractPaxRangeFromLabel(r.label) != null);
  if (ranged.length >= 2) return ranged.map((r) => r.id);
  return autoSelectPackagePricingRows(rows, groupSize);
}

const HOTEL_THEME = {
  primary: "#4F46E5", bg: "#EEF2FF", badge: "#C7D2FE", accent: "#6366F1", preview: "#6366F1",
};
const ACTIVITY_THEME = {
  primary: "#0E7490", bg: "#ECFEFF", badge: "#CFFAFE", accent: "#06B6D4", preview: "#0891B2",
};

export function PackageSelectionEditor({
  packages,
  assignedPackages,
  groupSize,
  gitFitType,
  onUpdate,
  vendorAgentPricing,
  selectedAgentNames,
  variant = "hotel",
  vendorCurrency,
  nprPerUsd,
}: PackageSelectionEditorProps) {
  const isActivity = variant === "activity";
  const theme = isActivity ? ACTIVITY_THEME : HOTEL_THEME;
  // Resolve whether the itinerary agent matches this vendor's agent pricing.
  // If matched, we use the nett price as the agent base (same logic as room pricing).
  const matchedAgentEntry =
    selectedAgentNames?.length && vendorAgentPricing?.length
      ? vendorAgentPricing.find((ap) =>
          selectedAgentNames.some(
            (name) => name.toLowerCase() === ap.agent.toLowerCase(),
          ),
        ) ?? null
      : null;
  // agentMarkupPct: non-null means agent matched — use nett price (+ optional markup display)
  const agentMarkupPct: number | null = matchedAgentEntry?.markup ?? null;
  const hasAgentMatch = agentMarkupPct !== null;
  const [expandedPkgIds, setExpandedPkgIds] = useState<Set<string>>(
    () => new Set(assignedPackages.map((a) => a.packageId)),
  );

  const toggleExpand = (pkgId: string) => {
    setExpandedPkgIds((prev) => {
      const next = new Set(prev);
      next.has(pkgId) ? next.delete(pkgId) : next.add(pkgId);
      return next;
    });
  };

  const getAssigned = (pkgId: string): AssignedPackage | undefined =>
    assignedPackages.find((a) => a.packageId === pkgId);

  const isPackageSelected = (pkgId: string) =>
    assignedPackages.some((a) => a.packageId === pkgId);

  const togglePackage = (pkg: VendorPackage) => {
    if (isPackageSelected(pkg.id)) {
      onUpdate(assignedPackages.filter((a) => a.packageId !== pkg.id));
    } else {
      // Auto-select pricing rows based on group size
      const rowsForDefault = pkg.pricing.map((r) => ({ id: r.id, label: r.label }));
      const defaultRowIds = isActivity
        ? autoSelectActivityPackageRows(rowsForDefault, groupSize)
        : autoSelectPackagePricingRows(rowsForDefault, groupSize);
      const newAssigned: AssignedPackage = {
        packageId: pkg.id,
        packageName: pkg.name,
        selectedPricingRowIds: defaultRowIds,
        pricingRows: pkg.pricing,
        // Hotel packages can bundle a room — carried onto the selection so the plan
        // page, pricing sheet and booking all read the same room.
        ...(!isActivity && pkg.assignedRoom?.roomType
          ? { assignedRoom: pkg.assignedRoom, assignedRoomNights: packageRoomNights(pkg) }
          : {}),
      };
      onUpdate([...assignedPackages, newAssigned]);
      // Expand when selected
      setExpandedPkgIds((prev) => new Set([...prev, pkg.id]));
    }
  };

  const togglePricingRow = (pkgId: string, rowId: string) => {
    const assigned = getAssigned(pkgId);
    if (!assigned) return;

    const already = assigned.selectedPricingRowIds.includes(rowId);
    const updated: AssignedPackage = {
      ...assigned,
      selectedPricingRowIds: already
        ? assigned.selectedPricingRowIds.filter((id) => id !== rowId)
        : [...assigned.selectedPricingRowIds, rowId],
    };
    onUpdate(assignedPackages.map((a) => (a.packageId === pkgId ? updated : a)));
  };

  if (packages.length === 0) {
    return (
      <div
        style={{
          marginTop: 8,
          padding: "10px 12px",
          background: "#F8FAFC",
          borderRadius: 10,
          border: "1px solid #E2E8F0",
          fontSize: 11,
          color: "#94A3B8",
        }}
      >
        No packages configured for this {isActivity ? "supplier" : "hotel"}.
      </div>
    );
  }

  const labelStyle: React.CSSProperties = {
    fontSize: 10,
    color: "#64748B",
    fontWeight: 600,
    textTransform: "uppercase",
    letterSpacing: "0.06em",
  };

  return (
    <div
      style={{
        marginTop: 8,
        padding: "10px 12px",
        background: "#F8FAFC",
        borderRadius: 10,
        border: "1px solid #E2E8F0",
      }}
    >
      {/* Header */}
      <div
        style={{
          fontSize: 10,
          fontWeight: 700,
          color: "#94A3B8",
          textTransform: "uppercase",
          letterSpacing: "0.07em",
          marginBottom: 10,
          display: "flex",
          alignItems: "center",
          gap: 8,
        }}
      >
        Packages — {groupSize} PAX{isActivity ? "" : ` · ${gitFitType}`}
        {hasAgentMatch && (
          <span
            style={{
              fontSize: 9,
              fontWeight: 700,
              padding: "2px 6px",
              borderRadius: 5,
              background: "#DCFCE7",
              color: "#16A34A",
              textTransform: "uppercase",
              letterSpacing: "0.04em",
            }}
          >
            Agent Price
          </span>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {packages.map((pkg) => {
          const isSel = isPackageSelected(pkg.id);
          const isExp = expandedPkgIds.has(pkg.id);
          const assigned = getAssigned(pkg.id);

          return (
            <div
              key={pkg.id}
              style={{
                borderRadius: 8,
                border: isSel ? `1.5px solid ${theme.primary}` : "1px solid #E2E8F0",
                background: isSel ? theme.bg : "#fff",
                overflow: "hidden",
              }}
            >
              {/* Package row */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "9px 10px",
                  cursor: "pointer",
                }}
                onClick={() => togglePackage(pkg)}
              >
                {/* Checkbox */}
                <div
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: 3,
                    flexShrink: 0,
                    border: isSel ? "none" : "2px solid #CBD5E1",
                    background: isSel ? theme.primary : "none",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {isSel && <Check size={9} color="#fff" />}
                </div>

                {/* Name + duration */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: isSel ? 700 : 500,
                      color: isSel ? theme.primary : "#0F172A",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {pkg.name}
                  </div>
                  {!isActivity && pkg.assignedRoom?.roomType && (
                    <div style={{ fontSize: 10, color: "#059669", fontWeight: 600, marginTop: 1 }}>
                      Room included: {packageRoomLabel(pkg.assignedRoom)}
                      {packageRoomNights(pkg) > 0 && ` · ${packageRoomNights(pkg)} night${packageRoomNights(pkg) !== 1 ? "s" : ""}`}
                    </div>
                  )}
                  {(pkg.duration || pkg.validFrom) && (
                    <div style={{ fontSize: 10, color: "#94A3B8", marginTop: 1 }}>
                      {pkg.duration && <span>{pkg.duration}</span>}
                      {pkg.validFrom && pkg.validUntil && (
                        <span style={{ marginLeft: pkg.duration ? 6 : 0 }}>
                          {pkg.validFrom.slice(0, 10)} → {pkg.validUntil.slice(0, 10)}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Pricing count badge */}
                {pkg.pricing.length > 0 && (
                  <span
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      padding: "2px 6px",
                      borderRadius: 5,
                      background: isSel ? theme.badge : "#F1F5F9",
                      color: isSel ? theme.primary : "#64748B",
                      flexShrink: 0,
                    }}
                  >
                    {pkg.pricing.length} rate{pkg.pricing.length !== 1 ? "s" : ""}
                  </span>
                )}

                {/* Expand / collapse chevron — only for selected packages */}
                {isSel && (
                  <div
                    style={{
                      color: "#94A3B8",
                      transform: isExp ? "rotate(180deg)" : "none",
                      transition: "transform 0.2s",
                      flexShrink: 0,
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleExpand(pkg.id);
                    }}
                  >
                    <ChevronDown size={13} />
                  </div>
                )}
              </div>

              {/* Package with an included room: priced from the room, per-person rows are not used */}
              {isSel && isExp && !isActivity && assigned?.assignedRoom?.roomType && (
                <div
                  style={{
                    padding: "8px 10px 10px",
                    borderTop: "1px solid #E2E8F0",
                    background: "#F8FAFC",
                    fontSize: 11,
                    color: "#047857",
                    fontWeight: 600,
                  }}
                >
                  Priced from the included room ({packageRoomLabel(assigned.assignedRoom)})
                  {(assigned.assignedRoomNights ?? 0) > 0 &&
                    ` × ${assigned.assignedRoomNights} night${assigned.assignedRoomNights !== 1 ? "s" : ""}`}
                  <div style={{ fontWeight: 400, color: "#64748B", marginTop: 2 }}>
                    The per-person package rates are not used for this package.
                  </div>
                </div>
              )}

              {/* Pricing rows — shown when selected + expanded */}
              {isSel && isExp && pkg.pricing.length > 0 && !(!isActivity && assigned?.assignedRoom?.roomType) && (
                <div
                  style={{
                    padding: "0 10px 10px 10px",
                    borderTop: "1px solid #E2E8F0",
                    background: "#F8FAFC",
                  }}
                >
                  <div style={{ ...labelStyle, marginTop: 8, marginBottom: 6 }}>
                    Select applicable rate(s)
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    {pkg.pricing.map((row) => {
                      const rowSel = assigned?.selectedPricingRowIds.includes(row.id) ?? false;
                      // Price resolution:
                      //   1. Agent match → use nett (agent pricing is nett-based)
                      //   2. GIT/FIT → use git or fit
                      //   3. Fallback → nett
                      const nett = row.nett;
                      // Activity packages: show the per-person USD actually
                      // charged (agent price if matched, else selling price).
                      const activityUsd = isActivity
                        ? activityPackageRowUsd(
                            row,
                            vendorCurrency,
                            nprPerUsd && nprPerUsd > 0 ? nprPerUsd : 134,
                            hasAgentMatch ? agentMarkupPct : null,
                          )
                        : 0;
                      const price = isActivity
                        ? activityUsd
                        : hasAgentMatch
                        ? row.nett
                        : gitFitType === "GIT"
                        ? row.git
                        : row.fit;

                      return (
                        <div
                          key={row.id}
                          onClick={(e) => { e.stopPropagation(); togglePricingRow(pkg.id, row.id); }}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            padding: "7px 9px",
                            borderRadius: 7,
                            border: rowSel
                              ? `1.5px solid ${theme.accent}`
                              : "1px solid #E2E8F0",
                            background: rowSel ? theme.bg : "#fff",
                            cursor: "pointer",
                          }}
                        >
                          {/* Row checkbox */}
                          <div
                            style={{
                              width: 12,
                              height: 12,
                              borderRadius: 3,
                              flexShrink: 0,
                              border: rowSel ? "none" : "2px solid #CBD5E1",
                              background: rowSel ? theme.accent : "none",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            {rowSel && <Check size={8} color="#fff" />}
                          </div>

                          {/* Label */}
                          <span
                            style={{
                              flex: 1,
                              fontSize: 11,
                              fontWeight: rowSel ? 700 : 500,
                              color: rowSel ? theme.primary : "#334155",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {row.label}
                          </span>

                          {/* Prices */}
                          <div
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "flex-end",
                              flexShrink: 0,
                            }}
                          >
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                color: rowSel ? theme.primary : "#0F172A",
                              }}
                            >
                              {isActivity ? (price > 0 ? `$${price}` : "—") : `$${price > 0 ? price : nett}`}
                            </span>
                            {hasAgentMatch ? (
                              <span style={{ fontSize: 9, color: "#16A34A", fontWeight: 600 }}>
                                {isActivity ? "agent price" : "agent nett"}
                              </span>
                            ) : isActivity ? null : (
                              price > 0 && nett > 0 && nett !== price && (
                                <span style={{ fontSize: 9, color: "#94A3B8" }}>
                                  nett ${nett}
                                </span>
                              )
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Selected summary */}
                  {assigned && assigned.selectedPricingRowIds.length > 0 && (
                    <div
                      style={{
                        marginTop: 8,
                        fontSize: 10,
                        color: theme.primary,
                        fontWeight: 600,
                      }}
                    >
                      {assigned.selectedPricingRowIds.length} rate
                      {assigned.selectedPricingRowIds.length !== 1 ? "s" : ""} selected
                    </div>
                  )}
                </div>
              )}

              {/* Inclusions preview when selected but collapsed */}
              {isSel && !isExp && pkg.inclusions.length > 0 && (
                <div
                  style={{
                    padding: "4px 10px 8px",
                    fontSize: 10,
                    color: theme.preview,
                  }}
                >
                  {pkg.inclusions.slice(0, 3).join(" · ")}
                  {pkg.inclusions.length > 3 && ` +${pkg.inclusions.length - 3} more`}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Overall summary */}
      {assignedPackages.length > 0 && (
        <div
          style={{
            marginTop: 10,
            paddingTop: 8,
            borderTop: "1px solid #E2E8F0",
            fontSize: 11,
            fontWeight: 600,
            color: theme.primary,
          }}
        >
          {assignedPackages.length} package
          {assignedPackages.length !== 1 ? "s" : ""} selected
          {assignedPackages.map((a) => {
            const totalRows = a.selectedPricingRowIds.length;
            return totalRows > 0 ? (
              <span key={a.packageId} style={{ color: "#64748B", fontWeight: 400, marginLeft: 6 }}>
                · {a.packageName} ({totalRows} rate{totalRows !== 1 ? "s" : ""})
              </span>
            ) : null;
          })}
          {isActivity && (
            <div style={{ marginTop: 4, fontSize: 10, fontWeight: 400, color: "#94A3B8" }}>
              Selected packages are costed in place of this supplier&apos;s single activity rate.
            </div>
          )}
        </div>
      )}
    </div>
  );
}