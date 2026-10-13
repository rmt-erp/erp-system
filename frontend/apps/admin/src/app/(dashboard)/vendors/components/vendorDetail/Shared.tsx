// vendor-detail/Shared.tsx
// Complete shared primitives, helpers, constants, and types
'use client';

import React from 'react';
import { cn } from '@/lib/utils';
import { Plus, Pencil, X } from 'lucide-react';

// ── Date helpers ──────────────────────────────────────────────────────────────
export function fmtDate(d: string | null | undefined) {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('en-US', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
  } catch { return d; }
}

export function fmtRelative(d: string): string {
  const diff = Date.now() - new Date(d).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1)  return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)  return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7)  return `${days}d ago`;
  return fmtDate(d);
}

export function fmtDateTime(d: string): string {
  try {
    return new Date(d).toLocaleString('en-US', {
      day: 'numeric', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch { return d; }
}

// ── Status config ─────────────────────────────────────────────────────────────
export const STATUS_CFG: Record<string, { bar: string; badge: string; dot: string }> = {
  active:   { bar: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500' },
  inactive: { bar: 'bg-slate-300',   badge: 'bg-slate-100 text-slate-500 border-slate-200',      dot: 'bg-slate-400'  },
  pending:  { bar: 'bg-amber-400',   badge: 'bg-amber-50 text-amber-700 border-amber-200',       dot: 'bg-amber-400'  },
};

// ── Change log type config ─────────────────────────────────────────────────────
export const CHANGE_TYPE_CFG = {
  CREATE: { label: 'Created', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500', icon: Plus },
  UPDATE: { label: 'Updated', badge: 'bg-amber-50 text-amber-700 border-amber-200',       dot: 'bg-amber-400',  icon: Pencil },
  DELETE: { label: 'Deleted', badge: 'bg-red-50 text-red-700 border-red-200',             dot: 'bg-red-500',    icon: X },
} as const;

// ── Field label map (change logs) ─────────────────────────────────────────────
export const FIELD_LABELS: Record<string, string> = {
  name: 'Name', businessName: 'Business Name', description: 'Description',
  contactPerson: 'Contact Person', position: 'Position', phone: 'Phone',
  whatsapp: 'WhatsApp', email: 'Email', salesEmail: 'Sales Email',
  city: 'City', address: 'Address', starRating: 'Star Rating',
  vatPan: 'VAT/PAN', tdsApplicable: 'TDS Applicable', tdsRateOverride: 'TDS Rate Override',
  bankName: 'Bank Name', accountNumber: 'Account Number',
  contractStart: 'Contract Start', contractEnd: 'Contract End',
  paymentTerms: 'Payment Terms', currency: 'Currency', internalRating: 'Internal Rating',
  status: 'Status', tier: 'Tier', notes: 'Notes',
  partnerGroupId: 'Partner Group', partnerGroupName: 'Partner Group Name',
  checkInTime: 'Check-in Time', checkOutTime: 'Check-out Time',
  paymentConditions: 'Payment Conditions',
  roomTypeRates: 'Room Type Rates', mealExtraServices: 'Meals & Services',
  childPricing: 'Child Pricing', agentPricing: 'Agent Pricing',
  cancellationPolicy: 'Cancellation Policy', inclusionTags: 'Inclusion Tags',
  additionalProducts: 'Additional Products', hotelRooms: 'Hotel Rooms',
  singleSupplementPct: 'Single Supplement %', extraBedRate: 'Extra Bed Rate',
  focEveryNRooms: 'FOC Every N Rooms',
  docPanVat: 'Doc: PAN/VAT', docCompanyReg: 'Doc: Company Reg',
  docTaxClearance: 'Doc: Tax Clearance', docMasterAgreement: 'Doc: Master Agreement',
  docBusinessLicense: 'Doc: Business License',
};

export function fieldLabel(f: string): string {
  return FIELD_LABELS[f] ?? f.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
}

// ── Transport constants ───────────────────────────────────────────────────────
export const VEHICLE_TYPES = [
  { key: 'car',     label: 'Car',     sub: '1–3 Pax'   },
  { key: 'van',     label: 'Van',     sub: '4–7 Pax'   },
  { key: 'hiace',   label: 'Hi-Ace',  sub: '7–12 Pax'  },
  { key: 'coaster', label: 'Coaster', sub: '14–20 Pax' },
  { key: 'bus',     label: 'Bus',     sub: '28+ Pax'   },
] as const;

export const ROUTE_TYPES = [
  { key: 'city_transfer',    label: 'City Transfer'    },
  { key: 'airport_transfer', label: 'Airport Transfer' },
  { key: 'day_excursion',    label: 'Day Excursion'    },
  { key: 'multi_day',        label: 'Multi-Day'        },
] as const;

export function parseTransportGrid(meals: any[]) {
  const grid: Record<string, Record<string, { nett: number; fit: number; git: number }>> = {};
  for (const row of meals) {
    if (!row.name) continue;
    const [routeRaw, vehicleRaw] = row.name.split('/').map((s: string) => s.trim());
    if (!routeRaw || !vehicleRaw) continue;
    const routeKey   = ROUTE_TYPES.find(r => routeRaw.toLowerCase().includes(r.label.toLowerCase()))?.key;
    const vehicleKey = VEHICLE_TYPES.find(v => vehicleRaw.toLowerCase().includes(v.label.toLowerCase()))?.key;
    if (!routeKey || !vehicleKey) continue;
    if (!grid[routeKey]) grid[routeKey] = {};
    grid[routeKey][vehicleKey] = {
      nett: Number(row.nettRate ?? 0),
      fit:  Number(row.fitRate  ?? 0),
      git:  Number(row.gitRate  ?? 0),
    };
  }
  return grid;
}

// ── Badge colour map ──────────────────────────────────────────────────────────
export const BADGE_COLOURS: Record<string, string> = {
  amber:   'bg-amber-50 text-amber-700 border-amber-200',
  orange:  'bg-orange-50 text-orange-700 border-orange-200',
  rose:    'bg-rose-50 text-rose-700 border-rose-200',
  violet:  'bg-violet-50 text-violet-700 border-violet-200',
  sky:     'bg-sky-50 text-sky-700 border-sky-200',
  lime:    'bg-lime-50 text-lime-700 border-lime-200',
  indigo:  'bg-indigo-50 text-indigo-700 border-indigo-200',
  stone:   'bg-stone-100 text-stone-600 border-stone-300',
  emerald: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  teal:    'bg-teal-50 text-teal-700 border-teal-200',
  cyan:    'bg-cyan-50 text-cyan-700 border-cyan-200',
};

// ── Primitive UI components ───────────────────────────────────────────────────

export function Chip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn(
      'inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-widest px-2 py-0.5 rounded border',
      className,
    )}>
      {children}
    </span>
  );
}

export function KV({
  label, value, mono = false, span2 = false,
}: {
  label: string; value?: React.ReactNode; mono?: boolean; span2?: boolean;
}) {
  return (
    <div className={cn('space-y-1', span2 && 'col-span-2')}>
      <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">{label}</p>
      <p className={cn('text-sm text-slate-800 leading-snug', mono && 'font-mono')}>
        {value ?? <span className="text-slate-300">—</span>}
      </p>
    </div>
  );
}

export function SectionCard({
  title, icon, children, badge, className, action,
}: {
  title: string; icon: React.ReactNode; children: React.ReactNode;
  badge?: React.ReactNode; className?: string; action?: React.ReactNode;
}) {
  return (
    <div className={cn('bg-white border border-slate-200 rounded-xl overflow-hidden', className)}>
      <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-100 bg-slate-50">
        <span className="text-slate-400 shrink-0">{icon}</span>
        <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider flex-1">{title}</span>
        {badge}
        {action}
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}

export function EmptyState({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 border border-dashed border-slate-200 rounded-xl bg-slate-50/60">
      <div className="text-slate-300 mb-3">{icon}</div>
      <p className="text-xs text-slate-400 font-medium">{text}</p>
    </div>
  );
}

export function LoadingSkeleton() {
  return (
    <div className="flex flex-col h-full animate-pulse bg-slate-50">
      <div className="h-[140px] bg-white border-b border-slate-200 shrink-0" />
      <div className="flex-1 p-5 space-y-4">
        {[80, 140, 220, 160].map((h, i) => (
          <div key={i} className="rounded-xl bg-slate-100" style={{ height: h }} />
        ))}
      </div>
    </div>
  );
}

export function ProgressBar({
  value, max, colorCls,
}: { value: number; max: number; colorCls: string }) {
  const pct = max > 0 ? Math.min(Math.round((value / max) * 100), 100) : 0;
  return (
    <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
      <div
        className={cn('h-full rounded-full transition-all duration-500', colorCls)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function StatCard({
  label, value, sub, icon, colorCls, bgCls, borderCls,
}: {
  label: string; value: string | number; sub?: string;
  icon: React.ReactNode; colorCls: string; bgCls: string; borderCls: string;
}) {
  return (
    <div className={cn('rounded-xl border p-4 flex items-start gap-3', bgCls, borderCls)}>
      <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border', bgCls, borderCls)}>
        <span className={colorCls}>{icon}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn('text-xl font-bold leading-none mb-1 tabular-nums', colorCls)}>{value}</p>
        <p className="text-xs font-semibold text-slate-600 leading-tight">{label}</p>
        {sub && <p className="text-[10px] text-slate-400 mt-0.5 leading-tight">{sub}</p>}
      </div>
    </div>
  );
}

// ── Rate table head / cells ───────────────────────────────────────────────────
export function RateTableHead({ currency, hideNett = false }: { currency: string; hideNett?: boolean }) {
  return (
    <tr className="bg-slate-50 border-b border-slate-200">
      <th className="text-left px-4 py-2.5 text-[10px] font-semibold tracking-widest text-slate-500 uppercase">
        Tier / Type
      </th>
      {!hideNett && (
        <th className="px-3 py-2.5 text-[10px] font-semibold tracking-widest text-slate-500 uppercase text-center">
          Net <span className="font-normal opacity-60">({currency})</span>
        </th>
      )}
      <th className="px-3 py-2.5 text-[10px] font-semibold tracking-widest text-amber-600 uppercase text-center">
        FIT
      </th>
      <th className="px-3 py-2.5 text-[10px] font-semibold tracking-widest text-blue-600 uppercase text-center">
        GIT
      </th>
    </tr>
  );
}

export function NetCell({ value, currency }: { value: number | null | undefined; currency: string }) {
  if (!value) {
    return (
      <div className="rounded px-2 py-1.5 text-xs text-center bg-slate-50 text-slate-300 border border-slate-100">
        —
      </div>
    );
  }
  return (
    <div className="rounded px-2 py-1.5 text-xs text-center bg-slate-50 text-slate-600 border border-slate-200 font-semibold tabular-nums">
      {value.toLocaleString()}
    </div>
  );
}