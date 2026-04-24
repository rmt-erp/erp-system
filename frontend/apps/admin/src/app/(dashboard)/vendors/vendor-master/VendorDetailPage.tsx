'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import {
  Edit3, Trash2, AlertCircle, Check, Ban, Users,
  Phone, Mail, MapPin, Calendar, BadgePercent,
  ShieldCheck, BedDouble, Utensils, Tag, Layers,
  FileText, CreditCard, Truck, Package, Hotel,
  LayoutDashboard, TrendingUp, Star, ChevronDown, ChevronUp,
  ExternalLink, Sparkles, History, Plus, Pencil, X,
  Clock, ChevronLeft, ChevronRight, Filter, RotateCcw,
  AlertTriangle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  vendorApi, inventoryApi, type PartnerGroupDetail,
} from '@/lib/api/vendorApi';
import {
  useCurrencyConverter, getCurrSymbol, PriceCell, calcFIT, calcGIT,
  type DetectedInclusion,
} from '@/app/(dashboard)/vendors/components/vendorShared';
import type {
  Vendor, VendorChangeLog, VendorChangeLogQuery, PaginatedChangeLogs,
} from '../../../types/vendor';
import { TransportPricingTab } from '../components/TransportPricingTab';
import { serviceApi } from '@/lib/api/serviceApi';
import { apiClient } from '@/lib/api/client';
import { VehicleDetailsTab } from '../components/VehicleDetailTab';


// ── Helpers ───────────────────────────────────────────────────────────────────
function fmtDate(d: string | null | undefined) {
  if (!d) return '—';
  try { return new Date(d).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }); }
  catch { return d; }
}

