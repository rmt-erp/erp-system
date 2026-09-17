"use client";

import React, { useState, useEffect } from "react";
import { Check } from "lucide-react";
import { computeAutoFitVehicleTypeIds } from "../../../components/ResolvePricing";

// ─────────────────────────────────────────────────────────────────────────────
// VehicleAssignmentEditor
// ─────────────────────────────────────────────────────────────────────────────

interface VehicleAssignmentEditorProps {
  allRates: any[];
  selectedVehicleTypeId: string | null;
  /**
   * Persisted manual override — the full set of vehicleTypeIds the user has
   * explicitly checked for this transport item. When present, this (not the
   * auto-fit algorithm) determines both what's checked here AND what the
   * pricing sheet uses for this item. `null`/empty means "no manual choice
   * yet — show and use the auto-fit selection".
   */
  selectedVehicleTypeIds?: string[] | null;
  vehicleQty: number;
  groupSize: number;
  /** Tour leaders travel with the group and need a seat too — included when
   * figuring out which vehicle(s) fit, same as the costing sheet does. */
  tourLeaderCount?: number;
  onUpdate: (
    vehicleTypeId: string,
    vehicleTypeName: string,
    qty: number,
    selectedVehicleTypeIds: string[],
  ) => void;
}

export function VehicleAssignmentEditor({
  allRates,
  selectedVehicleTypeId,
  selectedVehicleTypeIds,
  vehicleQty,
  groupSize,
  tourLeaderCount = 0,
  onUpdate,
}: VehicleAssignmentEditorProps) {
  const vehicleSelectionPax = groupSize + Math.max(0, tourLeaderCount || 0);

  const [selections, setSelections] = useState<
    Array<{
      vehicleTypeId: string;
      vehicleTypeName: string;
      cap: number | null;
      qty: number;
    }>
  >(() => {
    if (!allRates.length) return [];

    const suggestedQtyFor = (cap: number | null) =>
      cap ? Math.ceil(vehicleSelectionPax / cap) : 1;

    // 1. A manual override was already saved for this item — rebuild the
    //    checklist from exactly those vehicle types (this is what fix #2
    //    needs: the user's own choice always wins over the auto pick).
    if (selectedVehicleTypeIds && selectedVehicleTypeIds.length > 0) {
      const built = selectedVehicleTypeIds
        .map((id) => allRates.find((r) => r.vehicleTypeId === id))
        .filter(Boolean)
        .map((rate: any) => ({
          vehicleTypeId: rate.vehicleTypeId,
          vehicleTypeName: rate.vehicleTypeName,
          cap: rate._inventoryCap ?? null,
          qty: suggestedQtyFor(rate._inventoryCap ?? null),
        }));
      if (built.length) return built;
    }

    // 2. No manual override yet — check every vehicle type the auto-fit
    //    pricing algorithm would actually use across the full 1..groupSize
    //    pax range (this is fix #1: previously only a single "best fit for
    //    the whole group" vehicle was checked here).
    const withCap = allRates.filter(
      (r) => r._inventoryCap != null && r._inventoryCap > 0,
    );
    if (withCap.length) {
      const autoIds = computeAutoFitVehicleTypeIds(
        withCap,
        groupSize,
        tourLeaderCount,
      );
      const built = autoIds
        .map((id) => withCap.find((r) => r.vehicleTypeId === id))
        .filter(Boolean)
        .map((rate: any) => ({
          vehicleTypeId: rate.vehicleTypeId,
          vehicleTypeName: rate.vehicleTypeName,
          cap: rate._inventoryCap ?? null,
          qty: suggestedQtyFor(rate._inventoryCap ?? null),
        }));
      if (built.length) return built;
    }

    // 3. Fallback — no capacity data at all on any rate; behave like before.
    if (selectedVehicleTypeId) {
      const rate = allRates.find((r) => r.vehicleTypeId === selectedVehicleTypeId);
      if (rate) {
        return [
          {
            vehicleTypeId: rate.vehicleTypeId,
            vehicleTypeName: rate.vehicleTypeName,
            cap: rate._inventoryCap ?? null,
            qty: vehicleQty,
          },
        ];
      }
    }
    return allRates[0]
      ? [
          {
            vehicleTypeId: allRates[0].vehicleTypeId,
            vehicleTypeName: allRates[0].vehicleTypeName,
            cap: null,
            qty: 1,
          },
        ]
      : [];
  });

  useEffect(() => {
    if (!selections.length) return;
    const primary = [...selections].sort(
      (a, b) => (b.cap ?? 0) - (a.cap ?? 0),
    )[0];
    onUpdate(
      primary.vehicleTypeId,
      primary.vehicleTypeName,
      primary.qty,
      selections.map((s) => s.vehicleTypeId),
    );
  }, [selections]);

  const totalPaxCovered = selections.reduce(
    (s, v) => s + (v.cap ?? 1) * v.qty,
    0,
  );
  const isSelected = (id: string) => selections.some((s) => s.vehicleTypeId === id);

  const toggleVehicle = (rate: any) => {
    const id = rate.vehicleTypeId;
    if (isSelected(id)) {
      setSelections((prev) => prev.filter((s) => s.vehicleTypeId !== id));
    } else {
      const cap = rate._inventoryCap ?? null;
      const suggestedQty = cap ? Math.ceil(vehicleSelectionPax / cap) : 1;
      setSelections((prev) => [
        ...prev,
        {
          vehicleTypeId: id,
          vehicleTypeName: rate.vehicleTypeName,
          cap,
          qty: suggestedQty,
        },
      ]);
    }
  };

  const updateQty = (id: string, delta: number) => {
    setSelections((prev) =>
      prev.map((s) =>
        s.vehicleTypeId === id
          ? { ...s, qty: Math.max(1, s.qty + delta) }
          : s,
      ),
    );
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
      <div
        style={{
          fontSize: 10,
          fontWeight: 700,
          color: "#94A3B8",
          textTransform: "uppercase",
          letterSpacing: "0.07em",
          marginBottom: 8,
        }}
      >
        Vehicles — {groupSize} PAX
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
        {allRates.map((rate, ri) => {
          const isSel = isSelected(rate.vehicleTypeId);
          const cap = rate._inventoryCap ?? null;
          const sel = selections.find((s) => s.vehicleTypeId === rate.vehicleTypeId);
          const suggestedQty = cap ? Math.ceil(vehicleSelectionPax / cap) : 1;

          return (
            <div
              key={ri}
              onClick={() => toggleVehicle(rate)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 10px",
                borderRadius: 8,
                border: isSel ? "1.5px solid #F97316" : "1px solid #E2E8F0",
                background: isSel ? "#FFF7ED" : "#fff",
                cursor: "pointer",
              }}
            >
              <div
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 3,
                  flexShrink: 0,
                  border: isSel ? "none" : "2px solid #CBD5E1",
                  background: isSel ? "#F97316" : "none",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {isSel && <Check size={9} color="#fff" />}
              </div>
              <span
                style={{
                  flex: 1,
                  fontSize: 12,
                  fontWeight: isSel ? 700 : 500,
                  color: isSel ? "#EA580C" : "#334155",
                }}
              >
                {rate.vehicleTypeName ?? "Vehicle"}
                {cap && (
                  <span style={{ fontWeight: 400, color: "#94A3B8", marginLeft: 4 }}>
                    ({cap} cap)
                  </span>
                )}
              </span>
              {!isSel && cap && (
                <span style={{ fontSize: 11, color: "#CBD5E1" }}>
                  {suggestedQty} needed
                </span>
              )}
              {isSel && sel && (
                <div
                  style={{ display: "flex", alignItems: "center", gap: 5 }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      updateQty(rate.vehicleTypeId, -1);
                    }}
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 4,
                      border: "1px solid #CBD5E1",
                      background: "#fff",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 14,
                    }}
                  >
                    −
                  </button>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: "#EA580C",
                      minWidth: 16,
                      textAlign: "center",
                    }}
                  >
                    {sel.qty}
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      updateQty(rate.vehicleTypeId, 1);
                    }}
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 4,
                      border: "1px solid #CBD5E1",
                      background: "#fff",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 14,
                    }}
                  >
                    +
                  </button>
                  {cap && (
                    <span style={{ fontSize: 11, color: "#94A3B8" }}>
                      = {sel.qty * cap} pax
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div
        style={{
          marginTop: 8,
          paddingTop: 8,
          borderTop: "1px solid #E2E8F0",
          fontSize: 11,
          fontWeight: 600,
          color: totalPaxCovered >= groupSize ? "#16A34A" : "#F97316",
        }}
      >
        {selections.length > 0
          ? selections.map((s) => `${s.qty}× ${s.vehicleTypeName}`).join(" + ")
          : "None selected"}
        {" — "}
        {totalPaxCovered} pax covered
        {totalPaxCovered < groupSize && (
          <span style={{ color: "#EF4444", marginLeft: 4 }}>
            (need {groupSize - totalPaxCovered} more)
          </span>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// LocalVehiclePricingEditor
//
// Local Transport group services (partnerType === "LOCAL_VEHICLE") aren't
// priced by vehicle capacity like FLAT_RATE/RATE_WITH_KM/4WD — the vendor
// sets up two flat totals for the same service: one for "per person" and
// one for "per reservation". This lets the user pick which one applies to
// this itinerary item; the costing engine (ResolvePricing.ts) uses whichever
// is chosen to compute the price.
// ─────────────────────────────────────────────────────────────────────────────

interface LocalVehiclePricingEditorProps {
  /** The selected LOCAL_VEHICLE rate row (from sel.allVehicleRates) */
  rate: {
    serviceName?: string;
    perPersonTotalUsd?: number | null;
    perPersonVehicleDetail?: string | null;
    reservationTotalUsd?: number | null;
    reservationVehicleDetail?: string | null;
  } | null | undefined;
  mode: "per_person" | "reservation";
  groupSize: number;
  onUpdate: (mode: "per_person" | "reservation") => void;
}

export function LocalVehiclePricingEditor({
  rate,
  mode,
  groupSize,
  onUpdate,
}: LocalVehiclePricingEditorProps) {
  const pax = Math.max(groupSize, 1);

  const perPersonPrice = rate?.perPersonTotalUsd ?? 0;
  const reservationPrice = rate?.reservationTotalUsd ?? 0;

  const options: Array<{
    key: "per_person" | "reservation";
    label: string;
    detail: string | null;
    unitPrice: number;
    totalPrice: number;
    caption: string;
  }> = [
    {
      key: "per_person",
      label: "Per Person",
      detail: rate?.perPersonVehicleDetail ?? null,
      unitPrice: perPersonPrice,
      totalPrice: perPersonPrice * pax,
      caption: `× ${pax} pax`,
    },
    {
      key: "reservation",
      label: "Per Reservation",
      detail: rate?.reservationVehicleDetail ?? null,
      unitPrice: reservationPrice,
      totalPrice: reservationPrice,
      caption: pax > 0 ? `= $${(reservationPrice / pax).toFixed(2)} / person` : "",
    },
  ];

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
      <div
        style={{
          fontSize: 10,
          fontWeight: 700,
          color: "#94A3B8",
          textTransform: "uppercase",
          letterSpacing: "0.07em",
          marginBottom: 8,
        }}
      >
        Local Transport pricing — {groupSize} PAX
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
        {options.map((opt) => {
          const isSel = mode === opt.key;
          const hasPrice = opt.unitPrice > 0;
          return (
            <div
              key={opt.key}
              onClick={() => onUpdate(opt.key)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 10px",
                borderRadius: 8,
                border: isSel ? "1.5px solid #F97316" : "1px solid #E2E8F0",
                background: isSel ? "#FFF7ED" : "#fff",
                cursor: "pointer",
              }}
            >
              <div
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 7,
                  flexShrink: 0,
                  border: isSel ? "none" : "2px solid #CBD5E1",
                  background: isSel ? "#F97316" : "none",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {isSel && <Check size={9} color="#fff" />}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: isSel ? 700 : 500,
                    color: isSel ? "#EA580C" : "#334155",
                  }}
                >
                  {opt.label}
                </div>
                {opt.detail && (
                  <div style={{ fontSize: 10, color: "#94A3B8", marginTop: 1 }}>
                    {opt.detail}
                  </div>
                )}
              </div>
              <div style={{ textAlign: "right" }}>
                {hasPrice ? (
                  <>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        color: isSel ? "#EA580C" : "#334155",
                      }}
                    >
                      ${opt.totalPrice.toFixed(2)}
                    </div>
                    <div style={{ fontSize: 10, color: "#94A3B8" }}>
                      {opt.key === "per_person"
                        ? `$${opt.unitPrice.toFixed(2)} ${opt.caption}`
                        : opt.caption}
                    </div>
                  </>
                ) : (
                  <span style={{ fontSize: 10, color: "#CBD5E1" }}>No rate set</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// AirlineFareEditor
//
// International sectors don't have a reliable fixed fare the way domestic
// ("local") sectors do — the actual ticket price is only known at booking
// time and moves fare-to-fare. This editor lets the office type in the real
// per-person fare quoted for THIS itinerary; that figure always overrides
// the service's own stored (indicative) selling price everywhere pricing is
// calculated (Pricing sheet, PDF, land-package totals).
// ─────────────────────────────────────────────────────────────────────────────

interface AirlineFareEditorProps {
  /** Current effective per-person price (manual override if set, else the service's indicative price) */
  pricePerPerson: number;
  /** True once the office has typed in a real fare for this selection */
  isManualPrice: boolean;
  sectorName?: string | null;
  onUpdate: (manualPricePerPerson: number | null) => void;
}

export function AirlineFareEditor({
  pricePerPerson,
  isManualPrice,
  sectorName,
  onUpdate,
}: AirlineFareEditorProps) {
  const [draft, setDraft] = useState<string>(pricePerPerson ? String(pricePerPerson) : "");

  useEffect(() => {
    setDraft(pricePerPerson ? String(pricePerPerson) : "");
  }, [pricePerPerson]);

  const commit = () => {
    const parsed = parseFloat(draft);
    if (!draft.trim() || Number.isNaN(parsed) || parsed <= 0) {
      onUpdate(null); // clear override — falls back to service's indicative price
      return;
    }
    onUpdate(parsed);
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
      <div
        style={{
          fontSize: 10,
          fontWeight: 700,
          color: "#94A3B8",
          textTransform: "uppercase",
          letterSpacing: "0.07em",
          marginBottom: 8,
        }}
      >
        International Fare{sectorName ? ` — ${sectorName}` : ""}
      </div>

      <div style={{ fontSize: 11, color: "#64748B", marginBottom: 8 }}>
        International fares aren't fixed — enter the actual per-person fare
        quoted for this booking. It replaces the service's indicative price
        for costing, the pricing sheet, and the PDF.
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 12, color: "#334155", fontWeight: 600 }}>$</span>
        <input
          type="number"
          min={0}
          step="0.01"
          value={draft}
          placeholder="0.00"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
          style={{
            flex: 1,
            padding: "6px 10px",
            borderRadius: 7,
            border: "1.5px solid #E2E8F0",
            fontSize: 13,
            color: "#0F172A",
            outline: "none",
          }}
        />
        <span style={{ fontSize: 11, color: "#94A3B8" }}>per person</span>
      </div>

      <div style={{ marginTop: 6, fontSize: 11, fontWeight: 600 }}>
        {isManualPrice ? (
          <span style={{ color: "#16A34A" }}>✓ Manually confirmed fare</span>
        ) : (
          <span style={{ color: "#F97316" }}>
            ⚠ Indicative price — not yet confirmed for this booking
          </span>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// GuideAssignmentEditor
// ─────────────────────────────────────────────────────────────────────────────

interface GuideAssignmentEditorProps {
  guideQty: number;
  roleName: string | null;
  guideRole: any | null;
  groupSize: number;
  onUpdateQty: (qty: number) => void;
}

export function GuideAssignmentEditor({
  guideQty,
  roleName,
  guideRole,
  groupSize,
  onUpdateQty,
}: GuideAssignmentEditorProps) {
  const minCap: number | null = guideRole?.minCapacity ?? null;
  const maxCap: number | null = guideRole?.maxCapacity ?? null;
  const totalPax = maxCap ? guideQty * maxCap : null;
  const neededGuides = maxCap ? Math.ceil(groupSize / maxCap) : null;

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
      <div
        style={{
          fontSize: 10,
          fontWeight: 700,
          color: "#94A3B8",
          textTransform: "uppercase",
          letterSpacing: "0.07em",
          marginBottom: 8,
        }}
      >
        Guide — {groupSize} PAX
      </div>

      <div style={{ marginBottom: 8 }}>
        <div style={{ fontSize: 12, color: "#334155", marginBottom: 4 }}>
          Role: <strong>{roleName ?? "—"}</strong>
        </div>
        <div style={{ fontSize: 11, color: "#94A3B8" }}>
          Capacity: min {minCap ?? "—"} · max {maxCap ?? "—"}
          {minCap != null && groupSize < minCap && (
            <span style={{ color: "#EF4444", marginLeft: 6, fontWeight: 600 }}>
              ⚠ Min cap ({minCap}) exceeds group size
            </span>
          )}
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 11, color: "#64748B" }}>Guides needed:</span>
        <button
          onClick={() => onUpdateQty(Math.max(1, guideQty - 1))}
          style={{
            width: 22,
            height: 22,
            borderRadius: 5,
            border: "1px solid #E2E8F0",
            background: "#fff",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          −
        </button>
        <span
          style={{
            fontWeight: 700,
            color: "#16A34A",
            minWidth: 20,
            textAlign: "center",
          }}
        >
          {guideQty}
        </span>
        <button
          onClick={() => onUpdateQty(guideQty + 1)}
          style={{
            width: 22,
            height: 22,
            borderRadius: 5,
            border: "1px solid #E2E8F0",
            background: "#fff",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          +
        </button>
        {maxCap && (
          <span style={{ fontSize: 11, color: "#94A3B8" }}>
            × {maxCap} max cap = {guideQty * maxCap} pax
          </span>
        )}
      </div>

      {maxCap && totalPax !== null && totalPax < groupSize && (
        <div
          style={{ marginTop: 6, fontSize: 11, color: "#F97316", fontWeight: 600 }}
        >
          Need {neededGuides} guide{neededGuides !== 1 ? "s" : ""} to cover{" "}
          {groupSize} PAX
        </div>
      )}
    </div>
  );
}