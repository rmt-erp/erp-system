'use client';

import { Truck, Users, AlignLeft, AlertCircle, Clock, Calendar } from 'lucide-react';
import { cn } from '@/lib/utils';

const PT_LABELS: Record<string, string> = {
  FLAT_RATE:     'Flat rate',
  RATE_WITH_KM:  'Rate with km',
  LOCAL_VEHICLE: 'Local vehicle',
  '4WD_VEHICLE': '4WD vehicle',
};

const PT_BADGE: Record<string, string> = {
  FLAT_RATE:     'bg-violet-50 text-violet-700 border-violet-200',
  RATE_WITH_KM:  'bg-amber-50 text-amber-700 border-amber-200',
  LOCAL_VEHICLE: 'bg-sky-50 text-sky-700 border-sky-200',
  '4WD_VEHICLE': 'bg-orange-50 text-orange-700 border-orange-200',
};

interface RateRow {
  id?: string;
  serviceName?: string;
  description?: string | null;
  vehicleTypeId?: string;
  vehicleTypeName?: string;
  vehicleMarkup?: number;
  partnerType?: string;
  baseRate?: number;
  partnerMargin?: number;
  km?: number | null;
  totalUsd?: number;
  validFrom?: string | null;
  validUntil?: string | null;
  perPersonBaseRate?: number;
  perPersonVehicleDetail?: string;
  perPersonTotalUsd?: number;
  reservationBaseRate?: number;
  reservationVehicleDetail?: string;
  reservationTotalUsd?: number;
}

// ── Validity helpers ──────────────────────────────────────────────────────────

type ValidityStatus = 'expired' | 'expiring-soon' | 'valid' | 'no-date';

function getValidityStatus(validUntil: string | null | undefined): ValidityStatus {
  if (!validUntil) return 'no-date';
  const end = new Date(validUntil);
  const now = new Date();
  if (isNaN(end.getTime())) return 'no-date';
  if (end < now) return 'expired';
  if (end.getTime() - now.getTime() <= 14 * 24 * 60 * 60 * 1000) return 'expiring-soon';
  return 'valid';
}

function fmtDate(d: string | null | undefined): string {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('en-US', {
      day: 'numeric', month: 'short', year: 'numeric',
    });
  } catch { return d; }
}

// ── Validity periods ──────────────────────────────────────────────────────────
// Rows with the same service name AND the same valid-from / valid-until form one period
// (= one matrix row). Newest validity first inside each service.

const periodKeyOf = (r: RateRow) =>
  `${r.serviceName ?? 'Unnamed Service'}\u0001${r.validFrom ?? ''}\u0001${r.validUntil ?? ''}`;

interface Period {
  key:         string;
  serviceName: string;
  validFrom:   string | null;
  validUntil:  string | null;
  rows:        RateRow[];
}

