'use client';

import React, { useState } from 'react';
import { CalendarRange, ChevronRight, Clock, Mountain } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Vendor } from '../../../../types/vendor';
import {
  getValidityStatus, formatValidityRange, type ValidityStatus,
} from '@/app/(dashboard)/vendors/components/vendorShared';

const STATUS_STYLE: Record<Exclude<ValidityStatus, 'unset'>, { label: string; cls: string }> = {
  current:  { label: 'Current',  cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  upcoming: { label: 'Upcoming', cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  expired:  { label: 'Expired',  cls: 'bg-slate-100 text-slate-500 border-slate-200' },
};

const STATUS_ORDER: Record<ValidityStatus, number> = { current: 0, upcoming: 1, expired: 2, unset: 3 };

interface Entry {
  id: string;
  title: string;
  from: string;
  to: string;
  status: ValidityStatus;
  isBase: boolean;
  /** The vendor as it looks for this validity — existing tabs render it unchanged. */
  vendor: Vendor;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  isTrekkingLodge?: boolean;
}

function fmtTime(t?: string | null) {
  if (!t) return '';
  const d = new Date(`1970-01-01T${t}`);
  return isNaN(d.getTime()) ? t : d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

/**
 * Wraps a hotel detail tab (Rates / Meals / Packages). Vendors without extra validities
 * render exactly as before. Otherwise every validity (the base rates + each additional one)
 * is shown in its own collapsible block, titled with its dates and tagged Current / Upcoming / Expired.
 */
export function HotelValidityViews({
  vendor, render,
}: {
  vendor: Vendor;
  render: (v: Vendor) => React.ReactNode;
}) {
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const extra = Array.isArray(vendor.rateValidities) ? vendor.rateValidities : [];

  if (extra.length === 0) return <>{render(vendor)}</>;

  const baseFrom = String(vendor.rateValidityFrom || '').slice(0, 10);
  const baseTo   = String(vendor.rateValidityTo   || '').slice(0, 10);

  const entries: Entry[] = [
    {
      id: 'base',
      title: formatValidityRange(baseFrom, baseTo) || 'Base rates (no validity dates set)',
      from: baseFrom, to: baseTo,
      status: getValidityStatus(baseFrom, baseTo),
      isBase: true,
      vendor,
    },
    ...extra.map((v, i) => ({
      id: v.id || `validity-${i}`,
      title: formatValidityRange(v.validFrom, v.validTo) || `Validity ${i + 1}`,
      from: String(v.validFrom || '').slice(0, 10),
      to: String(v.validTo || '').slice(0, 10),
      status: getValidityStatus(v.validFrom, v.validTo),
      isBase: false,
      // Same vendor, but with this validity's rates swapped in
      vendor: {
        ...vendor,
        roomTypeRates: (v.roomTypeRates ?? []) as any,
        mealExtraServices: (v.mealExtraServices ?? []) as any,
        additionalProducts: (v.additionalProducts ?? []) as any,
        // Activity Supplier / Partner Inbound validities carry their own activity rates / margin entry
        ...(Array.isArray(v.activityVendorRates) ? { activityVendorRates: v.activityVendorRates as any } : {}),
        checkInTime: v.checkInTime ?? null,
        checkOutTime: v.checkOutTime ?? null,
        isTrekkingLodge: !!v.isTrekkingLodge,
      } as Vendor,
      checkInTime: v.checkInTime,
      checkOutTime: v.checkOutTime,
      isTrekkingLodge: !!v.isTrekkingLodge,
    })),
  ];

  // Current first, then upcoming (soonest first), then expired (latest first)
  const sorted = [...entries].sort((a, b) => {
    const so = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    if (so) return so;
    return a.status === 'expired' ? b.from.localeCompare(a.from) : a.from.localeCompare(b.from);
  });

  const hasCurrent = sorted.some(e => e.status === 'current');

  return (
    <div className="space-y-4">
      {sorted.map((e, idx) => {
        const defaultOpen = hasCurrent ? e.status === 'current' : idx === 0;
        const isOpen = overrides[e.id] ?? defaultOpen;
        const tag = e.status === 'unset' ? null : STATUS_STYLE[e.status];
        const hasMeta = !e.isBase && (e.checkInTime || e.checkOutTime || e.isTrekkingLodge);
        return (
          <div key={e.id} className="border border-slate-200 rounded-xl overflow-hidden bg-white">
            <button
              type="button"
              onClick={() => setOverrides(o => ({ ...o, [e.id]: !isOpen }))}
              className="w-full flex items-center gap-2.5 px-4 py-3 bg-slate-50 hover:bg-slate-100 transition-colors text-left"
            >
              <CalendarRange className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="text-sm font-semibold text-slate-800 flex-1 truncate">{e.title}</span>
              {tag && (
                <span className={cn('text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border shrink-0', tag.cls)}>
                  {tag.label}
                </span>
              )}
              <ChevronRight className={cn('w-4 h-4 text-slate-400 transition-transform duration-200 shrink-0', isOpen && 'rotate-90')} />
            </button>
            {isOpen && (
              <div className="p-4 border-t border-slate-200 space-y-4">
                {hasMeta && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {e.checkInTime && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-medium">
                        <Clock className="w-3 h-3" /> Check-in {fmtTime(e.checkInTime)}
                      </span>
                    )}
                    {e.checkOutTime && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 font-medium">
                        <Clock className="w-3 h-3" /> Check-out {fmtTime(e.checkOutTime)}
                      </span>
                    )}
                    {e.isTrekkingLodge && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-100 border border-stone-200 text-stone-600 font-medium">
                        <Mountain className="w-3 h-3" /> Trekking lodge / teahouse
                      </span>
                    )}
                  </div>
                )}
                {render(e.vendor)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}