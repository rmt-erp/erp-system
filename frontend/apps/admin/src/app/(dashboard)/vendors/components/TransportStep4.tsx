'use client';

import { useState, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Plus, Trash2, Truck, Info, X, EyeOff, Eye, Users, Calendar, AlertCircle, Clock, CopyPlus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Sec, Field, inputCls } from './vendorShared';

// ── Types ─────────────────────────────────────────────────────────────────────
export type TransportPartnerType = 'FLAT_RATE' | 'RATE_WITH_KM' | 'LOCAL_VEHICLE' | '4WD_VEHICLE';

export interface VehicleTypeOption {
  id: string;
  name: string;
  markupPercentage: number;
}

export interface TransportServiceOption {
  id: string;
  serviceName: string;
  rate: number;
}

export interface ServiceEntry {
  id: string;
  serviceName: string;
  description: string;
  baseRate: string;
  km: string;
  validFrom: string;
  validUntil: string;
}

// ── LOCAL_VEHICLE specific entry ───────────────────────────────────────────────
export interface LocalVehicleServiceEntry {
  id: string;
  serviceName: string;
  description: string;
  validFrom: string;
  validUntil: string;
  // Per-person
  perPersonBaseRate: string;
  perPersonVehicleDetail: string;
  // Reservation
  reservationBaseRate: string;
  reservationVehicleDetail: string;
}

export interface TransportRateRow {
  id: string;
  vehicleTypeId: string;
  vehicleTypeName: string;
  vehicleMarkup: number;
  serviceId: string;
  serviceName: string;
  description?: string | null;
  partnerType: TransportPartnerType;
  baseRate: number;
  partnerMargin: number;
  km: number | null;
  totalUsd: number;
  validFrom?: string | null;
  validUntil?: string | null;
  // LOCAL_VEHICLE extras
  perPersonBaseRate?: number;
  perPersonVehicleDetail?: string;
  perPersonTotalUsd?: number;
  reservationBaseRate?: number;
  reservationVehicleDetail?: string;
  reservationTotalUsd?: number;
}

