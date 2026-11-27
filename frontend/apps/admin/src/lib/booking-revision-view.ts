import type { BookingRevisionSummary, RevisionScope } from '@/lib/api/bookingApi';

/** Same name fields the server uses when it writes the "Hotel added: Hyatt" lines. */
const NAME_KEYS = [
  'hotelName', 'vendorName', 'supplierName', 'activityName', 'name', 'title',
  'vehicleTypeName', 'airlineName', 'guideName', 'permitName', 'label', 'refName',
];

const GROUPS: { key: string; label: string }[] = [
  { key: 'hotelSelections', label: 'Hotels' },
  { key: 'transportSelections', label: 'Transport' },
  { key: 'airlineSelections', label: 'Flights' },
  { key: 'guideSelections', label: 'Guides' },
  { key: 'permitSelections', label: 'Permits' },
  { key: 'activitySelections', label: 'Activities' },
  { key: 'activitySupplierSelections', label: 'Activity suppliers' },
];

export const SCOPE_LABEL: Record<RevisionScope, string> = {
  itinerary: 'Itinerary',
  invoice: 'Invoice',
  both: 'Itinerary and invoice',
};

/** Label for any revision scope, including trip-detail amendments. */
export function scopeLabel(scope: BookingRevisionSummary['scope']): string | null {
  if (!scope) return null;
  if (scope === 'trip') return 'Trip details';
  if (scope === 'additional') return 'Additional booking';
  return SCOPE_LABEL[scope];
}

/** "Departure date: 2026-11-01 → 2026-11-03" style lines for a trip amendment. */
export function tripChangeLines(r: Pick<BookingRevisionSummary, 'changes'>): string[] {
  return (r.changes?.trip ?? []).map((c) => {
    const oldV = c.oldValue === null || c.oldValue === '' ? null : String(c.oldValue);
    const newV = c.newValue === null || c.newValue === '' ? null : String(c.newValue);
    if (oldV && newV) return `${c.label}: ${oldV} → ${newV}`;
    if (newV) return `${c.label}: ${newV}`;
    if (oldV) return `${c.label}: ${oldV}`;
    return c.label;
  });
}

export function itemLabel(item: any): string {
  for (const k of NAME_KEYS) {
    const v = item?.[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return 'Item';
}

export interface DayItemGroup {
  label: string;
  items: string[];
}

/** The items of one snapshot day, grouped for a read-only display. Empty groups are left out. */
export function dayItemGroups(day: any): DayItemGroup[] {
  const out: DayItemGroup[] = [];
  const program = (Array.isArray(day?.activities) ? day.activities : [])
    .map((a: any) => (typeof a?.title === 'string' && a.title.trim() ? a.title.trim() : null))
    .filter((t: string | null): t is string => !!t);
  if (program.length) out.push({ label: 'Program', items: program });
  for (const g of GROUPS) {
    const list = Array.isArray(day?.[g.key]) ? day[g.key] : [];
    if (list.length) out.push({ label: g.label, items: list.map(itemLabel) });
  }
  return out;
}

/** Highest revision number, or 0 when the booking has never been amended. */
export function latestRevisionNumber(revisions: Pick<BookingRevisionSummary, 'revisionNumber'>[] | null | undefined): number {
  return Math.max(0, ...(revisions ?? []).map((r) => Number(r.revisionNumber) || 0));
}

/** The newest AMENDMENT (not the baseline) — what "last amended" refers to. */
export function latestAmendment<T extends Pick<BookingRevisionSummary, 'kind' | 'revisionNumber'>>(
  revisions: T[] | null | undefined,
): T | null {
  const amendments = (revisions ?? []).filter((r) => r.kind === 'amendment');
  if (!amendments.length) return null;
  return amendments.reduce((a, b) => (b.revisionNumber > a.revisionNumber ? b : a));
}

/** "Version 3", "Version 1 (original)". */
export function versionLabel(r: Pick<BookingRevisionSummary, 'revisionNumber' | 'kind'>): string {
  return r.kind === 'original' ? `Version ${r.revisionNumber} (original)` : `Version ${r.revisionNumber}`;
}

export function formatWhen(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function formatDay(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** "Days 1, 3, 4", "Day 2" or "" when none were recorded. */
export function daysLabel(nums: number[] | null | undefined): string {
  const n = (nums ?? []).filter((x) => Number.isInteger(x));
  if (!n.length) return '';
  return `${n.length === 1 ? 'Day' : 'Days'} ${n.join(', ')}`;
}

/** URL of a version. The latest one is the booking page itself. */
export function revisionHref(bookingId: string, revisionNumber: number, latestNumber: number): string {
  return revisionNumber === latestNumber ? `/bookings/${bookingId}` : `/bookings/${bookingId}/revisions/${revisionNumber}`;
}