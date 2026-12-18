import type { BookingSupplierStatus } from '@/lib/api/bookingApi';

/**
 * Everything that must be in place before a booking can be CONFIRMED.
 * Works off the same two inputs the itinerary table uses — the booking's
 * `itinerarySnapshot` days and its seeded supplier-status rows — and pairs
 * them the same way (Nth selection of a type on a day ↔ Nth supplier row of
 * that type/day), so what blocks confirmation is exactly what the table shows.
 *
 *   Accommodation → every status Confirmed
 *   Transport     → vehicle number AND road captain picked for EVERY booked
 *                   vehicle, and status Confirmed.
 *   Flight        → PNR entered, TTL date set, status Confirmed (or Issued — an Issued flight counts as Confirmed)
 *   Guide         → a guide picked, and status Confirmed (porters are not part of this)
 */

export interface ConfirmBlocker {
  section: 'Accommodation' | 'Transport' | 'Flight' | 'Guide';
  dayNumber: number;
  /** Vendor / guide-service name, for display. */
  label: string;
  issues: string[];
}

const MAX_VEHICLE_SLOTS = 20; // same cap the itinerary table uses
const clampQty = (v: unknown): number => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, MAX_VEHICLE_SLOTS) : 1;
};
const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();

/**
 * Porters are stored as guide selections too (same rule as the guide planning sheet: the role, the service it was picked
 * from, or — when there is no role — the roles on its rate rows). Porters are not shown on the Itinerary table and have no
 * status to work, so they never block a booking. Their supplier-status rows still exist: lines are paired by position,
 * so the Nth selection must keep counting even when it is skipped.
 */
export function isPorterGuideSelection(g: any): boolean {
  const role = String(g?.roleName ?? g?._guideRole?.name ?? '').trim();
  const rateRoles = role
    ? []
    : (Array.isArray(g?.guideStaffRates) ? g.guideStaffRates : []).map((r: any) => String(r?.roleName ?? '').trim());
  return [role, g?.serviceName, ...rateRoles].join(' ').toLowerCase().includes('porter');
}

const NOT_SYNCED = 'Not synced yet — use “Sync statuses from itinerary” on the Itinerary tab';

/**
 * Per-line status overrides stored on the booking (`booking.lineStatuses`). A flight picked as "Issued" on the Itinerary
 * table / Ticketing dashboard is stored here as `TICKETING:<day>:<index>` = 'issued'.
 */
export type LineStatusOverrides = Record<string, string> | null | undefined;

export function getConfirmBlockers(
  days: any[] | null | undefined,
  suppliers: BookingSupplierStatus[],
  lineStatuses?: LineStatusOverrides,
): ConfirmBlocker[] {
  const byTypeDay = new Map<string, BookingSupplierStatus[]>();
  for (const s of suppliers) {
    const key = `${s.supplierType}:${s.dayNumber ?? ''}`;
    if (!byTypeDay.has(key)) byTypeDay.set(key, []);
    byTypeDay.get(key)!.push(s);
  }

  const out: ConfirmBlocker[] = [];
  const sorted = [...(days ?? [])].sort((a, b) => a.dayNumber - b.dayNumber);

  const statusIssue = (s: BookingSupplierStatus): string | null =>
    s.status === 'confirmed' ? null : `Status is ${s.status === 'cancelled' ? 'Cancelled' : 'Pending'} — must be Confirmed`;

  for (const day of sorted) {
    const dn: number = day.dayNumber;

    // Accommodation
    (day?.hotelSelections ?? []).forEach((h: any, i: number) => {
      const s = byTypeDay.get(`hotel:${dn}`)?.[i];
      const issues: string[] = [];
      if (!s) issues.push(NOT_SYNCED);
      else {
        const st = statusIssue(s);
        if (st) issues.push(st);
      }
      if (issues.length) out.push({ section: 'Accommodation', dayNumber: dn, label: h?.vendorName || 'Accommodation', issues });
    });

    // Transport
    (day?.transportSelections ?? []).forEach((t: any, i: number) => {
      const s = byTypeDay.get(`transport:${dn}`)?.[i];
      const issues: string[] = [];
      if (!s) issues.push(NOT_SYNCED);
      else {
        // International / Mountain lines can hold one vehicle per pax flight time — count every saved slot too.
        const qty = Math.max(clampQty(t?._vehicleQty), s.vehicleAssignments?.length ?? 0);
        for (let k = 0; k < qty; k++) {
          const a = s.vehicleAssignments?.[k];
          const tag = qty > 1 ? `Vehicle ${k + 1} of ${qty}: ` : '';
          // Every booked vehicle needs a vehicle number OR a vendor (the table's Vehicle Number dropdown holds either).
          if (!(a?.vehicleNumber ?? '').trim() && !a?.vendorId) issues.push(`${tag}vehicle number or vendor not selected`);
          // A road captain is either picked from the inventory (id) or typed in (name only, vendor route lines).
          if (!a?.roadCaptainId && !(a?.roadCaptainName ?? '').trim()) issues.push(`${tag}road captain not selected`);
        }
        const st = statusIssue(s);
        if (st) issues.push(st);
      }
      if (issues.length) out.push({ section: 'Transport', dayNumber: dn, label: t?.vendorName || 'Transport', issues });
    });

    // Flight
    (day?.airlineSelections ?? []).forEach((a: any, i: number) => {
      const s = byTypeDay.get(`flight:${dn}`)?.[i];
      const issues: string[] = [];
      if (!s) issues.push(NOT_SYNCED);
      else {
        if (!(s.confirmationNumber ?? '').trim()) issues.push('PNR not entered');
        if (!(s.ttlDate ?? '').toString().trim()) issues.push('TTL date not set');
        // An Issued flight counts as Confirmed (a Cancelled one never does).
        const issued = s.status !== 'cancelled' && lineStatuses?.[`TICKETING:${dn}:${i}`] === 'issued';
        const st = issued ? null : statusIssue(s);
        if (st) issues.push(st);
      }
      if (issues.length) {
        out.push({
          section: 'Flight',
          dayNumber: dn,
          label: [a?.vendorName, a?.flightNumber].filter(Boolean).join(' ') || 'Flight',
          issues,
        });
      }
    });

    // Guide
    (day?.guideSelections ?? []).forEach((g: any, i: number) => {
      if (isPorterGuideSelection(g)) return; // porters are not shown and have no status to sort out
      const s = byTypeDay.get(`guide:${dn}`)?.[i];
      const issues: string[] = [];
      if (!s) issues.push(NOT_SYNCED);
      else {
        // The status row is seeded with the guide SERVICE name, which isn't a
        // chosen person — a guide only counts as selected once the saved name
        // differs from it (same rule as the itinerary table).
        const saved = norm(s.supplierName);
        if (!saved || saved === norm(g?.serviceName)) issues.push('Guide not selected');
        const st = statusIssue(s);
        if (st) issues.push(st);
      }
      if (issues.length) out.push({ section: 'Guide', dayNumber: dn, label: g?.roleName || g?.serviceName || 'Guide', issues });
    });
  }

  return out;
}