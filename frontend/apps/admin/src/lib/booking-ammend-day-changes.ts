import type { AmendChangeGroup, AmendChangeLine } from '@/lib/booking-amend-changes';

/**
 * Lists what was amended on the itinerary days (and the price) for the
 * "New task" window that follows Save amendment. Pure — no React, no network.
 *
 * Per changed day: title / notes, the day's own activities, and every hotel,
 * transport, flight, guide, permit, activity and activity-supplier line that was
 * added, removed or changed. UI-only fields (those starting with "_", except
 * `_instanceKey`) are ignored so they never show up as a change.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function fmtDate(v: unknown): string {
  const s = String(v ?? '').trim().slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return s || '—';
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

const text = (v: unknown, max = 140): string => {
  const s = v == null ? '' : String(v).replace(/\s+/g, ' ').trim();
  if (!s) return '—';
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};

function strip(value: any): any {
  if (Array.isArray(value)) return value.map(strip);
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const k of Object.keys(value).sort()) {
      if (k.startsWith('_') && k !== '_instanceKey') continue;
      if (value[k] === undefined) continue;
      out[k] = strip(value[k]);
    }
    return out;
  }
  return value;
}
const same = (a: any, b: any) => JSON.stringify(strip(a)) === JSON.stringify(strip(b));

const roomsText = (rooms: any): string =>
  Array.isArray(rooms) && rooms.length
    ? rooms.map((r: any) => String(r?.roomTypeName ?? 'Room')).join(', ')
    : '—';

type Field = [key: string, label: string, format?: (v: any) => string];

interface Category {
  key: string;
  noun: string;
  name: (s: any) => string;
  ident: (s: any) => string;
  fields: Field[];
}

const join = (...parts: unknown[]) => parts.map((p) => String(p ?? '').trim()).filter(Boolean).join(' · ');

const CATEGORIES: Category[] = [
  {
    key: 'hotelSelections',
    noun: 'Hotel',
    name: (s) => join(s.vendorName),
    ident: (s) => String(s.vendorId ?? s.vendorName ?? ''),
    fields: [
      ['checkIn', 'Check-in', fmtDate],
      ['checkOut', 'Check-out', fmtDate],
      ['rooms', 'Rooms', roomsText],
      ['notes', 'Notes', text],
    ],
  },
  {
    key: 'transportSelections',
    noun: 'Transport',
    name: (s) => join(s.vendorName, s.serviceName),
    ident: (s) => `${s.vendorId ?? ''}|${s.serviceId ?? ''}`,
    fields: [
      ['vehicleTypeName', 'Vehicle', text],
      ['serviceName', 'Service', text],
      ['notes', 'Notes', text],
    ],
  },
  {
    key: 'airlineSelections',
    noun: 'Flight',
    name: (s) => join(s.vendorName, s.sectorName, s.flightNumber),
    ident: (s) => `${s.vendorId ?? ''}|${s.sectorId ?? ''}`,
    fields: [
      ['flightNumber', 'Flight no.', text],
      ['flightDate', 'Departure date', text],
      ['flightArrivalDate', 'Arrival date', text],
      ['flightTime', 'Flight time', text],
      ['sectorName', 'Sector', text],
      ['notes', 'Notes', text],
    ],
  },
  {
    key: 'guideSelections',
    noun: 'Guide',
    name: (s) => join(s.serviceName, s.roleName),
    ident: (s) => String(s.serviceId ?? s.serviceName ?? ''),
    fields: [
      ['roleName', 'Role', text],
      ['notes', 'Notes', text],
    ],
  },
  {
    key: 'permitSelections',
    noun: 'Permit',
    name: (s) => join(s.serviceName, s.permitName),
    ident: (s) => String(s.serviceId ?? s.serviceName ?? ''),
    fields: [['notes', 'Notes', text]],
  },
  {
    key: 'activitySelections',
    noun: 'Activity',
    name: (s) => join(s.activityName, s.productName),
    ident: (s) => String(s.activityId ?? s.activityName ?? ''),
    fields: [
      ['productName', 'Product', text],
      ['notes', 'Notes', text],
    ],
  },
  {
    key: 'activitySupplierSelections',
    noun: 'Activity supplier',
    name: (s) => join(s.vendorName, s.activityName),
    ident: (s) => `${s.vendorId ?? ''}|${s.activityName ?? ''}|${s._rateKey ?? ''}`,
    fields: [['notes', 'Notes', text]],
  },
];

/** Pairs items of the old and new list: by `_instanceKey` when present, else by identity (+ order for repeats). */
function pair(oldList: any[], newList: any[], ident: (s: any) => string) {
  const keyed = (list: any[]) => {
    const seen = new Map<string, number>();
    return list.map((item) => {
      const base = item?._instanceKey ? `i:${item._instanceKey}` : `n:${ident(item)}`;
      const n = seen.get(base) ?? 0;
      seen.set(base, n + 1);
      return { key: `${base}#${n}`, item };
    });
  };
  const a = keyed(oldList);
  const b = keyed(newList);
  const bMap = new Map(b.map((x) => [x.key, x.item]));
  const aMap = new Map(a.map((x) => [x.key, x.item]));
  return {
    removed: a.filter((x) => !bMap.has(x.key)).map((x) => x.item),
    added: b.filter((x) => !aMap.has(x.key)).map((x) => x.item),
    matched: a.filter((x) => bMap.has(x.key)).map((x) => ({ before: x.item, after: bMap.get(x.key) })),
  };
}

