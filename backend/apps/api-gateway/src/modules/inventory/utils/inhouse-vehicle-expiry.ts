// Shared by InventoryService (alerts endpoint) and InhouseVehicleExpiryScheduler
// (daily notifications) so both agree on what counts as "expiring" / "expired".

export const INHOUSE_VEHICLE_DOCS = [
    { key: 'blueBookExpiry',    label: 'Blue Book' },
    { key: 'insuranceExpiry',   label: 'Insurance' },
    { key: 'roadTaxExpiry',     label: 'Road Tax' },
    { key: 'routePermitExpiry', label: 'Route Permit' },
    { key: 'pollutionExpiry',   label: 'Pollution Test' },
] as const;

export type InhouseVehicleDocKey = (typeof INHOUSE_VEHICLE_DOCS)[number]['key'];

export interface InhouseVehicleExpiryAlert {
    vehicleId: string;
    vehicleNumber: string;
    vehicleName: string | null;
    documentKey: InhouseVehicleDocKey;
    documentLabel: string;
    /** YYYY-MM-DD */
    expiryDate: string;
    /** Whole days from today (UTC). Negative = already expired, 0 = expires today. */
    daysLeft: number;
    status: 'expired' | 'expiring';
}

/** Today as a UTC midnight timestamp (matches the other schedulers, which work in UTC dates). */
export function utcTodayMs(now: Date = new Date()): number {
    return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

/** Whole days between today and a YYYY-MM-DD date string (null when unparsable). */
export function daysUntil(dateStr: string | null | undefined, now: Date = new Date()): number | null {
    if (!dateStr) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr));
    if (!m) return null;
    const target = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Math.round((target - utcTodayMs(now)) / 86_400_000);
}

export function formatExpiryDate(dateStr: string): string {
    return new Date(String(dateStr).slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-GB', {
        day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
    });
}

/**
 * Every document that is expired or expires within `windowDays`, most urgent first.
 * Inactive vehicles are skipped by the caller (pass only the vehicles to check).
 */
export function computeExpiryAlerts(
    vehicles: Array<{ id: string; vehicleNumber: string; vehicleName: string | null } & Partial<Record<InhouseVehicleDocKey, string | null>>>,
    windowDays: number,
    now: Date = new Date(),
): InhouseVehicleExpiryAlert[] {
    const out: InhouseVehicleExpiryAlert[] = [];
    for (const v of vehicles) {
        for (const doc of INHOUSE_VEHICLE_DOCS) {
            const raw = v[doc.key];
            const days = daysUntil(raw, now);
            if (days === null || days > windowDays) continue;
            out.push({
                vehicleId: v.id,
                vehicleNumber: v.vehicleNumber,
                vehicleName: v.vehicleName ?? null,
                documentKey: doc.key,
                documentLabel: doc.label,
                expiryDate: String(raw).slice(0, 10),
                daysLeft: days,
                status: days < 0 ? 'expired' : 'expiring',
            });
        }
    }
    return out.sort((a, b) => a.daysLeft - b.daysLeft || a.vehicleNumber.localeCompare(b.vehicleNumber));
}