function fmtRelative(d: string): string {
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

function fmtDateTime(d: string): string {
  try {
    return new Date(d).toLocaleString('en-US', {
      day: 'numeric', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch { return d; }
}

const STATUS_CFG: Record<string, { bar: string; badge: string; dot: string }> = {
  active:   { bar: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500' },
  inactive: { bar: 'bg-stone-300',   badge: 'bg-stone-100 text-stone-500 border-stone-200',     dot: 'bg-stone-400' },
  pending:  { bar: 'bg-amber-400',   badge: 'bg-amber-50 text-amber-700 border-amber-200',       dot: 'bg-amber-400' },
};

const CATEGORY_EMOJI: Record<string, string> = {
  'Hotel / Lodge': '🏨', 'Transport': '🚐', 'Airline': '✈️',
  'Guide / Staff': '🧭', 'DMC / Receptive': '🌐', 'Activity': '🎯', 'Miscellaneous': '📦',
};

// ── Change-log helpers ────────────────────────────────────────────────────────
const CHANGE_TYPE_CFG = {
  CREATE: { label: 'Created', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500', icon: Plus },
  UPDATE: { label: 'Updated', badge: 'bg-amber-50 text-amber-700 border-amber-200',       dot: 'bg-amber-400',  icon: Pencil },
  DELETE: { label: 'Deleted', badge: 'bg-red-50 text-red-700 border-red-200',             dot: 'bg-red-500',    icon: X },
} as const;

const FIELD_LABELS: Record<string, string> = {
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
  checkInTime:  'Check-in Time',
  checkOutTime: 'Check-out Time',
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

function fieldLabel(f: string): string {
  return FIELD_LABELS[f] ?? f.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
}

function buildChangeDescription(log: VendorChangeLog): string {
  // Detect revert marker in newData
  if ((log as any).newData?.__revertOf) return `Reverted to earlier state`;
  if (log.changeType === 'CREATE') return 'Vendor created';
  if (log.changeType === 'DELETE') return 'Vendor deleted';
  if (!log.changes?.length) return 'No changes recorded';
  const labels = log.changes.slice(0, 3).map(c => fieldLabel(c.field).toLowerCase());
  const suffix = log.changes.length > 3 ? ` +${log.changes.length - 3} more` : '';
  return `Updated ${labels.join(', ')}${suffix}`;
}

function userDisplayName(log: VendorChangeLog): string {
  if (log.changedByUser) {
    return `${log.changedByUser.firstName} ${log.changedByUser.lastName}`.trim();
  }
  return 'System';
}

/** Whether a log entry supports revert (has a previousData snapshot and is not a CREATE) */
function canRevert(log: VendorChangeLog): boolean {
  return (
    log.changeType !== 'CREATE' &&
    !!log.previousData &&
    Object.keys(log.previousData).length > 0
  );
}

// ── Transport constants ───────────────────────────────────────────────────────
const VEHICLE_TYPES = [
  { key: 'car',     label: 'Car',     sub: '1–3 Pax'   },
  { key: 'van',     label: 'Van',     sub: '4–7 Pax'   },
  { key: 'hiace',   label: 'Hi-Ace',  sub: '7–12 Pax'  },
  { key: 'coaster', label: 'Coaster', sub: '14–20 Pax' },
  { key: 'bus',     label: 'Bus',     sub: '28+ Pax'   },
] as const;

const ROUTE_TYPES = [
  { key: 'city_transfer',    label: 'City Transfer'    },
  { key: 'airport_transfer', label: 'Airport Transfer' },
  { key: 'day_excursion',    label: 'Day Excursion'    },
  { key: 'multi_day',        label: 'Multi-Day'        },
] as const;

function parseTransportGrid(meals: any[]) {
  const grid: Record<string, Record<string, { nett: number; fit: number; git: number }>> = {};
  for (const row of meals) {
    if (!row.name) continue;
    const [routeRaw, vehicleRaw] = row.name.split('/').map((s: string) => s.trim());
    if (!routeRaw || !vehicleRaw) continue;
    const routeKey   = ROUTE_TYPES.find(r => routeRaw.toLowerCase().includes(r.label.toLowerCase()))?.key;
    const vehicleKey = VEHICLE_TYPES.find(v => vehicleRaw.toLowerCase().includes(v.label.toLowerCase()))?.key;
    if (!routeKey || !vehicleKey) continue;
    if (!grid[routeKey]) grid[routeKey] = {};
    grid[routeKey][vehicleKey] = { nett: Number(row.nettRate ?? 0), fit: Number(row.fitRate ?? 0), git: Number(row.gitRate ?? 0) };
  }
  return grid;
}

// ── Primitives ────────────────────────────────────────────────────────────────
function Chip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-md border', className)}>
      {children}
    </span>
  );
}

function KV({ label, value, mono = false, span2 = false }: {
  label: string; value?: React.ReactNode; mono?: boolean; span2?: boolean;
}) {
  return (
    <div className={cn('space-y-1', span2 && 'col-span-2')}>
      <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">{label}</p>
      <p className={cn('text-sm text-stone-800 leading-snug', mono && 'font-mono')}>
        {value ?? <span className="text-stone-300">—</span>}
      </p>
    </div>
  );
}

function Card({ title, icon, children, badge, className, action }: {
  title: string; icon: React.ReactNode; children: React.ReactNode;
  badge?: React.ReactNode; className?: string; action?: React.ReactNode;
}) {
  return (
    <div className={cn('bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-sm', className)}>
      <div className="flex items-center gap-2.5 px-4 py-3 bg-gradient-to-r from-stone-50 to-white border-b border-stone-100">
        <span className="text-stone-400 shrink-0">{icon}</span>
        <span className="text-xs font-bold text-stone-600 uppercase tracking-wider flex-1">{title}</span>
        {badge}
        {action}
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
}

function Empty({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 border-2 border-dashed border-stone-200 rounded-2xl bg-stone-50/50">
      <div className="text-stone-200 mb-3">{icon}</div>
      <p className="text-xs text-stone-400 font-medium">{text}</p>
    </div>
  );
}

function LoadingSkeleton() {
  return (
    <div className="flex flex-col h-full animate-pulse bg-stone-50">
      <div className="h-[140px] bg-white border-b border-stone-200 shrink-0" />
      <div className="flex-1 p-5 space-y-4">
        {[80, 140, 220, 160].map((h, i) => (
          <div key={i} className="rounded-2xl bg-stone-100" style={{ height: h }} />
        ))}
      </div>
    </div>
  );
}

function StatCard({ label, value, sub, icon, colorCls, bgCls, borderCls }: {
  label: string; value: string | number; sub?: string;
  icon: React.ReactNode; colorCls: string; bgCls: string; borderCls: string;
}) {
  return (
    <div className={cn('rounded-2xl border p-4 flex items-start gap-3 shadow-sm', bgCls, borderCls)}>
      <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border-2', bgCls, borderCls)}>
        <span className={colorCls}>{icon}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn('text-2xl font-bold leading-none mb-1 tabular-nums', colorCls)}>{value}</p>
        <p className="text-xs font-semibold text-stone-600 leading-tight">{label}</p>
        {sub && <p className="text-[10px] text-stone-400 mt-0.5 leading-tight">{sub}</p>}
      </div>
    </div>
  );
}

function ProgressBar({ value, max, colorCls }: { value: number; max: number; colorCls: string }) {
  const pct = max > 0 ? Math.min(Math.round((value / max) * 100), 100) : 0;
  return (
    <div className="h-2 bg-stone-100 rounded-full overflow-hidden">
      <div className={cn('h-full rounded-full transition-all duration-700', colorCls)} style={{ width: `${pct}%` }} />
    </div>
  );
}

const BADGE_COLOURS: Record<string, string> = {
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

// ── Tab configs ────────────────────────────────────────────────────────────────
const HOTEL_TABS = [
  { id: 'dashboard',   label: 'Dashboard',       icon: LayoutDashboard },
  { id: 'inventory',   label: 'Hotel Inventory',  icon: Hotel           },
  { id: 'rates',       label: 'Room Rates',       icon: BedDouble       },
  { id: 'meals',       label: 'Meals & Services', icon: Utensils        },
  { id: 'packages',    label: 'Packages',         icon: Package         },
  { id: 'financial',   label: 'Financial',        icon: CreditCard      },
  { id: 'policies',    label: 'Policies',         icon: ShieldCheck     },
  { id: 'docs',        label: 'Documents',        icon: FileText        },
  { id: 'agent',       label: 'Agent',            icon: Users           },
  { id: 'change-logs', label: 'Change Logs',      icon: History         },
] as const;
const TRANSPORT_TABS = [
  { id: 'dashboard',   label: 'Dashboard',       icon: LayoutDashboard },
  { id: 'transport_pricing',  label: 'Transport Pricing',   icon: Truck    },
  { id: 'vehicle-details',   label: 'Vehicle & Crew',    icon: Truck       },
  { id: 'financial',          label: 'Financial',           icon: CreditCard },
  { id: 'policies',    label: 'Policies',         icon: ShieldCheck     },
  { id: 'docs',        label: 'Documents',        icon: FileText        },
  { id: 'agent',       label: 'Agent',            icon: Users           },
  { id: 'change-logs',        label: 'Change Logs',         icon: History  },
] as const;
const AIRLINE_TABS = [
  { id: 'airline_rates', label: 'Airline Pricing',      icon: Package         },
  { id: 'financial',     label: 'Financial',            icon: CreditCard      },
  { id: 'policies',      label: 'Policies',             icon: ShieldCheck     },
  { id: 'docs',          label: 'Documents',            icon: FileText        },
  { id: 'agent',         label: 'Agent',                icon: Users           },
  { id: 'change-logs',   label: 'Change Logs',          icon: History         },
] as const;
const DEFAULT_TABS = [
  { id: 'dashboard',   label: 'Dashboard',   icon: LayoutDashboard },
  { id: 'meals',       label: 'Services',    icon: Utensils        },
  { id: 'financial',   label: 'Financial',   icon: CreditCard      },
  { id: 'policies',    label: 'Policies',    icon: ShieldCheck     },
  { id: 'docs',        label: 'Documents',   icon: FileText        },
  { id: 'agent',       label: 'Agent',            icon: Users           },
  { id: 'change-logs', label: 'Change Logs', icon: History         },
] as const;

type AnyTabId =
    | 'dashboard' | 'inventory' | 'rates' | 'meals' | 'packages'
    | 'financial'  | 'policies' | 'docs' | 'transport_pricing' | 'extras'
    | 'airline_rates' | 'change-logs' | 'agent' | 'vehicle-details';

function getTabsForCategory(name: string) {
  if (name === 'Hotel / Lodge') return HOTEL_TABS     as readonly { id: AnyTabId; label: string; icon: any }[];
  if (name === 'Transport')     return TRANSPORT_TABS as readonly { id: AnyTabId; label: string; icon: any }[];
  if (name === 'Airline')       return AIRLINE_TABS   as readonly { id: AnyTabId; label: string; icon: any }[];
  return DEFAULT_TABS as readonly { id: AnyTabId; label: string; icon: any }[];
}

function RateTableHead({ currency }: { currency: string }) {
  return (
    <tr className="bg-stone-50 border-b border-stone-200">
      <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Tier / Type</th>
      <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase text-center">
        Net <span className="font-normal opacity-60">({currency})</span>
      </th>
      <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-600 uppercase text-center">FIT</th>
      <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-blue-600 uppercase text-center">GIT</th>
    </tr>
  );
}

function NetCell({ value, currency }: { value: number | null | undefined; currency: string }) {
  const sym = getCurrSymbol(currency);
  if (!value) return (
    <div className="rounded-lg px-2 py-1.5 text-xs text-center bg-stone-50 text-stone-300 border border-stone-100">—</div>
  );
  return (
    <div className="rounded-lg px-2 py-1.5 text-xs text-center bg-stone-50 text-stone-600 border border-stone-200 font-semibold tabular-nums">
      {sym} {value.toLocaleString()}
    </div>
  );
}

// ── Revert confirmation modal ─────────────────────────────────────────────────
function RevertModal({
  log,
  onConfirm,
  onCancel,
  loading,
}: {
  log: VendorChangeLog;
  onConfirm: () => void;
  onCancel: () => void;
  loading: boolean;
}) {
  const isDelete = log.changeType === 'DELETE';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-md overflow-hidden">
        {/* Header */}
        <div className="flex items-center gap-3 px-5 py-4 bg-amber-50 border-b border-amber-200">
          <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-200 flex items-center justify-center shrink-0">
            <RotateCcw className="w-4 h-4 text-amber-700" />
          </div>
          <div>
            <p className="text-sm font-bold text-amber-900">Revert Change</p>
            <p className="text-xs text-amber-600 mt-0.5">This action will overwrite the current vendor state</p>
          </div>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-3">
          <p className="text-sm text-stone-700">
            You are about to revert this vendor to the state it was in{' '}
            <strong className="text-stone-900">before the following change:</strong>
          </p>
          <div className="bg-stone-50 border border-stone-200 rounded-xl px-4 py-3 space-y-1">
            <p className="text-xs font-semibold text-stone-700">{buildChangeDescription(log)}</p>
            <p className="text-[11px] text-stone-500">
              by {userDisplayName(log)} · {fmtDateTime(log.createdAt as any)}
            </p>
            {log.changes?.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {log.changes.slice(0, 6).map((c, i) => (
                  <span key={i} className="text-[10px] bg-white border border-stone-200 px-1.5 py-0.5 rounded font-mono text-stone-600">
                    {fieldLabel(c.field)}
                  </span>
                ))}
                {log.changes.length > 6 && (
                  <span className="text-[10px] text-stone-400">+{log.changes.length - 6} more</span>
                )}
              </div>
            )}
          </div>

          {isDelete && (
            <div className="flex items-start gap-2 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2.5">
              <AlertTriangle className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
              <p className="text-xs text-emerald-700 font-medium">
                This vendor was <strong>deleted</strong> in this log. Reverting will restore it.
              </p>
            </div>
          )}

          <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-700">
              The revert itself will be recorded as a new change-log entry so it can be undone.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center gap-2 px-5 py-4 border-t border-stone-100 bg-stone-50/50">
          <button
            onClick={onCancel}
            disabled={loading}
            className="flex-1 py-2 text-sm font-semibold text-stone-600 border border-stone-200 rounded-xl hover:bg-stone-100 transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className="flex-1 py-2 text-sm font-bold text-white bg-amber-600 rounded-xl hover:bg-amber-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {loading ? (
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <RotateCcw className="w-3.5 h-3.5" />
            )}
            Revert
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Value formatter for diff display ─────────────────────────────────────────
function DiffValue({ value, colorCls }: { value: any; colorCls: string }) {
  if (value === null || value === undefined) {
    return <span className="text-stone-300 italic text-[11px]">null</span>;
  }
  if (typeof value === 'boolean') {
    return <span className={cn('font-semibold text-xs', colorCls)}>{value ? 'true' : 'false'}</span>;
  }
  if (typeof value === 'object') {
    const str = JSON.stringify(value, null, 2);
    // Short arrays / objects — inline
    if (str.length < 120) {
      return (
        <span className={cn('font-mono text-[10px] leading-relaxed break-all', colorCls)}>
          {str}
        </span>
      );
    }
    // Long blobs — collapsible
    return (
      <details className="group">
        <summary className="cursor-pointer text-[10px] font-semibold text-stone-400 hover:text-stone-700 list-none select-none">
          <span className="underline underline-offset-2">Show JSON</span>
        </summary>
        <pre className={cn('mt-1 text-[10px] font-mono whitespace-pre-wrap break-all leading-relaxed max-h-48 overflow-y-auto', colorCls)}>
          {str}
        </pre>
      </details>
    );
  }
  return <span className={cn('text-xs font-medium break-all', colorCls)}>{String(value)}</span>;
}

// ── TAB: DASHBOARD ────────────────────────────────────────────────────────────
function DashboardTab({
  vendor, fitMargin, gitMargin, toUsd, currency, recentLogs, onViewAllLogs, linkedServiceVendor,
}: {
  vendor: Vendor; fitMargin: number; gitMargin: number;
  toUsd: (v: number) => number | null; currency: string;
  recentLogs: VendorChangeLog[];
  onViewAllLogs: () => void;
  linkedServiceVendor?: any | null;
}){
  const catName     = vendor.category?.name ?? '';
  const isHotel     = catName === 'Hotel / Lodge';
  const isTransport = catName === 'Transport';
  const isAirline   = catName === 'Airline';

  const hotelRooms    = ((vendor as any).hotelRooms ?? []) as any[];
  const roomTypes     = (vendor.roomTypeRates ?? []) as any[];
  const meals         = (vendor.mealExtraServices ?? []) as any[];
  const mealRows      = meals.filter((m: any) => !m.routeType && !m.vehicleType);
  const extra         = ((vendor as any).additionalProducts ?? []) as any[];
  const pkgs          = extra.filter((p: any) => p.unit === '__package__');
  const childPolicies = ((vendor as any).childPricing ?? []) as any[];
  const cancelPols    = (vendor.cancellationPolicy ?? []) as any[];
  const agentPricing  = (vendor.agentPricing ?? []) as any[];
  const docs          = [vendor.docPanVat, vendor.docCompanyReg, vendor.docTaxClearance, vendor.docMasterAgreement, vendor.docBusinessLicense, (vendor as any).docInsurance].filter(Boolean);
  const vehicleDetails = {
    vehicleNumber: (vendor as any).vehicleNumber,
    vehicleTypeName: (vendor as any).vehicleTypeName,
    roadCaptainName: (vendor as any).roadCaptainName,
    roadCaptainPhone: (vendor as any).roadCaptainPhone,
  };

  const transportVendorRates = (
    (vendor as any).transportVendorRates?.length > 0
      ? (vendor as any).transportVendorRates          // ← vendor's own rates FIRST
      : linkedServiceVendor?.transportVendorRates     // ← linked service fallback
  ) ?? [] as any[];
  const transportGrid = isTransport
    ? (transportVendorRates.length > 0
        ? (() => {
            const grid: Record<string, Record<string, { nett: number; fit: number; git: number }>> = {};
            for (const r of transportVendorRates) {
              const routeKey   = r.serviceName   ?? r.routeType   ?? '';
              const vehicleKey = r.vehicleTypeName ?? r.vehicleType ?? '';
              if (!routeKey || !vehicleKey) continue;
              if (!grid[routeKey]) grid[routeKey] = {};
              grid[routeKey][vehicleKey] = { nett: Number(r.totalUsd ?? r.nettUsd ?? 0), fit: 0, git: 0 };
            }
            return grid;
          })()
        : parseTransportGrid(meals))
    : {};

  const configuredRoutes = Object.values(transportGrid).reduce((acc, vmap) =>
    acc + Object.values(vmap).filter(r => r.nett > 0).length, 0);

  const sectorMap: Record<string, boolean> = {};
  if (isAirline) {
    for (const row of meals) {
      const m = (row.name ?? '').match(/^([A-Z]{3})-([A-Z]{3})/i);
      if (m) sectorMap[`${m[1]}-${m[2]}`] = true;
    }
  }

  const pricedRooms = roomTypes.filter((r: any) => {
    const seasons = Array.isArray(r.seasons) ? r.seasons : [{ nettPayable: r.nettPayable ?? {} }];
    return seasons.some((s: any) => Object.values(s.nettPayable ?? {}).some((v: any) => Number(v) > 0));
  });

  let maxFit = 0, minFit = Infinity;
  for (const room of roomTypes) {
    const seasons = Array.isArray(room.seasons) ? room.seasons : [{ fit: room.fit ?? {} }];
    for (const s of seasons) {
      for (const v of Object.values(s.fit ?? {})) {
        const n = Number(v);
        if (n > maxFit) maxFit = n;
        if (n > 0 && n < minFit) minFit = n;
      }
    }
  }
  if (minFit === Infinity) minFit = 0;

  let contractDaysRemaining: number | null = null;
  if (vendor.contractEnd) contractDaysRemaining = Math.round((new Date(vendor.contractEnd).getTime() - Date.now()) / 86400000);

  const fmtMoney = (v: number) => {
    if (!v) return '—';
    const usd = toUsd(v);
    if (usd !== null) return `$${Math.ceil(usd).toLocaleString()}`;
    return `${getCurrSymbol(currency)} ${v.toLocaleString()}`;
  };

  return (
    <div className="space-y-5">
      {isHotel && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Room Types"     value={hotelRooms.length}  sub={`${pricedRooms.length} priced`} icon={<Hotel className="w-4 h-4" />}    colorCls="text-sky-700"     bgCls="bg-sky-50"     borderCls="border-sky-200" />
            <StatCard label="Rate Entries"   value={roomTypes.length}   sub="Across all seasons"             icon={<Calendar className="w-4 h-4" />}  colorCls="text-violet-700"  bgCls="bg-violet-50"  borderCls="border-violet-200" />
            <StatCard label="Meals & Extras" value={mealRows.length}    sub={mealRows.filter((m: any) => m.mandatory).length > 0 ? `${mealRows.filter((m: any) => m.mandatory).length} mandatory` : 'None mandatory'} icon={<Utensils className="w-4 h-4" />} colorCls="text-amber-700" bgCls="bg-amber-50" borderCls="border-amber-200" />
            <StatCard label="Packages"       value={pkgs.length}        sub={pkgs.length > 0 ? `${pkgs.filter((p: any) => p.days?.length > 0).length} with itinerary` : 'None added'} icon={<Package className="w-4 h-4" />} colorCls="text-emerald-700" bgCls="bg-emerald-50" borderCls="border-emerald-200" />
          </div>
          {maxFit > 0 && (
            <Card title="FIT Pricing Range" icon={<TrendingUp className="w-3.5 h-3.5" />}>
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-stone-500 font-medium">Min FIT</span>
                <span className="text-xs text-stone-500 font-medium">Max FIT</span>
              </div>
              <div className="flex items-center gap-3 mb-1.5">
                <span className="text-sm font-bold text-amber-700 tabular-nums">{fmtMoney(minFit)}</span>
                <div className="flex-1 h-2.5 bg-amber-100 rounded-full overflow-hidden">
                  <div className="h-full w-full bg-gradient-to-r from-amber-200 to-amber-500 rounded-full" />
                </div>
                <span className="text-sm font-bold text-amber-700 tabular-nums">{fmtMoney(maxFit)}</span>
              </div>
              {currency !== 'USD' && maxFit > 0 && (
                <p className="text-[10px] text-stone-400">
                  {getCurrSymbol(currency)} {minFit.toLocaleString()} – {getCurrSymbol(currency)} {maxFit.toLocaleString()} ({currency})
                </p>
              )}
            </Card>
          )}
        </>
      )}

      {isTransport && (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          <StatCard label="Route Combos"   value={configuredRoutes}                  sub={`Of ${ROUTE_TYPES.length * VEHICLE_TYPES.length} possible`} icon={<Truck className="w-4 h-4" />} colorCls="text-emerald-700" bgCls="bg-emerald-50" borderCls="border-emerald-200" />
          <StatCard label="Route Types"    value={Object.keys(transportGrid).length} sub="With at least one rate"                                    icon={<MapPin className="w-4 h-4" />} colorCls="text-sky-700"     bgCls="bg-sky-50"     borderCls="border-sky-200" />
          <StatCard label="Child Brackets" value={childPolicies.length}              sub={childPolicies.length > 0 ? `Ages ${Math.min(...childPolicies.map((b: any) => b.ageFrom ?? 0))}–${Math.max(...childPolicies.map((b: any) => b.ageTo ?? 0))}` : 'None'} icon={<Users className="w-4 h-4" />} colorCls="text-violet-700" bgCls="bg-violet-50" borderCls="border-violet-200" />
        </div>
      )}

      {isAirline && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard label="Sectors"         value={Object.keys(sectorMap).length} sub="Route pairs" icon={<Package className="w-4 h-4" />} colorCls="text-violet-700" bgCls="bg-violet-50" borderCls="border-violet-200" />
          <StatCard label="Add-on Products" value={extra.length}                  sub="Ancillaries" icon={<Package className="w-4 h-4" />} colorCls="text-amber-700"  bgCls="bg-amber-50"  borderCls="border-amber-200" />
          <StatCard label="Child Brackets"  value={childPolicies.length}                            icon={<Users className="w-4 h-4" />}   colorCls="text-sky-700"    bgCls="bg-sky-50"    borderCls="border-sky-200" />
          <StatCard label="Cancel Tiers"    value={cancelPols.length}                               icon={<Ban className="w-4 h-4" />}     colorCls="text-red-700"    bgCls="bg-red-50"    borderCls="border-red-200" />
        </div>
      )}

      {!isHotel && !isTransport && !isAirline && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatCard label="Services"       value={mealRows.length}      icon={<Utensils className="w-4 h-4" />}  colorCls="text-amber-700"   bgCls="bg-amber-50"   borderCls="border-amber-200" />
          <StatCard label="Child Brackets" value={childPolicies.length} icon={<Users className="w-4 h-4" />}    colorCls="text-sky-700"     bgCls="bg-sky-50"     borderCls="border-sky-200" />
          <StatCard label="Cancel Tiers"   value={cancelPols.length}    icon={<Ban className="w-4 h-4" />}      colorCls="text-red-700"     bgCls="bg-red-50"     borderCls="border-red-200" />
          <StatCard label="Documents"      value={`${docs.length}/6`}   icon={<FileText className="w-4 h-4" />} colorCls="text-emerald-700" bgCls="bg-emerald-50" borderCls="border-emerald-200" />
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Card title="Policies" icon={<ShieldCheck className="w-3.5 h-3.5" />}>
          <div className="space-y-3.5">
            {[
              { label: 'Child brackets',      value: childPolicies.length, max: 5,  bar: 'bg-sky-400' },
              { label: 'Cancellation tiers',  value: cancelPols.length,    max: 5,  bar: 'bg-red-400' },
              { label: 'Agent pricing rules', value: agentPricing.length,  max: 10, bar: 'bg-violet-400', hide: agentPricing.length === 0 },
            ].filter(r => !r.hide).map(r => (
              <div key={r.label}>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs text-stone-500">{r.label}</span>
                  <span className="text-xs font-bold text-stone-700">{r.value}</span>
                </div>
                <ProgressBar value={r.value} max={r.max} colorCls={r.bar} />
              </div>
            ))}
          </div>
        </Card>
        <Card title="Compliance & Contract" icon={<FileText className="w-3.5 h-3.5" />}>
          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs text-stone-500">KYC documents</span>
                <span className={cn('text-xs font-bold', docs.length === 6 ? 'text-emerald-600' : 'text-amber-600')}>{docs.length}/6</span>
              </div>
              <ProgressBar value={docs.length} max={6} colorCls={docs.length === 6 ? 'bg-emerald-500' : 'bg-amber-400'} />
            </div>
            {contractDaysRemaining !== null && (
              <div className={cn('flex items-center justify-between px-3 py-2.5 rounded-xl border text-xs font-medium',
                contractDaysRemaining < 0 ? 'bg-red-50 border-red-200 text-red-700'
                : contractDaysRemaining < 30 ? 'bg-amber-50 border-amber-200 text-amber-700'
                : 'bg-emerald-50 border-emerald-200 text-emerald-700')}>
                <span>Contract</span>
                <span className="font-bold">
                  {contractDaysRemaining < 0 ? `Expired ${Math.abs(contractDaysRemaining)}d ago` : `${contractDaysRemaining}d remaining`}
                </span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <div><p className="text-[10px] font-bold text-stone-400 uppercase tracking-widest mb-0.5">Start</p><p className="text-xs text-stone-700 font-medium">{fmtDate(vendor.contractStart)}</p></div>
              <div><p className="text-[10px] font-bold text-stone-400 uppercase tracking-widest mb-0.5">End</p><p className="text-xs text-stone-700 font-medium">{fmtDate(vendor.contractEnd)}</p></div>
            </div>
          </div>
        </Card>
      </div>

      {/* Vehicle Details — Transport only */}
      {isTransport && (vehicleDetails.vehicleNumber || vehicleDetails.vehicleTypeName || vehicleDetails.roadCaptainName) && (
        <Card title="Vehicle Details" icon={<Truck className="w-3.5 h-3.5" />}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {vehicleDetails.vehicleNumber && (
              <KV label="Vehicle Number" value={vehicleDetails.vehicleNumber} mono />
            )}
            {vehicleDetails.vehicleTypeName && (
              <KV label="Vehicle Type" value={vehicleDetails.vehicleTypeName} />
            )}
            {vehicleDetails.roadCaptainName && (
              <KV label="Road Captain" value={vehicleDetails.roadCaptainName} />
            )}
            {vehicleDetails.roadCaptainPhone && (
              <KV label="RC Phone" value={vehicleDetails.roadCaptainPhone} />
            )}
          </div>
        </Card>
      )}

      {(fitMargin > 0 || gitMargin > 0) && (
        <Card title="Applied Margins" icon={<BadgePercent className="w-3.5 h-3.5" />}>
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
              <p className="text-[10px] font-bold uppercase tracking-widest text-amber-500 mb-1">FIT Margin</p>
              <p className="text-2xl font-bold text-amber-700">{fitMargin}%</p>
              <p className="text-[10px] text-amber-400 mt-0.5">Individual traveller markup</p>
            </div>
            <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3">
              <p className="text-[10px] font-bold uppercase tracking-widest text-blue-500 mb-1">GIT Margin</p>
              <p className="text-2xl font-bold text-blue-700">{gitMargin}%</p>
              <p className="text-[10px] text-blue-400 mt-0.5">Group inclusive tour markup</p>
            </div>
          </div>
        </Card>
      )}

      {/* Recent Activity */}
      <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
        <div className="flex items-center gap-2.5 px-4 py-3 bg-gradient-to-r from-stone-50 to-white border-b border-stone-100">
          <History className="w-3.5 h-3.5 text-stone-400 shrink-0" />
          <span className="text-xs font-bold text-stone-600 uppercase tracking-wider flex-1">Recent Activity</span>
          {recentLogs.length > 0 && (
            <button onClick={onViewAllLogs} className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900 transition-colors">
              View All <ChevronRight className="w-3 h-3" />
            </button>
          )}
        </div>
        {recentLogs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-stone-400">
            <History className="w-7 h-7 mb-2 opacity-30" />
            <p className="text-xs font-medium">No activity recorded yet</p>
          </div>
        ) : (
          <div className="divide-y divide-stone-50">
            {recentLogs.map(log => {
              const cfg  = CHANGE_TYPE_CFG[log.changeType];
              const Icon = cfg.icon;
              const isRevert = !!(log as any).newData?.__revertOf;
              return (
                <div key={log.id} className="flex items-start gap-3 px-4 py-3.5 hover:bg-stone-50/60 transition-colors">
                  <div className={cn('w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 border', isRevert ? 'bg-violet-50 border-violet-200' : cfg.badge)}>
                    {isRevert ? <RotateCcw className="w-3.5 h-3.5 text-violet-600" /> : <Icon className="w-3.5 h-3.5" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      {isRevert
                        ? <span className="text-[10px] font-bold px-1.5 py-0.5 rounded border uppercase tracking-wide bg-violet-50 text-violet-700 border-violet-200">Reverted</span>
                        : <span className={cn('text-[10px] font-bold px-1.5 py-0.5 rounded border uppercase tracking-wide', cfg.badge)}>{cfg.label}</span>
                      }
                      <span className="text-xs text-stone-700 font-medium leading-snug">{buildChangeDescription(log)}</span>
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-[11px] text-stone-500">{userDisplayName(log)}</span>
                      <span className="text-stone-300">·</span>
                      <span className="text-[11px] text-stone-400">{fmtRelative(log.createdAt as any)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {recentLogs.length > 0 && (
          <div className="px-4 py-3 border-t border-stone-100 bg-stone-50/40">
            <button onClick={onViewAllLogs} className="w-full text-center text-xs font-semibold text-slate-700 hover:text-slate-900 transition-colors py-1">
              View All Logs →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── TAB: Hotel Inventory ──────────────────────────────────────────────────────
function HotelInventoryTab({ vendor }: { vendor: Vendor }) {
  const rooms      = ((vendor as any).hotelRooms ?? []) as any[];
  const salesEmail = (vendor as any).salesEmail as string | undefined;
  if (rooms.length === 0 && !salesEmail)
    return <Empty icon={<Hotel className="w-8 h-8" />} text="No hotel inventory defined yet." />;
  return (
    <div className="space-y-4">
      {(vendor.email || salesEmail) && (
        <Card title="Contact Details" icon={<Mail className="w-3.5 h-3.5" />}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <KV label="Primary Email" value={vendor.email} />
            {salesEmail && <KV label="Sales Email" value={salesEmail} />}
          </div>
        </Card>
      )}
      {((vendor as any).checkInTime || (vendor as any).checkOutTime) && (
        <Card title="Check-in & Check-out" icon={<Clock className="w-3.5 h-3.5" />}>
          <div className="grid grid-cols-2 gap-6">
            <div className="flex items-center gap-3 p-3 bg-emerald-50 rounded-xl border border-emerald-200">
              <div className="w-9 h-9 rounded-lg bg-emerald-100 border border-emerald-200 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4 text-emerald-600" />
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-500 mb-0.5">Check-in</p>
                <p className="text-sm font-bold text-emerald-800">
                  {(vendor as any).checkInTime
                    ? new Date(`1970-01-01T${(vendor as any).checkInTime}`).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
                    : '—'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 p-3 bg-amber-50 rounded-xl border border-amber-200">
              <div className="w-9 h-9 rounded-lg bg-amber-100 border border-amber-200 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4 text-amber-600" />
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest text-amber-500 mb-0.5">Check-out</p>
                <p className="text-sm font-bold text-amber-800">
                  {(vendor as any).checkOutTime
                    ? new Date(`1970-01-01T${(vendor as any).checkOutTime}`).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
                    : '—'}
                </p>
              </div>
            </div>
          </div>
        </Card>
      )}
      {rooms.length > 0 && (
        <Card title="Room Inventory" icon={<Hotel className="w-3.5 h-3.5" />}
          badge={<span className="text-[10px] bg-white border border-stone-200 px-2 py-0.5 rounded-full text-stone-500">{rooms.length} types</span>}>
          <div className="border border-stone-200 rounded-xl overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200">
                  <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">#</th>
                  <th className="text-left px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-600 uppercase">Room Type</th>
                  <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Qty</th>
                </tr>
              </thead>
              <tbody>
                {rooms.map((room: any, idx: number) => (
                  <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 === 0 ? 'bg-white' : 'bg-stone-50/40')}>
                    <td className="px-4 py-2.5 text-stone-400 font-bold">{idx + 1}</td>
                    <td className="px-3 py-2.5 font-medium text-stone-800">{room.name || '—'}</td>
                    <td className="px-3 py-2.5 text-center">
                      <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-700">{room.quantity ?? 1}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

// ── TAB: Room Rates ───────────────────────────────────────────────────────────
function RoomRatesTab({ vendor, fitMargin, gitMargin, inventoryRoomTypes, toUsd, currency, mealPlanCodes }: {
  vendor: Vendor; fitMargin: number; gitMargin: number;
  inventoryRoomTypes: { name: string; sortOrder: number }[];
  toUsd: (v: number) => number | null; currency: string;
  mealPlanCodes: { code: string; name: string; items?: string[] }[];
}) {
  const rooms = vendor.roomTypeRates ?? [];
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  if (rooms.length === 0) return <Empty icon={<BedDouble className="w-8 h-8" />} text="No room rates configured." />;

  const resolveMealPlan = (code: string) => mealPlanCodes.find(p => p.code.toUpperCase() === code.toUpperCase());

  return (
    <div className="space-y-4">
      {(fitMargin > 0 || gitMargin > 0) && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-stone-400 font-medium">Margins from partner group:</span>
          <span className="font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">FIT {fitMargin}%</span>
          <span className="font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">GIT {gitMargin}%</span>
        </div>
      )}
      {rooms.map((room: any, rIdx: number) => {
        const roomKey   = room.id ?? `room-${rIdx}`;
        const isExpanded = expanded[roomKey] !== false;
        const seasons: any[] = Array.isArray(room.seasons) && room.seasons.length > 0
          ? room.seasons
          : [{ name: 'Default', dateFrom: '', dateTo: '', nettPayable: room.nettPayable ?? {}, fit: room.fit ?? {}, git: room.git ?? {} }];
        const detectedInclusions: DetectedInclusion[] = room.detectedInclusions ?? [];
        return (
          <div key={roomKey} className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
            <button
              className="w-full flex items-center gap-2.5 px-4 py-3 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200 hover:bg-stone-50 transition-colors text-left"
              onClick={() => setExpanded(p => ({ ...p, [roomKey]: !isExpanded }))}
            >
              <span className="text-lg shrink-0">🛏️</span>
              <span className="text-sm font-bold text-stone-800 flex-1">{room.roomTypeName || `Room ${rIdx + 1}`}</span>
              <div className="flex items-center gap-1.5 flex-wrap justify-end shrink-0">
                {detectedInclusions.map((det: DetectedInclusion) => (
                  <span key={det.code} className={cn('text-[9px] font-bold px-1.5 py-0.5 rounded-md border uppercase tracking-wider', BADGE_COLOURS[det.color] ?? 'bg-stone-100 text-stone-600 border-stone-300')}>
                    {det.code}
                  </span>
                ))}
                <span className="text-[11px] text-stone-400">{seasons.length} season{seasons.length !== 1 ? 's' : ''}</span>
                {isExpanded ? <ChevronUp className="w-3.5 h-3.5 text-stone-400" /> : <ChevronDown className="w-3.5 h-3.5 text-stone-400" />}
              </div>
            </button>
            {isExpanded && (
              <>
                {detectedInclusions.length > 0 && (
                  <div className="px-4 py-3 bg-emerald-50/70 border-b border-emerald-100 flex flex-wrap items-start gap-2">
                    <Utensils className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="flex flex-wrap gap-2 flex-1">
                      {detectedInclusions.map((det: DetectedInclusion) => {
                        const inv = resolveMealPlan(det.code);
                        const mealsToShow = inv?.items && inv.items.length > 0 ? inv.items : det.meals;
                        return (
                          <div key={det.code} className={cn('inline-flex items-center gap-1.5 text-[10px] font-medium px-2.5 py-1 rounded-lg border', BADGE_COLOURS[det.code] ?? BADGE_COLOURS[det.color] ?? 'bg-stone-100 text-stone-600 border-stone-300')}>
                            <span className="font-bold">{det.code}</span>
                            {inv?.name && <span className="opacity-70">· {inv.name}</span>}
                            {mealsToShow.length > 0 && <span className="opacity-60">· {mealsToShow.join(' + ')}</span>}
                          </div>
                        );
                      })}
                    </div>
                    <span className="text-[10px] text-emerald-600 font-medium whitespace-nowrap">Included in room rate</span>
                  </div>
                )}
                {room.description && (
                  <div className="px-4 py-3 bg-white border-b border-stone-100">
                    <p className="text-xs text-stone-500 leading-relaxed whitespace-pre-line">{room.description}</p>
                  </div>
                )}
                {seasons.map((season: any, sIdx: number) => {
                  const nett = season.nettPayable ?? {};
                  const fit  = season.fit ?? {};
                  const git  = season.git ?? {};
                  const hasData = Object.keys(nett).some(t => Number(nett[t]) > 0);
                  const sortedTiers = Object.keys(nett).sort((a, b) => {
                    const ai = inventoryRoomTypes.findIndex(rt => rt.name.toLowerCase() === a.toLowerCase());
                    const bi = inventoryRoomTypes.findIndex(rt => rt.name.toLowerCase() === b.toLowerCase());
                    return (ai === -1 ? 9999 : inventoryRoomTypes[ai].sortOrder) - (bi === -1 ? 9999 : inventoryRoomTypes[bi].sortOrder) || a.localeCompare(b);
                  });
                  return (
                    <div key={sIdx} className={cn('bg-white', sIdx < seasons.length - 1 && 'border-b border-stone-100')}>
                      {(seasons.length > 1 || season.name !== 'Default') && (
                        <div className="flex flex-wrap items-center gap-2 px-4 py-2 bg-stone-50/50 border-b border-stone-50">
                          <Calendar className="w-3 h-3 text-stone-400 shrink-0" />
                          <span className="text-[11px] font-semibold text-stone-600">{season.name}</span>
                          {(season.dateFrom || season.dateTo) && (
                            <span className="ml-auto text-[10px] text-stone-400">{fmtDate(season.dateFrom)} → {fmtDate(season.dateTo)}</span>
                          )}
                        </div>
                      )}
                      {!hasData ? (
                        <p className="text-center text-[11px] text-stone-300 py-3 italic">No rates entered</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs min-w-[400px]">
                            <thead><RateTableHead currency={currency} /></thead>
                            <tbody>
                              {sortedTiers.map((tier, tIdx) => {
                                const nv = Number(nett[tier] ?? 0);
                                const fv = Number(fit[tier] ?? 0) || (nv ? calcFIT(nv, fitMargin) : 0);
                                const gv = Number(git[tier] ?? 0) || (nv ? calcGIT(nv, gitMargin) : 0);
                                return (
                                  <tr key={tier} className={cn('border-b border-stone-50 last:border-0', tIdx % 2 ? 'bg-stone-50/40' : 'bg-white')}>
                                    <td className="px-4 py-2 font-semibold text-stone-700">{tier}</td>
                                    <td className="px-2 py-1.5 min-w-[90px]"><NetCell value={nv || null} currency={currency} /></td>
                                    <td className="px-2 py-1.5 min-w-[100px]"><PriceCell amount={fv} currency={currency} toUsd={toUsd} colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" /></td>
                                    <td className="px-2 py-1.5 min-w-[100px]"><PriceCell amount={gv} currency={currency} toUsd={toUsd} colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" /></td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </div>
        );
      })}
      {(vendor.singleSupplementPct || vendor.extraBedRate || vendor.focEveryNRooms) && (
        <div className="flex flex-wrap gap-3">
          {vendor.singleSupplementPct != null && (
            <div className="flex items-center gap-2 px-3 py-2 bg-stone-50 rounded-xl border border-stone-200 text-xs">
              <span className="text-stone-500">Single Supplement</span>
              <span className="font-bold text-stone-700">{vendor.singleSupplementPct}%</span>
            </div>
          )}
          {vendor.extraBedRate != null && (
            <div className="flex items-center gap-2 px-3 py-2 bg-stone-50 rounded-xl border border-stone-200 text-xs">
              <span className="text-stone-500">Extra Bed</span>
              <span className="font-bold text-stone-700">{Number(vendor.extraBedRate).toLocaleString()} {currency}</span>
            </div>
          )}
          {vendor.focEveryNRooms != null && (
            <div className="flex items-center gap-2 px-3 py-2 bg-emerald-50 rounded-xl border border-emerald-200 text-xs text-emerald-700">
              FOC every <strong>{vendor.focEveryNRooms}</strong> rooms
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── TAB: Transport Rates ──────────────────────────────────────────────────────
function TransportRatesTab({ vendor, fitMargin, gitMargin, toUsd, currency }: {
  vendor: Vendor; fitMargin: number; gitMargin: number;
  toUsd: (v: number) => number | null; currency: string;
}) {
  const meals      = (vendor.mealExtraServices ?? []) as any[];
  const grid       = parseTransportGrid(meals);
  const hasAnyRate = ROUTE_TYPES.some(r => VEHICLE_TYPES.some(v => (grid[r.key]?.[v.key]?.nett ?? 0) > 0));
  if (!hasAnyRate) return <Empty icon={<Truck className="w-8 h-8" />} text="No vehicle or route rates configured." />;

  return (
    <div className="space-y-4">
      {(fitMargin > 0 || gitMargin > 0) && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-stone-400">Margins:</span>
          <span className="font-bold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">FIT {fitMargin}%</span>
          <span className="font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">GIT {gitMargin}%</span>
        </div>
      )}
      <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
        <div className="flex items-center gap-2.5 px-4 py-3 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
          <Truck className="w-3.5 h-3.5 text-stone-400" />
          <span className="text-xs font-bold text-stone-600 uppercase tracking-wider">Route × Vehicle Rate Grid</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-separate border-spacing-0 min-w-[600px]">
            <thead>
              <tr>
                <th className="text-left px-4 py-3 bg-stone-50/80 border-b border-stone-200 text-[10px] font-bold tracking-widest text-stone-500 uppercase w-36 sticky left-0 z-10 bg-stone-50">Route</th>
                {VEHICLE_TYPES.map(v => (
                  <th key={v.key} className="text-center px-3 py-3 bg-stone-50/80 border-b border-stone-200 text-[10px] font-bold tracking-widest text-stone-600 uppercase min-w-[110px]">
                    <div>{v.label}</div>
                    <div className="font-normal text-stone-400 normal-case tracking-normal text-[9px]">{v.sub}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROUTE_TYPES.map((route, rIdx) => (
                <tr key={route.key}>
                  <td className={cn('px-4 py-3 bg-white border-b border-stone-100 font-semibold text-xs text-stone-700 sticky left-0 z-10', rIdx === ROUTE_TYPES.length - 1 && 'border-b-0')}>
                    {route.label}
                  </td>
                  {VEHICLE_TYPES.map(vehicle => {
                    const rate = grid[route.key]?.[vehicle.key];
                    const nett = rate?.nett ?? 0;
                    const fit  = rate?.fit || (nett ? calcFIT(nett, fitMargin) : 0);
                    const git  = rate?.git || (nett ? calcGIT(nett, gitMargin) : 0);
                    return (
                      <td key={vehicle.key} className={cn('px-2 py-2 bg-white border-b border-l border-stone-100', rIdx === ROUTE_TYPES.length - 1 && 'border-b-0')}>
                        {nett > 0 ? (
                          <div className="space-y-1 min-w-[90px]">
                            <NetCell value={nett} currency={currency} />
                            <PriceCell amount={fit} currency={currency} toUsd={toUsd} colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" />
                            <PriceCell amount={git} currency={currency} toUsd={toUsd} colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" />
                          </div>
                        ) : (
                          <div className="text-center text-stone-200 text-lg py-1">—</div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ── TAB: Airline Pricing (from linked service vendor) ─────────────────────────
function AirlinePricingTab({ vendor, linkedServiceVendor, fitMargin, gitMargin, toUsd, currency }: {
  vendor: Vendor; fitMargin: number; gitMargin: number;
  toUsd: (v: number) => number | null; currency: string;
  linkedServiceVendor?: any | null;
}) {
  // Use mealExtraServices from the linked service vendor if present, else fall back to own
  const sourceMeals: any[] = linkedServiceVendor?.mealExtraServices?.length
    ? linkedServiceVendor.mealExtraServices
    : (vendor.mealExtraServices ?? []);

  const sourceVendorName = linkedServiceVendor?.name;

  const linkedBanner = linkedServiceVendor && (
    <div className="flex items-center gap-3 p-4 bg-sky-50 border border-sky-200 rounded-2xl mb-4">
      <div className="w-9 h-9 rounded-xl bg-sky-600 flex items-center justify-center shrink-0">
        <ExternalLink className="w-4 h-4 text-white" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-bold text-sky-900">Linked Airline Service</p>
        <p className="text-sm font-semibold text-sky-800 truncate">{linkedServiceVendor.name}</p>
        {linkedServiceVendor.city && <p className="text-[11px] text-sky-600">{linkedServiceVendor.city}</p>}
      </div>
      <span className="text-[10px] font-mono text-sky-500 bg-sky-100 px-2 py-1 rounded border border-sky-200 shrink-0">
        {linkedServiceVendor.code}
      </span>
    </div>
  );

  const sectorMap: Record<string, any> = {};
  for (const row of sourceMeals) {
    const match = (row.name ?? '').match(/^([A-Z]{3})-([A-Z]{3})\s*\/\s*(Economy|Business)/i);
    if (!match) continue;
    const [, from, to, cls] = match;
    const key = `${from}-${to}`;
    if (!sectorMap[key]) sectorMap[key] = { from, to, economyNett: 0, economyFIT: 0, economyGIT: 0, businessNett: 0, businessFIT: 0, businessGIT: 0 };
    if (cls.toLowerCase() === 'economy') {
      sectorMap[key].economyNett = Number(row.nettRate ?? 0);
      sectorMap[key].economyFIT  = Number(row.fitRate  ?? 0);
      sectorMap[key].economyGIT  = Number(row.gitRate  ?? 0);
    } else {
      sectorMap[key].businessNett = Number(row.nettRate ?? 0);
      sectorMap[key].businessFIT  = Number(row.fitRate  ?? 0);
      sectorMap[key].businessGIT  = Number(row.gitRate  ?? 0);
    }
  }
  const sectors = Object.values(sectorMap);

  if (sectors.length === 0) {
    return (
      <div className="space-y-4">
        {linkedBanner}
        <div className="flex flex-col items-center justify-center py-16 gap-3 border-2 border-dashed border-stone-200 rounded-2xl">
          <ExternalLink className="w-10 h-10 text-stone-200" />
          <p className="text-sm font-semibold text-stone-400">No sector fares configured</p>
          <p className="text-xs text-stone-300 text-center max-w-xs">
            {linkedServiceVendor
              ? 'The linked airline service has no sector fares yet. Add them from the service page.'
              : 'Link an airline service from the vendor edit page to display its fares here.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {linkedBanner}
      <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
        <div className="flex items-center gap-2.5 px-4 py-3 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
          <span className="text-xs font-bold text-stone-600 uppercase tracking-wider flex-1">Sector × Class Fare Table</span>
          {sourceVendorName && (
            <span className="text-[10px] text-sky-500 font-semibold">from {sourceVendorName}</span>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[580px]">
            <thead>
              <tr className="bg-white border-b border-stone-100">
                <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase w-16">FROM</th>
                <th className="text-left px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase w-16">TO</th>
                <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-600 uppercase text-center" colSpan={3}>ECONOMY</th>
                <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-600 uppercase text-center" colSpan={3}>BUSINESS</th>
              </tr>
              <tr className="bg-stone-50/60 border-b border-stone-100">
                <th colSpan={2} />
                {['Net', 'FIT', 'GIT', 'Net', 'FIT', 'GIT'].map((h, i) => (
                  <th key={i} className={cn('px-2 py-1.5 text-[10px] font-bold uppercase text-center min-w-[90px]',
                    h === 'FIT' ? 'text-amber-500' : h === 'GIT' ? 'text-blue-500' : 'text-stone-400')}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sectors.map((s: any, idx: number) => {
                const eFIT = Number(s.economyFIT)  || (s.economyNett  ? calcFIT(s.economyNett,  fitMargin) : 0);
                const eGIT = Number(s.economyGIT)  || (s.economyNett  ? calcGIT(s.economyNett,  gitMargin) : 0);
                const bFIT = Number(s.businessFIT) || (s.businessNett ? calcFIT(s.businessNett, fitMargin) : 0);
                const bGIT = Number(s.businessGIT) || (s.businessNett ? calcGIT(s.businessNett, gitMargin) : 0);
                return (
                  <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/40' : 'bg-white')}>
                    <td className="px-4 py-2.5 font-bold font-mono text-stone-800 text-xs">{s.from}</td>
                    <td className="px-3 py-2.5 font-bold font-mono text-stone-800 text-xs">{s.to}</td>
                    <td className="px-2 py-1.5"><NetCell value={s.economyNett || null} currency={currency} /></td>
                    <td className="px-2 py-1.5"><PriceCell amount={eFIT} currency={currency} toUsd={toUsd} colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" /></td>
                    <td className="px-2 py-1.5"><PriceCell amount={eGIT} currency={currency} toUsd={toUsd} colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" /></td>
                    <td className="px-2 py-1.5"><NetCell value={s.businessNett || null} currency={currency} /></td>
                    <td className="px-2 py-1.5"><PriceCell amount={bFIT} currency={currency} toUsd={toUsd} colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" /></td>
                    <td className="px-2 py-1.5"><PriceCell amount={bGIT} currency={currency} toUsd={toUsd} colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}



// ── TAB: Additional Products ──────────────────────────────────────────────────
function TransportExtrasTab({ vendor, toUsd, currency }: {
  vendor: Vendor; toUsd: (v: number) => number | null; currency: string;
}) {
  const extra = (vendor.additionalProducts ?? []) as any[];
  if (extra.length === 0) return <Empty icon={<Package className="w-8 h-8" />} text="No additional products configured." />;
  return (
    <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
      <div className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
        <Package className="w-3.5 h-3.5 text-stone-400" />
        <span className="text-xs font-bold text-stone-600 uppercase tracking-wider flex-1">Additional Products & Services</span>
        <span className="text-[10px] bg-white border border-stone-200 px-2 py-0.5 rounded-full text-stone-500">{extra.length}</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs min-w-[480px]">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-200">
              <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Product</th>
              <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase text-center">Unit</th>
              <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-600 uppercase text-center">FIT</th>
              <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-blue-600 uppercase text-center">GIT</th>
            </tr>
          </thead>
          <tbody>
            {extra.map((p: any, idx: number) => (
              <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/40' : 'bg-white')}>
                <td className="px-4 py-2.5 font-medium text-stone-800">{p.name}</td>
                <td className="px-3 py-2 text-center text-stone-500">{p.unit || '—'}</td>
                <td className="px-2 py-1.5 min-w-[100px]"><PriceCell amount={Number(p.fitRate) || 0} currency={p.currency || currency} toUsd={toUsd} colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" /></td>
                <td className="px-2 py-1.5 min-w-[100px]"><PriceCell amount={Number(p.gitRate) || 0} currency={p.currency || currency} toUsd={toUsd} colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── TAB: Meals & Services ─────────────────────────────────────────────────────
function MealsTab({ vendor, fitMargin, gitMargin, toUsd, currency }: {
  vendor: Vendor; fitMargin: number; gitMargin: number;
  toUsd: (v: number) => number | null; currency: string;
}) {
  const meals    = (vendor.mealExtraServices ?? []) as any[];
  const extra    = ((vendor.additionalProducts ?? []) as any[]).filter((p: any) => p.unit !== '__package__');
  const mealRows = meals.filter(m => !m.routeType && !m.vehicleType);
  if (mealRows.length === 0 && extra.length === 0)
    return <Empty icon={<Utensils className="w-8 h-8" />} text="No meals or services configured." />;

  return (
    <div className="space-y-4">
      {mealRows.length > 0 && (
        <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
            <Utensils className="w-3.5 h-3.5 text-stone-400" />
            <span className="text-xs font-bold text-stone-600 uppercase tracking-wider flex-1">Meals & Services</span>
            <span className="text-[10px] bg-white border border-stone-200 px-2 py-0.5 rounded-full text-stone-500">{mealRows.length}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[520px]">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200">
                  <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Service</th>
                  <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase text-center">Unit</th>
                  <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase text-center">Net ({currency})</th>
                  <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-600 uppercase text-center">FIT</th>
                  <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-blue-600 uppercase text-center">GIT</th>
                  <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-400 uppercase text-center">Mand.</th>
                </tr>
              </thead>
              <tbody>
                {mealRows.map((m: any, idx: number) => {
                  const nv = Number(m.nettRate ?? 0);
                  const fv = Number(m.fitRate ?? 0) || (nv ? calcFIT(nv, fitMargin) : 0);
                  const gv = Number(m.gitRate ?? 0) || (nv ? calcGIT(nv, gitMargin) : 0);
                  return (
                    <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/40' : 'bg-white')}>
                      <td className="px-4 py-2.5"><div className="flex items-center gap-2"><span className="text-base shrink-0">{m.emoji ?? '🍴'}</span><span className="font-medium text-stone-800">{m.name}</span></div></td>
                      <td className="px-3 py-2 text-center text-stone-500">{m.unit || '—'}</td>
                      <td className="px-2 py-1.5 min-w-[80px]"><NetCell value={nv || null} currency={currency} /></td>
                      <td className="px-2 py-1.5 min-w-[100px]"><PriceCell amount={fv} currency={currency} toUsd={toUsd} colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" /></td>
                      <td className="px-2 py-1.5 min-w-[100px]"><PriceCell amount={gv} currency={currency} toUsd={toUsd} colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" /></td>
                      <td className="px-3 py-2 text-center">{m.mandatory ? <span className="w-5 h-5 rounded-full bg-emerald-100 inline-flex items-center justify-center"><Check className="w-3 h-3 text-emerald-600" /></span> : <span className="text-stone-200">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {extra.length > 0 && (
        <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
            <Tag className="w-3.5 h-3.5 text-stone-400" />
            <span className="text-xs font-bold text-stone-600 uppercase tracking-wider">Additional Products</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[440px]">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200">
                  <th className="text-left px-4 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Product</th>
                  <th className="px-3 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase text-center">Unit</th>
                  <th className="px-3 py-2 text-[10px] font-bold tracking-widest text-amber-600 uppercase text-center">FIT</th>
                  <th className="px-3 py-2 text-[10px] font-bold tracking-widest text-blue-600 uppercase text-center">GIT</th>
                </tr>
              </thead>
              <tbody>
                {extra.map((p: any, idx: number) => (
                  <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/40' : 'bg-white')}>
                    <td className="px-4 py-2.5 font-medium text-stone-800">{p.name}</td>
                    <td className="px-3 py-2 text-center text-stone-500">{p.unit || '—'}</td>
                    <td className="px-2 py-1.5 min-w-[100px]"><PriceCell amount={Number(p.fitRate) || 0} currency={p.currency || currency} toUsd={toUsd} colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" /></td>
                    <td className="px-2 py-1.5 min-w-[100px]"><PriceCell amount={Number(p.gitRate) || 0} currency={p.currency || currency} toUsd={toUsd} colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ── TAB: Packages ─────────────────────────────────────────────────────────────
function PackagesTab({ vendor, fitMargin, gitMargin, toUsd, currency }: {
  vendor: Vendor; fitMargin: number; gitMargin: number;
  toUsd: (v: number) => number | null; currency: string;
}) {
  const pkgs = ((vendor as any).additionalProducts ?? []).filter((p: any) => p.unit === '__package__');
  if (pkgs.length === 0) return <Empty icon={<Package className="w-8 h-8" />} text="No packages configured." />;

  return (
    <div className="space-y-5">
      {pkgs.map((pkg: any, pIdx: number) => (
        <div key={pIdx} className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm bg-white">
          <div className="flex flex-wrap items-center gap-2.5 px-5 py-3.5 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
            <span className="text-xl">🗺️</span>
            <span className="text-sm font-bold text-stone-800 flex-1">{pkg.name}</span>
            {pkg.duration && <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-600">{pkg.duration}</span>}
            <span className="text-[10px] text-stone-400">{(pkg.days ?? []).length} days</span>
          </div>
          {Array.isArray(pkg.pricing) && pkg.pricing.length > 0 && (
            <div className="px-5 py-4 border-b border-stone-100">
              <div className="overflow-x-auto">
                <table className="w-full text-xs min-w-[400px]">
                  <thead>
                    <tr className="bg-stone-50 border border-stone-200 rounded-xl">
                      <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Basis</th>
                      <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase text-center">Net ({currency})</th>
                      <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-600 uppercase text-center">FIT</th>
                      <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-blue-600 uppercase text-center">GIT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pkg.pricing.map((row: any, idx: number) => {
                      const nett = Number(row.nett ?? 0);
                      const fit  = Number(row.fit  ?? 0) || (nett ? calcFIT(nett, fitMargin) : 0);
                      const git  = Number(row.git  ?? 0) || (nett ? calcGIT(nett, gitMargin) : 0);
                      return (
                        <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 === 0 ? 'bg-white' : 'bg-stone-50/40')}>
                          <td className="px-4 py-2.5 font-semibold text-stone-700">{row.label || '—'}</td>
                          <td className="px-2 py-1.5 min-w-[80px]"><NetCell value={nett || null} currency={currency} /></td>
                          <td className="px-2 py-1.5 min-w-[100px]"><PriceCell amount={fit} currency={currency} toUsd={toUsd} colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" /></td>
                          <td className="px-2 py-1.5 min-w-[100px]"><PriceCell amount={git} currency={currency} toUsd={toUsd} colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {Array.isArray(pkg.inclusions) && pkg.inclusions.length > 0 && (
            <div className="px-5 py-4 border-b border-stone-100">
              <p className="text-[10px] font-bold text-stone-400 uppercase tracking-widest mb-3">What's Included</p>
              <div className="flex flex-wrap gap-1.5">
                {pkg.inclusions.map((inc: string, idx: number) => (
                  <span key={idx} className="inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700">
                    <Check className="w-3 h-3" />{inc}
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className="divide-y divide-stone-100">
            {(pkg.days ?? []).map((day: any, dIdx: number) => (
              <div key={dIdx} className="px-5 py-4">
                <div className="flex items-center gap-3 mb-3">
                  <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center text-xs font-bold shrink-0">{day.dayNumber}</div>
                  <span className="text-sm font-semibold text-stone-800">{day.title || `Day ${day.dayNumber}`}</span>
                </div>
                <ul className="ml-11 space-y-1.5">
                  {(day.activities ?? []).filter(Boolean).map((act: string, aIdx: number) => (
                    <li key={aIdx} className="flex items-start gap-2 text-sm text-stone-600">
                      <span className="text-stone-400 font-bold mt-0.5 shrink-0">•</span>
                      <span>{act}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── TAB: Airline Rates ────────────────────────────────────────────────────────
function AirlineRatesTab({ vendor, fitMargin, gitMargin, toUsd, currency }: {
  vendor: Vendor; fitMargin: number; gitMargin: number;
  toUsd: (v: number) => number | null; currency: string;
}) {
  const mealRows = (vendor.mealExtraServices ?? []) as any[];
  const sectorMap: Record<string, any> = {};
  for (const row of mealRows) {
    const match = (row.name ?? '').match(/^([A-Z]{3})-([A-Z]{3})\s*\/\s*(Economy|Business)/i);
    if (!match) continue;
    const [, from, to, cls] = match;
    const key = `${from}-${to}`;
    if (!sectorMap[key]) sectorMap[key] = { from, to, economyNett: 0, economyFIT: 0, economyGIT: 0, businessNett: 0, businessFIT: 0, businessGIT: 0 };
    if (cls.toLowerCase() === 'economy') {
      sectorMap[key].economyNett = Number(row.nettRate ?? 0);
      sectorMap[key].economyFIT  = Number(row.fitRate  ?? 0);
      sectorMap[key].economyGIT  = Number(row.gitRate  ?? 0);
    } else {
      sectorMap[key].businessNett = Number(row.nettRate ?? 0);
      sectorMap[key].businessFIT  = Number(row.fitRate  ?? 0);
      sectorMap[key].businessGIT  = Number(row.gitRate  ?? 0);
    }
  }
  const sectors = Object.values(sectorMap);
  if (sectors.length === 0) return <Empty icon={<Package className="w-8 h-8" />} text="No sector fares configured." />;

  return (
    <div className="space-y-4">
      <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
        <div className="flex items-center gap-2.5 px-4 py-3 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
          <span className="text-xs font-bold text-stone-600 uppercase tracking-wider">Sector × Class Fare Table</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[580px]">
            <thead>
              <tr className="bg-white border-b border-stone-100">
                <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase w-16">FROM</th>
                <th className="text-left px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase w-16">TO</th>
                <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-600 uppercase text-center" colSpan={3}>ECONOMY</th>
                <th className="px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-600 uppercase text-center" colSpan={3}>BUSINESS</th>
              </tr>
              <tr className="bg-stone-50/60 border-b border-stone-100">
                <th colSpan={2} />
                {['Net', 'FIT', 'GIT', 'Net', 'FIT', 'GIT'].map((h, i) => (
                  <th key={i} className={cn('px-2 py-1.5 text-[10px] font-bold uppercase text-center min-w-[90px]',
                    h === 'FIT' ? 'text-amber-500' : h === 'GIT' ? 'text-blue-500' : 'text-stone-400')}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sectors.map((s: any, idx: number) => {
                const eFIT = Number(s.economyFIT)  || (s.economyNett  ? calcFIT(s.economyNett,  fitMargin) : 0);
                const eGIT = Number(s.economyGIT)  || (s.economyNett  ? calcGIT(s.economyNett,  gitMargin) : 0);
                const bFIT = Number(s.businessFIT) || (s.businessNett ? calcFIT(s.businessNett, fitMargin) : 0);
                const bGIT = Number(s.businessGIT) || (s.businessNett ? calcGIT(s.businessNett, gitMargin) : 0);
                return (
                  <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/40' : 'bg-white')}>
                    <td className="px-4 py-2.5 font-bold font-mono text-stone-800 text-xs">{s.from}</td>
                    <td className="px-3 py-2.5 font-bold font-mono text-stone-800 text-xs">{s.to}</td>
                    <td className="px-2 py-1.5"><NetCell value={s.economyNett || null} currency={currency} /></td>
                    <td className="px-2 py-1.5"><PriceCell amount={eFIT} currency={currency} toUsd={toUsd} colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" /></td>
                    <td className="px-2 py-1.5"><PriceCell amount={eGIT} currency={currency} toUsd={toUsd} colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" /></td>
                    <td className="px-2 py-1.5"><NetCell value={s.businessNett || null} currency={currency} /></td>
                    <td className="px-2 py-1.5"><PriceCell amount={bFIT} currency={currency} toUsd={toUsd} colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" /></td>
                    <td className="px-2 py-1.5"><PriceCell amount={bGIT} currency={currency} toUsd={toUsd} colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ── TAB: Financial ────────────────────────────────────────────────────────────
function FinancialTab({ vendor, group }: { vendor: Vendor; group: PartnerGroupDetail | null }) {
  const fitMargin  = Number(group?.fitMargin        ?? 0);
  const gitMargin  = Number(group?.gitMargin        ?? 0);
  const commMargin = Number(group?.commissionMargin ?? 0);

  return (
    <div className="space-y-4">
      {group && (
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: 'FIT Margin', value: `${fitMargin}%`,  sub: 'Individual traveller', cls: 'from-amber-50 border-amber-200 text-amber-700',    dot: 'bg-amber-400' },
            { label: 'GIT Margin', value: `${gitMargin}%`,  sub: 'Group inclusive tour',  cls: 'from-blue-50 border-blue-200 text-blue-700',       dot: 'bg-blue-400' },
            { label: 'Commission', value: `${commMargin}%`, sub: group.name,               cls: 'from-violet-50 border-violet-200 text-violet-700', dot: 'bg-violet-400' },
          ].map(c => (
            <div key={c.label} className={cn('rounded-2xl border bg-gradient-to-br to-white px-4 py-3 shadow-sm', c.cls)}>
              <div className="flex items-center gap-1.5 mb-2"><div className={cn('w-1.5 h-1.5 rounded-full', c.dot)} /><p className="text-[10px] font-bold uppercase tracking-widest opacity-60">{c.label}</p></div>
              <p className="text-2xl font-bold tabular-nums">{c.value}</p>
              <p className="text-[10px] opacity-50 mt-0.5 truncate">{c.sub}</p>
            </div>
          ))}
        </div>
      )}
      <Card title="Tax & Registration" icon={<BadgePercent className="w-3.5 h-3.5" />}>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-4">
          <KV label="VAT / PAN Number" value={vendor.vatPan} mono />
          <KV label="Currency" value={vendor.currency} />
          <KV label="Internal Rating" value={vendor.internalRating ? <span className="text-amber-500 text-base">{'★'.repeat(vendor.internalRating)}<span className="text-stone-200">{'★'.repeat(5 - vendor.internalRating)}</span></span> : undefined} />
        </div>
        {vendor.tdsApplicable && (
          <div className="mt-4 flex items-center gap-3 p-3 bg-amber-50 rounded-xl border border-amber-200">
            <BadgePercent className="w-4 h-4 text-amber-600 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-amber-800">TDS Applicable</p>
              <p className="text-[11px] text-amber-600 mt-0.5">Rate: <strong>{vendor.tdsRateOverride ?? '(policy default)'}%</strong></p>
            </div>
          </div>
        )}
      </Card>
      <Card title="Bank Details" icon={<CreditCard className="w-3.5 h-3.5" />}>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-4">
          <KV label="Bank Name"      value={vendor.bankName} />
          <KV label="Account Number" value={vendor.accountNumber} mono />
          <KV label="Payment Terms"  value={vendor.paymentTerms} />
        </div>
      </Card>
      <Card title="Contract" icon={<Calendar className="w-3.5 h-3.5" />}>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-4">
          <KV label="Start Date" value={fmtDate(vendor.contractStart)} />
          <KV label="End Date"   value={fmtDate(vendor.contractEnd)} />
          <KV label="Duration"   value={vendor.contractStart && vendor.contractEnd ? (() => {
            const days = Math.round((new Date(vendor.contractEnd).getTime() - new Date(vendor.contractStart).getTime()) / 86400000);
            return days > 0 ? `${days} days` : '—';
          })() : undefined} />
        </div>
      </Card>
      {group && (
        <Card title="Partner Group" icon={<Layers className="w-3.5 h-3.5" />}>
          <div className="flex items-center gap-4 p-4 bg-stone-50 rounded-xl border border-stone-200">
            <div className="w-11 h-11 rounded-xl flex items-center justify-center text-white text-sm font-bold shadow-sm shrink-0" style={{ background: group.color ?? '#6b7280' }}>
              {group.code?.slice(0, 2) ?? group.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-stone-800">{group.name}</p>
              {group.description && <p className="text-xs text-stone-500 mt-0.5">{group.description}</p>}
            </div>
            <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
              {[{ l: 'FIT', v: group.fitMargin, c: 'bg-amber-50 text-amber-700 border-amber-200' }, { l: 'GIT', v: group.gitMargin, c: 'bg-blue-50 text-blue-700 border-blue-200' }].map(b => (
                <span key={b.l} className={cn('text-[10px] font-bold px-2.5 py-1 rounded-lg border', b.c)}>{b.l} {b.v}%</span>
              ))}
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

// ── TAB: Policies ─────────────────────────────────────────────────────────────
function PoliciesTab({ vendor, fitMargin, gitMargin, toUsd, currency }: {
  vendor: Vendor; fitMargin: number; gitMargin: number;
  toUsd: (v: number) => number | null; currency: string;
}) {
  const children       = (vendor.childPricing      ?? []) as any[];
  const paymentConds   = ((vendor as any).paymentConditions ?? []) as any[];
  const cancelPols     = (vendor.cancellationPolicy ?? []) as any[];
  const agentP         = (vendor.agentPricing       ?? []) as any[];
  if (children.length === 0 && paymentConds.length === 0 && cancelPols.length === 0 && agentP.length === 0)
    return <Empty icon={<ShieldCheck className="w-8 h-8" />} text="No policies configured." />;

  const EVENT_LABELS: Record<string, string> = {
    invoice_date: 'Sending Invoice',
    travel_date:  'Travel Date',
  };

  return (
    <div className="space-y-4">
      {children.length > 0 && (
        <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
            <Users className="w-3.5 h-3.5 text-stone-400" />
            <span className="text-xs font-bold text-stone-600 uppercase tracking-wider flex-1">Child Pricing</span>
            <span className="text-[10px] bg-white border border-stone-200 px-2 py-0.5 rounded-full text-stone-500">{children.length}</span>
          </div>
          <div className="divide-y divide-stone-100">
            {children.map((b: any, idx: number) => {
              const fitVal = Number(b.fitValue ?? b.fitPct ?? 0);
              const gitVal = Number(b.gitValue ?? b.gitPct ?? 0);
              const isFixed = b.chargeType === 'fixed';
              return (
                <div key={idx} className="px-4 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2"><span className="text-base">👦</span><span className="text-sm font-semibold text-stone-800">{b.label || `Bracket ${idx + 1}`}</span></div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-stone-500 bg-stone-100 px-2 py-0.5 rounded-md border border-stone-200">Age {b.ageFrom}–{b.ageTo}</span>
                      {b.withExtraBed && <Chip className="bg-slate-100 text-slate-600 border-slate-200">Extra Bed</Chip>}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-amber-50 rounded-xl border border-amber-200 px-4 py-3">
                      <p className="text-[10px] font-bold text-amber-500 uppercase tracking-widest mb-1.5">FIT Rate</p>
                      {isFixed && fitVal ? <PriceCell amount={fitVal} currency={currency} toUsd={toUsd} colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" /> : <p className="text-sm font-bold text-amber-700">{fitVal ? `${fitVal}% of adult FIT` : '—'}</p>}
                    </div>
                    <div className="bg-blue-50 rounded-xl border border-blue-200 px-4 py-3">
                      <p className="text-[10px] font-bold text-blue-500 uppercase tracking-widest mb-1.5">GIT Rate</p>
                      {isFixed && gitVal ? <PriceCell amount={gitVal} currency={currency} toUsd={toUsd} colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" /> : <p className="text-sm font-bold text-blue-700">{gitVal ? `${gitVal}% of adult GIT` : '—'}</p>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {paymentConds.length > 0 && (
        <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
            <CreditCard className="w-3.5 h-3.5 text-stone-400" />
            <span className="text-xs font-bold text-stone-600 uppercase tracking-wider flex-1">Payment Conditions</span>
            <span className="text-[10px] bg-white border border-stone-200 px-2 py-0.5 rounded-full text-stone-500">{paymentConds.length}</span>
          </div>
          <div className="divide-y divide-stone-100">
            {paymentConds.map((p: any, idx: number) => (
              <div key={idx} className="px-4 py-4">
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-xs font-semibold text-stone-700">
                    {EVENT_LABELS[p.event] ?? p.event}
                  </span>
                  {p.note && (
                    <span className="text-[11px] text-stone-400 italic">· {p.note}</span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: 'After Invoice Date',  value: p.daysAfterInvoice,   color: 'bg-violet-50 border-violet-200 text-violet-700' },
                    { label: 'Before Check In',     value: p.daysBeforeCheckIn,  color: 'bg-amber-50 border-amber-200 text-amber-700'   },
                    { label: 'Before Check Out',    value: p.daysBeforeCheckOut, color: 'bg-sky-50 border-sky-200 text-sky-700'         },
                  ].map(({ label, value, color }) => (
                    <div key={label} className={cn('rounded-xl border px-3 py-2.5', color)}>
                      <p className="text-[9px] font-bold uppercase tracking-widest opacity-60 mb-1">{label}</p>
                      <p className="text-lg font-bold tabular-nums leading-none">
                        {value > 0 ? value : <span className="text-sm opacity-40">—</span>}
                        {value > 0 && <span className="text-xs font-semibold ml-1 opacity-60">days</span>}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      {cancelPols.length > 0 && (
        <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
            <Ban className="w-3.5 h-3.5 text-stone-400" />
            <span className="text-xs font-bold text-stone-600 uppercase tracking-wider">Cancellation Policy</span>
          </div>
          <div className="divide-y divide-stone-100">
            {cancelPols.map((t: any, idx: number) => {
              const charge = t.chargeValue ?? t.chargePct;
              const isPct  = t.chargeType === 'percent' || t.chargePct != null;
              return (
                <div key={idx} className="flex items-start gap-3 px-4 py-3.5">
                  <div className="w-8 h-8 rounded-lg bg-red-50 border border-red-100 flex items-center justify-center shrink-0 mt-0.5"><Ban className="w-3.5 h-3.5 text-red-400" /></div>
                  <div>
                    <p className="text-xs font-semibold text-stone-700">Cancel within <span className="text-red-600 font-bold">{t.daysBeforeArrival} days</span> → charge <span className="text-red-600 font-bold">{charge}{isPct ? '%' : ` ${currency}`}</span></p>
                    {t.note && <p className="text-[11px] text-stone-400 mt-0.5">{t.note}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {agentP.length > 0 && (
        <div className="border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-stone-50 to-white border-b border-stone-200">
            <Tag className="w-3.5 h-3.5 text-stone-400" />
            <span className="text-xs font-bold text-stone-600 uppercase tracking-wider">Agent-Specific Pricing</span>
          </div>
          <div className="divide-y divide-stone-100">
            {agentP.map((ap: any, idx: number) => (
              <div key={idx} className="flex items-center gap-3 px-4 py-3.5">
                <div className="w-8 h-8 rounded-lg bg-violet-50 border border-violet-100 flex items-center justify-center shrink-0"><Users className="w-3.5 h-3.5 text-violet-400" /></div>
                <span className="font-medium text-stone-800 flex-1 text-sm">{ap.agent || '—'}</span>
                <Chip className="bg-stone-100 text-stone-600 border-stone-200">{ap.currency}</Chip>
                <span className="text-xs font-bold text-violet-700 bg-violet-50 px-2.5 py-1 rounded-lg border border-violet-200">+{ap.markup}%</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── TAB: Documents ────────────────────────────────────────────────────────────
function DocsTab({ vendor }: { vendor: Vendor }) {
  const docs = [
    { key: 'docPanVat',          label: 'PAN / VAT Registration',   icon: '📄' },
    { key: 'docCompanyReg',      label: 'Company Registration',      icon: '🏢' },
    { key: 'docTaxClearance',    label: 'Tax Clearance Certificate', icon: '✅' },
    { key: 'docMasterAgreement', label: 'Signed Master Agreement',   icon: '📝' },
    { key: 'docBusinessLicense', label: 'Business License',          icon: '🪪' },
    { key: 'docInsurance',       label: 'Insurance Details',         icon: '🛡️' },
  ] as const;
  const uploaded = docs.filter(d => (vendor as any)[d.key]).length;
  const total = docs.length;

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl border border-stone-200 px-5 py-4 shadow-sm">
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-xs font-bold text-stone-600 uppercase tracking-wider">KYC Completion</span>
          <span className={cn('text-xs font-bold px-2.5 py-0.5 rounded-full border', uploaded === total ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-amber-50 text-amber-700 border-amber-200')}>{uploaded} / {total}</span>
        </div>
        <ProgressBar value={uploaded} max={5} colorCls={uploaded === total ? 'bg-emerald-500' : 'bg-amber-400'} />
      </div>
      <div className="border border-stone-200 rounded-2xl overflow-hidden divide-y divide-stone-100 shadow-sm">
        {docs.map(({ key, label, icon }) => {
          const val = (vendor as any)[key] as string | null;
          return (
            <div key={key} className="flex items-center gap-3.5 px-5 py-4 hover:bg-stone-50/60 transition-colors">
              <span className="text-xl w-7 text-center shrink-0">{icon}</span>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-stone-700">{label}</p>
                {val && <p className="text-[10px] text-stone-400 font-mono truncate mt-0.5">{val.split('/').pop()?.slice(0, 40)}</p>}
              </div>
              {val ? (
                <a href={val} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-full hover:bg-emerald-100 transition-colors shrink-0">
                  <Check className="w-3 h-3" /> View
                </a>
              ) : (
                <span className="text-xs text-stone-400 border border-stone-200 px-3 py-1.5 rounded-full bg-stone-50 shrink-0">Not uploaded</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AgentPriceCell({
  nett, selling, currency, toUsd,
}: {
  nett: number; selling: number; currency: string;
  toUsd: (v: number) => number | null;
}) {
  const sym = getCurrSymbol(currency);
  if (!nett && !selling) {
    return (
      <div className="rounded-lg px-2 py-1.5 text-xs text-center bg-stone-50 text-stone-300 border border-stone-100">—</div>
    );
  }
  const usdSelling = toUsd(selling);
  const isUsd      = currency === 'USD';
  return (
    <div className="rounded-lg px-2 py-1.5 text-center bg-violet-50 border border-violet-200">
      {!isUsd && usdSelling !== null && (
        <div className="text-xs font-bold text-violet-700">$ {Math.ceil(usdSelling).toLocaleString()}</div>
      )}
      <div className={cn('font-semibold tabular-nums', isUsd ? 'text-xs text-violet-700' : 'text-[10px] text-violet-500')}>
        {isUsd ? `$ ${selling.toLocaleString()}` : `${sym} ${selling.toLocaleString()}`}
      </div>
    </div>
  );
}

function calcAgentPrice(nett: number, markupPct: number): number {
  if (!nett) return 0;
  return Math.ceil(nett * (1 + markupPct / 100));
}

function AgentTab({
  vendor, toUsd, currency, linkedServiceVendor,
}: {
  vendor: Vendor; toUsd: (v: number) => number | null; currency: string;
  linkedServiceVendor?: any | null;
}) {
  const agentPricing  = (vendor.agentPricing ?? []) as any[];
  const catName       = vendor.category?.name ?? '';
  const isHotel       = catName === 'Hotel / Lodge';
  const isTransport   = catName === 'Transport';
  const isAirline     = catName === 'Airline';

  const rooms         = (vendor.roomTypeRates       ?? []) as any[];
  const meals         = (vendor.mealExtraServices   ?? []) as any[];
  const mealRows      = meals.filter((m: any) => !m.routeType && !m.vehicleType && !m.sectorType);
  const extra         = ((vendor as any).additionalProducts ?? []) as any[];
  const packages      = extra.filter((p: any) => p.unit === '__package__');
  const services      = extra.filter((p: any) => p.unit !== '__package__');

  // For transport, prefer the new transportVendorRates table (vendor's own or linked service)
  const rawTransportVendorRates: any[] = isTransport
    ? (((vendor as any).transportVendorRates ?? []).length > 0
        ? (vendor as any).transportVendorRates
        : (linkedServiceVendor?.transportVendorRates ?? []))
    : [];

  const transportVendorRateRows = rawTransportVendorRates; // used directly in AgentPriceTable

  const transportGrid = isTransport && rawTransportVendorRates.length === 0 ? (() => {
    const grid: Record<string, Record<string, { nett: number }>> = {};
    for (const row of meals) {
      if (!row.name) continue;
      const [routeRaw, vehicleRaw] = row.name.split('/').map((s: string) => s.trim());
      const routeKey   = ROUTE_TYPES.find(r => routeRaw?.toLowerCase().includes(r.label.toLowerCase()))?.key;
      const vehicleKey = VEHICLE_TYPES.find(v => vehicleRaw?.toLowerCase().includes(v.label.toLowerCase()))?.key;
      if (!routeKey || !vehicleKey) continue;
      if (!grid[routeKey]) grid[routeKey] = {};
      grid[routeKey][vehicleKey] = { nett: Number(row.nettRate ?? 0) };
    }
    return grid;
  })() : {};

  const sectorMap: Record<string, any> = {};
  if (isAirline) {
    for (const row of meals) {
      const match = (row.name ?? '').match(/^([A-Z]{3})-([A-Z]{3})\s*\/\s*(Economy|Business)/i);
      if (!match) continue;
      const [, from, to, cls] = match;
      const key = `${from}-${to}`;
      if (!sectorMap[key]) sectorMap[key] = { from, to, economyNett: 0, businessNett: 0 };
      if (cls.toLowerCase() === 'economy') sectorMap[key].economyNett = Number(row.nettRate ?? 0);
      else                                 sectorMap[key].businessNett = Number(row.nettRate ?? 0);
    }
  }
  const sectors = Object.values(sectorMap);

  const hasAgents = agentPricing.length > 0;

  if (!hasAgents) {
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-3 px-4 py-3.5 bg-amber-50 border border-amber-200 rounded-2xl">
          <Users className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-xs font-semibold text-amber-800">No agent pricing configured</p>
            <p className="text-[11px] text-amber-600 mt-0.5">
              Add agent-specific markup rules in the vendor edit form (Step 4 → Agent Pricing) to see calculated selling prices here.
            </p>
          </div>
        </div>
        <AgentPriceTable
          vendor={vendor} markupPct={0} agentName="Base (No Agent)"
          toUsd={toUsd} currency={currency}
          rooms={rooms} mealRows={mealRows} packages={packages}
          services={services} transportGrid={transportGrid}
          transportVendorRates={transportVendorRateRows}
          sectors={sectors}
          isHotel={isHotel} isTransport={isTransport} isAirline={isAirline}
          linkedServiceVendor={linkedServiceVendor}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4 px-4 py-3 bg-white border border-stone-200 rounded-2xl shadow-sm">
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded bg-violet-200 border border-violet-300" />
          <span className="text-[11px] font-semibold text-violet-600">Selling (nett + markup)</span>
        </div>
        <p className="text-[10px] text-stone-400 ml-auto">Formula: Selling = Nett × (1 + Markup%)</p>
      </div>

      {agentPricing.map((agent: any, idx: number) => (
        <AgentPriceTable
          key={idx}
          vendor={vendor}
          markupPct={Number(agent.markup ?? 0)}
          agentName={agent.agent || `Agent ${idx + 1}`}
          agentCurrency={agent.currency}
          toUsd={toUsd}
          currency={currency}
          rooms={rooms} mealRows={mealRows} packages={packages}
          services={services} transportGrid={transportGrid}
          transportVendorRates={transportVendorRateRows}
          sectors={sectors}
          isHotel={isHotel} isTransport={isTransport} isAirline={isAirline}
          linkedServiceVendor={linkedServiceVendor}
        />
      ))}
    </div>
  );
}

// ── Agent Transport Rates Table ───────────────────────────────────────────────
function AgentTransportRatesTable({
  rates, markupPct, linkedServiceVendor,
}: {
  rates: any[];
  markupPct: number;
  linkedServiceVendor?: any | null;
}) {
  const localRates    = rates.filter(r => r.partnerType === 'LOCAL_VEHICLE');
  const standardRates = rates.filter(r => r.partnerType !== 'LOCAL_VEHICLE');

  const applyMarkup = (usd: number) =>
    usd > 0 ? Math.ceil(usd * (1 + markupPct / 100)) : 0;

  return (
    <div className="space-y-4 px-1 py-2">
      {linkedServiceVendor?.name && (
        <p className="text-[10px] text-violet-500 font-semibold px-3">
          Rates from: {linkedServiceVendor.name}
        </p>
      )}

      {/* Standard rates */}
      {standardRates.length > 0 && (() => {
        const serviceGroups = new Map<string, any[]>();
        for (const r of standardRates) {
          const key = r.serviceName ?? 'Unnamed';
          if (!serviceGroups.has(key)) serviceGroups.set(key, []);
          serviceGroups.get(key)!.push(r);
        }
        const vehicleColMap = new Map<string, string>();
        for (const r of standardRates) {
          const id = r.vehicleTypeId ?? r.vehicleTypeName ?? '';
          if (id) vehicleColMap.set(id, r.vehicleTypeName ?? id);
        }
        const vehicleCols = Array.from(vehicleColMap.entries());
        const serviceList = Array.from(serviceGroups.keys());

        return (
          <div className="border border-stone-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-max border-collapse">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200">
                    <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase sticky left-0 bg-stone-50 min-w-[150px] border-r border-stone-200 z-10">
                      Service
                    </th>
                    {vehicleCols.map(([id, name], ci) => {
                      const COLORS = ['text-violet-700','text-amber-700','text-sky-700','text-emerald-700','text-rose-700'];
                      return (
                        <th key={id} className={cn('px-4 py-2.5 text-center text-[10px] font-bold tracking-widest uppercase min-w-[160px] border-r border-stone-100 last:border-r-0', COLORS[ci % COLORS.length])}>
                          {name}
                        </th>
                      );
                    })}
                  </tr>
                  <tr className="bg-stone-50/60 border-b border-stone-200">
                    <th className="sticky left-0 bg-stone-50/60 border-r border-stone-200" />
                    {vehicleCols.map(([id]) => (
                      <th key={id} className="px-3 py-1.5 text-center border-r border-stone-100 last:border-r-0">
                        <span className="text-[9px] font-semibold text-stone-400 uppercase">USD (nett)</span>
                        <span className="mx-1 text-stone-300 text-[9px]">→</span>
                        <span className="text-[9px] font-semibold text-violet-600 uppercase">
                          {markupPct > 0 ? `+${markupPct}% selling` : 'selling'}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {serviceList.map((serviceName, sIdx) => (
                    <tr key={serviceName} className={cn('border-b border-stone-100 last:border-0', sIdx % 2 === 0 ? 'bg-white' : 'bg-stone-50/20')}>
                      <td className="px-4 py-3 sticky left-0 bg-inherit border-r border-stone-100 z-10">
                        <p className="text-sm font-semibold text-stone-800">{serviceName}</p>
                        {standardRates.find(r => r.serviceName === serviceName)?.partnerType && (
                          <span className="text-[9px] font-bold text-stone-400">
                            {standardRates.find(r => r.serviceName === serviceName)?.partnerType?.replace(/_/g,' ')}
                            {standardRates.find(r => r.serviceName === serviceName)?.km
                              ? ` · ${standardRates.find(r => r.serviceName === serviceName)?.km} km`
                              : ''}
                          </span>
                        )}
                      </td>
                      {vehicleCols.map(([vehicleId], ci) => {
                        const row = standardRates.find(r =>
                          r.serviceName === serviceName &&
                          (r.vehicleTypeId === vehicleId || r.vehicleTypeName === vehicleId)
                        );
                        const nettUsd    = Math.ceil(Number(row?.totalUsd ?? 0));
                        const sellingUsd = applyMarkup(nettUsd);
                        const UCOLORS = ['bg-violet-50 border-violet-200 text-violet-800','bg-amber-50 border-amber-200 text-amber-800','bg-sky-50 border-sky-200 text-sky-800','bg-emerald-50 border-emerald-200 text-emerald-800','bg-rose-50 border-rose-200 text-rose-800'];
                        return (
                          <td key={vehicleId} className="px-3 py-2.5 border-r border-stone-100 last:border-r-0">
                            {nettUsd > 0 ? (
                              <div className="flex flex-col gap-1 min-w-[130px]">
                                <div className="flex items-center justify-between bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5">
                                  <span className="text-[9px] font-bold text-stone-400">Nett</span>
                                  <span className="text-xs font-semibold text-stone-600 tabular-nums">${nettUsd.toLocaleString()}</span>
                                </div>
                                {markupPct > 0 && (
                                  <div className={cn('flex items-center justify-between border rounded-lg px-2.5 py-1.5', UCOLORS[ci % UCOLORS.length])}>
                                    <span className="text-[9px] font-bold opacity-60">Sell</span>
                                    <span className="text-sm font-bold tabular-nums">${sellingUsd.toLocaleString()}</span>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="text-center text-stone-200 text-base py-1">—</div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* Local vehicle rates */}
      {localRates.length > 0 && (() => {
        const serviceGroups = new Map<string, any>();
        for (const r of localRates) {
          const key = r.serviceName ?? 'Unnamed';
          if (!serviceGroups.has(key)) serviceGroups.set(key, r);
        }
        return (
          <div className="border border-sky-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2 bg-sky-50 border-b border-sky-200">
              <span className="text-[10px] font-bold text-sky-700 uppercase tracking-widest">Local Vehicle Rates</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-max">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200">
                    <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase min-w-[150px]">Service</th>
                    <th className="px-4 py-2.5 text-center text-[10px] font-bold tracking-widest text-sky-600 uppercase min-w-[160px] border-l border-stone-100">
                      Per Person {markupPct > 0 && <span className="text-[9px] text-stone-400 normal-case font-normal">(nett → sell)</span>}
                    </th>
                    <th className="px-4 py-2.5 text-center text-[10px] font-bold tracking-widest text-violet-600 uppercase min-w-[160px] border-l border-stone-100">
                      Vehicle Reservation {markupPct > 0 && <span className="text-[9px] text-stone-400 normal-case font-normal">(nett → sell)</span>}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from(serviceGroups.entries()).map(([serviceName, row], sIdx) => {
                    const ppNett    = Math.ceil(Number(row.perPersonTotalUsd ?? row.totalUsd ?? 0));
                    const ppSelling = applyMarkup(ppNett);
                    const resNett    = Math.ceil(Number(row.reservationTotalUsd ?? 0));
                    const resSelling = applyMarkup(resNett);
                    return (
                      <tr key={serviceName} className={cn('border-b border-stone-100 last:border-0', sIdx % 2 === 0 ? 'bg-white' : 'bg-stone-50/20')}>
                        <td className="px-4 py-3 font-semibold text-stone-800">{serviceName}</td>
                        <td className="px-3 py-2.5 border-l border-stone-100">
                          {ppNett > 0 ? (
                            <div className="flex flex-col gap-1 min-w-[130px]">
                              <div className="flex items-center justify-between bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5">
                                <span className="text-[9px] font-bold text-stone-400">Nett</span>
                                <span className="text-xs font-semibold text-stone-600 tabular-nums">${ppNett.toLocaleString()}</span>
                              </div>
                              {markupPct > 0 && (
                                <div className="flex items-center justify-between bg-sky-50 border border-sky-200 rounded-lg px-2.5 py-1.5">
                                  <span className="text-[9px] font-bold text-sky-400">Sell</span>
                                  <span className="text-sm font-bold text-sky-700 tabular-nums">${ppSelling.toLocaleString()}</span>
                                </div>
                              )}
                            </div>
                          ) : <div className="text-center text-stone-200 text-base py-1">—</div>}
                        </td>
                        <td className="px-3 py-2.5 border-l border-stone-100">
                          {resNett > 0 ? (
                            <div className="flex flex-col gap-1 min-w-[130px]">
                              <div className="flex items-center justify-between bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5">
                                <span className="text-[9px] font-bold text-stone-400">Nett</span>
                                <span className="text-xs font-semibold text-stone-600 tabular-nums">${resNett.toLocaleString()}</span>
                              </div>
                              {markupPct > 0 && (
                                <div className="flex items-center justify-between bg-violet-50 border border-violet-200 rounded-lg px-2.5 py-1.5">
                                  <span className="text-[9px] font-bold text-violet-400">Sell</span>
                                  <span className="text-sm font-bold text-violet-700 tabular-nums">${resSelling.toLocaleString()}</span>
                                </div>
                              )}
                            </div>
                          ) : <div className="text-center text-stone-200 text-base py-1">—</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

function AgentPriceTable({
  vendor, markupPct, agentName, agentCurrency, toUsd, currency,
  rooms, mealRows, packages, services, transportGrid, transportVendorRates,
  sectors, isHotel, isTransport, isAirline, linkedServiceVendor,
}: {
  vendor: Vendor; markupPct: number; agentName: string; agentCurrency?: string;
  toUsd: (v: number) => number | null; currency: string;
  rooms: any[]; mealRows: any[]; packages: any[]; services: any[];
  transportGrid: Record<string, Record<string, { nett: number }>>;
  transportVendorRates?: any[];
  sectors: any[];
  isHotel: boolean; isTransport: boolean; isAirline: boolean;
  linkedServiceVendor?: any | null;
}) {
  const [agentOpen, setAgentOpen] = useState(true);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    meals: true, transport: true, airline: true, products: true, packages: true,
  });

  const toggle     = (key: string) => setExpanded(p => ({ ...p, [key]: !p[key] }));
  const toggleRoom = (key: string) => setExpanded(p => ({ ...p, [key]: !(p[key] !== false) }));

  const colHead = (label: string, colorCls = 'text-stone-500') => (
    <th className={cn('px-3 py-2.5 text-[10px] font-bold tracking-widest uppercase text-center', colorCls)}>
      {label}
    </th>
  );

  const SectionHeader = ({
    sectionKey, icon, label, count,
  }: {
    sectionKey: string; icon: React.ReactNode; label: string; count?: number;
  }) => (
    <button
      className="w-full flex items-center gap-2 px-5 py-2.5 bg-stone-50/80 hover:bg-stone-100/60 transition-colors text-left"
      onClick={() => toggle(sectionKey)}
    >
      {icon}
      <span className="text-[10px] font-bold uppercase tracking-widest text-stone-500">{label}</span>
      {count !== undefined && (
        <span className="text-[10px] bg-white border border-stone-200 px-1.5 py-0.5 rounded-full text-stone-400">{count}</span>
      )}
      {expanded[sectionKey]
        ? <ChevronUp className="w-3.5 h-3.5 text-stone-400 ml-auto" />
        : <ChevronDown className="w-3.5 h-3.5 text-stone-400 ml-auto" />}
    </button>
  );

  return (
    <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
      {/* Agent header — clickable to expand/collapse entire agent block */}
      <button
        className="w-full flex items-center gap-3 px-5 py-3.5 bg-gradient-to-r from-violet-50 to-white border-b border-violet-100 hover:from-violet-100/60 transition-colors text-left"
        onClick={() => setAgentOpen(o => !o)}
      >
        <div className="w-9 h-9 rounded-xl bg-violet-100 border border-violet-200 flex items-center justify-center shrink-0">
          <Users className="w-4 h-4 text-violet-600" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-violet-900">{agentName}</p>
          <p className="text-[11px] text-violet-500 mt-0.5">
            {markupPct > 0
              ? `+${markupPct}% markup applied to all nett prices`
              : 'No markup — selling price equals nett'}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {agentCurrency && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-stone-100 border border-stone-200 text-stone-600">
              {agentCurrency}
            </span>
          )}
          <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-violet-100 border border-violet-200 text-violet-700">
            {markupPct > 0 ? `+${markupPct}%` : 'Base Rate'}
          </span>
          {agentOpen
            ? <ChevronUp className="w-4 h-4 text-violet-400 ml-1" />
            : <ChevronDown className="w-4 h-4 text-violet-400 ml-1" />}
        </div>
      </button>

      {agentOpen && (
        <div className="divide-y divide-stone-100">

          {/* ── Hotel: Room Rates ── */}
          {isHotel && rooms.length > 0 && (
            <div>
              <div className="flex items-center gap-2 px-5 py-2.5 bg-stone-50/80">
                <BedDouble className="w-3.5 h-3.5 text-stone-400" />
                <span className="text-[10px] font-bold uppercase tracking-widest text-stone-500">Room Rates</span>
                <span className="text-[10px] bg-white border border-stone-200 px-1.5 py-0.5 rounded-full text-stone-400">{rooms.length}</span>
              </div>
              {rooms.map((room: any, rIdx: number) => {
                const roomKey = room.id ?? `r-${rIdx}`;
                const isOpen  = expanded[roomKey] !== false;
                const seasons: any[] = Array.isArray(room.seasons) && room.seasons.length > 0
                  ? room.seasons
                  : [{ name: 'Default', nettPayable: room.nettPayable ?? {}, dateFrom: '', dateTo: '' }];

                return (
                  <div key={roomKey} className="border-t border-stone-100 first:border-t-0">
                    <button
                      className="w-full flex items-center gap-2 px-5 py-3 hover:bg-stone-50/60 transition-colors text-left"
                      onClick={() => toggleRoom(roomKey)}
                    >
                      <span className="text-base shrink-0">🛏️</span>
                      <span className="text-sm font-semibold text-stone-800 flex-1">{room.roomTypeName || `Room ${rIdx + 1}`}</span>
                      <span className="text-[10px] text-stone-400">{seasons.length} season{seasons.length !== 1 ? 's' : ''}</span>
                      {isOpen ? <ChevronUp className="w-3.5 h-3.5 text-stone-400" /> : <ChevronDown className="w-3.5 h-3.5 text-stone-400" />}
                    </button>

                    {isOpen && seasons.map((season: any, sIdx: number) => {
                      const nettPayable = season.nettPayable ?? {};
                      const tiers = Object.keys(nettPayable).filter(k => Number(nettPayable[k]) > 0);
                      if (tiers.length === 0) return null;
                      return (
                        <div key={sIdx} className="border-t border-stone-50">
                          {(seasons.length > 1 || season.name !== 'Default') && (
                            <div className="flex items-center gap-2 px-5 py-1.5 bg-stone-50/50">
                              <Calendar className="w-3 h-3 text-stone-400" />
                              <span className="text-[10px] font-semibold text-stone-500">{season.name}</span>
                              {(season.dateFrom || season.dateTo) && (
                                <span className="ml-auto text-[10px] text-stone-400">
                                  {season.dateFrom ? new Date(season.dateFrom).toLocaleDateString('en-US', { day: 'numeric', month: 'short' }) : '—'}
                                  {' → '}
                                  {season.dateTo ? new Date(season.dateTo).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                                </span>
                              )}
                            </div>
                          )}
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs min-w-[360px]">
                              <thead>
                                <tr className="bg-stone-50 border-y border-stone-100">
                                  <th className="text-left px-5 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Tier</th>
                                  {colHead(`Nett (${currency})`)}
                                  {colHead('Selling', 'text-violet-600')}
                                </tr>
                              </thead>
                              <tbody>
                                {tiers.map((tier, tIdx) => {
                                  const nett    = Number(nettPayable[tier] ?? 0);
                                  const selling = calcAgentPrice(nett, markupPct);
                                  return (
                                    <tr key={tier} className={cn('border-b border-stone-50 last:border-0', tIdx % 2 ? 'bg-stone-50/30' : 'bg-white')}>
                                      <td className="px-5 py-2 font-semibold text-stone-700">{tier}</td>
                                      <td className="px-2 py-1.5 min-w-[110px]">
                                        <AgentPriceCell nett={nett} selling={nett} currency={currency} toUsd={toUsd} />
                                      </td>
                                      <td className="px-2 py-1.5 min-w-[110px]">
                                        <AgentPriceCell nett={nett} selling={selling} currency={currency} toUsd={toUsd} />
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}

          {/* ── Meals & Extra Services ── */}
          {mealRows.length > 0 && (
            <div>
              <SectionHeader
                sectionKey="meals"
                icon={<Utensils className="w-3.5 h-3.5 text-stone-400" />}
                label="Meals & Services"
                count={mealRows.length}
              />
              {expanded.meals && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs min-w-[420px]">
                    <thead>
                      <tr className="bg-stone-50 border-y border-stone-100">
                        <th className="text-left px-5 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Service</th>
                        <th className="px-3 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase text-center">Unit</th>
                        {colHead(`Nett (${currency})`)}
                        {colHead('Selling', 'text-violet-600')}
                      </tr>
                    </thead>
                    <tbody>
                      {mealRows.map((m: any, idx: number) => {
                        const nett    = Number(m.nettRate ?? 0);
                        const selling = calcAgentPrice(nett, markupPct);
                        return (
                          <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/30' : 'bg-white')}>
                            <td className="px-5 py-2.5">
                              <div className="flex items-center gap-2">
                                <span className="text-base shrink-0">{m.emoji ?? '🍴'}</span>
                                <span className="font-medium text-stone-800">{m.name}</span>
                                {m.mandatory && (
                                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 uppercase tracking-wider">Mandatory</span>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-center text-stone-500">{m.unit || '—'}</td>
                            <td className="px-2 py-1.5 min-w-[110px]">
                              <AgentPriceCell nett={nett} selling={nett} currency={currency} toUsd={toUsd} />
                            </td>
                            <td className="px-2 py-1.5 min-w-[110px]">
                              <AgentPriceCell nett={nett} selling={selling} currency={currency} toUsd={toUsd} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ── Transport: New transportVendorRates table (preferred) ── */}
          {isTransport && transportVendorRates && transportVendorRates.length > 0 && (
            <div>
              <SectionHeader
                sectionKey="transport"
                icon={<Truck className="w-3.5 h-3.5 text-stone-400" />}
                label="Transport Pricing"
                count={transportVendorRates.length}
              />
              {expanded.transport && (
                <AgentTransportRatesTable
                  rates={transportVendorRates}
                  markupPct={markupPct}
                  linkedServiceVendor={linkedServiceVendor}
                />
              )}
            </div>
          )}

          {/* ── Transport: Legacy mealExtraServices grid (fallback) ── */}
          {isTransport && (!transportVendorRates || transportVendorRates.length === 0) && Object.keys(transportGrid).length > 0 && (
            <div>
              <SectionHeader
                sectionKey="transport"
                icon={<Truck className="w-3.5 h-3.5 text-stone-400" />}
                label="Vehicle & Routes"
              />
              {expanded.transport && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-separate border-spacing-0 min-w-[520px]">
                    <thead>
                      <tr>
                        <th className="text-left px-5 py-2 bg-stone-50 border-y border-stone-100 text-[10px] font-bold tracking-widest text-stone-500 uppercase sticky left-0 z-10 w-36">Route</th>
                        {VEHICLE_TYPES.map(v => (
                          <th key={v.key} className="px-2 py-2 bg-stone-50 border-y border-stone-100 text-[10px] font-bold tracking-widest text-stone-600 uppercase text-center min-w-[140px]">
                            <div>{v.label}</div>
                            <div className="font-normal text-stone-400 text-[9px] normal-case tracking-normal">{v.sub}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {ROUTE_TYPES.map((route, rIdx) => (
                        <tr key={route.key}>
                          <td className={cn('px-5 py-2 bg-white border-b border-stone-100 font-semibold text-xs text-stone-700 sticky left-0 z-10', rIdx === ROUTE_TYPES.length - 1 && 'border-b-0')}>
                            {route.label}
                          </td>
                          {VEHICLE_TYPES.map(vehicle => {
                            const rate    = transportGrid[route.key]?.[vehicle.key];
                            const nett    = rate?.nett ?? 0;
                            const selling = calcAgentPrice(nett, markupPct);
                            return (
                              <td key={vehicle.key} className={cn('px-2 py-2 bg-white border-b border-l border-stone-100', rIdx === ROUTE_TYPES.length - 1 && 'border-b-0')}>
                                {nett > 0
                                  ? <AgentPriceCell nett={nett} selling={selling} currency={currency} toUsd={toUsd} />
                                  : <div className="text-center text-stone-200 text-base py-1">—</div>
                                }
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ── Airline: Sector Fares ── */}
          {isAirline && sectors.length > 0 && (
            <div>
              <SectionHeader
                sectionKey="airline"
                icon={<Package className="w-3.5 h-3.5 text-stone-400" />}
                label="Sector Fares"
              />
              {expanded.airline && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs min-w-[560px]">
                    <thead>
                      <tr className="bg-stone-50 border-y border-stone-100">
                        <th className="text-left px-5 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase w-16">From</th>
                        <th className="text-left px-3 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase w-16">To</th>
                        {colHead(`Economy Nett (${currency})`)}
                        {colHead('Economy Selling', 'text-violet-600')}
                        {colHead(`Business Nett (${currency})`)}
                        {colHead('Business Selling', 'text-violet-600')}
                      </tr>
                    </thead>
                    <tbody>
                      {sectors.map((s: any, idx: number) => {
                        const eNett    = Number(s.economyNett  ?? 0);
                        const bNett    = Number(s.businessNett ?? 0);
                        const eSelling = calcAgentPrice(eNett, markupPct);
                        const bSelling = calcAgentPrice(bNett, markupPct);
                        return (
                          <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/30' : 'bg-white')}>
                            <td className="px-5 py-2 font-bold font-mono text-stone-800">{s.from}</td>
                            <td className="px-3 py-2 font-bold font-mono text-stone-800">{s.to}</td>
                            <td className="px-2 py-1.5 min-w-[110px]">
                              <AgentPriceCell nett={eNett} selling={eNett} currency={currency} toUsd={toUsd} />
                            </td>
                            <td className="px-2 py-1.5 min-w-[110px]">
                              <AgentPriceCell nett={eNett} selling={eSelling} currency={currency} toUsd={toUsd} />
                            </td>
                            <td className="px-2 py-1.5 min-w-[110px]">
                              <AgentPriceCell nett={bNett} selling={bNett} currency={currency} toUsd={toUsd} />
                            </td>
                            <td className="px-2 py-1.5 min-w-[110px]">
                              <AgentPriceCell nett={bNett} selling={bSelling} currency={currency} toUsd={toUsd} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ── Additional Products / Services ── */}
          {services.length > 0 && (
            <div>
              <SectionHeader
                sectionKey="products"
                icon={<Tag className="w-3.5 h-3.5 text-stone-400" />}
                label="Additional Products"
                count={services.length}
              />
              {expanded.products && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs min-w-[420px]">
                    <thead>
                      <tr className="bg-stone-50 border-y border-stone-100">
                        <th className="text-left px-5 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Product</th>
                        <th className="px-3 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase text-center">Unit</th>
                        {colHead(`Nett (${currency})`)}
                        {colHead('Selling', 'text-violet-600')}
                      </tr>
                    </thead>
                    <tbody>
                      {services.map((p: any, idx: number) => {
                        const nett    = Number(p.fitRate ?? p.nettRate ?? 0);
                        const selling = calcAgentPrice(nett, markupPct);
                        return (
                          <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/30' : 'bg-white')}>
                            <td className="px-5 py-2.5 font-medium text-stone-800">{p.name}</td>
                            <td className="px-3 py-2 text-center text-stone-500">{p.unit || '—'}</td>
                            <td className="px-2 py-1.5 min-w-[110px]">
                              <AgentPriceCell nett={nett} selling={nett} currency={currency} toUsd={toUsd} />
                            </td>
                            <td className="px-2 py-1.5 min-w-[110px]">
                              <AgentPriceCell nett={nett} selling={selling} currency={currency} toUsd={toUsd} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ── Packages ── */}
          {packages.length > 0 && (
            <div>
              <SectionHeader
                sectionKey="packages"
                icon={<Package className="w-3.5 h-3.5 text-stone-400" />}
                label="Packages"
                count={packages.length}
              />
              {expanded.packages && packages.map((pkg: any, pIdx: number) => {
                const pricingRows: any[] = Array.isArray(pkg.pricing) ? pkg.pricing : [];
                if (pricingRows.length === 0) return null;
                return (
                  <div key={pIdx} className="border-t border-stone-100 first:border-t-0">
                    <div className="flex items-center gap-2 px-5 py-2.5 bg-stone-50/40">
                      <span className="text-base">🗺️</span>
                      <span className="text-sm font-semibold text-stone-800">{pkg.name}</span>
                      {pkg.duration && (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600">{pkg.duration}</span>
                      )}
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs min-w-[360px]">
                        <thead>
                          <tr className="bg-stone-50 border-y border-stone-100">
                            <th className="text-left px-5 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Basis</th>
                            {colHead(`Nett (${currency})`)}
                            {colHead('Selling', 'text-violet-600')}
                          </tr>
                        </thead>
                        <tbody>
                          {pricingRows.map((row: any, rIdx: number) => {
                            const nett    = Number(row.nett ?? 0);
                            const selling = calcAgentPrice(nett, markupPct);
                            return (
                              <tr key={rIdx} className={cn('border-b border-stone-50 last:border-0', rIdx % 2 ? 'bg-stone-50/30' : 'bg-white')}>
                                <td className="px-5 py-2.5 font-semibold text-stone-700">{row.label || '—'}</td>
                                <td className="px-2 py-1.5 min-w-[110px]">
                                  <AgentPriceCell nett={nett} selling={nett} currency={currency} toUsd={toUsd} />
                                </td>
                                <td className="px-2 py-1.5 min-w-[110px]">
                                  <AgentPriceCell nett={nett} selling={selling} currency={currency} toUsd={toUsd} />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* ── Empty state ── */}
          {!isHotel && !isTransport && !isAirline && mealRows.length === 0 && services.length === 0 && packages.length === 0 && (
            <div className="px-5 py-10 text-center">
              <Package className="w-8 h-8 text-stone-200 mx-auto mb-2" />
              <p className="text-xs text-stone-400">No pricing data available for this vendor.</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── TAB: Change Logs ──────────────────────────────────────────────────────────
function ChangeLogsTab({
  vendorId,
  onRevertSuccess,
}: {
  vendorId: string;
  onRevertSuccess: () => void;
}) {
  const [result,       setResult]       = useState<PaginatedChangeLogs | null>(null);
  const [loading,      setLoading]      = useState(true);
  const [filters,      setFilters]      = useState<VendorChangeLogQuery>({ page: 1, limit: 20 });
  const [expanded,     setExpanded]     = useState<Record<string, boolean>>({});
  const [revertTarget, setRevertTarget] = useState<VendorChangeLog | null>(null);
  const [reverting,    setReverting]    = useState(false);
  const [revertError,  setRevertError]  = useState<string | null>(null);
  const [revertOkId,   setRevertOkId]   = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await vendorApi.getChangeLogs(vendorId, filters);
      setResult(data);
    } catch (e: any) {
      setResult(null);
    } finally {
      setLoading(false);
    }
  }, [vendorId, filters]);

  useEffect(() => { load(); }, [load]);

  const setPage = (p: number) => setFilters(f => ({ ...f, page: p }));
  const setType = (t: VendorChangeLogQuery['changeType'] | undefined) =>
    setFilters(f => ({ ...f, changeType: t, page: 1 }));

  const handleRevertConfirm = async () => {
    if (!revertTarget) return;
    setReverting(true);
    setRevertError(null);
    try {
      await vendorApi.revertToLog(vendorId, revertTarget.id);
      setRevertOkId(revertTarget.id);
      setRevertTarget(null);
      // Reload logs so the new REVERT entry appears at top
      await load();
      // Notify parent to refresh the vendor data shown in other tabs
      onRevertSuccess();
    } catch (e: any) {
      setRevertError(e?.response?.data?.message ?? e?.message ?? 'Revert failed. Please try again.');
    } finally {
      setReverting(false);
    }
  };

  const TYPE_FILTERS: { label: string; value: VendorChangeLogQuery['changeType'] | undefined }[] = [
    { label: 'All',     value: undefined },
    { label: 'Created', value: 'CREATE'  },
    { label: 'Updated', value: 'UPDATE'  },
    { label: 'Deleted', value: 'DELETE'  },
  ];

  return (
    <div className="space-y-4">
      {/* Revert Modal */}
      {revertTarget && (
        <RevertModal
          log={revertTarget}
          onConfirm={handleRevertConfirm}
          onCancel={() => { setRevertTarget(null); setRevertError(null); }}
          loading={reverting}
        />
      )}

      {/* Revert error toast */}
      {revertError && (
        <div className="flex items-start gap-2.5 px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-500" />
          <div className="flex-1">{revertError}</div>
          <button onClick={() => setRevertError(null)} className="shrink-0 text-red-400 hover:text-red-700"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* Revert success flash */}
      {revertOkId && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-700">
          <Check className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
          <span className="flex-1 font-medium">Vendor successfully reverted. A new log entry has been recorded.</span>
          <button onClick={() => setRevertOkId(null)} className="shrink-0 text-emerald-400 hover:text-emerald-700"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* Filters bar */}
      <div className="flex flex-wrap items-center gap-2">
        <Filter className="w-3.5 h-3.5 text-stone-400 shrink-0" />
        <div className="flex items-center gap-1.5 flex-wrap">
          {TYPE_FILTERS.map(f => (
            <button
              key={String(f.value)}
              onClick={() => setType(f.value)}
              className={cn(
                'text-xs font-semibold px-3 py-1.5 rounded-lg border transition-all',
                filters.changeType === f.value
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-stone-600 border-stone-200 hover:border-stone-400',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 ml-auto">
          <input
            type="date"
            value={filters.startDate ?? ''}
            onChange={e => setFilters(f => ({ ...f, startDate: e.target.value || undefined, page: 1 }))}
            className="text-xs border border-stone-200 rounded-lg px-2 py-1.5 text-stone-600 bg-white focus:outline-none focus:ring-1 focus:ring-slate-400"
          />
          <span className="text-stone-400 text-xs">→</span>
          <input
            type="date"
            value={filters.endDate ?? ''}
            onChange={e => setFilters(f => ({ ...f, endDate: e.target.value || undefined, page: 1 }))}
            className="text-xs border border-stone-200 rounded-lg px-2 py-1.5 text-stone-600 bg-white focus:outline-none focus:ring-1 focus:ring-slate-400"
          />
        </div>
      </div>

      {/* Log list */}
      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[1, 2, 3].map(i => <div key={i} className="h-24 bg-stone-100 rounded-2xl" />)}
        </div>
      ) : !result || result.data.length === 0 ? (
        <Empty icon={<History className="w-8 h-8" />} text="No change logs found for this vendor." />
      ) : (
        <div className="space-y-3">
          {result.data.map(log => {
            const isRevert  = !!(log as any).newData?.__revertOf;
            const cfg       = CHANGE_TYPE_CFG[log.changeType];
            const Icon      = cfg.icon;
            const isOpen    = expanded[log.id] ?? false;
            const hasDetail = (log.changes?.length > 0) || !!log.previousData || !!log.newData;
            const revertable = canRevert(log);
            const wasOk     = revertOkId === log.id;

            return (
              <div
                key={log.id}
                className={cn(
                  'bg-white border rounded-2xl overflow-hidden shadow-sm transition-all',
                  wasOk ? 'border-emerald-300 shadow-emerald-100' : 'border-stone-200',
                )}
              >
                {/* Log header */}
                <div className="flex items-start gap-3 px-4 py-3.5">
                  {/* Type icon */}
                  <div className={cn(
                    'w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 border',
                    isRevert ? 'bg-violet-50 border-violet-200' : cfg.badge,
                  )}>
                    {isRevert ? <RotateCcw className="w-3.5 h-3.5 text-violet-600" /> : <Icon className="w-3.5 h-3.5" />}
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      {isRevert ? (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded border uppercase tracking-wide bg-violet-50 text-violet-700 border-violet-200">
                          Reverted
                        </span>
                      ) : (
                        <span className={cn('text-[10px] font-bold px-1.5 py-0.5 rounded border uppercase tracking-wide', cfg.badge)}>
                          {cfg.label}
                        </span>
                      )}
                      <span className="text-xs font-semibold text-stone-800">
                        {buildChangeDescription(log)}
                      </span>
                      {/* Changed field count badge */}
                      {log.changes?.length > 0 && (
                        <span className="text-[10px] text-stone-400 bg-stone-100 px-1.5 py-0.5 rounded-md border border-stone-200">
                          {log.changes.length} field{log.changes.length !== 1 ? 's' : ''} changed
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
                      <span className="font-medium">{userDisplayName(log)}</span>
                      <span className="text-stone-300">·</span>
                      <span title={fmtDateTime(log.createdAt as any)}>{fmtRelative(log.createdAt as any)}</span>
                      <span className="text-stone-300">·</span>
                      <span className="text-stone-400 font-mono">{fmtDateTime(log.createdAt as any)}</span>
                    </div>
                  </div>

                  {/* Action buttons */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {/* Revert button */}
                    {revertable && !isRevert && (
                      <button
                        onClick={() => { setRevertTarget(log); setRevertError(null); setRevertOkId(null); }}
                        title="Revert vendor to this state"
                        className="flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg hover:bg-amber-100 hover:border-amber-300 transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span className="hidden sm:inline">Revert</span>
                      </button>
                    )}
                    {/* Expand toggle */}
                    {hasDetail && (
                      <button
                        onClick={() => setExpanded(p => ({ ...p, [log.id]: !isOpen }))}
                        className="p-1.5 rounded-lg hover:bg-stone-100 transition-colors text-stone-400"
                        title={isOpen ? 'Collapse' : 'Show changes'}
                      >
                        {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                    )}
                  </div>
                </div>

                {/* Expanded detail */}
                {isOpen && (
                  <div className="border-t border-stone-100">

                    {/* Field diff table — shown for UPDATE (and REVERT which is stored as UPDATE) */}
                    {log.changeType === 'UPDATE' && log.changes?.length > 0 && (
                      <div className="px-4 py-4">
                        <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400 mb-3">
                          {isRevert ? 'Fields Restored' : 'Field Changes'}
                        </p>
                        <div className="border border-stone-200 rounded-xl overflow-hidden">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="bg-stone-50 border-b border-stone-200">
                                <th className="text-left px-3 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase w-1/4">Field</th>
                                <th className="text-left px-3 py-2 text-[10px] font-bold tracking-widest text-red-400 uppercase">
                                  {isRevert ? 'Reverted From' : 'Before'}
                                </th>
                                <th className="text-left px-3 py-2 text-[10px] font-bold tracking-widest text-emerald-600 uppercase">
                                  {isRevert ? 'Restored To' : 'After'}
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {log.changes.map((change, idx) => (
                                <tr key={idx} className={cn('border-b border-stone-50 last:border-0 align-top', idx % 2 ? 'bg-stone-50/30' : 'bg-white')}>
                                  <td className="px-3 py-2.5 font-semibold text-stone-700 whitespace-nowrap">
                                    {fieldLabel(change.field)}
                                  </td>
                                  <td className="px-3 py-2.5 max-w-[220px]">
                                    <DiffValue value={change.oldValue} colorCls="text-red-600" />
                                  </td>
                                  <td className="px-3 py-2.5 max-w-[220px]">
                                    <DiffValue value={change.newValue} colorCls="text-emerald-700" />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* CREATE note */}
                    {log.changeType === 'CREATE' && (
                      <div className="px-4 py-3 bg-emerald-50/40">
                        <p className="text-xs text-emerald-700 font-semibold mb-1">Vendor Created</p>
                        <p className="text-[11px] text-emerald-600">Initial snapshot is stored below. This entry cannot be reverted.</p>
                      </div>
                    )}

                    {/* DELETE note */}
                    {log.changeType === 'DELETE' && (
                      <div className="px-4 py-3 bg-red-50/60">
                        <p className="text-xs font-semibold text-red-700">⚠ Vendor was deleted at this point.</p>
                        <p className="text-[11px] text-red-600 mt-0.5">Reverting this entry will restore the vendor from the snapshot below.</p>
                      </div>
                    )}

                    {/* Full JSON snapshots (collapsible) */}
                    {(log.previousData || log.newData) && (
                      <div className="px-4 pb-4 space-y-2 mt-1">
                        {log.previousData && (
                          <details className="group">
                            <summary className="cursor-pointer flex items-center gap-2 text-xs font-semibold text-stone-500 hover:text-stone-800 transition-colors py-1.5 select-none list-none">
                              <ChevronDown className="w-3.5 h-3.5 group-open:rotate-180 transition-transform shrink-0" />
                              {isRevert ? 'State Before Revert' : 'Previous Snapshot (Before)'}
                            </summary>
                            <pre className="mt-2 text-[10px] font-mono bg-red-50/40 border border-red-100 rounded-xl p-3 overflow-x-auto text-stone-600 max-h-60 leading-relaxed">
                              {JSON.stringify(log.previousData, null, 2)}
                            </pre>
                          </details>
                        )}
                        {log.newData && (
                          <details className="group">
                            <summary className="cursor-pointer flex items-center gap-2 text-xs font-semibold text-stone-500 hover:text-stone-800 transition-colors py-1.5 select-none list-none">
                              <ChevronDown className="w-3.5 h-3.5 group-open:rotate-180 transition-transform shrink-0" />
                              {isRevert ? 'State After Revert (Current)' : 'New Snapshot (After)'}
                            </summary>
                            <pre className="mt-2 text-[10px] font-mono bg-emerald-50/50 border border-emerald-100 rounded-xl p-3 overflow-x-auto text-stone-600 max-h-60 leading-relaxed">
                              {JSON.stringify(
                                // Strip internal revert markers from display
                                Object.fromEntries(
                                  Object.entries(log.newData).filter(([k]) => !k.startsWith('__'))
                                ),
                                null,
                                2,
                              )}
                            </pre>
                          </details>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {result && result.totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <p className="text-xs text-stone-500">
            Showing {((result.page - 1) * result.limit) + 1}–{Math.min(result.page * result.limit, result.total)} of {result.total}
          </p>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setPage(result.page - 1)}
              disabled={result.page <= 1}
              className="p-1.5 rounded-lg border border-stone-200 hover:border-stone-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronLeft className="w-4 h-4 text-stone-600" />
            </button>
            {Array.from({ length: Math.min(result.totalPages, 7) }, (_, i) => {
              const p = i + 1;
              return (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  className={cn('w-8 h-8 rounded-lg text-xs font-semibold transition-colors',
                    result.page === p ? 'bg-slate-900 text-white' : 'border border-stone-200 text-stone-600 hover:border-stone-400')}
                >
                  {p}
                </button>
              );
            })}
            <button
              onClick={() => setPage(result.page + 1)}
              disabled={result.page >= result.totalPages}
              className="p-1.5 rounded-lg border border-stone-200 hover:border-stone-400 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            >
              <ChevronRight className="w-4 h-4 text-stone-600" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── MAIN PAGE ─────────────────────────────────────────────────────────────────
interface VendorDetailPageProps { vendorId?: string; }

export default function VendorDetailPage({ vendorId: propId }: VendorDetailPageProps) {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id     = propId ?? params?.id;

  const [vendor,               setVendor]               = useState<Vendor | null>(null);
  const [group,                setGroup]                = useState<PartnerGroupDetail | null>(null);
  const [inventoryRTs,         setInventoryRTs]         = useState<{ name: string; sortOrder: number }[]>([]);
  const [mealPlanCodes,        setMealPlanCodes]        = useState<{ code: string; name: string; items?: string[] }[]>([]);
  const [usdRate,              setUsdRate]              = useState<number | null>(null);
  const [loading,              setLoading]              = useState(true);
  const [error,                setError]                = useState<string | null>(null);
  const [deleteConfirm,        setDeleteConfirm]        = useState(false);
  const [deleting,             setDeleting]             = useState(false);
  const [activeTab,            setActiveTab]            = useState<AnyTabId>('dashboard');
  const [recentLogs,           setRecentLogs]           = useState<VendorChangeLog[]>([]);
  /** The linked service-page vendor whose pricing we display on the pricing tab */
  const [linkedServiceVendor,  setLinkedServiceVendor]  = useState<any | null>(null);
  const [roadCaptainDetail,       setRoadCaptainDetail]       = useState<any | null>(null);
  const [vehicleConsultantDetail, setVehicleConsultantDetail] = useState<any | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true); setError(null);
    try {
      const [{ vendor: v, partnerGroup: g }, rt, usd, mp, logs] = await Promise.all([
        vendorApi.getWithGroup(id as string),
        inventoryApi.listRoomTypes(),
        inventoryApi.getUSDRate(),
        inventoryApi.getMealPlans().catch(() => []),
        vendorApi.getRecentChangeLogs(id as string).catch(() => []),
      ]);
      setVendor(v); setGroup(g); setInventoryRTs(rt); setUsdRate(usd);
      setMealPlanCodes(mp ?? []);
      setRecentLogs(logs);
  
      const rawLinkedId = (v as any).selectedInventoryVendorId;
      if (rawLinkedId) {
        try {
          let ids: string[];
          try {
            const parsed = JSON.parse(rawLinkedId);
            ids = Array.isArray(parsed) ? parsed : [rawLinkedId];
          } catch {
            ids = [rawLinkedId];
          }
  
          // Use allSettled so a 404 on one service never rejects the whole batch
          const results = await Promise.allSettled(
            ids.map((sid: string) => serviceApi.get(sid))
          );
  
          const valid = results
            .filter((r): r is PromiseFulfilledResult<any> => r.status === 'fulfilled')
            .map(r => r.value)
            .filter(Boolean);
  
          if (valid.length === 1) {
            setLinkedServiceVendor(valid[0]);
          } else if (valid.length > 1) {
            setLinkedServiceVendor({
              ...valid[0],
              name: valid.map((s: any) => s.name).join(', '),
              transportVendorRates: valid.flatMap((s: any) => s.transportVendorRates ?? []),
            });
          } else {
            setLinkedServiceVendor(null);
          }
        } catch {
          setLinkedServiceVendor(null);
        }
      } else {
        setLinkedServiceVendor(null);
      }

      const rcId = (v as any).roadCaptainId;
      const vcId = (v as any).vehicleConsultantId;
      if (rcId || vcId) {
        const [rcList, vcList] = await Promise.allSettled([
          rcId ? apiClient.get('/inventory/road-captains').then(r => r.data as any[])       : Promise.resolve([]),
          vcId ? apiClient.get('/inventory/vehicle-consultants').then(r => r.data as any[]) : Promise.resolve([]),
        ]);
        setRoadCaptainDetail(
          rcId && rcList.status === 'fulfilled'
            ? (rcList.value.find((x: any) => x.id === rcId) ?? null)
            : null
        );
        setVehicleConsultantDetail(
          vcId && vcList.status === 'fulfilled'
            ? (vcList.value.find((x: any) => x.id === vcId) ?? null)
            : null
        );
      } else {
        setRoadCaptainDetail(null);
        setVehicleConsultantDetail(null);
      }
  
    } catch (e: any) { setError(e?.message ?? 'Failed to load vendor.'); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (vendor) setActiveTab('dashboard'); }, [vendor?.id]);

  // Called after a successful revert — refreshes vendor data without
  // switching tabs so the user stays in Change Logs.
  const handleRevertSuccess = useCallback(async () => {
    if (!id) return;
    try {
      const [{ vendor: v, partnerGroup: g }, logs] = await Promise.all([
        vendorApi.getWithGroup(id as string),
        vendorApi.getRecentChangeLogs(id as string).catch(() => []),
      ]);
      setVendor(v); setGroup(g); setRecentLogs(logs);
  
      const rawLinkedId = (v as any).selectedInventoryVendorId;
      if (rawLinkedId) {
        try {
          let ids: string[];
          try {
            const parsed = JSON.parse(rawLinkedId);
            ids = Array.isArray(parsed) ? parsed : [rawLinkedId];
          } catch {
            ids = [rawLinkedId];
          }
  
          const results = await Promise.allSettled(
            ids.map((sid: string) => serviceApi.get(sid))
          );
  
          const valid = results
            .filter((r): r is PromiseFulfilledResult<any> => r.status === 'fulfilled')
            .map(r => r.value)
            .filter(Boolean);
  
          if (valid.length === 1) {
            setLinkedServiceVendor(valid[0]);
          } else if (valid.length > 1) {
            setLinkedServiceVendor({
              ...valid[0],
              name: valid.map((s: any) => s.name).join(', '),
              transportVendorRates: valid.flatMap((s: any) => s.transportVendorRates ?? []),
            });
          } else {
            setLinkedServiceVendor(null);
          }
        } catch {
          setLinkedServiceVendor(null);
        }
      } else {
        setLinkedServiceVendor(null);
      }
    } catch {
      // Non-fatal — revert already succeeded, this is just a refresh
    }
  }, [id])

  const handleDelete = async () => {
    if (!deleteConfirm) { setDeleteConfirm(true); return; }
    setDeleting(true);
    try { await vendorApi.remove(id as string); router.push('/vendors/vendor-master'); }
    catch (e: any) { setError(e?.message ?? 'Failed to delete.'); setDeleting(false); setDeleteConfirm(false); }
  };

  const currency  = vendor?.currency ?? 'NPR';
  const fitMargin = Number(group?.fitMargin  ?? 0);
  const gitMargin = Number(group?.gitMargin  ?? 0);
  const { toUsd } = useCurrencyConverter(currency, usdRate);

  if (loading) return <LoadingSkeleton />;
  if (error || !vendor) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="bg-white rounded-2xl border border-red-200 px-8 py-10 text-center max-w-sm shadow-sm">
          <AlertCircle className="w-10 h-10 text-red-400 mx-auto mb-3" />
          <p className="text-sm font-semibold text-stone-800 mb-1">Failed to load vendor</p>
          <p className="text-xs text-stone-500 mb-5">{error ?? 'Vendor not found.'}</p>
          <button onClick={load} className="px-5 py-2 bg-slate-900 text-white text-sm rounded-xl hover:bg-slate-700 transition-colors">Try again</button>
        </div>
      </div>
    );
  }

  const catName    = vendor.category?.name ?? '';
  const catEmoji   = CATEGORY_EMOJI[catName] ?? '🏢';
  const statusCfg  = STATUS_CFG[vendor.status] ?? STATUS_CFG.pending;
  const salesEmail = (vendor as any).salesEmail as string | undefined;
  const tabs       = getTabsForCategory(catName);

  const meals    = (vendor.mealExtraServices ?? []) as any[];
  const mealRows = meals.filter(m => !m.routeType && !m.vehicleType);
  const extra    = ((vendor as any).additionalProducts ?? []) as any[];
  const tabCounts: Record<string, number> = {
    dashboard:       0,
    inventory:       ((vendor as any).hotelRooms ?? []).length,
    rates:           (vendor.roomTypeRates ?? []).length,
    meals:           mealRows.length + extra.filter((p: any) => p.unit !== '__package__').length,
    packages:        extra.filter((p: any) => p.unit === '__package__').length,
    financial:       0,
    policies:        ((vendor.childPricing ?? []) as any[]).length + ((vendor as any).paymentConditions?.length ?? 0) + ((vendor.cancellationPolicy ?? []) as any[]).length + ((vendor.agentPricing ?? []) as any[]).length,
    docs:            [vendor.docPanVat, vendor.docCompanyReg, vendor.docTaxClearance, vendor.docMasterAgreement, vendor.docBusinessLicense].filter(Boolean).length,
    transport_pricing: (linkedServiceVendor?.transportVendorRates?.length ?? (vendor as any).transportVendorRates?.length ?? 0),
    'vehicle-details': ((vendor as any).vehicleNumber || (vendor as any).vehicleTypeName || (vendor as any).roadCaptainName || (vendor as any).vehicleConsultantName) ? 1 : 0,
    transport_rates: 0,
    airline_rates:   linkedServiceVendor
      ? (linkedServiceVendor.mealExtraServices ?? []).filter((m: any) => /[A-Z]{3}-[A-Z]{3}/.test(m.name ?? '')).length
      : 0,
    extras:          extra.length,
    'agent': ((vendor.agentPricing ?? []) as any[]).length,
    'change-logs':   0,
  };

  return (
    <div className="flex flex-col h-full w-full overflow-hidden bg-stone-50">
      {/* ══ HEADER ══════════════════════════════════════════════════════════════ */}
      <div className="shrink-0 bg-white border-b border-stone-200 shadow-sm">
        <div className={cn('h-0.5 w-full', statusCfg.bar)} />

        <div className="flex items-start gap-3 px-4 sm:px-5 py-3.5">
          <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-gradient-to-br from-stone-100 to-stone-200 border border-stone-200 flex items-center justify-center text-xl shrink-0 shadow-sm">
            {catEmoji}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-baseline gap-1.5">
              <h1 className="text-sm sm:text-base font-bold text-stone-900 leading-tight">{vendor.name}</h1>
              {vendor.businessName && <span className="text-xs text-stone-400 hidden sm:inline truncate">· {vendor.businessName}</span>}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 mt-1">
              <span className="text-[10px] font-mono text-stone-400 bg-stone-50 px-1.5 py-0.5 rounded border border-stone-200">{vendor.code}</span>
              <Chip className="bg-slate-50 text-slate-600 border-slate-200">{vendor.category?.name ?? 'Uncategorised'}</Chip>
              {vendor.starRating ? <Chip className="bg-amber-50 text-amber-600 border-amber-200">{'★'.repeat(vendor.starRating)}</Chip> : null}
              {vendor.tier && <Chip className="bg-violet-50 text-violet-700 border-violet-200">{vendor.tier}</Chip>}
              <span className={cn('inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border capitalize', statusCfg.badge)}>
                <span className={cn('w-1.5 h-1.5 rounded-full', statusCfg.dot)} />
                {vendor.status}
              </span>
            </div>
            <div className="hidden md:flex flex-wrap items-center gap-3 mt-1.5">
              {vendor.contactPerson && <span className="flex items-center gap-1 text-[11px] text-stone-500"><Users className="w-3 h-3 text-stone-400" />{vendor.contactPerson}</span>}
              {vendor.phone && <a href={`tel:${vendor.phone}`} className="flex items-center gap-1 text-[11px] text-stone-500 hover:text-stone-800 transition-colors"><Phone className="w-3 h-3 text-stone-400" />{vendor.phone}</a>}
              {vendor.email && <a href={`mailto:${vendor.email}`} className="flex items-center gap-1 text-[11px] text-stone-500 hover:text-stone-800 transition-colors"><Mail className="w-3 h-3 text-stone-400" />{vendor.email}</a>}
              {salesEmail && <a href={`mailto:${salesEmail}`} className="flex items-center gap-1 text-[11px] text-emerald-600 hover:text-emerald-800 transition-colors"><Mail className="w-3 h-3 text-emerald-400" />Sales</a>}
              {vendor.city && <span className="flex items-center gap-1 text-[11px] text-stone-500"><MapPin className="w-3 h-3 text-stone-400" />{vendor.city}</span>}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => router.push(`/vendors/edit/${id}`)}
              className="flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-700 transition-all shadow-sm hover:shadow-md"
            >
              <Edit3 className="w-3 h-3" /> <span className="hidden sm:inline">Edit</span>
            </button>
            <button
              onClick={handleDelete}
              disabled={deleting}
              className={cn('flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl text-xs font-semibold transition-all shadow-sm',
                deleteConfirm ? 'bg-red-600 text-white hover:bg-red-700 shadow-red-200' : 'border border-stone-200 text-stone-500 hover:border-red-300 hover:text-red-600 hover:bg-red-50')}
            >
              {deleting
                ? <span className="w-3 h-3 border-2 border-current/30 border-t-current rounded-full animate-spin" />
                : <Trash2 className="w-3 h-3" />}
              <span className="hidden sm:inline">{deleteConfirm ? 'Confirm' : 'Delete'}</span>
            </button>
          </div>
        </div>

        {vendor.description && (
          <div className="px-4 sm:px-5 pb-2.5">
            <p className="text-xs text-stone-500 leading-relaxed border-l-2 border-stone-200 pl-3 italic">{vendor.description}</p>
          </div>
        )}

        {/* Tab bar */}
        <div className="flex overflow-x-auto border-t border-stone-100" style={{ scrollbarWidth: 'none' }}>
          {tabs.map(tab => {
            const count  = tabCounts[tab.id] ?? 0;
            const Icon   = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as AnyTabId)}
                className={cn(
                  'flex items-center gap-1.5 px-3 sm:px-4 py-3 text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-all border-b-2 -mb-px shrink-0',
                  active ? 'text-slate-900 border-slate-900' : 'text-stone-500 border-transparent hover:text-stone-700 hover:bg-stone-50/80',
                )}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden xs:inline sm:inline">{tab.label}</span>
                {count > 0 && (
                  <span className={cn('text-[9px] font-bold min-w-[16px] h-4 px-1 rounded-full inline-flex items-center justify-center tabular-nums',
                    active ? 'bg-slate-900 text-white' : 'bg-stone-100 text-stone-500')}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ══ TAB CONTENT ═══════════════════════════════════════════════════════ */}
      <div className="flex-1 overflow-y-auto">
        <div className="p-4 sm:p-5 w-full max-w-5xl mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardTab
              vendor={vendor} fitMargin={fitMargin} gitMargin={gitMargin}
              toUsd={toUsd} currency={currency} recentLogs={recentLogs}
              onViewAllLogs={() => setActiveTab('change-logs')}
              linkedServiceVendor={linkedServiceVendor}
            />
          )}
          {activeTab === 'inventory'       && <HotelInventoryTab vendor={vendor} />}
          {activeTab === 'rates'           && <RoomRatesTab vendor={vendor} fitMargin={fitMargin} gitMargin={gitMargin} inventoryRoomTypes={inventoryRTs} toUsd={toUsd} currency={currency} mealPlanCodes={mealPlanCodes} />}
          {activeTab === 'meals'           && <MealsTab vendor={vendor} fitMargin={fitMargin} gitMargin={gitMargin} toUsd={toUsd} currency={currency} />}
          {activeTab === 'packages'        && <PackagesTab vendor={vendor} fitMargin={fitMargin} gitMargin={gitMargin} toUsd={toUsd} currency={currency} />}
          {activeTab === 'transport_pricing' && (
            <TransportPricingTab
              rates={
                // Vendor's own rates take priority; linked service only used as fallback
                ((vendor as any).transportVendorRates ?? []).length > 0
                  ? (vendor as any).transportVendorRates
                  : (linkedServiceVendor?.transportVendorRates ?? [])
              }
              linkedServiceVendor={linkedServiceVendor}
            />
          )}
          {activeTab === 'vehicle-details' && (
            <VehicleDetailsTab
              vendor={vendor}
              roadCaptainDetail={roadCaptainDetail}
              vehicleConsultantDetail={vehicleConsultantDetail}
            />
          )}
          {activeTab === 'airline_rates'   && <AirlinePricingTab vendor={vendor} fitMargin={fitMargin} gitMargin={gitMargin} toUsd={toUsd} currency={currency} linkedServiceVendor={linkedServiceVendor} />}
          {activeTab === 'extras'          && <TransportExtrasTab vendor={vendor} toUsd={toUsd} currency={currency} />}
          {activeTab === 'financial'       && <FinancialTab vendor={vendor} group={group} />}
          {activeTab === 'policies'        && <PoliciesTab vendor={vendor} fitMargin={fitMargin} gitMargin={gitMargin} toUsd={toUsd} currency={currency} />}
          {activeTab === 'docs'            && <DocsTab vendor={vendor} />}
          {activeTab === 'agent'           && (<AgentTab vendor={vendor} toUsd={toUsd} currency={currency} linkedServiceVendor={linkedServiceVendor} />)}
          {activeTab === 'change-logs'     && (
            <ChangeLogsTab
              vendorId={id as string}
              onRevertSuccess={handleRevertSuccess}
            />
          )}

          <div className="flex items-center justify-between text-[10px] text-stone-400 mt-6 pt-4 border-t border-stone-200">
            <span>Created {fmtDate(vendor.createdAt?.toString())}</span>
            <span>Updated {fmtDate(vendor.updatedAt?.toString())}</span>
          </div>
        </div>
      </div>
    </div>
  );
}