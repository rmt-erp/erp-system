'use client';

import { Check, Globe, MapPin, Building2, Truck, Plane, Users, FileText, X, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

// ── Types ──────────────────────────────────────────────────────────────────────

export type AirlineType = 'local' | 'foreigner';

export interface PartnerGroup {
  id:               string;
  categoryId:       string;
  name:             string;
  color:            string;
  description:      string;
  baseCommPct:      number;
  fitMargin:        number;
  gitMargin:        number;
  commissionMargin: number;
  code:             string;
  partnerType?:     string | null;
  markupPercentage?: number | null;
  serviceType?: 'commission' | 'non-commission' | null;
  airlineType?: AirlineType | null;
  /** Permit-specific: when true the base price is already in USD — no NPR→USD conversion applied */
  isUsd?: boolean | null;
}

// ── Category sets ──────────────────────────────────────────────────────────────

export const VENDOR_CATEGORIES  = ['Hotel / Lodge', 'DMC / Receptive', 'Miscellaneous'];
export const SERVICE_CATEGORIES = ['Transport', 'Airline', 'Guide / Staff', 'Permit'];

// ── Category metadata ──────────────────────────────────────────────────────────

export const CAT_ICON: Record<string, React.ElementType> = {
  'Hotel / Lodge':   Building2,
  'Transport':       Truck,
  'Airline':         Plane,
  'Guide / Staff':   Users,
  'DMC / Receptive': Globe,
  'Permit':          FileText,
  'Miscellaneous':   Building2,
};

export const CAT_BADGE: Record<string, string> = {
  'Hotel / Lodge':   'bg-blue-50 text-blue-700 border-blue-100',
  'Transport':       'bg-teal-50 text-teal-700 border-teal-100',
  'Airline':         'bg-indigo-50 text-indigo-700 border-indigo-100',
  'Guide / Staff':   'bg-amber-50 text-amber-700 border-amber-100',
  'DMC / Receptive': 'bg-teal-50 text-teal-700 border-teal-100',
  'Permit':          'bg-rose-50 text-rose-700 border-rose-100',
  'Miscellaneous':   'bg-stone-100 text-stone-600 border-stone-200',
};

export const CAT_ACTIVE: Record<string, string> = {
  'Hotel / Lodge':   'border-stone-900 text-stone-900',
  'Transport':       'border-stone-900 text-stone-900',
  'Airline':         'border-stone-900 text-stone-900',
  'Guide / Staff':   'border-stone-900 text-stone-900',
  'DMC / Receptive': 'border-stone-900 text-stone-900',
  'Permit':          'border-stone-900 text-stone-900',
  'Miscellaneous':   'border-stone-900 text-stone-900',
};

export const PREFIXES: Record<string, string> = {
  'Hotel / Lodge':   'HTL',
  'Transport':       'TRN',
  'Airline':         'AIR',
  'Guide / Staff':   'GDE',
  'DMC / Receptive': 'DMC',
  'Activity':        'ACT',
  'Permit':          'PMT',
  'Miscellaneous':   'MSC',
};

// Airline-type-specific prefixes
export const AIRLINE_PREFIXES: Record<AirlineType, string> = {
  local:     'AIR-L',
  foreigner: 'AIR-F',
};

export const GROUP_COLORS = [
  '#6366f1', '#10b981', '#f59e0b', '#ef4444',
  '#8b5cf6', '#06b6d4', '#f97316', '#84cc16',
  '#ec4899', '#14b8a6',
];

// ── Shared input styles ────────────────────────────────────────────────────────

export const inlineCellCls = cn(
  'w-full bg-transparent border-none outline-none text-stone-800 placeholder:text-stone-300',
  'focus:bg-stone-50 focus:rounded px-1 -mx-1 transition-colors',
);

// ── Percent field (inline, no border box) ──────────────────────────────────────

export function PercentInput({
  value, onChange, placeholder = '0',
}: {
  value: number; onChange: (v: number) => void; placeholder?: string;
}) {
  return (
    <div className="flex items-center gap-1 justify-end">
      <input
        type="text"
        inputMode="decimal"
        value={value === 0 ? '' : value}
        placeholder={placeholder}
        onChange={e => {
          const raw = e.target.value.replace(/[^0-9.]/g, '');
          onChange(raw === '' ? 0 : parseFloat(raw) || 0);
        }}
        className="w-12 text-right text-sm text-stone-800 bg-transparent border-none outline-none tabular-nums placeholder:text-stone-300 focus:bg-stone-50 rounded px-1"
      />
      <span className="text-xs text-stone-400 select-none">%</span>
    </div>
  );
}

// ── Airline sub-tabs ───────────────────────────────────────────────────────────

export function AirlineSubTabs({
  active,
  onChange,
  localCount,
  foreignerCount,
}: {
  active:         AirlineType;
  onChange:       (t: AirlineType) => void;
  localCount:     number;
  foreignerCount: number;
}) {
  const tabs: { key: AirlineType; label: string; count: number }[] = [
    { key: 'local',     label: 'Domestic Fare Base',   count: localCount },
    { key: 'foreigner', label: 'Foreigner Fare Base',  count: foreignerCount },
  ];

  return (
    <div className="flex items-center gap-1 mb-4">
      {tabs.map(tab => (
        <button
          key={tab.key}
          type="button"
          onClick={() => onChange(tab.key)}
          className={cn(
            'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all',
            active === tab.key
              ? 'bg-stone-900 text-white border-stone-900'
              : 'bg-white text-stone-500 border-stone-200 hover:border-stone-300 hover:text-stone-700',
          )}
        >
          <Plane className="w-3 h-3" />
          {tab.label}
          {tab.count > 0 && (
            <span className={cn(
              'text-[10px] font-semibold px-1.5 py-px rounded tabular-nums',
              active === tab.key
                ? 'bg-white/20 text-white'
                : 'bg-stone-100 text-stone-500',
            )}>
              {tab.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

// ── Column header row ──────────────────────────────────────────────────────────

export function GroupTableHeader({ catName }: { catName: string }) {
  const isAirline   = catName === 'Airline';
  const isTransport = catName === 'Transport';
  const isGuide     = catName === 'Guide / Staff';
  const isPermit    = catName === 'Permit';
  const isDefault   = !isAirline && !isTransport && !isGuide && !isPermit;

  return (
    <div className="grid gap-0 px-4 py-2 bg-stone-50 border-b border-stone-100" style={{ gridTemplateColumns: getGridTemplate(catName) }}>
      <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">Group</span>
      <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">Description</span>
      {isDefault && (
        <>
          <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-right">FIT</span>
          <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-right">GIT</span>
        </>
      )}
      {(isGuide || isPermit) && (
        <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-right">Markup</span>
      )}
      {isTransport && (
        <>
          <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">Type</span>
          <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-right">Markup</span>
        </>
      )}
      {isAirline && (
        <>
          <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400">Type</span>
          <span className="text-[10px] font-semibold uppercase tracking-widest text-stone-400 text-right">Commission</span>
        </>
      )}
      <span /> {/* delete col */}
    </div>
  );
}

function getGridTemplate(catName: string): string {
  if (catName === 'Airline')        return '180px 1fr 220px 80px 28px';
  if (catName === 'Transport')      return '180px 1fr 150px 80px 28px';
  if (catName === 'Guide / Staff')  return '180px 1fr 80px 28px';
  if (catName === 'Permit')         return '180px 1fr 80px 28px';
  // Default: Hotel, DMC, Misc
  return '180px 1fr 72px 72px 28px';
}

// ── Per-category margin cells ──────────────────────────────────────────────────

function CategoryCells({
  catName, group, onUpdate,
}: {
  catName: string;
  group: PartnerGroup;
  onUpdate: (key: keyof PartnerGroup, value: any) => void;
}) {
  if (catName === 'Airline') {
    return (
      <>
        <div className="flex items-center gap-1.5">
          {(['commission', 'non-commission'] as const).map(t => {
            const selected = group.serviceType === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => onUpdate('serviceType', t)}
                className={cn(
                  'flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border transition-all whitespace-nowrap',
                  selected
                    ? 'bg-stone-900 text-white border-stone-900'
                    : 'bg-white text-stone-500 border-stone-200 hover:border-stone-300 hover:text-stone-700',
                )}
              >
                {t === 'commission' ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />}
                {t === 'commission' ? 'Commission' : 'Non-Commission'}
              </button>
            );
          })}
        </div>
        {group.serviceType === 'commission' && (
          <PercentInput
            value={group.markupPercentage ?? 0}
            onChange={v => onUpdate('markupPercentage', v)}
          />
        )}
      </>
    );
  }

  if (catName === 'Transport') {
    return (
      <>
        <div className="pr-2">
          <select
            value={group.partnerType ?? ''}
            onChange={e => onUpdate('partnerType', e.target.value || null)}
            className="w-full text-xs text-stone-700 bg-transparent border-none outline-none cursor-pointer focus:bg-stone-50 rounded px-1 -mx-1"
          >
            <option value="">Select…</option>
            <option value="FLAT_RATE">Flat rate</option>
            <option value="RATE_WITH_KM">Rate with km</option>
            <option value="LOCAL_VEHICLE">Local vehicle</option>
            <option value="4WD_VEHICLE">4WD vehicle</option>
          </select>
        </div>
        <PercentInput value={group.markupPercentage ?? 0} onChange={v => onUpdate('markupPercentage', v)} />
      </>
    );
  }

  if (catName === 'Guide / Staff' || catName === 'Permit') {
    return (
      <PercentInput value={group.markupPercentage ?? 0} onChange={v => onUpdate('markupPercentage', v)} />
    );
  }

  // Default: FIT + GIT
  return (
    <>
      <PercentInput value={group.fitMargin} onChange={v => onUpdate('fitMargin', v)} />
      <PercentInput value={group.gitMargin} onChange={v => onUpdate('gitMargin', v)} />
    </>
  );
}

// ── Group row ──────────────────────────────────────────────────────────────────

export function GroupRow({
  group, catName, onUpdate, onRemove, isDeleting, isLast,
}: {
  group:      PartnerGroup;
  catName:    string;
  onUpdate:   (key: keyof PartnerGroup, value: any) => void;
  onRemove:   () => void;
  isDeleting: boolean;
  isLast:     boolean;
}) {
  return (
    <div
      className={cn(
        'group/row grid gap-0 px-4 py-2.5 items-center transition-colors hover:bg-stone-50/70',
        !isLast && 'border-b border-stone-100',
        isDeleting && 'opacity-40 pointer-events-none',
      )}
      style={{ gridTemplateColumns: getGridTemplate(catName) }}
    >
      {/* Name + code */}
      <div className="flex items-center gap-2 pr-3 min-w-0">
        <span className="shrink-0 font-mono text-[10px] text-stone-400 bg-stone-100 border border-stone-200 rounded px-1.5 py-0.5 leading-none">
          {group.code}
        </span>
        <input
          value={group.name}
          onChange={e => onUpdate('name', e.target.value)}
          placeholder="Group name"
          className={cn(inlineCellCls, 'text-sm font-medium min-w-0')}
        />
      </div>

      {/* Description */}
      <div className="pr-3 min-w-0">
        <input
          value={group.description}
          onChange={e => onUpdate('description', e.target.value)}
          placeholder="Short description"
          className={cn(inlineCellCls, 'text-xs min-w-0')}
        />
      </div>

      {/* Category-specific cells */}
      <CategoryCells catName={catName} group={group} onUpdate={onUpdate} />

      {/* Delete */}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={onRemove}
          disabled={isDeleting}
          className="opacity-0 group-hover/row:opacity-100 w-6 h-6 rounded flex items-center justify-center text-stone-300 hover:text-red-500 hover:bg-red-50 transition-all"
        >
          {isDeleting
            ? <Loader2 className="w-3 h-3 animate-spin text-stone-400" />
            : <X className="w-3.5 h-3.5" />
          }
        </button>
      </div>
    </div>
  );
}

// ── Group table (header + rows) ────────────────────────────────────────────────

export function GroupTable({
  catName,
  groups,
  onUpdate,
  onRemove,
  deletingIds,
}: {
  catName:    string;
  groups:     PartnerGroup[];
  onUpdate:   (id: string, key: keyof PartnerGroup, value: any) => void;
  onRemove:   (id: string) => void;
  deletingIds: Set<string>;
}) {
  return (
    <div className="border border-stone-200 rounded-xl overflow-hidden">
      <GroupTableHeader catName={catName} />
      {groups.map((g, i) => (
        <GroupRow
          key={g.id}
          group={g}
          catName={catName}
          onUpdate={(key, val) => onUpdate(g.id, key, val)}
          onRemove={() => onRemove(g.id)}
          isDeleting={deletingIds.has(g.id)}
          isLast={i === groups.length - 1}
        />
      ))}
    </div>
  );
}