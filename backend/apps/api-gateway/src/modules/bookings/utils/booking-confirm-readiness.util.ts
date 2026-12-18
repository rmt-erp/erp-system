// ─────────────────────────────────────────────────────────────────────────────
// Server-side twin of frontend getConfirmBlockers (booking-confirm-readiness.ts).
//
// A booking can be confirmed only when every itinerary line is sorted:
//   Accommodation → status Confirmed
//   Transport     → vehicle number AND road captain for EVERY booked vehicle, status Confirmed
//   Flight        → PNR entered, TTL date set, status Confirmed (or Issued — an Issued flight counts as Confirmed)
//   Guide         → a guide picked (name differs from the guide service name), status Confirmed (porters are skipped)
// Lines are paired the same way the itinerary table does: the Nth selection of a type on a day ↔ the Nth
// supplier-status row of that type and day. No Nest / TypeORM imports, so it is unit-testable.
// KEEP IN SYNC with the frontend file.
// ─────────────────────────────────────────────────────────────────────────────
import { vehicleQty } from './booking-vehicle.util';

export interface ReadinessRow {
  supplierType: string;
  dayNumber: number | null;
  status: string;
  supplierName?: string | null;
  confirmationNumber?: string | null;
  ttlDate?: string | null;
  vehicleAssignments?: { vehicleNumber?: string | null; vendorId?: string | null; roadCaptainId?: string | null; roadCaptainName?: string | null }[] | null;
}

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase();

/**
 * Porters are stored as guide selections too (same rule as the guide planning sheet). They are not shown on the Itinerary
 * table and have no status to work, so they never hold a booking back. Pairing is positional, so a skipped porter still
 * counts as a position. KEEP IN SYNC with isPorterGuideSelection in the frontend file.
 */
function isPorterGuide(g: any): boolean {
  const role = String(g?.roleName ?? g?._guideRole?.name ?? '').trim();
  const rateRoles = role
    ? []
    : (Array.isArray(g?.guideStaffRates) ? g.guideStaffRates : []).map((r: any) => String(r?.roleName ?? '').trim());
  return [role, g?.serviceName, ...rateRoles].join(' ').toLowerCase().includes('porter');
}

/** True when nothing is left to do before the booking can be confirmed. */
export function isReadyToConfirm(
  days: any[] | null | undefined,
  rows: ReadinessRow[],
  /** `booking.lineStatuses` — a flight set to Issued is stored as `TICKETING:<day>:<index>` = 'issued'. */
  lineStatuses?: Record<string, string> | null,
): boolean {
  const byTypeDay = new Map<string, ReadinessRow[]>();
  for (const r of rows) {
    const key = `${r.supplierType}:${r.dayNumber ?? ''}`;
    if (!byTypeDay.has(key)) byTypeDay.set(key, []);
    byTypeDay.get(key)!.push(r);
  }
  const arr = (v: unknown): any[] => (Array.isArray(v) ? v : []);

  for (const day of arr(days)) {
    const dn = Number(day?.dayNumber);

    for (let i = 0; i < arr(day?.hotelSelections).length; i++) {
      const s = byTypeDay.get(`hotel:${dn}`)?.[i];
      if (!s || s.status !== 'confirmed') return false;
    }

    const transports = arr(day?.transportSelections);
    for (let i = 0; i < transports.length; i++) {
      const s = byTypeDay.get(`transport:${dn}`)?.[i];
      if (!s || s.status !== 'confirmed') return false;
      const qty = Math.max(vehicleQty(transports[i]?._vehicleQty), s.vehicleAssignments?.length ?? 0);
      for (let k = 0; k < qty; k++) {
        const a = s.vehicleAssignments?.[k];
        // A road captain is either picked from the inventory (id) or typed in (name only, vendor route lines).
        // KEEP IN SYNC with the frontend booking-confirm-readiness.ts.
        // Every vehicle needs a vehicle number OR a vendor.
        if (!String(a?.vehicleNumber ?? '').trim() && !String(a?.vendorId ?? '').trim()) return false;
        if (!a?.roadCaptainId && !String(a?.roadCaptainName ?? '').trim()) return false;
      }
    }

    for (let i = 0; i < arr(day?.airlineSelections).length; i++) {
      const s = byTypeDay.get(`flight:${dn}`)?.[i];
      // An Issued flight counts as Confirmed (a Cancelled one never does).
      const issued = !!s && s.status !== 'cancelled' && lineStatuses?.[`TICKETING:${dn}:${i}`] === 'issued';
      if (!s || (s.status !== 'confirmed' && !issued)) return false;
      if (!String(s.confirmationNumber ?? '').trim() || !String(s.ttlDate ?? '').trim()) return false;
    }

    const guides = arr(day?.guideSelections);
    for (let i = 0; i < guides.length; i++) {
      if (isPorterGuide(guides[i])) continue;
      const s = byTypeDay.get(`guide:${dn}`)?.[i];
      if (!s || s.status !== 'confirmed') return false;
      const saved = norm(s.supplierName);
      if (!saved || saved === norm(guides[i]?.serviceName)) return false;
    }
  }
  return true;
}