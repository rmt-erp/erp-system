// ─────────────────────────────────────────────────────────────────────────────
// Pure helpers for the "every booked vehicle needs a vehicle number" rule.
//
// Mirrors the pairing the booking itinerary table and the frontend's
// getConfirmBlockers use: the Nth transport selection on a day ↔ the Nth
// transport supplier-status row of that day, and a selection with quantity 2
// needs 2 vehicle numbers. No Nest / TypeORM imports, so it is unit-testable.
// ─────────────────────────────────────────────────────────────────────────────

/** Same cap the itinerary table uses. */
export const MAX_VEHICLE_SLOTS = 20;

export function vehicleQty(raw: unknown): number {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, MAX_VEHICLE_SLOTS) : 1;
}

export interface VehicleAssignmentLike {
  vehicleNumber?: string | null;
  /** A vehicle slot holds EITHER a vehicle number OR a transport vendor (picked from the same dropdown). */
  vendorId?: string | null;
}

/** 1-based slot numbers (Vehicle 1, 2 …) that still have neither a vehicle number nor a vendor. */
export function missingVehicleSlots(qty: number, assignments: VehicleAssignmentLike[] | null | undefined): number[] {
  const out: number[] = [];
  // International / Mountain lines can hold more vehicles than the itinerary quantity (one per pax flight time).
  const total = Math.max(qty, assignments?.length ?? 0);
  for (let k = 0; k < total; k++) {
    const a = assignments?.[k];
    if (!String(a?.vehicleNumber ?? '').trim() && !String(a?.vendorId ?? '').trim()) out.push(k + 1);
  }
  return out;
}

export interface SupplierRowLike {
  supplierType: string;
  dayNumber: number | null;
  vehicleAssignments?: VehicleAssignmentLike[] | null;
}

export interface MissingVehicle {
  dayNumber: number;
  label: string;
  qty: number;
  /** 1-based slot numbers without a vehicle number; all slots when the row is not synced yet. */
  slots: number[];
  synced: boolean;
}

/**
 * Every transport selection in the itinerary that is missing at least one
 * vehicle number. `suppliers` must be in the same order the list endpoint
 * returns them (type, day, created-at, id).
 */
export function findMissingVehicleNumbers(days: any[] | null | undefined, suppliers: SupplierRowLike[]): MissingVehicle[] {
  const byDay = new Map<number, SupplierRowLike[]>();
  for (const s of suppliers) {
    if (s.supplierType !== 'transport' || s.dayNumber == null) continue;
    if (!byDay.has(s.dayNumber)) byDay.set(s.dayNumber, []);
    byDay.get(s.dayNumber)!.push(s);
  }

  const out: MissingVehicle[] = [];
  const sorted = [...(Array.isArray(days) ? days : [])].sort((a, b) => Number(a?.dayNumber) - Number(b?.dayNumber));
  for (const day of sorted) {
    const dn = Number(day?.dayNumber);
    (Array.isArray(day?.transportSelections) ? day.transportSelections : []).forEach((t: any, i: number) => {
      const row = byDay.get(dn)?.[i];
      const qty = Math.max(vehicleQty(t?._vehicleQty), row?.vehicleAssignments?.length ?? 0);
      const slots = row ? missingVehicleSlots(qty, row.vehicleAssignments) : Array.from({ length: qty }, (_, k) => k + 1);
      if (slots.length) {
        out.push({ dayNumber: dn, label: t?.vendorName || t?.vehicleTypeName || 'Transport', qty, slots, synced: !!row });
      }
    });
  }
  return out;
}

export function describeMissingVehicle(m: MissingVehicle): string {
  if (!m.synced) return `Day ${m.dayNumber} – ${m.label}: not synced yet, so no vehicle number can be saved`;
  const which = m.qty > 1 ? `vehicle ${m.slots.join(', ')} of ${m.qty}` : 'vehicle';
  return `Day ${m.dayNumber} – ${m.label}: select a vehicle number or vendor for ${which}`;
}