export interface TransportStep4Data {
  rates: TransportRateRow[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────
let _uid = 0;
const uid  = () => `trow_${++_uid}_${Date.now()}`;
const suid = () => `svc_${++_uid}_${Date.now()}`;

export type ValidityStatus = 'expired' | 'expiring-soon' | 'valid' | 'no-date';

export function getValidityStatus(validUntil: string | null | undefined): ValidityStatus {
  if (!validUntil) return 'no-date';
  const end = new Date(validUntil);
  const now = new Date();
  if (isNaN(end.getTime())) return 'no-date';
  if (end < now) return 'expired';
  if (end.getTime() - now.getTime() <= 14 * 24 * 60 * 60 * 1000) return 'expiring-soon';
  return 'valid';
}

// ── Validity periods ──────────────────────────────────────────────────────────
// A service can carry several validity periods. Rows that share a service name AND the same
// valid-from / valid-until belong to one "period" (= one row of the matrix).
type PeriodRow = { serviceName: string; validFrom?: string | null; validUntil?: string | null };

const periodKeyOf = (r: PeriodRow) =>
  `${r.serviceName}\u0001${r.validFrom ?? ''}\u0001${r.validUntil ?? ''}`;

interface RatePeriod {
  key:         string;
  serviceName: string;
  validFrom:   string | null;
  validUntil:  string | null;
}

/**
 * Periods for either the Local-Vehicle rows or the standard rows. Services keep the order in
 * which they first appear; inside a service the newest validity (latest valid-from) is first.
 */
function buildPeriods(rates: TransportRateRow[], local: boolean): RatePeriod[] {
  const byName = new Map<string, RatePeriod[]>();
  const seen = new Set<string>();
  for (const r of rates) {
    if ((r.partnerType === 'LOCAL_VEHICLE') !== local) continue;
    const key = periodKeyOf(r);
    if (seen.has(key)) continue;
    seen.add(key);
    const p: RatePeriod = {
      key, serviceName: r.serviceName,
      validFrom: r.validFrom ?? null, validUntil: r.validUntil ?? null,
    };
    const list = byName.get(r.serviceName);
    if (list) list.push(p); else byName.set(r.serviceName, [p]);
  }
  const out: RatePeriod[] = [];
  byName.forEach(list => {
    list.sort((a, b) =>
      (b.validFrom ?? '').localeCompare(a.validFrom ?? '')
      || (b.validUntil ?? '').localeCompare(a.validUntil ?? ''));
    out.push(...list);
  });
  return out;
}

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Tag for a period when its service has more than one validity period. */
function periodTag(p: RatePeriod, all: RatePeriod[]): 'current' | 'upcoming' | 'previous' | null {
  if (all.filter(o => o.serviceName === p.serviceName).length < 2) return null;
  const t = todayISO();
  if (p.validFrom && p.validFrom > t) return 'upcoming';
  if (p.validUntil && p.validUntil < t) return 'previous';
  return 'current';
}

function PeriodTag({ tag }: { tag: 'current' | 'upcoming' | 'previous' }) {
  const cls = tag === 'current'
    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
    : tag === 'upcoming'
      ? 'bg-sky-50 text-sky-700 border-sky-200'
      : 'bg-stone-100 text-stone-500 border-stone-200';
  return (
    <span className={cn('inline-block text-[9px] font-semibold px-1.5 py-0.5 rounded border uppercase tracking-wide', cls)}>
      {tag}
    </span>
  );
}

function calcTotal(
  baseRate: number,
  partnerMargin: number,
  vehicleMarkup: number,
  km: number | null,
  partnerType: TransportPartnerType,
  usdRate: number | null,
): number {
  if (!baseRate || baseRate <= 0) return 0;
  const marginFactor = 1 + partnerMargin / 100;
  let totalNpr: number;
  if (partnerType === 'RATE_WITH_KM') {
    const effectiveKm = km && km > 0 ? km : 1;
    totalNpr = baseRate * vehicleMarkup * effectiveKm * marginFactor;
  } else {
    totalNpr = baseRate * vehicleMarkup * marginFactor;
  }
  if (!usdRate || usdRate <= 0) return Math.ceil(totalNpr);
  return Math.ceil(totalNpr / usdRate);
}

function calcLocalTotal(
  baseRate: number,
  partnerMargin: number,
  usdRate: number | null,
): number {
  if (!baseRate || baseRate <= 0) return 0;
  const marginFactor = 1 + partnerMargin / 100;
  const totalNpr = baseRate * marginFactor;
  if (!usdRate || usdRate <= 0) return Math.ceil(totalNpr);
  return Math.ceil(totalNpr / usdRate);
}

const PT_LABELS: Record<TransportPartnerType, string> = {
  FLAT_RATE:     'Flat Rate',
  RATE_WITH_KM:  'Rate with KM',
  LOCAL_VEHICLE: 'Local Vehicle (Per Person)',
  '4WD_VEHICLE': '4WD Vehicle',
};

const PT_COLORS: Record<TransportPartnerType, string> = {
  FLAT_RATE:     'bg-violet-50 text-violet-700 border-violet-200',
  RATE_WITH_KM:  'bg-amber-50  text-amber-700  border-amber-200',
  LOCAL_VEHICLE: 'bg-sky-50    text-sky-700    border-sky-200',
  '4WD_VEHICLE': 'bg-orange-50 text-orange-700 border-orange-200',
};

// ── Date range picker ─────────────────────────────────────────────────────────
function DateRangePicker({
  validFrom,
  validUntil,
  onFromChange,
  onUntilChange,
}: {
  validFrom: string;
  validUntil: string;
  onFromChange: (v: string) => void;
  onUntilChange: (v: string) => void;
}) {
  return (
    <div className="col-span-full">
      <div className="flex items-center gap-1.5 mb-1.5">
        <Calendar className="w-3 h-3 text-stone-400" />
        <span className="text-[10px] font-semibold text-stone-500 uppercase tracking-wider">
          Validity period <span className="font-normal text-stone-400 normal-case">(optional)</span>
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-[10px] text-stone-400 mb-1 block">Valid from</label>
          <input
            type="date"
            value={validFrom}
            onChange={e => onFromChange(e.target.value)}
            className={cn(inputCls, 'text-xs')}
          />
        </div>
        <div>
          <label className="text-[10px] text-stone-400 mb-1 block">Valid until</label>
          <input
            type="date"
            value={validUntil}
            onChange={e => onUntilChange(e.target.value)}
            className={cn(inputCls, 'text-xs')}
          />
        </div>
      </div>
    </div>
  );
}

// ── Validity badge ────────────────────────────────────────────────────────────
function ValidityBadge({ validFrom, validUntil }: { validFrom?: string | null; validUntil?: string | null }) {
  const status = getValidityStatus(validUntil);
  if (status === 'no-date' && !validFrom) return null;

  const fmtDate = (d: string) => {
    try {
      return new Date(d).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch { return d; }
  };

  return (
    <div className={cn(
      'flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded border',
      status === 'expired'       ? 'bg-red-50 text-red-600 border-red-200' :
      status === 'expiring-soon' ? 'bg-amber-50 text-amber-700 border-amber-200' :
                                   'bg-emerald-50 text-emerald-700 border-emerald-200',
    )}>
      {status === 'expired'       && <AlertCircle className="w-2.5 h-2.5" />}
      {status === 'expiring-soon' && <Clock className="w-2.5 h-2.5" />}
      {status === 'no-date' && validFrom && <Calendar className="w-2.5 h-2.5" />}
      {status === 'valid'         && <Calendar className="w-2.5 h-2.5" />}
      {validFrom && !validUntil
        ? `From ${fmtDate(validFrom)}`
        : validFrom && validUntil
        ? `${fmtDate(validFrom)} → ${fmtDate(validUntil)}`
        : validUntil
        ? (status === 'expired' ? `Expired ${fmtDate(validUntil)}` : `Until ${fmtDate(validUntil)}`)
        : '—'
      }
    </div>
  );
}

// ── Shared Description Input ──────────────────────────────────────────────────
function DescriptionInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="col-span-full">
      <textarea
        rows={2}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder="Description (optional) — e.g. Airport transfer in AC sedan, includes meet-and-greet and 1 luggage piece"
        className={cn(
          inputCls,
          'resize-none w-full text-[11px] leading-relaxed placeholder:text-stone-300',
        )}
      />
    </div>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────────
export function Step4Transport({
  data,
  onChange,
  partnerType,
  vehicleTypes,
  transportServices,
  defaultPartnerMargin,
  usdRate,
  editable = false,
}: {
  /** Service edit mode: title, margin, KM and multiplier can also be changed in the matrix. */
  editable?: boolean;
  data: TransportStep4Data;
  onChange: (next: TransportStep4Data) => void;
  partnerType: TransportPartnerType;
  vehicleTypes: VehicleTypeOption[];
  transportServices: TransportServiceOption[];
  defaultPartnerMargin?: number;
  usdRate: number | null;
}) {
  const [services, setServices] = useState<ServiceEntry[]>([
    { id: suid(), serviceName: '', description: '', baseRate: '', km: '', validFrom: '', validUntil: '' },
  ]);
  const [localServices, setLocalServices] = useState<LocalVehicleServiceEntry[]>([
    {
      id: suid(),
      serviceName: '',
      description: '',
      validFrom: '',
      validUntil: '',
      perPersonBaseRate: '',
      perPersonVehicleDetail: '',
      reservationBaseRate: '',
      reservationVehicleDetail: '',
    },
  ]);
  const [margin, setMargin] = useState(String(defaultPartnerMargin ?? 0));
  const [disabledVehicleIds, setDisabledVehicleIds] = useState<Set<string>>(new Set());

  const isFirstMount    = useRef(true);
  const lastGroupMargin = useRef<number>(defaultPartnerMargin ?? 0);

  const is4WD          = partnerType === '4WD_VEHICLE';
  const isLocalVehicle = partnerType === 'LOCAL_VEHICLE';

  useEffect(() => { setMargin(String(defaultPartnerMargin ?? 0)); }, []);
  useEffect(() => {
    if (defaultPartnerMargin === lastGroupMargin.current) return;
    lastGroupMargin.current = defaultPartnerMargin ?? 0;
    setMargin(String(defaultPartnerMargin ?? 0));
  }, [defaultPartnerMargin]);

  useEffect(() => {
    if (isFirstMount.current) { isFirstMount.current = false; return; }
    setServices([{ id: suid(), serviceName: '', description: '', baseRate: '', km: '', validFrom: '', validUntil: '' }]);
    setLocalServices([{
      id: suid(),
      serviceName: '',
      description: '',
      validFrom: '',
      validUntil: '',
      perPersonBaseRate: '',
      perPersonVehicleDetail: '',
      reservationBaseRate: '',
      reservationVehicleDetail: '',
    }]);
    setDisabledVehicleIds(new Set());
  }, [partnerType]);

  const toggleVehicleColumn = (vehicleTypeId: string) => {
    const isCurrentlyDisabled = disabledVehicleIds.has(vehicleTypeId);
    if (isCurrentlyDisabled) {
      setDisabledVehicleIds(prev => {
        const next = new Set(prev);
        next.delete(vehicleTypeId);
        return next;
      });
    } else {
      onChange({
        rates: data.rates.filter(r => r.vehicleTypeId !== vehicleTypeId),
      });
      setDisabledVehicleIds(prev => {
        const next = new Set(prev);
        next.add(vehicleTypeId);
        return next;
      });
    }
  };

  // ── Standard form helpers ──────────────────────────────────────────────────
  const addServiceEntry = () =>
    setServices(s => [...s, { id: suid(), serviceName: '', description: '', baseRate: '', km: '', validFrom: '', validUntil: '' }]);

  const removeServiceEntry = (id: string) =>
    setServices(s => s.length > 1 ? s.filter(e => e.id !== id) : s);

  const updateService = (id: string, field: keyof ServiceEntry, value: string) =>
    setServices(s => s.map(e => e.id === id ? { ...e, [field]: value } : e));

  // ── Local Vehicle form helpers ─────────────────────────────────────────────
  const addLocalServiceEntry = () =>
    setLocalServices(s => [...s, {
      id: suid(),
      serviceName: '',
      description: '',
      validFrom: '',
      validUntil: '',
      perPersonBaseRate: '',
      perPersonVehicleDetail: '',
      reservationBaseRate: '',
      reservationVehicleDetail: '',
    }]);

  const removeLocalServiceEntry = (id: string) =>
    setLocalServices(s => s.length > 1 ? s.filter(e => e.id !== id) : s);

  const updateLocalService = (id: string, field: keyof LocalVehicleServiceEntry, value: string) =>
    setLocalServices(s => s.map(e => e.id === id ? { ...e, [field]: value } : e));

  const marginNum = parseFloat(margin) || 0;

  const validLocalServices = localServices.filter(s => {
    // Only service name is required; rates are optional
    return !!s.serviceName.trim();
  });

  const activeVehicleTypes = !isLocalVehicle
    ? vehicleTypes.filter(vt => !disabledVehicleIds.has(vt.id))
    : vehicleTypes;

  const validServices = services.filter(s => {
    if (!s.serviceName.trim() || !(parseFloat(s.baseRate) > 0)) return false;
    if (partnerType === 'RATE_WITH_KM' && !(parseFloat(s.km) > 0)) return false;
    return true;
  });

  const canAdd = isLocalVehicle
    ? validLocalServices.length > 0
    : validServices.length > 0 && activeVehicleTypes.length > 0;

  // ── Add rows ────────────────────────────────────────────────────────────────
  const handleAdd = () => {
    if (!canAdd) return;

    if (isLocalVehicle) {
      const newRows: TransportRateRow[] = validLocalServices.map(svc => {
        const ppRate  = parseFloat(svc.perPersonBaseRate)  || 0;
        const resRate = parseFloat(svc.reservationBaseRate) || 0;
        const ppTotal  = calcLocalTotal(ppRate,  marginNum, usdRate);
        const resTotal = calcLocalTotal(resRate, marginNum, usdRate);
        return {
          id: uid(),
          vehicleTypeId:   'LOCAL',
          vehicleTypeName: 'Local Vehicle',
          vehicleMarkup:   1,
          serviceId:       `custom_${suid()}`,
          serviceName:     svc.serviceName.trim(),
          description:     svc.description.trim() || null,
          partnerType:     'LOCAL_VEHICLE',
          baseRate:        ppRate,
          partnerMargin:   marginNum,
          km:              null,
          totalUsd:        ppTotal,
          validFrom:       svc.validFrom || null,
          validUntil:      svc.validUntil || null,
          perPersonBaseRate:        ppRate,
          perPersonVehicleDetail:   svc.perPersonVehicleDetail.trim(),
          perPersonTotalUsd:        ppTotal,
          reservationBaseRate:      resRate,
          reservationVehicleDetail: svc.reservationVehicleDetail.trim(),
          reservationTotalUsd:      resTotal,
        };
      });
      onChange({ rates: [...data.rates, ...newRows] });
      setLocalServices([{
        id: suid(),
        serviceName: '',
        description: '',
        validFrom: '',
        validUntil: '',
        perPersonBaseRate: '',
        perPersonVehicleDetail: '',
        reservationBaseRate: '',
        reservationVehicleDetail: '',
      }]);
    } else {
      const newRows: TransportRateRow[] = [];
      for (const svc of validServices) {
        const baseRate = parseFloat(svc.baseRate) || 0;
        const kmVal    = partnerType === 'RATE_WITH_KM' ? (parseFloat(svc.km) || 1) : null;
        for (const vt of activeVehicleTypes) {
          const total = calcTotal(baseRate, marginNum, vt.markupPercentage, kmVal, partnerType, usdRate);
          newRows.push({
            id: uid(),
            vehicleTypeId:   vt.id,
            vehicleTypeName: vt.name,
            vehicleMarkup:   vt.markupPercentage,
            serviceId:       `custom_${suid()}`,
            serviceName:     svc.serviceName.trim(),
            description:     svc.description.trim() || null,
            partnerType,
            baseRate,
            partnerMargin:   marginNum,
            km:              kmVal,
            totalUsd:        total,
            validFrom:       svc.validFrom || null,
            validUntil:      svc.validUntil || null,
          });
        }
      }
      onChange({ rates: [...data.rates, ...newRows] });
      setServices([{ id: suid(), serviceName: '', description: '', baseRate: '', km: '', validFrom: '', validUntil: '' }]);
    }
  };

  // ── Inline row edits ────────────────────────────────────────────────────────
  const removeRow = (id: string) =>
    onChange({ rates: data.rates.filter(r => r.id !== id) });

  const recalc = (u: TransportRateRow): TransportRateRow => {
    if (u.partnerType === 'LOCAL_VEHICLE') {
      u.perPersonTotalUsd   = calcLocalTotal(u.perPersonBaseRate   ?? 0, u.partnerMargin, usdRate);
      u.reservationTotalUsd = calcLocalTotal(u.reservationBaseRate ?? 0, u.partnerMargin, usdRate);
      u.totalUsd = u.perPersonTotalUsd;
      u.baseRate = u.perPersonBaseRate ?? 0;
    } else {
      u.totalUsd = calcTotal(u.baseRate, u.partnerMargin, u.vehicleMarkup, u.km, u.partnerType, usdRate);
    }
    return u;
  };

  // Matched by object, so rows saved without an id are never edited together.
  const updateRow = (row: TransportRateRow, patch: Partial<TransportRateRow>) =>
    onChange({ rates: data.rates.map(r => r === row ? recalc({ ...r, ...patch }) : r) });

  const inGroup = (r: TransportRateRow, name: string, local: boolean) =>
    r.serviceName === name && (r.partnerType === 'LOCAL_VEHICLE') === local;

  const renameService = (from: string, to: string, local: boolean): boolean => {
    if (!to || data.rates.some(r => r.serviceName.toLowerCase() === to.toLowerCase() && r.serviceName !== from)) return false;
    onChange({ rates: data.rates.map(r => inGroup(r, from, local) ? { ...r, serviceName: to } : r) });
    return true;
  };

  // Scoped to one validity period (key from periodKeyOf), so other periods are never touched.
  const updateServicePricing = (periodKey: string, local: boolean, patch: { partnerMargin?: number; km?: number | null }) =>
    onChange({
      rates: data.rates.map(r =>
        (r.partnerType === 'LOCAL_VEHICLE') === local && periodKeyOf(r) === periodKey
          ? recalc({ ...r, ...patch })
          : r),
    });

  const updateVehicleMarkup = (vehicleTypeId: string, vehicleMarkup: number) =>
    onChange({
      rates: data.rates.map(r =>
        r.vehicleTypeId === vehicleTypeId && r.partnerType !== 'LOCAL_VEHICLE' ? recalc({ ...r, vehicleMarkup }) : r),
    });

  const addCell = (template: TransportRateRow, vc: { id: string; name: string; markup: number }) =>
    onChange({
      rates: [...data.rates, recalc({
        ...template, id: uid(), serviceId: `custom_${suid()}`,
        vehicleTypeId: vc.id, vehicleTypeName: vc.name, vehicleMarkup: vc.markup, baseRate: 0,
      })],
    });

  // Change the validity dates of ONE period. Returns false (and changes nothing) when another
  // period of the same service already has exactly those dates.
  const updateServiceDateRows = (
    periodKey: string,
    patch: { validFrom?: string | null; validUntil?: string | null },
  ): boolean => {
    const sample = data.rates.find(r => periodKeyOf(r) === periodKey);
    if (!sample) return false;
    const nextKey = periodKeyOf({ ...sample, ...patch });
    if (nextKey !== periodKey && data.rates.some(r => periodKeyOf(r) === nextKey)) return false;
    onChange({
      rates: data.rates.map(r => periodKeyOf(r) === periodKey ? { ...r, ...patch } : r),
    });
    return true;
  };

  // ── New validity period (edit mode) ────────────────────────────────────────
  // Copies every row of an existing period into a new period with new dates, optionally with a
  // new base rate / km. New rows are appended, so the stored order of existing rows never moves.
  const addValidityPeriod = (
    sourceKey: string,
    local: boolean,
    v: {
      validFrom: string; validUntil: string;
      baseRate: number | null; km: number | null;
      perPersonBaseRate: number | null; reservationBaseRate: number | null;
    },
  ) => {
    const sources = data.rates.filter(r =>
      (r.partnerType === 'LOCAL_VEHICLE') === local && periodKeyOf(r) === sourceKey);
    if (!sources.length) return;
    const newRows = sources.map(src => {
      const next: TransportRateRow = {
        ...src,
        id: uid(),
        serviceId: `custom_${suid()}`,
        validFrom: v.validFrom,
        validUntil: v.validUntil,
      };
      if (local) {
        if (v.perPersonBaseRate != null)   next.perPersonBaseRate   = v.perPersonBaseRate;
        if (v.reservationBaseRate != null) next.reservationBaseRate = v.reservationBaseRate;
      } else {
        if (v.baseRate != null) next.baseRate = v.baseRate;
        if (v.km != null && src.partnerType === 'RATE_WITH_KM') next.km = v.km;
      }
      return recalc(next);
    });
    onChange({ rates: [...data.rates, ...newRows] });
  };

  // ── Matrix grouping ────────────────────────────────────────────────────────
  const vehicleColumns = useMemo(() => {
    const seen = new Map<string, { id: string; name: string; markup: number }>();
    for (const r of data.rates) {
      if (r.partnerType === 'LOCAL_VEHICLE') continue;
      if (!seen.has(r.vehicleTypeId)) {
        seen.set(r.vehicleTypeId, { id: r.vehicleTypeId, name: r.vehicleTypeName, markup: r.vehicleMarkup });
      }
    }
    return Array.from(seen.values());
  }, [data.rates]);

  const visibleVehicleColumns = vehicleColumns.filter(vc => !disabledVehicleIds.has(vc.id));

  const getCell = (periodKey: string, vehicleTypeId: string) =>
    data.rates.find(r => periodKeyOf(r) === periodKey && r.vehicleTypeId === vehicleTypeId);

  const getLocalRow = (periodKey: string) =>
    data.rates.find(r => periodKeyOf(r) === periodKey && r.partnerType === 'LOCAL_VEHICLE');

  // One matrix row per validity period — newest validity first inside each service
  const localPeriods = useMemo(() => buildPeriods(data.rates, true), [data.rates]);
  const standardPeriods = useMemo(() => buildPeriods(data.rates, false), [data.rates]);

  const previewSvc = validServices[0];
  const previewVehicleTypes = !isLocalVehicle
    ? vehicleTypes.filter(vt => !disabledVehicleIds.has(vt.id))
    : vehicleTypes;
  const previewLocalSvc = validLocalServices[0];

  return (
    <div className="space-y-5">

      {/* Partner type pill */}
      <div className="flex items-center gap-2">
        <span className={cn('text-xs font-bold px-3 py-1 rounded-full border', PT_COLORS[partnerType])}>
          {PT_LABELS[partnerType]}
        </span>
        <span className="text-xs text-stone-400">Pricing model active</span>
      </div>

      {/* ── Vehicle Type Selector ─────────────────────────────────────────────── */}
      {vehicleTypes.length > 0 && !isLocalVehicle && (
        <div className="p-4 bg-stone-50 border border-stone-200 rounded-2xl">
          <div className="flex items-center gap-2 mb-3">
            <Truck className="w-3.5 h-3.5 text-stone-600" />
            <p className="text-xs font-semibold text-stone-700">
              Select applicable vehicle types
            </p>
            <span className="ml-auto text-[10px] text-stone-500">
              {activeVehicleTypes.length} of {vehicleTypes.length} active
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {vehicleTypes.map(vt => {
              const isActive = !disabledVehicleIds.has(vt.id);
              return (
                <button
                  key={vt.id}
                  type="button"
                  onClick={() => toggleVehicleColumn(vt.id)}
                  className={cn(
                    'flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border transition-all',
                    isActive
                      ? 'bg-stone-800 text-white border-stone-800 shadow-sm'
                      : 'bg-white text-stone-400 border-stone-200 hover:border-stone-300',
                  )}
                >
                  {isActive ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                  {vt.name}
                  <span className={cn('text-[9px] font-normal ml-0.5', isActive ? 'text-stone-300' : 'text-stone-300')}>
                    ×{vt.markupPercentage}
                  </span>
                </button>
              );
            })}
          </div>
          {activeVehicleTypes.length === 0 && (
            <p className="mt-2 text-[10px] text-red-500 font-medium">
              ⚠ No vehicle types selected — enable at least one to add pricing entries.
            </p>
          )}
        </div>
      )}

      {/* ── LOCAL VEHICLE: Add Form ──────────────────────────────────────────── */}
      {isLocalVehicle ? (
        <Sec
          title="Add Local Vehicle Pricing"
          subtitle="Each service gets a per-person rate and a full vehicle reservation rate. No vehicle type multiplier is applied."
          icon={<Users className="w-4 h-4" />}
        >
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-stone-600 uppercase tracking-wider">
                Services <span className="text-red-500">*</span>
              </label>
              <button
                type="button"
                onClick={addLocalServiceEntry}
                className="flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 font-medium px-2.5 py-1 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
              >
                <Plus className="w-3 h-3" /> Add Service
              </button>
            </div>

            <div className="space-y-4">
              {localServices.map(svc => (
                <div key={svc.id} className="p-3.5 border border-stone-200 rounded-xl bg-stone-50/50 space-y-3">
                  {/* Service name + remove */}
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      className={cn(inputCls, 'flex-1')}
                      placeholder="Service name (e.g. Airport Transfer)"
                      value={svc.serviceName}
                      onChange={e => updateLocalService(svc.id, 'serviceName', e.target.value)}
                    />
                    {localServices.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeLocalServiceEntry(svc.id)}
                        className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Description */}
                  <DescriptionInput
                    value={svc.description}
                    onChange={v => updateLocalService(svc.id, 'description', v)}
                  />

                  {/* Validity dates */}
                  <DateRangePicker
                    validFrom={svc.validFrom}
                    validUntil={svc.validUntil}
                    onFromChange={v => updateLocalService(svc.id, 'validFrom', v)}
                    onUntilChange={v => updateLocalService(svc.id, 'validUntil', v)}
                  />

                  {/* Per Person */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-sky-400 shrink-0" />
                      <p className="text-[10px] font-bold text-sky-700 uppercase tracking-wider">Per Person Rate <span className="normal-case font-normal text-stone-400">(optional)</span></p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-stone-400 pointer-events-none">NPR</span>
                        <input
                          type="number"
                          min={0}
                          className={cn(inputCls, 'pl-12')}
                          placeholder="Base rate per person"
                          value={svc.perPersonBaseRate}
                          onChange={e => updateLocalService(svc.id, 'perPersonBaseRate', e.target.value)}
                        />
                      </div>
                      <input
                        type="text"
                        className={inputCls}
                        placeholder="Vehicle type (e.g. Shared Minibus)"
                        value={svc.perPersonVehicleDetail}
                        onChange={e => updateLocalService(svc.id, 'perPersonVehicleDetail', e.target.value)}
                      />
                    </div>
                  </div>

                  {/* Reservation */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-violet-400 shrink-0" />
                      <p className="text-[10px] font-bold text-violet-700 uppercase tracking-wider">Vehicle Reservation Rate <span className="normal-case font-normal text-stone-400">(optional)</span></p>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-stone-400 pointer-events-none">NPR</span>
                        <input
                          type="number"
                          min={0}
                          className={cn(inputCls, 'pl-12')}
                          placeholder="Base rate for full vehicle"
                          value={svc.reservationBaseRate}
                          onChange={e => updateLocalService(svc.id, 'reservationBaseRate', e.target.value)}
                        />
                      </div>
                      <input
                        type="text"
                        className={inputCls}
                        placeholder="Vehicle description (e.g. Private Hiace)"
                        value={svc.reservationVehicleDetail}
                        onChange={e => updateLocalService(svc.id, 'reservationVehicleDetail', e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Margin */}
          <div className="grid grid-cols-2 gap-4 mb-4">
            <Field label="Partner Margin %">
              <input
                type="number"
                min={0}
                max={100}
                className={inputCls}
                value={margin}
                placeholder="0"
                onChange={e => setMargin(e.target.value)}
              />
            </Field>
            <div className="flex items-end pb-0.5">
              <p className="text-[10px] text-stone-400 leading-relaxed">
                Applied as{' '}
                <span className="font-mono text-stone-500">× (1 + margin/100)</span>
                {' '}to each base rate. No vehicle multiplier for local vehicle type.
              </p>
            </div>
          </div>

          {/* Live preview — local vehicle */}
          {previewLocalSvc && (parseFloat(previewLocalSvc.perPersonBaseRate) > 0 || parseFloat(previewLocalSvc.reservationBaseRate) > 0) && (
            <div className="mb-4 p-3 bg-sky-50 border border-sky-100 rounded-xl text-xs">
              <div className="flex items-center gap-2 mb-2">
                <Info className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                <span className="text-sky-700 font-medium">
                  Preview — {previewLocalSvc.serviceName || 'Service'}
                </span>
                {usdRate && (
                  <span className="ml-auto text-[10px] text-sky-600">
                    1 USD = NPR {usdRate.toLocaleString()}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {parseFloat(previewLocalSvc.perPersonBaseRate) > 0 && (
                  <div className="flex items-center justify-between bg-white border border-sky-100 rounded-lg px-2.5 py-1.5">
                    <div>
                      <span className="text-stone-500 font-medium">Per Person</span>
                      {previewLocalSvc.perPersonVehicleDetail && (
                        <span className="ml-1.5 text-[10px] text-stone-400">{previewLocalSvc.perPersonVehicleDetail}</span>
                      )}
                    </div>
                    <span className="font-bold text-sky-800">
                      {usdRate
                        ? `$${calcLocalTotal(parseFloat(previewLocalSvc.perPersonBaseRate) || 0, marginNum, usdRate).toLocaleString()}`
                        : `NPR ${calcLocalTotal(parseFloat(previewLocalSvc.perPersonBaseRate) || 0, marginNum, usdRate).toLocaleString()}`
                      }
                    </span>
                  </div>
                )}
                {parseFloat(previewLocalSvc.reservationBaseRate) > 0 && (
                  <div className="flex items-center justify-between bg-white border border-violet-100 rounded-lg px-2.5 py-1.5">
                    <div>
                      <span className="text-stone-500 font-medium">Reservation</span>
                      {previewLocalSvc.reservationVehicleDetail && (
                        <span className="ml-1.5 text-[10px] text-stone-400">{previewLocalSvc.reservationVehicleDetail}</span>
                      )}
                    </div>
                    <span className="font-bold text-violet-800">
                      {usdRate
                        ? `$${calcLocalTotal(parseFloat(previewLocalSvc.reservationBaseRate) || 0, marginNum, usdRate).toLocaleString()}`
                        : `NPR ${calcLocalTotal(parseFloat(previewLocalSvc.reservationBaseRate) || 0, marginNum, usdRate).toLocaleString()}`
                      }
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleAdd}
            disabled={!canAdd}
            className="w-full bg-slate-900 text-white text-sm font-semibold py-2.5 rounded-xl hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" /> Add to Matrix
          </button>
        </Sec>
      ) : (
        /* ── Standard Add Form ──────────────────────────────────────────────── */
        <Sec
          title="Add Pricing Entry"
          subtitle="Define services and their base rates. Each service gets a column per vehicle type in the matrix."
          icon={<Plus className="w-4 h-4" />}
        >
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-stone-600 uppercase tracking-wider">
                Services <span className="text-red-500">*</span>
              </label>
              <button
                type="button"
                onClick={addServiceEntry}
                className="flex items-center gap-1 text-xs text-slate-600 hover:text-slate-900 font-medium px-2.5 py-1 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors"
              >
                <Plus className="w-3 h-3" /> Add Service
              </button>
            </div>

            <div className="space-y-3">
              {services.map(svc => (
                <div key={svc.id} className="p-3.5 border border-stone-200 rounded-xl bg-stone-50/50 space-y-2.5">
                  <div className="flex items-start gap-2">
                    <div className="flex-1 space-y-2.5">
                      {/* Name + rate + KM row */}
                      <div className={cn('grid gap-2', partnerType === 'RATE_WITH_KM' ? 'grid-cols-3' : 'grid-cols-2')}>
                        <input
                          type="text"
                          className={inputCls}
                          placeholder="Service name (e.g. Airport Transfer)"
                          value={svc.serviceName}
                          onChange={e => updateService(svc.id, 'serviceName', e.target.value)}
                        />
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-stone-400 font-medium pointer-events-none">NPR</span>
                          <input
                            type="number"
                            min={0}
                            className={cn(inputCls, 'pl-12')}
                            placeholder="Base rate"
                            value={svc.baseRate}
                            onChange={e => updateService(svc.id, 'baseRate', e.target.value)}
                          />
                        </div>
                        {partnerType === 'RATE_WITH_KM' && (
                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-stone-400 font-medium pointer-events-none">KM</span>
                            <input
                              type="number"
                              min={1}
                              className={cn(inputCls, 'pl-10')}
                              placeholder="Distance"
                              value={svc.km}
                              onChange={e => updateService(svc.id, 'km', e.target.value)}
                            />
                          </div>
                        )}
                      </div>

                      {/* Description */}
                      <DescriptionInput
                        value={svc.description}
                        onChange={v => updateService(svc.id, 'description', v)}
                      />

                      {/* Validity dates */}
                      <DateRangePicker
                        validFrom={svc.validFrom}
                        validUntil={svc.validUntil}
                        onFromChange={v => updateService(svc.id, 'validFrom', v)}
                        onUntilChange={v => updateService(svc.id, 'validUntil', v)}
                      />
                    </div>

                    {services.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeServiceEntry(svc.id)}
                        className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors shrink-0 mt-1"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {partnerType === 'RATE_WITH_KM' && (
              <p className="mt-1.5 text-[10px] text-amber-600 font-medium">
                ⚠ Each service requires its own distance (KM) for the calculation.
              </p>
            )}

            {activeVehicleTypes.length > 0 ? (
              <p className="mt-1.5 text-[10px] text-stone-400">
                Each service will create {activeVehicleTypes.length} row{activeVehicleTypes.length !== 1 ? 's' : ''} — one per selected vehicle type above.
              </p>
            ) : (
              <p className="mt-1.5 text-[10px] text-amber-500">
                No vehicle types selected. Enable at least one vehicle type above.
              </p>
            )}
          </div>

          {/* Margin */}
          <div className="grid grid-cols-2 gap-4 mb-4">
            <Field label="Partner Margin %">
              <input
                type="number"
                min={0}
                max={100}
                className={inputCls}
                value={margin}
                placeholder="0"
                onChange={e => setMargin(e.target.value)}
              />
            </Field>
            <div className="flex items-end pb-0.5">
              <p className="text-[10px] text-stone-400 leading-relaxed">
                Applied as{' '}
                <span className="font-mono text-stone-500">× (1 + margin/100)</span>
                {' '}to the base rate.
              </p>
            </div>
          </div>

          {/* Live preview */}
          {previewSvc && previewVehicleTypes.length > 0 && (
            <div className="mb-4 p-3 bg-emerald-50 border border-emerald-100 rounded-xl text-xs">
              <div className="flex items-center gap-2 mb-2">
                <Info className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="text-emerald-700 font-medium">
                  Preview — {previewSvc.serviceName || 'Service'}
                  {partnerType === 'RATE_WITH_KM' && previewSvc.km && (
                    <span className="ml-1 text-[10px] text-emerald-600">· {previewSvc.km} km</span>
                  )}
                </span>
                {usdRate && (
                  <span className="ml-auto text-[10px] text-emerald-600">
                    1 USD = NPR {usdRate.toLocaleString()}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {previewVehicleTypes.slice(0, 6).map(vt => {
                  const kmVal = partnerType === 'RATE_WITH_KM' ? (parseFloat(previewSvc.km) || 1) : null;
                  const total = calcTotal(parseFloat(previewSvc.baseRate) || 0, marginNum, vt.markupPercentage, kmVal, partnerType, usdRate);
                  return (
                    <div key={vt.id} className="flex items-center justify-between bg-white border border-emerald-100 rounded-lg px-2.5 py-1.5">
                      <div>
                        <span className="text-stone-600 font-medium">{vt.name}</span>
                        <span className="ml-1.5 text-[10px] text-stone-400">×{vt.markupPercentage}</span>
                      </div>
                      <span className="font-bold text-emerald-800">
                        {usdRate ? `$${total.toLocaleString()}` : `NPR ${total.toLocaleString()}`}
                      </span>
                    </div>
                  );
                })}
                {previewVehicleTypes.length > 6 && (
                  <div className="col-span-2 text-[10px] text-emerald-500 text-center">
                    +{previewVehicleTypes.length - 6} more vehicle types
                  </div>
                )}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleAdd}
            disabled={!canAdd}
            className="w-full bg-slate-900 text-white text-sm font-semibold py-2.5 rounded-xl hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" /> Add to Matrix
          </button>
        </Sec>
      )}

      {/* ── Edit mode: add a new validity period for an existing service ───── */}
      {editable && (
        <NewValidityForm
          rates={data.rates}
          isLocal={isLocalVehicle}
          usdRate={usdRate}
          onAdd={(sourceKey, v) => addValidityPeriod(sourceKey, isLocalVehicle, v)}
        />
      )}

      {/* ── LOCAL VEHICLE: Pricing Matrix ───────────────────────────────────── */}
      {isLocalVehicle && (
        <Sec
          title="Pricing Matrix"
          subtitle="Rows = services · Per Person and Vehicle Reservation rates shown separately"
          icon={<Users className="w-4 h-4" />}
        >
          {localPeriods.length === 0 ? (
            <div className="text-center py-10 border-2 border-dashed border-stone-200 rounded-xl">
              <Users className="w-6 h-6 text-stone-300 mx-auto mb-2" />
              <p className="text-xs text-stone-400">No pricing entries yet. Add services above.</p>
            </div>
          ) : (
            <MatrixShell enabled={editable}>
              <div data-matrix-scroll className="overflow-auto">
                <table className="w-full text-xs min-w-max">
                  <thead className="sticky top-0 z-20 bg-stone-50">
                    <tr className="bg-stone-50 border-b border-stone-200">
                      <th
                        className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase sticky left-0 bg-stone-50 min-w-[220px] border-r border-stone-200 z-10"
                        rowSpan={2}
                      >
                        Service
                      </th>
                      <th className="px-3 py-2 text-center text-[10px] font-bold tracking-widest text-sky-600 uppercase min-w-[160px] border-r border-stone-100">
                        <div className="flex items-center justify-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                          Per Person
                        </div>
                        <div className="text-[9px] font-normal text-stone-400 mt-0.5 normal-case tracking-normal">individual rate</div>
                      </th>
                      <th className="px-3 py-2 text-center text-[10px] font-bold tracking-widets text-violet-600 uppercase min-w-[160px]">
                        <div className="flex items-center justify-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-violet-400" />
                          Vehicle Reservation
                        </div>
                        <div className="text-[9px] font-normal text-stone-400 mt-0.5 normal-case tracking-normal">full vehicle hire</div>
                      </th>
                      <th className="w-10" rowSpan={2} />
                    </tr>
                    <tr className="bg-stone-50/60 border-b border-stone-200">
                      <th className="px-3 py-1.5 text-center text-[9px] font-semibold text-stone-400 uppercase tracking-wider border-r border-stone-100">
                        <span className="text-stone-400">Base NPR</span>
                        <span className="mx-1 text-stone-300">→</span>
                        <span className="text-sky-600">Total USD</span>
                      </th>
                      <th className="px-3 py-1.5 text-center text-[9px] font-semibold text-stone-400 uppercase tracking-wider">
                        <span className="text-stone-400">Base NPR</span>
                        <span className="mx-1 text-stone-300">→</span>
                        <span className="text-violet-600">Total USD</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {localPeriods.map((period, idx) => {
                      const serviceName = period.serviceName;
                      const row = getLocalRow(period.key);
                      if (!row) return null;
                      const tag = periodTag(period, localPeriods);
                      const vs = getValidityStatus(row.validUntil);
                      const isExpired = vs === 'expired';
                      const isExpiringSoon = vs === 'expiring-soon';
                      return (
                        <tr
                          key={idx}
                          className={cn(
                            'border-b border-stone-100 last:border-0',
                            isExpired      ? 'bg-red-50/40'   :
                            isExpiringSoon ? 'bg-amber-50/30' :
                            idx % 2 === 0  ? 'bg-white'       : 'bg-stone-50/30',
                          )}
                        >
                          <td className="px-4 py-3 sticky left-0 border-r border-stone-100" style={{ background: isExpired ? '#fef2f2' : isExpiringSoon ? '#fffbeb' : idx % 2 === 0 ? '#ffffff' : '#f9f9f8', zIndex: 10 }}>
                            <div className="flex items-center gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0" />
                              {editable
                                ? <NameInput key={serviceName} value={serviceName} onCommit={v => renameService(serviceName, v, true)} />
                                : <span className={cn('text-sm font-semibold leading-tight break-words max-w-[160px] block', isExpired ? 'text-red-700' : 'text-stone-800')}>{serviceName}</span>}
                            </div>
                            {editable && (
                              <div className="mt-1.5 pl-3.5 flex gap-2">
                                <NumberEdit label="Margin %" value={row?.partnerMargin ?? 0} onChange={v => updateServicePricing(period.key, true, { partnerMargin: v })} />
                              </div>
                            )}
                            {tag && (
                              <div className="mt-1.5 pl-3.5"><PeriodTag tag={tag} /></div>
                            )}
                            {/* Validity badge */}
                            {(row.validFrom || row.validUntil) && (
                              <div className="mt-1.5 pl-3.5">
                                <ValidityBadge validFrom={row.validFrom} validUntil={row.validUntil} />
                              </div>
                            )}
                            {/* Inline validity date edit */}
                            <div className="mt-2 pl-3.5 space-y-1">
                              <div className="grid grid-cols-2 gap-1">
                                <DateCommitInput
                                  value={row.validFrom ?? ''}
                                  title="Valid from"
                                  onCommit={v => updateServiceDateRows(period.key, { validFrom: v || null })}
                                />
                                <DateCommitInput
                                  value={row.validUntil ?? ''}
                                  title="Valid until"
                                  onCommit={v => updateServiceDateRows(period.key, { validUntil: v || null })}
                                />
                              </div>
                            </div>
                            {/* Description inline edit */}
                            <div className="mt-2 pl-3.5 max-w-[180px]">
                              <textarea
                                rows={2}
                                value={row.description ?? ''}
                                onChange={e => updateRow(row, { description: e.target.value || null })}
                                placeholder="Add a description…"
                                className="w-full text-[10px] text-stone-500 italic bg-transparent border border-stone-100 hover:border-stone-200 focus:border-stone-300 rounded-lg px-2 py-1 resize-none focus:outline-none focus:bg-white transition-all placeholder:text-stone-300"
                              />
                            </div>
                          </td>

                          <td className="px-3 py-2.5 border-r border-stone-100">
                            <LocalVehicleCell
                              baseRate={row.perPersonBaseRate ?? 0}
                              totalUsd={row.perPersonTotalUsd ?? 0}
                              vehicleDetail={row.perPersonVehicleDetail ?? ''}
                              accentColor="sky"
                              usdRate={usdRate}
                              isExpired={isExpired}
                              onBaseRateChange={v => updateRow(row, { perPersonBaseRate: v })}
                              onVehicleDetailChange={v => updateRow(row, { perPersonVehicleDetail: v })}
                            />
                          </td>

                          <td className="px-3 py-2.5">
                            <LocalVehicleCell
                              baseRate={row.reservationBaseRate ?? 0}
                              totalUsd={row.reservationTotalUsd ?? 0}
                              vehicleDetail={row.reservationVehicleDetail ?? ''}
                              accentColor="violet"
                              usdRate={usdRate}
                              isExpired={isExpired}
                              onBaseRateChange={v => updateRow(row, { reservationBaseRate: v })}
                              onVehicleDetailChange={v => updateRow(row, { reservationVehicleDetail: v })}
                            />
                          </td>

                          <td className="pr-3 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                onChange({
                                  rates: data.rates.filter(r =>
                                    !(r.partnerType === 'LOCAL_VEHICLE' && periodKeyOf(r) === period.key)),
                                })
                              }
                              className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-2 bg-stone-50/60 border-t border-stone-100">
                <p className="text-[10px] text-stone-400">
                  Local Vehicle:{' '}
                  <span className="font-mono text-stone-500">⌈ base × (1 + margin%) ÷ usdRate ⌉</span>
                  {'  ·  '}No vehicle multiplier applied.
                </p>
              </div>
            </MatrixShell>
          )}
        </Sec>
      )}

      {/* ── Standard: Pricing Matrix Table ──────────────────────────────────── */}
      {!isLocalVehicle && (
        <Sec
          title="Pricing Matrix"
          subtitle="Rows = services · Columns = vehicle types · Cells = Total (USD)"
          icon={<Truck className="w-4 h-4" />}
        >
          {standardPeriods.length === 0 ? (
            <div className="text-center py-10 border-2 border-dashed border-stone-200 rounded-xl">
              <Truck className="w-6 h-6 text-stone-300 mx-auto mb-2" />
              <p className="text-xs text-stone-400">No pricing entries yet. Add services above.</p>
            </div>
          ) : (
            <MatrixShell enabled={editable}>
              {disabledVehicleIds.size > 0 && (
                <div className="px-4 py-2 bg-stone-50 border-b border-stone-200 flex items-center gap-2">
                  <EyeOff className="w-3 h-3 text-stone-400 shrink-0" />
                  <p className="text-[10px] text-stone-500">
                    {disabledVehicleIds.size} vehicle type{disabledVehicleIds.size !== 1 ? 's' : ''} hidden.
                  </p>
                </div>
              )}
              <div data-matrix-scroll className="overflow-auto">
                <table className="w-full text-xs min-w-max">
                  <thead className="sticky top-0 z-20 bg-stone-50">
                    <tr className="bg-stone-50 border-b border-stone-200">
                      <th
                        className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase sticky left-0 bg-stone-50 min-w-[220px] border-r border-stone-200"
                        rowSpan={2}
                      >
                        Service
                      </th>
                      {visibleVehicleColumns.map(vc => (
                        <th key={vc.id} className="px-3 py-2 text-center text-[10px] font-bold tracking-widest text-stone-600 uppercase min-w-[130px]">
                          <div className="flex items-center justify-center gap-1.5">
                            <span>{vc.name}</span>
                            <button
                              type="button"
                              onClick={() => toggleVehicleColumn(vc.id)}
                              title={`Hide ${vc.name}`}
                              className="p-0.5 text-stone-300 hover:text-stone-600 hover:bg-stone-100 rounded transition-colors"
                            >
                              <EyeOff className="w-3 h-3" />
                            </button>
                          </div>
                          <div className="text-[9px] font-normal text-stone-400 mt-0.5 normal-case tracking-normal">
                            {editable
                              ? <NumberEdit label="×" value={vc.markup} onChange={v => updateVehicleMarkup(vc.id, v)} />
                              : <>×{vc.markup} multiplier</>}
                          </div>
                        </th>
                      ))}
                      <th className="w-10" />
                    </tr>
                    <tr className="bg-stone-50/60 border-b border-stone-200">
                      {visibleVehicleColumns.map(vc => (
                        <th key={vc.id} className="px-3 py-1.5 text-center text-[9px] font-semibold text-stone-400 uppercase tracking-wider">
                          <span className="text-stone-400">Base NPR</span>
                          <span className="mx-1 text-stone-300">→</span>
                          <span className="text-emerald-600">Total USD</span>
                        </th>
                      ))}
                      <th className="w-10" />
                    </tr>
                  </thead>
                  <tbody>
                    {standardPeriods.map((period, idx) => {
                      const serviceName = period.serviceName;
                      const anyRow = data.rates.find(r => r.partnerType !== 'LOCAL_VEHICLE' && periodKeyOf(r) === period.key);
                      const tag = periodTag(period, standardPeriods);
                      const vs = getValidityStatus(anyRow?.validUntil);
                      const isExpired = vs === 'expired';
                      const isExpiringSoon = vs === 'expiring-soon';
                      return (
                        <tr
                          key={idx}
                          className={cn(
                            'border-b border-stone-100 last:border-0',
                            isExpired      ? 'bg-red-50/40'   :
                            isExpiringSoon ? 'bg-amber-50/30' :
                            idx % 2 === 0  ? 'bg-white'       : 'bg-stone-50/30',
                          )}
                        >
                          <td className="px-4 py-3 sticky left-0 border-r border-stone-100" style={{ background: isExpired ? '#fef2f2' : isExpiringSoon ? '#fffbeb' : idx % 2 === 0 ? '#ffffff' : '#f9f9f8', zIndex: 10 }}>
                            <div className="flex items-center gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                              {editable
                                ? <NameInput key={serviceName} value={serviceName} onCommit={v => renameService(serviceName, v, false)} />
                                : <span className={cn('text-sm font-semibold leading-tight break-words max-w-[160px] block', isExpired ? 'text-red-700' : 'text-stone-800')}>{serviceName}</span>}
                              {isExpired && (
                                <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-red-100 border border-red-200 text-red-600 uppercase">
                                  <AlertCircle className="w-2.5 h-2.5" />Expired
                                </span>
                              )}
                              {isExpiringSoon && !isExpired && (
                                <span className="inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 border border-amber-200 text-amber-700 uppercase">
                                  <Clock className="w-2.5 h-2.5" />Expiring soon
                                </span>
                              )}
                            </div>
                            {anyRow?.partnerType === 'RATE_WITH_KM' && anyRow.km && (
                              <p className="text-[10px] text-stone-400 mt-0.5 pl-3.5">{anyRow.km} km</p>
                            )}
                            {editable && (
                              <div className="mt-1.5 pl-3.5 flex gap-2">
                                <NumberEdit label="Margin %" value={anyRow?.partnerMargin ?? 0} onChange={v => updateServicePricing(period.key, false, { partnerMargin: v })} />
                                {anyRow?.partnerType === 'RATE_WITH_KM' && (
                                  <NumberEdit label="KM" value={anyRow.km ?? 0} onChange={v => updateServicePricing(period.key, false, { km: v })} />
                                )}
                              </div>
                            )}
                            {tag && (
                              <div className="mt-1.5 pl-3.5"><PeriodTag tag={tag} /></div>
                            )}
                            {/* Validity badge */}
                            {(anyRow?.validFrom || anyRow?.validUntil) && (
                              <div className="mt-1.5 pl-3.5">
                                <ValidityBadge validFrom={anyRow.validFrom} validUntil={anyRow.validUntil} />
                              </div>
                            )}
                            {/* Inline validity date edit */}
                            <div className="mt-2 pl-3.5 space-y-1">
                              <div className="grid grid-cols-2 gap-1">
                                <DateCommitInput
                                  value={anyRow?.validFrom ?? ''}
                                  title="Valid from"
                                  onCommit={v => updateServiceDateRows(period.key, { validFrom: v || null })}
                                />
                                <DateCommitInput
                                  value={anyRow?.validUntil ?? ''}
                                  title="Valid until"
                                  onCommit={v => updateServiceDateRows(period.key, { validUntil: v || null })}
                                />
                              </div>
                            </div>
                            {/* Description inline edit */}
                            <div className="mt-2 pl-3.5">
                              <textarea
                                rows={2}
                                value={anyRow?.description ?? ''}
                                onChange={e => {
                                  const desc = e.target.value || null;
                                  onChange({
                                    rates: data.rates.map(r =>
                                      periodKeyOf(r) === period.key ? { ...r, description: desc } : r
                                    ),
                                  });
                                }}
                                placeholder="Add a description…"
                                className="w-full text-[10px] text-stone-500 italic bg-transparent border border-stone-100 hover:border-stone-200 focus:border-stone-300 rounded-lg px-2 py-1 resize-none focus:outline-none focus:bg-white transition-all placeholder:text-stone-300"
                              />
                            </div>
                          </td>

                          {visibleVehicleColumns.map(vc => {
                            const row = getCell(period.key, vc.id);
                            return (
                              <td key={vc.id} className="px-3 py-2.5">
                                {row ? (
                                  <MatrixCell row={row} usdRate={usdRate} isExpired={isExpired} onBaseRateChange={v => updateRow(row, { baseRate: v })} />
                                ) : editable && anyRow ? (
                                  <button type="button" onClick={() => addCell(anyRow, vc)} className="w-full text-[10px] text-stone-500 border border-dashed border-stone-300 rounded-lg py-2">+ Add price</button>
                                ) : (
                                  <div className="text-center text-stone-300 text-[10px] py-2">—</div>
                                )}
                              </td>
                            );
                          })}

                          <td className="pr-3 py-2.5 text-center">
                            <button type="button"
                              onClick={() => onChange({ rates: data.rates.filter(r => r.partnerType === 'LOCAL_VEHICLE' || periodKeyOf(r) !== period.key) })}
                              className="p-1.5 text-stone-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="px-4 py-2 bg-stone-50/60 border-t border-stone-100">
                <p className="text-[10px] text-stone-400">
                  Flat Rate / 4WD:{' '}
                  <span className="font-mono text-stone-500">⌈ base × vehicleMult × (1 + margin%) ÷ usdRate ⌉</span>
                  {'  ·  '}Rate with KM:{' '}
                  <span className="font-mono text-stone-500">⌈ base × vehicleMult × km × (1 + margin%) ÷ usdRate ⌉</span>
                </p>
              </div>
            </MatrixShell>
          )}
        </Sec>
      )}
    </div>
  );
}

// ── Matrix shell: bounded scroll inline, "View more" opens it full screen ───────
function MatrixShell({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);

  // Blur first so a title still being typed is saved before the table moves.
  const toggle = (next: boolean) => {
    (document.activeElement as HTMLElement | null)?.blur();
    setOpen(next);
  };

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') toggle(false); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!enabled) return <div className="border border-stone-200 rounded-xl overflow-hidden">{children}</div>;

  const button = (
    <button
      type="button"
      onClick={() => toggle(!open)}
      className="text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-1.5 hover:bg-slate-50"
    >
      {open ? 'Close' : 'View more'}
    </button>
  );

  if (!open) {
    return (
      <div className="border border-stone-200 rounded-xl overflow-hidden [&_[data-matrix-scroll]]:max-h-[28rem]">
        <div className="flex justify-end px-3 py-2 border-b border-stone-200">{button}</div>
        {children}
      </div>
    );
  }

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Pricing matrix" className="fixed inset-0 z-[100] flex flex-col bg-white">
      <div className="flex items-center justify-between px-4 py-3 border-b border-stone-200">
        <h2 className="text-sm font-bold text-stone-800">Pricing Matrix</h2>
        {button}
      </div>
      <div className="flex-1 min-h-0 flex flex-col [&_[data-matrix-scroll]]:flex-1 [&_[data-matrix-scroll]]:min-h-0">
        {children}
      </div>
    </div>,
    document.body,
  );
}

// ── Inline editors (edit mode) ─────────────────────────────────────────────────
/**
 * Date input that commits on blur / Enter. Rows are grouped (and sorted) by their validity
 * dates, so committing on every keystroke would make the row jump while the date is typed.
 * `onCommit` returns false to reject the value (it is reverted).
 */
function DateCommitInput({ value, title, onCommit }: { value: string; title: string; onCommit: (v: string) => boolean }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  const commit = () => {
    if (draft === value) return;
    if (!onCommit(draft)) setDraft(value);
  };
  return (
    <input
      type="date"
      value={draft}
      title={title}
      onChange={e => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={e => {
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
      }}
      className="w-full text-[9px] border border-stone-100 hover:border-stone-200 focus:border-stone-300 rounded px-1.5 py-1 focus:outline-none bg-transparent transition-all"
    />
  );
}

// ── New validity form (edit mode) ──────────────────────────────────────────────
function NewValidityForm({ rates, isLocal, usdRate, onAdd }: {
  rates:   TransportRateRow[];
  isLocal: boolean;
  usdRate: number | null;
  onAdd: (sourceKey: string, v: {
    validFrom: string; validUntil: string;
    baseRate: number | null; km: number | null;
    perPersonBaseRate: number | null; reservationBaseRate: number | null;
  }) => void;
}) {
  const periods = useMemo(() => buildPeriods(rates, isLocal), [rates, isLocal]);
  const serviceNames = useMemo(() => Array.from(new Set(periods.map(p => p.serviceName))), [periods]);

  const [serviceName, setServiceName] = useState('');
  const [sourceKey,   setSourceKey]   = useState('');
  const [baseRate,    setBaseRate]    = useState('');
  const [km,          setKm]          = useState('');
  const [ppRate,      setPpRate]      = useState('');
  const [resRate,     setResRate]     = useState('');
  const [from,        setFrom]        = useState('');
  const [until,       setUntil]       = useState('');
  const [error,       setError]       = useState<string | null>(null);
  const [done,        setDone]        = useState<string | null>(null);

  const servicePeriods = periods.filter(p => p.serviceName === serviceName);
  const source = periods.find(p => p.key === sourceKey) ?? null;
  const sourceRows = useMemo(
    () => source
      ? rates.filter(r => (r.partnerType === 'LOCAL_VEHICLE') === isLocal && periodKeyOf(r) === source.key)
      : [],
    [rates, source, isLocal],
  );

  const first       = sourceRows[0];
  const isKmType    = !isLocal && first?.partnerType === 'RATE_WITH_KM';
  const baseNumbers = sourceRows.map(r => r.baseRate);
  const baseDiffers = !isLocal && new Set(baseNumbers).size > 1;

  // Values the source period currently uses — the form is pre-filled with these
  const fmtNum  = (n: number | null | undefined) => (n ? String(n) : '');
  const srcBase = fmtNum(first?.baseRate);
  const srcKm   = fmtNum(first?.km);
  const srcPp   = fmtNum(first?.perPersonBaseRate ?? first?.baseRate);
  const srcRes  = fmtNum(first?.reservationBaseRate);

  const loadSource = (key: string) => {
    setSourceKey(key);
    const rows = rates.filter(r => (r.partnerType === 'LOCAL_VEHICLE') === isLocal && periodKeyOf(r) === key);
    const f = rows[0];
    const fmt = (n: number | null | undefined) => (n ? String(n) : '');
    setBaseRate(fmt(f?.baseRate));
    setKm(fmt(f?.km));
    setPpRate(fmt(f?.perPersonBaseRate ?? f?.baseRate));
    setResRate(fmt(f?.reservationBaseRate));
    setError(null);
    setDone(null);
  };

  const pickService = (name: string) => {
    setServiceName(name);
    setFrom(''); setUntil('');
    const latest = periods.find(p => p.serviceName === name);   // newest first
    if (latest) loadSource(latest.key); else setSourceKey('');
  };

  // A source that was deleted/renamed in the matrix is no longer valid
  const sourceMissing = !!sourceKey && !source;

  const num = (v: string) => (v.trim() === '' ? null : parseFloat(v));

  // Only override what the user actually changed, so per-vehicle rates stay as they were
  const changed = (cur: string, orig: string) => cur.trim() !== orig.trim();

  const preview = useMemo(() => {
    if (isLocal || !sourceRows.length) return [];
    const kmOverride   = isKmType && changed(km, srcKm) ? num(km) : null;
    const baseOverride = changed(baseRate, srcBase) ? num(baseRate) : null;
    return sourceRows.map(r => ({
      name:  r.vehicleTypeName,
      total: calcTotal(
        baseOverride ?? r.baseRate, r.partnerMargin, r.vehicleMarkup,
        r.partnerType === 'RATE_WITH_KM' ? (kmOverride ?? r.km ?? 1) : null,
        r.partnerType, usdRate,
      ),
    }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceRows, baseRate, km, usdRate, isLocal, isKmType]);

  const submit = () => {
    setDone(null);
    if (!source || !first)  { setError('Choose a service first.'); return; }
    if (!from || !until)    { setError('Enter both the new valid from and valid until dates.'); return; }
    if (until < from)       { setError('Valid until must be on or after valid from.'); return; }
    if (periods.some(p => p.serviceName === source.serviceName
        && (p.validFrom ?? '') === from && (p.validUntil ?? '') === until)) {
      setError('This service already has a validity period with exactly these dates.');
      return;
    }
    if (isLocal) {
      const pp  = num(ppRate);
      const res = num(resRate);
      if ((pp != null && pp < 0) || (res != null && res < 0)) { setError('Rates cannot be negative.'); return; }
    } else {
      const b = num(baseRate);
      if (b != null && !(b > 0)) { setError('Base rate must be greater than 0.'); return; }
      if (isKmType) {
        const k = num(km);
        if (k != null && !(k > 0)) { setError('Distance (KM) must be greater than 0.'); return; }
      }
    }
    onAdd(source.key, {
      validFrom: from,
      validUntil: until,
      baseRate:            !isLocal && changed(baseRate, srcBase) ? num(baseRate) : null,
      km:                  isKmType && changed(km, srcKm) ? num(km) : null,
      perPersonBaseRate:   isLocal && changed(ppRate, srcPp)   ? (num(ppRate)  ?? 0) : null,
      reservationBaseRate: isLocal && changed(resRate, srcRes) ? (num(resRate) ?? 0) : null,
    });
    setError(null);
    setDone(`Added ${source.serviceName} for ${from} → ${until}.`);
    setFrom(''); setUntil('');
  };

  if (serviceNames.length === 0) return null;

  return (
    <Sec
      title="Add New Validity Pricing"
      subtitle="Pick an existing service, review its current rate, then add the same pricing for a new validity period. The new period is copied for every vehicle type and shown first in the matrix."
      icon={<CopyPlus className="w-4 h-4" />}
    >
      <div className="space-y-3">
        <div className={cn('grid gap-3', servicePeriods.length > 1 ? 'grid-cols-2' : 'grid-cols-1')}>
          <Field label="Service">
            <select
              value={serviceName}
              onChange={e => pickService(e.target.value)}
              className={inputCls}
            >
              <option value="">Select a service…</option>
              {serviceNames.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </Field>
          {servicePeriods.length > 1 && (
            <Field label="Copy rates from">
              <select
                value={sourceKey}
                onChange={e => loadSource(e.target.value)}
                className={inputCls}
              >
                {servicePeriods.map(p => (
                  <option key={p.key} value={p.key}>
                    {p.validFrom || p.validUntil
                      ? `${p.validFrom ?? '?'} → ${p.validUntil ?? '?'}`
                      : 'No validity dates'}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>

        {source && !sourceMissing && first && (
          <>
            {/* Rates in use */}
            {isLocal ? (
              <div className="grid grid-cols-2 gap-3">
                <Field label="Per person base rate (NPR)">
                  <input type="number" min={0} className={inputCls} value={ppRate}
                    onChange={e => setPpRate(e.target.value)} />
                </Field>
                <Field label="Vehicle reservation base rate (NPR)">
                  <input type="number" min={0} className={inputCls} value={resRate}
                    onChange={e => setResRate(e.target.value)} />
                </Field>
              </div>
            ) : (
              <div className={cn('grid gap-3', isKmType ? 'grid-cols-2' : 'grid-cols-1')}>
                <Field label="Base rate (NPR)">
                  <input type="number" min={0} className={inputCls} value={baseRate}
                    onChange={e => setBaseRate(e.target.value)} />
                </Field>
                {isKmType && (
                  <Field label="Distance (KM)">
                    <input type="number" min={1} className={inputCls} value={km}
                      onChange={e => setKm(e.target.value)} />
                  </Field>
                )}
              </div>
            )}
            {baseDiffers && (
              <p className="text-[10px] text-amber-600">
                Vehicle types currently have different base rates. Leave the base rate unchanged to copy each one as it is,
                or type a new value to apply it to every vehicle type.
              </p>
            )}

            {/* New validity */}
            <div className="grid grid-cols-2 gap-3">
              <Field label="New valid from">
                <input type="date" className={inputCls} value={from}
                  onChange={e => { setFrom(e.target.value); setError(null); }} />
              </Field>
              <Field label="New valid until">
                <input type="date" className={inputCls} value={until}
                  onChange={e => { setUntil(e.target.value); setError(null); }} />
              </Field>
            </div>

            <p className="text-[10px] text-stone-400 leading-relaxed">
              Copied as they are: vehicle types, vehicle multipliers, partner margin, description
              {isLocal ? ', vehicle details' : ''}. Totals are recalculated{usdRate ? ` at 1 USD = NPR ${usdRate.toLocaleString()}` : ''}.
            </p>

            {/* Preview */}
            {preview.length > 0 && (
              <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-xl text-xs">
                <p className="text-emerald-700 font-medium mb-2">Preview — {source.serviceName}</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {preview.slice(0, 6).map((p, i) => (
                    <div key={i} className="flex items-center justify-between bg-white border border-emerald-100 rounded-lg px-2.5 py-1.5">
                      <span className="text-stone-600 font-medium">{p.name}</span>
                      <span className="font-bold text-emerald-800">
                        {p.total > 0 ? (usdRate ? `$${p.total.toLocaleString()}` : `NPR ${p.total.toLocaleString()}`) : '—'}
                      </span>
                    </div>
                  ))}
                  {preview.length > 6 && (
                    <div className="col-span-2 text-[10px] text-emerald-500 text-center">+{preview.length - 6} more vehicle types</div>
                  )}
                </div>
              </div>
            )}

            {error && <p className="text-[11px] text-red-600 font-medium">{error}</p>}
            {done && !error && <p className="text-[11px] text-emerald-600 font-medium">{done}</p>}

            <button
              type="button"
              onClick={submit}
              className="w-full bg-slate-900 text-white text-sm font-semibold py-2.5 rounded-xl hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" /> Add to Matrix
            </button>
          </>
        )}
      </div>
    </Sec>
  );
}

/** Commits on blur / Enter, because rows are grouped by name. Empty or duplicate names are reverted. */
function NameInput({ value, onCommit }: { value: string; onCommit: (v: string) => boolean }) {
  const [draft, setDraft] = useState(value);
  const commit = () => {
    const next = draft.trim();
    if (next === value || !onCommit(next)) setDraft(value);
  };
  return (
    <input
      aria-label="Service name"
      title="Names must be unique"
      value={draft}
      onChange={e => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={e => {
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
      }}
      className="w-full min-w-[160px] text-sm font-semibold text-stone-800 bg-white border border-stone-200 rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-slate-300"
    />
  );
}

function NumberEdit({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="inline-flex items-center gap-1 text-[10px] font-normal text-stone-500 normal-case">
      {label}
      <input
        type="number"
        min={0}
        step="any"
        value={value || ''}
        onChange={e => onChange(parseFloat(e.target.value) || 0)}
        className="w-16 px-1.5 py-1 text-[11px] text-right bg-white border border-stone-200 rounded-md"
      />
    </label>
  );
}

// ── Local Vehicle Cell ─────────────────────────────────────────────────────────
function LocalVehicleCell({
  baseRate,
  totalUsd,
  vehicleDetail,
  accentColor,
  usdRate,
  isExpired,
  onBaseRateChange,
  onVehicleDetailChange,
}: {
  baseRate: number;
  totalUsd: number;
  vehicleDetail: string;
  accentColor: 'sky' | 'violet';
  usdRate: number | null;
  isExpired?: boolean;
  onBaseRateChange: (v: number) => void;
  onVehicleDetailChange: (v: string) => void;
}) {
  const usdCls   = accentColor === 'sky'    ? 'bg-sky-50 border-sky-200 text-sky-700'   : 'bg-violet-50 border-violet-200 text-violet-700';
  const emptyUsd = accentColor === 'sky'    ? 'bg-sky-50/50 border-sky-100'             : 'bg-violet-50/50 border-violet-100';

  return (
    <div className="flex flex-col gap-1 min-w-[140px]">
      <input
        type="text"
        value={vehicleDetail}
        placeholder="Vehicle type…"
        onChange={e => onVehicleDetailChange(e.target.value)}
        className="w-full px-2.5 py-1 text-[10px] border border-stone-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-300 bg-white text-stone-600 placeholder:text-stone-300 transition-all"
      />
      <div className="relative">
        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-stone-400 pointer-events-none select-none">
          NPR
        </span>
        <input
          type="number"
          min={0}
          value={baseRate || ''}
          placeholder="0"
          onChange={e => onBaseRateChange(parseFloat(e.target.value) || 0)}
          className="w-full pl-9 pr-2 py-1.5 text-xs text-right border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white transition-all"
        />
      </div>
      {totalUsd > 0 ? (
        <div className={cn('text-center border rounded-lg px-2 py-1', isExpired ? 'bg-red-50 border-red-200' : usdCls)}>
          <span className={cn('text-xs font-bold', isExpired ? 'text-red-400 line-through' : '')}>${totalUsd.toLocaleString()}</span>
        </div>
      ) : (
        <div className={cn('text-center border rounded-lg px-2 py-1', emptyUsd)}>
          <span className="text-[10px] text-stone-300">—</span>
        </div>
      )}
    </div>
  );
}

// ── Standard Matrix Cell ───────────────────────────────────────────────────────
function MatrixCell({
  row,
  usdRate,
  isExpired,
  onBaseRateChange,
}: {
  row: TransportRateRow;
  usdRate: number | null;
  isExpired?: boolean;
  onBaseRateChange: (v: number) => void;
}) {
  return (
    <div className="flex flex-col gap-1 min-w-[110px]">
      <div className="relative">
        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-stone-400 pointer-events-none select-none">
          NPR
        </span>
        <input
          type="number"
          min={0}
          value={row.baseRate || ''}
          placeholder="0"
          onChange={e => onBaseRateChange(parseFloat(e.target.value) || 0)}
          className="w-full pl-9 pr-2 py-1.5 text-xs text-right border border-stone-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-300 bg-white transition-all"
        />
      </div>
      {row.totalUsd > 0 ? (
        <div className={cn('text-center border rounded-lg px-2 py-1', isExpired ? 'bg-red-50 border-red-200' : 'bg-emerald-50 border-emerald-200')}>
          <span className={cn('text-xs font-bold', isExpired ? 'text-red-400 line-through' : 'text-emerald-700')}>${row.totalUsd.toLocaleString()}</span>
        </div>
      ) : (
        <div className="text-center bg-stone-50 border border-stone-100 rounded-lg px-2 py-1">
          <span className="text-[10px] text-stone-300">—</span>
        </div>
      )}
    </div>
  );
}