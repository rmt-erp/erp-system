"use client";

import React, { useState, useEffect } from "react";
import { Check } from "lucide-react";

// ─────────────────────────────────────────────────────────────────────────────
// VehicleAssignmentEditor
// ─────────────────────────────────────────────────────────────────────────────

interface VehicleAssignmentEditorProps {
  allRates: any[];
  selectedVehicleTypeId: string | null;
  vehicleQty: number;
  groupSize: number;
  onUpdate: (vehicleTypeId: string, vehicleTypeName: string, qty: number) => void;
}

export function VehicleAssignmentEditor({
  allRates,
  selectedVehicleTypeId,
  vehicleQty,
  groupSize,
  onUpdate,
}: VehicleAssignmentEditorProps) {
  const [selections, setSelections] = useState<
    Array<{
      vehicleTypeId: string;
      vehicleTypeName: string;
      cap: number | null;
      qty: number;
    }>
  >(() => {
    if (!allRates.length) return [];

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

    const withCap = allRates
      .filter((r) => r._inventoryCap != null && r._inventoryCap > 0)
      .sort((a, b) => (b._inventoryCap ?? 0) - (a._inventoryCap ?? 0));
    if (!withCap.length)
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

    const fits = withCap.filter((r) => (r._inventoryCap ?? 0) >= groupSize);
    if (fits.length) {
      const best = fits[fits.length - 1];
      return [
        {
          vehicleTypeId: best.vehicleTypeId,
          vehicleTypeName: best.vehicleTypeName,
          cap: best._inventoryCap,
          qty: 1,
        },
      ];
    }

    let remaining = groupSize;
    const tally = new Map<
      string,
      { vehicleTypeId: string; vehicleTypeName: string; cap: number; qty: number }
    >();
    while (remaining > 0) {
      const candidate =
        withCap.find((r) => (r._inventoryCap ?? 0) <= remaining) ??
        withCap[withCap.length - 1];
      const key = candidate.vehicleTypeId;
      if (tally.has(key)) tally.get(key)!.qty++;
      else
        tally.set(key, {
          vehicleTypeId: candidate.vehicleTypeId,
          vehicleTypeName: candidate.vehicleTypeName,
          cap: candidate._inventoryCap ?? 1,
          qty: 1,
        });
      remaining -= candidate._inventoryCap ?? 1;
    }
    return Array.from(tally.values());
  });

  useEffect(() => {
    if (!selections.length) return;
    const primary = [...selections].sort(
      (a, b) => (b.cap ?? 0) - (a.cap ?? 0),
    )[0];
    onUpdate(primary.vehicleTypeId, primary.vehicleTypeName, primary.qty);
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
      const suggestedQty = cap ? Math.ceil(groupSize / cap) : 1;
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
          const suggestedQty = cap ? Math.ceil(groupSize / cap) : 1;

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