function diffDay(before: any, after: any): AmendChangeLine[] {
  const lines: AmendChangeLine[] = [];

  if ((before?.title ?? '') !== (after?.title ?? '')) {
    lines.push({ label: 'Day title', from: text(before?.title), to: text(after?.title) });
  }
  if ((before?.notes ?? '') !== (after?.notes ?? '')) {
    lines.push({ label: 'Day notes', from: text(before?.notes), to: text(after?.notes) });
  }

  // The day's own timeline entries.
  const oldActs: any[] = Array.isArray(before?.activities) ? before.activities : [];
  const newActs: any[] = Array.isArray(after?.activities) ? after.activities : [];
  const byId = new Map(oldActs.map((a) => [a?.id, a]));
  const newIds = new Set(newActs.map((a) => a?.id));
  const actName = (a: any) => join(a?.time, a?.title) || 'Untitled';
  for (const a of newActs) {
    const old = byId.get(a?.id);
    if (!old) lines.push({ label: 'Day activity added', to: actName(a) });
    else if (!same(old, a)) lines.push({ label: 'Day activity changed', from: actName(old), to: actName(a) });
  }
  for (const a of oldActs) {
    if (!newIds.has(a?.id)) lines.push({ label: 'Day activity removed', from: actName(a) });
  }

  // Hotels, transport, flights, guides, permits, activities, suppliers.
  for (const cat of CATEGORIES) {
    const oldList: any[] = Array.isArray(before?.[cat.key]) ? before[cat.key] : [];
    const newList: any[] = Array.isArray(after?.[cat.key]) ? after[cat.key] : [];
    const { added, removed, matched } = pair(oldList, newList, cat.ident);
    for (const s of added) lines.push({ label: `${cat.noun} added`, to: cat.name(s) || '—' });
    for (const s of removed) lines.push({ label: `${cat.noun} removed`, from: cat.name(s) || '—' });
    for (const { before: o, after: n } of matched) {
      if (same(o, n)) continue;
      let described = false;
      for (const [key, label, fmt] of cat.fields) {
        if (JSON.stringify(strip(o?.[key])) === JSON.stringify(strip(n?.[key]))) continue;
        const f = fmt ?? text;
        lines.push({ label: `${cat.noun} · ${cat.name(n) || '—'} · ${label}`, from: f(o?.[key]), to: f(n?.[key]) });
        described = true;
      }
      // Something else on the line changed (rates, quantities …) — say so instead of hiding it.
      if (!described) lines.push({ label: `${cat.noun} · ${cat.name(n) || '—'}`, to: 'details / rates updated' });
    }
  }

  const oldImgs = Array.isArray(before?.images) ? before.images.length : 0;
  const newImgs = Array.isArray(after?.images) ? after.images.length : 0;
  if (oldImgs !== newImgs) lines.push({ label: 'Photos', from: String(oldImgs), to: String(newImgs) });

  return lines;
}

/** One group per changed day. `dayUpdates` is the object sent to the server (changed days only, keyed by day number). */
export function buildDayChangeGroups(originalDays: any[], dayUpdates: Record<string, any>): AmendChangeGroup[] {
  const groups: AmendChangeGroup[] = [];
  const numbers = Object.keys(dayUpdates).map(Number).sort((a, b) => a - b);
  for (const n of numbers) {
    const before = originalDays.find((d) => Number(d?.dayNumber) === n);
    const after = dayUpdates[String(n)];
    if (!before || !after) continue;
    const title = String(after?.title ?? before?.title ?? '').trim();
    const lines = diffDay(before, after);
    groups.push({
      title: `Day ${n}${title ? ` — ${text(title, 60)}` : ''}`,
      lines: lines.length ? lines : [{ label: 'Day details updated' }],
    });
  }
  return groups;
}

/** Price group, only when the costing was updated by this amendment. */
export function buildPriceChangeGroup(p: {
  currency: string;
  oldTotal: number;
  newTotal: number;
  categories: { category: string; oldTotal: number; newTotal: number }[];
  categoryLabel: (category: string) => string;
}): AmendChangeGroup | null {
  const money = (n: number) => `${p.currency} ${Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  const lines: AmendChangeLine[] = [];
  if (Math.round(p.oldTotal * 100) !== Math.round(p.newTotal * 100)) {
    lines.push({ label: 'Total', from: money(p.oldTotal), to: money(p.newTotal) });
  }
  for (const c of p.categories) {
    lines.push({ label: p.categoryLabel(c.category), from: money(c.oldTotal), to: money(c.newTotal) });
  }
  return lines.length ? { title: 'Price', lines } : null;
}