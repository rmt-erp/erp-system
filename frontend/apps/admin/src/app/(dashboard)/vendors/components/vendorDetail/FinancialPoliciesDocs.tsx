'use client';

import React from 'react';
import {
  BadgePercent, CreditCard, Calendar, Layers, Users, Ban, Tag,
  FileText, Check, ShieldCheck, ExternalLink,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Vendor } from '../../../../types/vendor';
import type { PartnerGroupDetail } from '@/lib/api/vendorApi';
import { SectionCard, KV, Chip, ProgressBar, EmptyState, fmtDate } from './Shared';
import { PriceCell } from '@/app/(dashboard)/vendors/components/vendorShared';
import { useIsSales } from '@/hooks/use-is-sales';

// ── Financial Tab ─────────────────────────────────────────────────────────────
export function FinancialTab({ vendor, group }: { vendor: Vendor; group: PartnerGroupDetail | null }) {
  const fitMargin  = Number(group?.fitMargin        ?? 0);
  const gitMargin  = Number(group?.gitMargin        ?? 0);
  const commMargin = Number(group?.commissionMargin ?? 0);

  return (
    <div className="space-y-4">
      {group && (
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: 'FIT Margin', value: `${fitMargin}%`,  cls: 'bg-amber-50 border-amber-200 text-amber-700',   dot: 'bg-amber-500' },
            { label: 'GIT Margin', value: `${gitMargin}%`,  cls: 'bg-blue-50 border-blue-200 text-blue-700',      dot: 'bg-blue-500'  },
            { label: 'Commission', value: `${commMargin}%`, cls: 'bg-violet-50 border-violet-200 text-violet-700', dot: 'bg-violet-500' },
          ].map(c => (
            <div key={c.label} className={cn('rounded-xl border px-4 py-3', c.cls)}>
              <div className="flex items-center gap-1.5 mb-2">
                <span className={cn('w-1.5 h-1.5 rounded-full', c.dot)} />
                <p className="text-[10px] font-semibold uppercase tracking-widest opacity-60">{c.label}</p>
              </div>
              <p className="text-2xl font-bold tabular-nums">{c.value}</p>
            </div>
          ))}
        </div>
      )}

      <SectionCard title="Tax & Registration" icon={<BadgePercent className="w-3.5 h-3.5" />}>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-4">
          <KV label="VAT / PAN Number" value={vendor.vatPan} mono />
          <KV label="Currency" value={vendor.currency} />
          <KV label="Internal Rating" value={
            vendor.internalRating
              ? (
                <span className="text-amber-500 text-base">
                  {'★'.repeat(vendor.internalRating)}
                  <span className="text-slate-200">{'★'.repeat(5 - vendor.internalRating)}</span>
                </span>
              )
              : undefined
          } />
        </div>
        {vendor.tdsApplicable && (
          <div className="mt-4 flex items-center gap-3 px-3 py-2.5 bg-amber-50 border border-amber-200 rounded-lg">
            <BadgePercent className="w-4 h-4 text-amber-600 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-amber-800">TDS Applicable</p>
              <p className="text-[11px] text-amber-600 mt-0.5">
                Rate: <strong>{vendor.tdsRateOverride ?? '(policy default)'}%</strong>
              </p>
            </div>
          </div>
        )}
      </SectionCard>

      <SectionCard title="Bank Details" icon={<CreditCard className="w-3.5 h-3.5" />}>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-4">
          <KV label="Bank Name"      value={vendor.bankName} />
          <KV label="Account Number" value={vendor.accountNumber} mono />
          <KV label="Payment Terms"  value={vendor.paymentTerms} />
        </div>
      </SectionCard>

      <SectionCard title="Contract Period" icon={<Calendar className="w-3.5 h-3.5" />}>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-4">
          <KV label="Start Date" value={fmtDate(vendor.contractStart)} />
          <KV label="End Date"   value={fmtDate(vendor.contractEnd)} />
          <KV label="Duration"   value={
            vendor.contractStart && vendor.contractEnd
              ? (() => {
                  const days = Math.round(
                    (new Date(vendor.contractEnd).getTime() - new Date(vendor.contractStart).getTime()) / 86400000,
                  );
                  return days > 0 ? `${days} days` : '—';
                })()
              : undefined
          } />
        </div>
      </SectionCard>

      {group && (
        <SectionCard title="Partner Group" icon={<Layers className="w-3.5 h-3.5" />}>
          <div className="flex items-center gap-4 p-3 bg-slate-50 rounded-lg border border-slate-200">
            <div
              className="w-10 h-10 rounded-lg flex items-center justify-center text-white text-xs font-bold shrink-0"
              style={{ background: group.color ?? '#6b7280' }}
            >
              {group.code?.slice(0, 2) ?? group.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-800">{group.name}</p>
              {group.description && (
                <p className="text-xs text-slate-500 mt-0.5">{group.description}</p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
              <span className="text-[10px] font-semibold px-2 py-1 rounded border bg-amber-50 border-amber-200 text-amber-700">
                FIT {group.fitMargin}%
              </span>
              <span className="text-[10px] font-semibold px-2 py-1 rounded border bg-blue-50 border-blue-200 text-blue-700">
                GIT {group.gitMargin}%
              </span>
            </div>
          </div>
        </SectionCard>
      )}
    </div>
  );
}

// ── Policies Tab ──────────────────────────────────────────────────────────────
export function PoliciesTab({
  vendor, fitMargin, gitMargin, toUsd, currency,
}: {
  vendor: Vendor; fitMargin: number; gitMargin: number;
  toUsd: (v: number) => number | null; currency: string;
}) {
  const isSales      = useIsSales();   // Sales dept: no markup % shown
  const children     = (vendor.childPricing      ?? []) as any[];
  const paymentConds = ((vendor as any).paymentConditions ?? []) as any[];
  const cancelPols   = (vendor.cancellationPolicy ?? []) as any[];
  const agentP       = (vendor.agentPricing       ?? []) as any[];

  if (!children.length && !paymentConds.length && !cancelPols.length && !agentP.length) {
    return <EmptyState icon={<ShieldCheck className="w-8 h-8" />} text="No policies configured." />;
  }

  const EVENT_LABELS: Record<string, string> = {
    invoice_date: 'Sending Invoice',
    travel_date:  'Travel Date',
  };

  return (
    <div className="space-y-4">
      {/* Child Pricing */}
      {children.length > 0 && (
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-slate-50 border-b border-slate-200">
            <Users className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider flex-1">Child Pricing</span>
            <span className="text-[10px] bg-white border border-slate-200 px-2 py-0.5 rounded text-slate-500">
              {children.length}
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {children.map((b: any, idx: number) => {
              const fitVal  = Number(b.fitValue ?? b.fitPct ?? 0);
              const gitVal  = Number(b.gitValue ?? b.gitPct ?? 0);
              const isFixed = b.chargeType === 'fixed';
              return (
                <div key={idx} className="px-4 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <Users className="w-3.5 h-3.5 text-slate-400" />
                      <span className="text-sm font-medium text-slate-800">{b.label || `Bracket ${idx + 1}`}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-slate-500 bg-slate-50 px-2 py-0.5 rounded border border-slate-200">
                        Age {b.ageFrom}–{b.ageTo}
                      </span>
                      {b.withExtraBed && (
                        <Chip className="bg-slate-100 text-slate-600 border-slate-200">Extra Bed</Chip>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="bg-amber-50 rounded-lg border border-amber-200 px-3 py-2.5">
                      <p className="text-[10px] font-semibold text-amber-500 uppercase tracking-widest mb-1.5">FIT Rate</p>
                      {isFixed && fitVal ? (
                        <PriceCell amount={fitVal} currency={currency} toUsd={toUsd} colorCls="text-amber-700" borderCls="border-amber-200" bgCls="bg-amber-50" />
                      ) : (
                        <p className="text-sm font-semibold text-amber-700">
                          {fitVal ? `${fitVal}% of adult FIT` : '—'}
                        </p>
                      )}
                    </div>
                    <div className="bg-blue-50 rounded-lg border border-blue-200 px-3 py-2.5">
                      <p className="text-[10px] font-semibold text-blue-500 uppercase tracking-widest mb-1.5">GIT Rate</p>
                      {isFixed && gitVal ? (
                        <PriceCell amount={gitVal} currency={currency} toUsd={toUsd} colorCls="text-blue-700" borderCls="border-blue-200" bgCls="bg-blue-50" />
                      ) : (
                        <p className="text-sm font-semibold text-blue-700">
                          {gitVal ? `${gitVal}% of adult GIT` : '—'}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Payment Conditions */}
      {paymentConds.length > 0 && (
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-slate-50 border-b border-slate-200">
            <CreditCard className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider flex-1">Payment Conditions</span>
            <span className="text-[10px] bg-white border border-slate-200 px-2 py-0.5 rounded text-slate-500">
              {paymentConds.length}
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {paymentConds.map((p: any, idx: number) => (
              <div key={idx} className="px-4 py-4">
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-xs font-medium text-slate-700">
                    {EVENT_LABELS[p.event] ?? p.event}
                  </span>
                  {p.note && (
                    <span className="text-[11px] text-slate-400 italic">· {p.note}</span>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { label: 'After Invoice',   value: p.daysAfterInvoice,   cls: 'bg-violet-50 border-violet-200 text-violet-700' },
                    { label: 'Before Check-In', value: p.daysBeforeCheckIn,  cls: 'bg-amber-50 border-amber-200 text-amber-700'   },
                    { label: 'Before Check-Out',value: p.daysBeforeCheckOut, cls: 'bg-sky-50 border-sky-200 text-sky-700'         },
                  ].map(({ label, value, cls }) => (
                    <div key={label} className={cn('rounded-lg border px-3 py-2.5', cls)}>
                      <p className="text-[9px] font-semibold uppercase tracking-widest opacity-60 mb-1">{label}</p>
                      <p className="text-lg font-bold tabular-nums leading-none">
                        {value > 0 ? value : <span className="text-sm opacity-30">—</span>}
                        {value > 0 && <span className="text-xs font-medium ml-1 opacity-50">d</span>}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Cancellation Policy */}
      {cancelPols.length > 0 && (
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-slate-50 border-b border-slate-200">
            <Ban className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider">Cancellation Policy</span>
          </div>
          <div className="divide-y divide-slate-100">
            {cancelPols.map((t: any, idx: number) => {
              const charge = t.chargeValue ?? t.chargePct;
              const isPct  = t.chargeType === 'percent' || t.chargePct != null;
              return (
                <div key={idx} className="flex items-start gap-3 px-4 py-3.5">
                  <div className="w-7 h-7 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center shrink-0 mt-0.5">
                    <Ban className="w-3 h-3 text-red-400" />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-700">
                      Cancel within{' '}
                      <span className="text-red-600 font-semibold">{t.daysBeforeArrival} days</span>
                      {' '}→ charge{' '}
                      <span className="text-red-600 font-semibold">{charge}{isPct ? '%' : ` ${currency}`}</span>
                    </p>
                    {t.note && <p className="text-[11px] text-slate-400 mt-0.5">{t.note}</p>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Agent Pricing */}
      {agentP.length > 0 && (
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 py-2.5 bg-slate-50 border-b border-slate-200">
            <Tag className="w-3.5 h-3.5 text-slate-400" />
            <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider">Agent-Specific Pricing</span>
          </div>
          <div className="divide-y divide-slate-100">
            {agentP.map((ap: any, idx: number) => (
              <div key={idx} className="flex items-center gap-3 px-4 py-3.5">
                <div className="w-7 h-7 rounded-lg bg-violet-50 border border-violet-200 flex items-center justify-center shrink-0">
                  <Users className="w-3 h-3 text-violet-400" />
                </div>
                <span className="font-medium text-slate-800 flex-1 text-sm">{ap.agent || '—'}</span>
                <Chip className="bg-slate-100 text-slate-600 border-slate-200">{ap.currency}</Chip>
                {!isSales && (
                  <span className="text-xs font-semibold text-violet-700 bg-violet-50 px-2 py-1 rounded border border-violet-200">
                    +{ap.markup}%
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Documents Tab ─────────────────────────────────────────────────────────────

// Strip "/api/v1" suffix from the API URL to get the bare server origin,
// then rewrite stored "/uploads/..." paths to the backend's "/static/..." route.
const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? '').replace(/\/api\/v1\/?$/, '');

function toStaticUrl(val: string): string {
  // e.g. "/uploads/vendor/docs/123.png" → "https://api.example.com/static/vendor/docs/123.png"
  const rel = val.replace(/^\/?uploads\//, '');
  return `${API_BASE}/static/${rel}`;
}

export function DocsTab({ vendor }: { vendor: Vendor }) {
  const docs = [
    { key: 'docPanVat',          label: 'PAN / VAT Registration'   },
    { key: 'docCompanyReg',      label: 'Company Registration'      },
    { key: 'docTaxClearance',    label: 'Tax Clearance Certificate' },
    { key: 'docMasterAgreement', label: 'Signed Master Agreement'   },
    { key: 'docBusinessLicense', label: 'Business License'          },
    { key: 'docInsurance',       label: 'Insurance Details'         },
  ] as const;

  const uploaded = docs.filter(d => (vendor as any)[d.key]).length;

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-slate-200 px-4 py-3">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-slate-600">KYC Completion</span>
          <span className={cn(
            'text-xs font-semibold px-2 py-0.5 rounded border',
            uploaded === docs.length
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-amber-50 text-amber-700 border-amber-200',
          )}>
            {uploaded} / {docs.length}
          </span>
        </div>
        <ProgressBar
          value={uploaded}
          max={docs.length}
          colorCls={uploaded === docs.length ? 'bg-emerald-500' : 'bg-amber-500'}
        />
      </div>

      <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
        {docs.map(({ key, label }) => {
          const raw = (vendor as any)[key] as string | null;
          const url = raw ? toStaticUrl(raw) : null;
          return (
            <div key={key} className="flex items-center gap-3.5 px-4 py-4 hover:bg-slate-50/60 transition-colors">
              <div className={cn(
                'w-8 h-8 rounded-lg border flex items-center justify-center shrink-0',
                url
                  ? 'bg-emerald-50 border-emerald-200'
                  : 'bg-slate-50 border-slate-200',
              )}>
                <FileText className={cn('w-3.5 h-3.5', url ? 'text-emerald-500' : 'text-slate-300')} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-slate-700">{label}</p>
                {url && (
                  <p className="text-[10px] text-slate-400 font-mono truncate mt-0.5">
                    {raw!.split('/').pop()?.slice(0, 40)}
                  </p>
                )}
              </div>
              {url ? (
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 rounded-lg hover:bg-emerald-100 transition-colors shrink-0"
                >
                  <Check className="w-3 h-3" /> View
                  <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                </a>
              ) : (
                <span className="text-xs text-slate-400 border border-slate-200 px-2.5 py-1.5 rounded-lg bg-slate-50 shrink-0">
                  Not uploaded
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}