function buildPeriods(rates: RateRow[]): Period[] {
  const byName = new Map<string, Period[]>();
  const byKey  = new Map<string, Period>();
  for (const r of rates) {
    const key = periodKeyOf(r);
    let p = byKey.get(key);
    if (!p) {
      const serviceName = r.serviceName ?? 'Unnamed Service';
      p = { key, serviceName, validFrom: r.validFrom ?? null, validUntil: r.validUntil ?? null, rows: [] };
      byKey.set(key, p);
      const list = byName.get(serviceName);
      if (list) list.push(p); else byName.set(serviceName, [p]);
    }
    p.rows.push(r);
  }
  const out: Period[] = [];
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

/** Tag shown only when a service has more than one validity period. */
function periodTag(p: Period, all: Period[]): 'current' | 'upcoming' | 'previous' | null {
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

// ── Validity date display badge ───────────────────────────────────────────────
function ValidityDateBadge({
  validFrom,
  validUntil,
}: {
  validFrom?: string | null;
  validUntil?: string | null;
}) {
  const status = getValidityStatus(validUntil);
  if (!validFrom && !validUntil) return null;

  return (
    <div className={cn(
      'inline-flex items-center gap-1 text-[9px] font-semibold px-1.5 py-0.5 rounded border mt-1',
      status === 'expired'       ? 'bg-red-50 text-red-600 border-red-200' :
      status === 'expiring-soon' ? 'bg-amber-50 text-amber-700 border-amber-200' :
      status === 'valid'         ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                                   'bg-stone-50 text-stone-500 border-stone-200',
    )}>
      <Calendar className="w-2.5 h-2.5 shrink-0" />
      {validFrom && validUntil
        ? `${fmtDate(validFrom)} → ${fmtDate(validUntil)}`
        : validFrom
        ? `From ${fmtDate(validFrom)}`
        : `Until ${fmtDate(validUntil)}`
      }
    </div>
  );
}

const COL_PALETTES = [
  { header: '#4338ca', nprBg: '#eef2ff', nprBorder: '#c7d2fe', usdBg: '#c7d2fe', usdBorder: '#a5b4fc', usdText: '#3730a3' },
  { header: '#b45309', nprBg: '#fffbeb', nprBorder: '#fcd34d', usdBg: '#fde68a', usdBorder: '#f59e0b', usdText: '#78350f' },
  { header: '#065f46', nprBg: '#ecfdf5', nprBorder: '#6ee7b7', usdBg: '#a7f3d0', usdBorder: '#34d399', usdText: '#064e3b' },
  { header: '#9f1239', nprBg: '#fff1f2', nprBorder: '#fecdd3', usdBg: '#fecdd3', usdBorder: '#fb7185', usdText: '#881337' },
  { header: '#0e7490', nprBg: '#ecfeff', nprBorder: '#a5f3fc', usdBg: '#a5f3fc', usdBorder: '#22d3ee', usdText: '#164e63' },
  { header: '#86198f', nprBg: '#fdf4ff', nprBorder: '#e879f9', usdBg: '#f0abfc', usdBorder: '#d946ef', usdText: '#701a75' },
  { header: '#3f6212', nprBg: '#f7fee7', nprBorder: '#bef264', usdBg: '#d9f99d', usdBorder: '#84cc16', usdText: '#365314' },
  { header: '#0369a1', nprBg: '#f0f9ff', nprBorder: '#7dd3fc', usdBg: '#bae6fd', usdBorder: '#38bdf8', usdText: '#0c4a6e' },
] as const;

type ColPalette = typeof COL_PALETTES[number];

function getPalette(idx: number): ColPalette {
  return COL_PALETTES[idx % COL_PALETTES.length];
}

function stickyBg(idx: number) {
  return idx % 2 === 0 ? '#ffffff' : '#f9f9f8';
}

function DescriptionNote({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-1 mt-1.5 max-w-[180px]">
      <AlignLeft className="w-3 h-3 text-stone-300 shrink-0 mt-px" />
      <p className="text-[10px] text-stone-400 leading-relaxed break-words">{text}</p>
    </div>
  );
}

// ── Top-level alert banner ────────────────────────────────────────────────────
function ValidityAlert({ expiredCount, expiringSoonCount }: { expiredCount: number; expiringSoonCount: number }) {
  if (expiredCount === 0 && expiringSoonCount === 0) return null;
  return (
    <div className="space-y-2 mb-2">
      {expiredCount > 0 && (
        <div className="flex items-center gap-2 px-4 py-2.5 bg-red-50 border border-red-200 rounded-xl">
          <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
          <p className="text-xs font-medium text-red-700">
            {expiredCount} service{expiredCount !== 1 ? 's have' : ' has'} expired pricing — update validity dates.
          </p>
        </div>
      )}
      {expiringSoonCount > 0 && (
        <div className="flex items-center gap-2 px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-xl">
          <Clock className="w-4 h-4 text-amber-500 shrink-0" />
          <p className="text-xs font-medium text-amber-700">
            {expiringSoonCount} service{expiringSoonCount !== 1 ? 's are' : ' is'} expiring within 14 days.
          </p>
        </div>
      )}
    </div>
  );
}

export function TransportPricingTab({ rates }: { rates: RateRow[] }) {
  if (!rates || rates.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 border border-dashed border-stone-200 rounded-xl">
        <div className="w-10 h-10 rounded-xl border border-stone-200 bg-stone-50 flex items-center justify-center mb-3">
          <Truck className="w-5 h-5 text-stone-300" />
        </div>
        <p className="text-sm font-medium text-stone-500">No transport pricing configured</p>
        <p className="text-xs text-stone-400 mt-1">Edit this service to add pricing entries.</p>
      </div>
    );
  }

  const localRates    = rates.filter(r => r.partnerType === 'LOCAL_VEHICLE');
  const standardRates = rates.filter(r => r.partnerType !== 'LOCAL_VEHICLE');

  // Expiry counts — one per unique service name. A service with several validity periods is
  // only flagged when none of its periods is still usable (an expired older period is fine).
  const statusesByService = new Map<string, ValidityStatus[]>();
  for (const p of buildPeriods(rates)) {
    const list = statusesByService.get(p.serviceName);
    const st = getValidityStatus(p.validUntil);
    if (list) list.push(st); else statusesByService.set(p.serviceName, [st]);
  }
  let expiredCount = 0;
  let expiringSoonCount = 0;
  statusesByService.forEach(list => {
    if (list.every(st => st === 'expired')) expiredCount++;
    else if (!list.some(st => st === 'valid' || st === 'no-date') && list.includes('expiring-soon')) expiringSoonCount++;
  });

  return (
    <div className="space-y-5">
      <ValidityAlert expiredCount={expiredCount} expiringSoonCount={expiringSoonCount} />
      {localRates.length > 0 && <LocalVehicleMatrix rates={localRates} />}
      {standardRates.length > 0 && <StandardMatrix rates={standardRates} />}
    </div>
  );
}

function LocalVehicleMatrix({ rates }: { rates: RateRow[] }) {
  const periods = buildPeriods(rates);
  const serviceCount = new Set(periods.map(p => p.serviceName)).size;

  return (
    <div className="border border-stone-200 rounded-xl overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 px-4 py-3 bg-stone-50 border-b border-stone-200">
        <Users className="w-3.5 h-3.5 text-sky-500 shrink-0" />
        <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded border', PT_BADGE['LOCAL_VEHICLE'])}>
          {PT_LABELS['LOCAL_VEHICLE']}
        </span>
        <span className="ml-auto text-[10px] text-stone-400">
          {serviceCount} service{serviceCount !== 1 ? 's' : ''} · per person + vehicle reservation
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs min-w-max border-collapse">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-200">
              <th
                rowSpan={2}
                className="text-left px-4 py-3 text-[10px] font-semibold tracking-widest text-stone-400 uppercase sticky left-0 min-w-[220px] border-r border-stone-200 z-10"
                style={{ background: '#f8f7f6' }}
              >
                Service
              </th>
              <th className="px-4 py-2 text-center text-[10px] font-semibold tracking-widest text-sky-600 uppercase min-w-[160px] border-r border-stone-100">
                Per person
                <div className="text-[9px] font-normal text-stone-400 mt-0.5 normal-case tracking-normal">individual rate</div>
              </th>
              <th className="px-4 py-2 text-center text-[10px] font-semibold tracking-widets text-violet-600 uppercase min-w-[160px]">
                Vehicle reservation
                <div className="text-[9px] font-normal text-stone-400 mt-0.5 normal-case tracking-normal">full vehicle hire</div>
              </th>
            </tr>
            <tr className="bg-stone-50/70 border-b border-stone-200">
              <th className="px-4 py-1.5 text-center border-r border-stone-100 text-[9px] font-semibold text-stone-400">
                Base NPR → USD
              </th>
              <th className="px-4 py-1.5 text-center text-[9px] font-semibold text-stone-400">
                Base NPR → USD
              </th>
            </tr>
          </thead>
          <tbody>
            {periods.map((period, sIdx) => {
              const serviceName = period.serviceName;
              const row = period.rows[0];
              const tag = periodTag(period, periods);
              const vs = getValidityStatus(row.validUntil);
              const isExpired      = vs === 'expired';
              const isExpiringSoon = vs === 'expiring-soon';
              const bg = isExpired ? '#fef2f2' : isExpiringSoon ? '#fffbeb' : stickyBg(sIdx);

              return (
                <tr
                  key={period.key}
                  style={{ background: isExpired ? '#fef2f2' : isExpiringSoon ? '#fffbeb' : sIdx % 2 === 0 ? '#ffffff' : '#f9f9f8' }}
                  className="border-b border-stone-100 last:border-0"
                >
                  <td className="px-4 py-3 sticky left-0 border-r border-stone-100 z-10" style={{ background: bg }}>
                    <div className="flex items-start gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-400 shrink-0 mt-1" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className={cn('text-sm font-medium leading-tight break-words max-w-[180px]', isExpired ? 'text-red-700' : 'text-stone-800')}>
                            {serviceName}
                          </p>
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
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className={cn('text-[9px] font-semibold px-1.5 py-0.5 rounded border', PT_BADGE['LOCAL_VEHICLE'])}>
                            {PT_LABELS['LOCAL_VEHICLE']}
                          </span>
                          {Number(row.partnerMargin ?? 0) > 0 && (
                            <span className="text-[9px] text-stone-400">+{row.partnerMargin}% markup</span>
                          )}
                        </div>
                        {tag && <div className="mt-1"><PeriodTag tag={tag} /></div>}
                        {(row.validFrom || row.validUntil) && (
                          <ValidityDateBadge validFrom={row.validFrom} validUntil={row.validUntil} />
                        )}
                        {row.description && <DescriptionNote text={row.description} />}
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 border-r border-stone-100">
                    <LocalDisplayCell
                      baseRate={Number(row.perPersonBaseRate ?? row.baseRate ?? 0)}
                      totalUsd={Math.ceil(Number(row.perPersonTotalUsd ?? row.totalUsd ?? 0))}
                      vehicleDetail={row.perPersonVehicleDetail ?? ''}
                      accentColor="sky"
                      isExpired={isExpired}
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <LocalDisplayCell
                      baseRate={Number(row.reservationBaseRate ?? 0)}
                      totalUsd={Math.ceil(Number(row.reservationTotalUsd ?? 0))}
                      vehicleDetail={row.reservationVehicleDetail ?? ''}
                      accentColor="violet"
                      isExpired={isExpired}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function LocalDisplayCell({
  baseRate, totalUsd, vehicleDetail, accentColor, isExpired,
}: {
  baseRate: number;
  totalUsd: number;
  vehicleDetail: string;
  accentColor: 'sky' | 'violet';
  isExpired?: boolean;
}) {
  const usdCls = isExpired
    ? 'bg-red-50 border-red-200 text-red-400'
    : accentColor === 'sky'
    ? 'bg-sky-50 border-sky-200 text-sky-700'
    : 'bg-violet-50 border-violet-200 text-violet-700';
  const tagCls = accentColor === 'sky'
    ? 'bg-sky-50 border-sky-200 text-sky-600'
    : 'bg-violet-50 border-violet-200 text-violet-600';

  return (
    <div className="flex flex-col gap-1 min-w-[130px]">
      {vehicleDetail && (
        <div className={cn('text-[10px] font-semibold px-2 py-0.5 rounded border w-fit truncate', tagCls)}>
          {vehicleDetail}
        </div>
      )}
      <div className="flex items-center justify-between bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5">
        <span className="text-[10px] font-semibold text-stone-400">NPR</span>
        <span className={cn('text-xs font-medium tabular-nums', isExpired ? 'text-red-400 line-through' : 'text-stone-600')}>
          {baseRate > 0 ? baseRate.toLocaleString() : <span className="text-stone-300">—</span>}
        </span>
      </div>
      {totalUsd > 0 ? (
        <div className={cn('flex items-center justify-between border rounded-lg px-2.5 py-1.5', usdCls)}>
          <span className="text-[10px] font-semibold opacity-60">USD</span>
          <span className={cn('text-sm font-semibold tabular-nums', isExpired && 'line-through')}>
            ${totalUsd.toLocaleString()}
          </span>
        </div>
      ) : (
        <div className="flex items-center justify-center bg-stone-50 border border-stone-100 rounded-lg px-2.5 py-1.5">
          <span className="text-[10px] text-stone-300">—</span>
        </div>
      )}
    </div>
  );
}

function StandardMatrix({ rates }: { rates: RateRow[] }) {
  const periods = buildPeriods(rates);

  const vehicleColMap = new Map<string, { id: string; name: string; markup: number }>();
  for (const r of rates) {
    const id = r.vehicleTypeId ?? r.vehicleTypeName ?? '';
    if (id && !vehicleColMap.has(id)) {
      vehicleColMap.set(id, { id, name: r.vehicleTypeName ?? id, markup: r.vehicleMarkup ?? 0 });
    }
  }
  const vehicleCols = Array.from(vehicleColMap.values());

  const getCell = (period: Period, vehicleId: string) =>
    period.rows.find(r => r.vehicleTypeId === vehicleId || r.vehicleTypeName === vehicleId);

  const serviceCount = new Set(periods.map(p => p.serviceName)).size;
  const types = Array.from(new Set(rates.map(r => r.partnerType ?? 'FLAT_RATE')));

  return (
    <div className="border border-stone-200 rounded-xl overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 px-4 py-3 bg-stone-50 border-b border-stone-200">
        {types.map(t => (
          <span key={t} className={cn('text-[10px] font-semibold px-2 py-0.5 rounded border', PT_BADGE[t] ?? 'bg-stone-50 text-stone-600 border-stone-200')}>
            {PT_LABELS[t] ?? t}
          </span>
        ))}
        <div className="flex items-center gap-1.5 ml-2">
          {vehicleCols.map((vc, colIdx) => {
            const pal = getPalette(colIdx);
            return (
              <span
                key={vc.id}
                className="text-[9px] font-semibold px-2 py-0.5 rounded border"
                style={{ background: pal.nprBg, borderColor: pal.nprBorder, color: pal.header }}
              >
                {vc.name}
              </span>
            );
          })}
        </div>
        <span className="ml-auto text-[10px] text-stone-400">
          {serviceCount} service{serviceCount !== 1 ? 's' : ''} · {vehicleCols.length} vehicle type{vehicleCols.length !== 1 ? 's' : ''}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs min-w-max border-collapse">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-200">
              <th
                rowSpan={2}
                className="text-left px-4 py-3 text-[10px] font-semibold tracking-widest text-stone-400 uppercase sticky left-0 min-w-[220px] border-r border-stone-200 z-10"
                style={{ background: '#f8f7f6' }}
              >
                Service
              </th>
              {vehicleCols.map((vc, colIdx) => {
                const pal = getPalette(colIdx);
                return (
                  <th
                    key={vc.id}
                    className="px-4 py-2 text-center text-[10px] font-semibold tracking-widests uppercase min-w-[140px] border-r border-stone-100 last:border-r-0"
                    style={{ color: pal.header }}
                  >
                    {vc.name}
                    <div className="text-[9px] font-normal mt-0.5 normal-case tracking-normal" style={{ color: pal.usdBorder }}>
                      ×{Number(vc.markup).toFixed(2)} multiplier
                    </div>
                  </th>
                );
              })}
            </tr>
            <tr className="border-b border-stone-200">
              {vehicleCols.map((vc, colIdx) => {
                const pal = getPalette(colIdx);
                return (
                  <th
                    key={vc.id}
                    className="px-4 py-1.5 text-center border-r border-stone-100 last:border-r-0 text-[9px] font-semibold text-stone-400"
                    style={{ background: pal.nprBg }}
                  >
                    Base NPR → USD
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {periods.map((period, sIdx) => {
              const serviceName = period.serviceName;
              const firstRow = getCell(period, vehicleCols[0]?.id ?? '') ?? period.rows[0];
              const pType    = firstRow?.partnerType ?? 'FLAT_RATE';
              const km       = firstRow?.km;
              const margin   = firstRow?.partnerMargin ?? 0;
              const desc     = period.rows.find(r => r.description)?.description ?? null;
              const { validFrom, validUntil } = period;
              const tag      = periodTag(period, periods);
              const vs = getValidityStatus(validUntil);
              const isExpired      = vs === 'expired';
              const isExpiringSoon = vs === 'expiring-soon';
              const bg = isExpired ? '#fef2f2' : isExpiringSoon ? '#fffbeb' : stickyBg(sIdx);

              return (
                <tr
                  key={period.key}
                  style={{ background: isExpired ? '#fef2f2' : isExpiringSoon ? '#fffbeb' : sIdx % 2 === 0 ? '#ffffff' : '#f9f9f8' }}
                  className="border-b border-stone-100 last:border-0"
                >
                  <td className="px-4 py-3 sticky left-0 border-r border-stone-100 z-10" style={{ background: bg }}>
                    <div className="flex items-start gap-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0 mt-1" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className={cn('text-sm font-medium leading-tight break-words max-w-[180px]', isExpired ? 'text-red-700' : 'text-stone-800')}>
                            {serviceName}
                          </p>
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
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className={cn('text-[9px] font-semibold px-1.5 py-0.5 rounded border', PT_BADGE[pType] ?? 'bg-stone-50 text-stone-500 border-stone-200')}>
                            {PT_LABELS[pType] ?? pType}
                          </span>
                          {pType === 'RATE_WITH_KM' && km != null && (
                            <span className="text-[9px] font-medium text-amber-600 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5">
                              {km} km
                            </span>
                          )}
                          {Number(margin) > 0 && (
                            <span className="text-[9px] text-stone-400">+{margin}% markup</span>
                          )}
                        </div>
                        {tag && <div className="mt-1"><PeriodTag tag={tag} /></div>}
                        {(validFrom || validUntil) && (
                          <ValidityDateBadge validFrom={validFrom} validUntil={validUntil} />
                        )}
                        {desc && <DescriptionNote text={desc} />}
                      </div>
                    </div>
                  </td>
                  {vehicleCols.map((vc, colIdx) => {
                    const row = getCell(period, vc.id);
                    const pal = getPalette(colIdx);
                    return (
                      <td key={vc.id} className="px-3 py-2.5 border-r border-stone-100 last:border-r-0">
                        {row
                          ? <StandardPricingCell row={row} palette={pal} isExpired={isExpired} />
                          : <div className="text-center text-stone-300 text-[10px] py-3">—</div>
                        }
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StandardPricingCell({ row, palette, isExpired }: { row: RateRow; palette: ColPalette; isExpired?: boolean }) {
  const base  = Number(row.baseRate ?? 0);
  const total = Math.ceil(Number(row.totalUsd ?? 0));

  return (
    <div className="flex flex-col gap-1 min-w-[120px]">
      {base > 0 ? (
        <div
          className="flex items-center justify-between rounded-lg px-2.5 py-1.5 border"
          style={{ background: palette.nprBg, borderColor: palette.nprBorder }}
        >
          <span className="text-[10px] font-semibold text-stone-400">NPR</span>
          <span className={cn('text-xs font-medium tabular-nums', isExpired ? 'text-red-400 line-through' : 'text-stone-600')}>
            {base.toLocaleString()}
          </span>
        </div>
      ) : (
        <div className="flex items-center justify-center bg-stone-50 border border-stone-100 rounded-lg px-2.5 py-1.5">
          <span className="text-[10px] text-stone-300">no base rate</span>
        </div>
      )}
      {total > 0 ? (
        <div
          className="flex items-center justify-between rounded-lg px-2.5 py-1.5 border"
          style={isExpired
            ? { background: '#fef2f2', borderColor: '#fecaca' }
            : { background: palette.usdBg, borderColor: palette.usdBorder, color: palette.usdText }
          }
        >
          <span className="text-[10px] font-semibold opacity-60">USD</span>
          <span className={cn('text-sm font-semibold tabular-nums', isExpired ? 'text-red-400 line-through' : '')}>
            ${total.toLocaleString()}
          </span>
        </div>
      ) : (
        <div className="flex items-center justify-center bg-stone-50 border border-stone-100 rounded-lg px-2.5 py-1.5">
          <span className="text-[10px] text-stone-300">—</span>
        </div>
      )}
    </div>
  );
}