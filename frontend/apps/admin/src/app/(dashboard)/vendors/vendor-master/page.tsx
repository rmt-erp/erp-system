'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Plus, List, Users2, Search, Building2, Mail, Phone, MapPin, StickyNote, Trash2, Tag, Star, Calendar, CreditCard, Banknote, AlertTriangle, FileText, ShoppingCart, BarChart3, Clock, DollarSign } from 'lucide-react';
import { Button }   from '@/components/ui/button';
import { Input }    from '@/components/ui/input';
import { cn }       from '@/lib/utils';
import { vendorApi, fetchVendorCategories, partnerGroupApi } from '@/lib/api/vendorApi';
import type { Vendor, VendorCategory, CategoryStat } from '../../../types/vendor';
import { AddVendorDialog, PartnerGroupsModal } from '@/components/AddVendorDailog';

// ── Partner group shape (matches backend entity) ──────────────────────────────
interface PartnerGroup {
  id:             string;
  categoryId:     string;
  name:           string;
  color:          string | null;
  description:    string | null;
  baseCommPct:    number;
  payTermsDays:   number;
  creditLimitNpr: number;
  code:           string | null;
  sortOrder:      number;
}

const CAT_META: Record<string, { emoji: string; bg: string }> = {
  'Hotel / Lodge':   { emoji: '🏨', bg: 'bg-sky-50' },
  'Transport':       { emoji: '🚐', bg: 'bg-emerald-50' },
  'Airline':         { emoji: '✈️', bg: 'bg-violet-50' },
  'Guide / Staff':   { emoji: '🧭', bg: 'bg-orange-50' },
  'DMC / Receptive': { emoji: '🌐', bg: 'bg-teal-50' },
  'Activity':        { emoji: '🎯', bg: 'bg-rose-50' },
  'Miscellaneous':   { emoji: '📦', bg: 'bg-stone-100' },
};

// Strip leading emoji from seeded names e.g. "🏨 Hotel / Lodge" → "Hotel / Lodge"
function stripEmoji(name: string): string {
  return name.replace(/^\p{Emoji_Presentation}\s*/u, '').trim();
}

const metaFor = (name: string) =>
  CAT_META[stripEmoji(name)] ?? { emoji: '🏢', bg: 'bg-stone-100' };

function TierBadge({ tier }: { tier: string }) {
  const s: Record<string, string> = {
    Primary:   'bg-blue-100 text-blue-700',
    Secondary: 'bg-amber-100 text-amber-700',
    Tertiary:  'bg-stone-100 text-stone-600',
  };
  return <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded-full leading-none', s[tier] ?? s.Tertiary)}>{tier}</span>;
}

function Stars({ n }: { n: number | null }) {
  if (!n) return null;
  return (
    <span className="text-amber-400 text-[11px] leading-none tracking-tight">
      {'★'.repeat(n)}<span className="text-stone-200">{'★'.repeat(5 - n)}</span>
    </span>
  );
}

// ── Vendor row with checkbox for bulk ────────────────────────────────────────
function VendorRow({ vendor, selected, checked, bulkMode, onSelect, onCheck }: {
  vendor: Vendor; selected: boolean; checked: boolean; bulkMode: boolean;
  onSelect: () => void; onCheck: (v: boolean) => void;
}) {
  const meta = metaFor(vendor.category.name);
  return (
    <div className={cn(
      'flex items-center gap-0 border-b border-stone-100 transition-colors hover:bg-stone-50',
      selected && 'bg-stone-100 border-l-2 border-l-stone-500',
      checked  && 'bg-blue-50',
    )}>
      {bulkMode && (
        <div className="px-3 py-3 flex-shrink-0">
          <input type="checkbox" checked={checked} onChange={e => onCheck(e.target.checked)}
            className="w-4 h-4 accent-stone-900 cursor-pointer rounded" />
        </div>
      )}
      <button onClick={onSelect} className="flex-1 flex items-center gap-3 px-2 py-3 text-left min-w-0">
        <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center text-lg shrink-0 select-none', meta.bg)}>
          {meta.emoji}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-stone-800 truncate leading-snug">{vendor.name}</p>
          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
            <span className="text-[10px] font-mono text-stone-400">{vendor.code}</span>
            {vendor.city && <><span className="text-stone-300 text-[10px]">·</span><span className="text-[10px] text-stone-400">{vendor.city}</span></>}
            <Stars n={vendor.starRating} />
          </div>
        </div>
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <TierBadge tier={vendor.tier} />
          <span className={cn('text-[10px] font-semibold leading-none', vendor.status === 'active' ? 'text-emerald-600' : 'text-red-500')}>
            ● {vendor.status.toUpperCase()}
          </span>
        </div>
      </button>
    </div>
  );
}

function StatCard({ category, count, onClick }: { category: VendorCategory; count: number; onClick: () => void }) {
  const meta = metaFor(category.name);
  return (
    <button onClick={onClick} className={cn('rounded-xl p-5 flex flex-col items-center gap-2 transition-all hover:shadow-md hover:scale-[1.02] active:scale-100', meta.bg)}>
      <span className="text-3xl select-none">{meta.emoji}</span>
      <span className="text-4xl font-bold text-stone-800 leading-none tabular-nums">{count}</span>
      <span className="text-[10px] font-bold tracking-widest text-stone-500 uppercase text-center">{stripEmoji(category.name)}</span>
    </button>
  );
}

// ── Info row helper ──────────────────────────────────────────────────────────
function InfoRow({ label, value, valueClass }: { label: string; value: React.ReactNode; valueClass?: string }) {
  return (
    <div className="flex items-start justify-between py-2.5 border-b border-stone-100 last:border-0">
      <span className="text-sm text-stone-500 flex-shrink-0 w-40">{label}</span>
      <span className={cn("text-sm text-right font-medium text-stone-800 flex-1", valueClass)}>{value}</span>
    </div>
  );
}

function VendorDetail({ vendor }: { vendor: Vendor }) {
  const [activeTab, setActiveTab] = useState<'overview'|'rates'|'documents'|'products'>('overview');

  // ── Fetch partner group to get baseCommPct for the Commission stat ─────────
  const [partnerGroup, setPartnerGroup] = useState<PartnerGroup | null>(null);

  useEffect(() => {
    setPartnerGroup(null);
    if (!vendor.partnerGroupId) return;

    partnerGroupApi.listByCat(vendor.categoryId)
      .then((groups: PartnerGroup[]) => {
        setPartnerGroup(groups.find(g => g.id === vendor.partnerGroupId) ?? null);
      })
      .catch(() => setPartnerGroup(null));
  }, [vendor.id, vendor.partnerGroupId, vendor.categoryId]);

  const meta = metaFor(vendor.category.name);

  // Contract expiry calculation
  const contractEndDate  = vendor.contractEnd ? new Date(vendor.contractEnd) : null;
  const today            = new Date();
  const daysUntilExpiry  = contractEndDate
    ? Math.ceil((contractEndDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
    : null;
  const contractExpired  = daysUntilExpiry !== null && daysUntilExpiry < 0;
  const contractWarning  = daysUntilExpiry !== null && daysUntilExpiry >= 0 && daysUntilExpiry <= 30;

  // Docs uploaded count
  const docsUploaded = [vendor.docPanVat, vendor.docCompanyReg, vendor.docTaxClearance, vendor.docMasterAgreement, vendor.docBusinessLicense].filter(Boolean).length;

  const tabs = [
    { key: 'overview',   label: '📋 Overview' },
    { key: 'rates',      label: '💰 Rates & Pricing' },
    { key: 'documents',  label: `📁 Documents (${docsUploaded}/5)` },
    { key: 'products',   label: `🛒 Products (${(vendor.additionalProducts?.length ?? 0) + (vendor.mealExtraServices?.length ?? 0)})` },
  ] as const;

  return (
    <div className="h-full flex flex-col overflow-hidden bg-stone-50">
      {/* ── Hero Header ─────────────────────────────────────────────────────── */}
      <div className="bg-white border-b border-stone-200 px-6 pt-5 pb-4 flex-shrink-0">
        <div className="flex items-start gap-4">
          {/* Icon */}
          <div className={cn('w-14 h-14 rounded-2xl flex items-center justify-center text-3xl shrink-0 select-none border border-stone-100', meta.bg)}>
            {meta.emoji}
          </div>

          {/* Name + badges */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-xl font-bold text-stone-900 leading-tight">{vendor.name}</h2>
              <span className={cn(
                'text-[11px] font-semibold px-2 py-0.5 rounded-full border',
                vendor.status === 'active'   ? 'bg-emerald-50 text-emerald-700 border-emerald-200' :
                vendor.status === 'pending'  ? 'bg-amber-50  text-amber-700  border-amber-200'  :
                                               'bg-red-50    text-red-600    border-red-200',
              )}>
                ● {vendor.status.toUpperCase()}
              </span>
              {vendor.partnerGroupName && (
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-700 border border-violet-200">
                  {vendor.partnerGroupName}
                </span>
              )}
              {vendor.starRating && (
                <span className="text-amber-400 text-sm leading-none">
                  {'★'.repeat(vendor.starRating)}<span className="text-stone-200">{'★'.repeat(5 - vendor.starRating)}</span>
                </span>
              )}
            </div>

            {/* Sub-badges row */}
            <div className="flex items-center gap-2.5 mt-2 flex-wrap">
              <span className="flex items-center gap-1 text-xs text-stone-500 bg-stone-100 px-2 py-0.5 rounded">
                🏷️ <span className="font-mono font-semibold text-stone-700">{vendor.code}</span>
              </span>
              {vendor.city && (
                <span className="flex items-center gap-1 text-xs text-stone-500 bg-stone-100 px-2 py-0.5 rounded">
                  📍 {vendor.city}
                </span>
              )}
              <span className="flex items-center gap-1 text-xs text-stone-500 bg-stone-100 px-2 py-0.5 rounded">
                🏢 {stripEmoji(vendor.category.name)}
              </span>
              <span className={cn(
                'flex items-center gap-1 text-xs px-2 py-0.5 rounded font-semibold',
                vendor.tier === 'Primary'   ? 'bg-blue-100 text-blue-700' :
                vendor.tier === 'Secondary' ? 'bg-amber-100 text-amber-700' : 'bg-stone-100 text-stone-600',
              )}>
                🛡️ {vendor.tier} Vendor
              </span>
            </div>
          </div>

          {/* Primary Contact — top right */}
          <div className="shrink-0 text-right hidden md:block">
            <p className="text-[10px] font-bold tracking-widest text-stone-400 uppercase mb-1">Primary Contact</p>
            {vendor.contactPerson && <p className="text-sm font-semibold text-stone-800">{vendor.contactPerson}</p>}
            {vendor.position      && <p className="text-xs text-stone-500">{vendor.position}</p>}
            {vendor.phone         && <p className="text-xs text-stone-600 mt-0.5">{vendor.phone}</p>}
            {vendor.email         && <p className="text-xs text-blue-600 hover:underline cursor-pointer">{vendor.email}</p>}
          </div>
        </div>

        {/* ── Stats bar ─────────────────────────────────────────────────────── */}
        <div className="grid grid-cols-6 gap-0 mt-4 border border-stone-200 rounded-xl overflow-hidden bg-stone-50">
          {[
            { icon: BarChart3,  label: 'YTD BOOKINGS',  value: '—' },
            { icon: DollarSign, label: 'YTD SPEND',     value: '—' },
            // Commission comes from partnerGroup.baseCommPct; falls back to '—'
            { icon: Tag,        label: 'COMMISSION',    value: partnerGroup != null ? `${partnerGroup.baseCommPct}%` : '—' },
            { icon: Clock,      label: 'PAY TERMS',     value: vendor.paymentTerms ?? '—' },
            { icon: CreditCard, label: 'CURRENCY',      value: vendor.currency },
            { icon: FileText,   label: 'DOCS UPLOADED', value: `${docsUploaded}/5` },
          ].map(({ icon: Icon, label, value }, i, arr) => (
            <div key={label} className={cn('flex flex-col items-center justify-center py-3 px-2 text-center', i < arr.length - 1 && 'border-r border-stone-200')}>
              <Icon className="w-4 h-4 text-stone-400 mb-1" />
              <p className="text-base font-bold text-stone-800 leading-tight">{value}</p>
              <p className="text-[9px] font-bold tracking-widest text-stone-400 uppercase mt-0.5">{label}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ── Tab bar ──────────────────────────────────────────────────────────── */}
      <div className="bg-white border-b border-stone-200 px-6 flex gap-0 flex-shrink-0">
        {tabs.map(t => (
          <button key={t.key} onClick={() => setActiveTab(t.key)}
            className={cn(
              'px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap',
              activeTab === t.key
                ? 'border-stone-900 text-stone-900'
                : 'border-transparent text-stone-500 hover:text-stone-700',
            )}>
            {t.label}
          </button>
        ))}
      </div>

      {/* ── Tab content ──────────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto px-6 py-5">

        {/* ════ OVERVIEW TAB ════ */}
        {activeTab === 'overview' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">

              {/* Business Information */}
              <div className="bg-white rounded-xl border border-stone-200 p-5">
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-base">🏢</span>
                  <h3 className="text-sm font-semibold text-stone-800">Business Information</h3>
                </div>
                <InfoRow label="Legal Entity"    value={vendor.name} />
                <InfoRow label="Vendor Code"     value={<span className="font-mono">{vendor.code}</span>} />
                <InfoRow label="Category"        value={stripEmoji(vendor.category.name)} />
                <InfoRow label="Region"          value={vendor.city ? `${vendor.city}` : '—'} />
                <InfoRow label="Address"         value={vendor.address ?? '—'} />
                <InfoRow label="Star Rating"     value={
                  vendor.starRating
                    ? <span>{'★'.repeat(vendor.starRating)}<span className="text-stone-200">{'★'.repeat(5 - vendor.starRating)}</span> ({vendor.starRating}-star)</span>
                    : '—'
                } />
                <InfoRow label="Partner Group" value={
                  vendor.partnerGroupName
                    ? <span className="flex items-center justify-end gap-1.5">
                        <span>{vendor.partnerGroupName}</span>
                        {partnerGroup?.baseCommPct != null && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 bg-violet-100 text-violet-700 rounded-full">
                            {partnerGroup.baseCommPct}% comm.
                          </span>
                        )}
                      </span>
                    : '—'
                } />
                <InfoRow label="Primary / Secondary" value={
                  <span className={cn('font-semibold', vendor.tier === 'Primary' ? 'text-blue-600' : 'text-amber-600')}>
                    🛡️ {vendor.tier}
                  </span>
                } />
              </div>

              {/* Contact Details */}
              <div className="bg-white rounded-xl border border-stone-200 p-5">
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-base">📞</span>
                  <h3 className="text-sm font-semibold text-stone-800">Contact Details</h3>
                </div>
                <InfoRow label="Contact Person" value={vendor.contactPerson ?? '—'} />
                <InfoRow label="Position"       value={vendor.position ?? '—'} />
                <InfoRow label="Phone"          value={vendor.phone ?? '—'} />
                <InfoRow label="Email"          value={
                  vendor.email
                    ? <a href={`mailto:${vendor.email}`} className="text-blue-600 hover:underline">{vendor.email}</a>
                    : '—'
                } />
                {vendor.whatsapp && <InfoRow label="WhatsApp" value={vendor.whatsapp} />}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              {/* Tax & Financial */}
              <div className="bg-white rounded-xl border border-stone-200 p-5">
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-base">💳</span>
                  <h3 className="text-sm font-semibold text-stone-800">Tax &amp; Financial</h3>
                </div>
                <InfoRow label="VAT/PAN Number"  value={vendor.vatPan ?? '—'} />
                <InfoRow label="Bank Name"       value={vendor.bankName ?? '—'} />
                <InfoRow label="Account Number"  value={vendor.accountNumber ?? '—'} />
                <InfoRow label="TDS Applicable"  value={
                  vendor.tdsApplicable
                    ? <span className="text-emerald-600 font-semibold">✓ Yes {vendor.tdsRateOverride ? `(${vendor.tdsRateOverride}%)` : ''}</span>
                    : <span className="flex items-center gap-1 text-red-500 font-semibold"><span>✕</span> No</span>
                } />
                <InfoRow label="Currency"        value={vendor.currency} />
                {/* Commission + pay terms from partner group if available */}
                {partnerGroup && (
                  <>
                    <InfoRow label="Commission"   value={`${partnerGroup.baseCommPct}%`} />
                    <InfoRow label="Group Pay Terms" value={`Net ${partnerGroup.payTermsDays} days`} />
                    {partnerGroup.creditLimitNpr > 0 && (
                      <InfoRow label="Credit Limit" value={`NPR ${partnerGroup.creditLimitNpr.toLocaleString()}`} />
                    )}
                  </>
                )}
              </div>

              {/* Contract Terms */}
              <div className="bg-white rounded-xl border border-stone-200 p-5">
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-base">📝</span>
                  <h3 className="text-sm font-semibold text-stone-800">Contract Terms</h3>
                </div>
                <InfoRow label="Contract Start" value={vendor.contractStart ? new Date(vendor.contractStart).toLocaleDateString('en-CA') : '—'} />
                <InfoRow label="Contract End"   value={
                  contractEndDate
                    ? <span className={contractExpired ? 'text-red-600 font-semibold' : contractWarning ? 'text-amber-600 font-semibold' : ''}>
                        {new Date(vendor.contractEnd!).toLocaleDateString('en-CA')}
                      </span>
                    : '—'
                } />
                {daysUntilExpiry !== null && (
                  <div className={cn(
                    'flex items-center gap-2 mt-2 px-3 py-2 rounded-lg text-xs font-semibold',
                    contractExpired ? 'bg-red-50 border border-red-200 text-red-700' :
                    contractWarning ? 'bg-amber-50 border border-amber-200 text-amber-700' :
                    'bg-emerald-50 border border-emerald-200 text-emerald-700',
                  )}>
                    <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                    {contractExpired
                      ? `Contract expired ${Math.abs(daysUntilExpiry)} days ago`
                      : contractWarning
                      ? `Contract expires in ${daysUntilExpiry} days`
                      : `Contract valid — ${daysUntilExpiry} days remaining`}
                  </div>
                )}
                <InfoRow label="Payment Terms"  value={vendor.paymentTerms ?? '—'} />
                <InfoRow label="Internal Rating" value={
                  vendor.internalRating
                    ? <span className="text-amber-400">{'★'.repeat(vendor.internalRating)}<span className="text-stone-200">{'★'.repeat(5 - vendor.internalRating)}</span></span>
                    : '—'
                } />
              </div>
            </div>

            {/* Internal Note */}
            {vendor.notes && (
              <div className="bg-amber-50 rounded-xl border border-amber-200 p-4 flex items-start gap-3">
                <span className="text-lg flex-shrink-0">🔔</span>
                <div>
                  <p className="text-[10px] font-bold tracking-widest text-amber-600 uppercase mb-1">Internal Note</p>
                  <p className="text-sm text-stone-700 whitespace-pre-wrap">{vendor.notes}</p>
                </div>
              </div>
            )}

            <p className="text-[10px] text-stone-400 text-right">
              Added {new Date(vendor.createdAt).toLocaleDateString()} · Updated {new Date(vendor.updatedAt).toLocaleDateString()}
            </p>
          </div>
        )}

        {/* ════ RATES & PRICING TAB ════ */}
        {activeTab === 'rates' && (
          <div className="space-y-4">
            {vendor.roomTypeRates && vendor.roomTypeRates.length > 0 ? (
              vendor.roomTypeRates.map((rt, i) => (
                <div key={i} className="bg-white rounded-xl border border-stone-200 overflow-hidden">
                  <div className="px-4 py-3 bg-stone-50 border-b border-stone-200">
                    <p className="text-sm font-semibold text-stone-800">{rt.roomTypeName}</p>
                  </div>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-stone-100">
                        <th className="text-left px-4 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Tier</th>
                        {Object.keys({ ...(rt.nettPayable ?? {}), ...(rt.fit ?? {}), ...(rt.git ?? {}) }).filter((v, i, a) => a.indexOf(v) === i).map(col => (
                          <th key={col} className="text-center px-3 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">{col}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        { label: 'NETT PAYABLE', data: rt.nettPayable ?? {}, cls: 'text-stone-700' },
                        { label: 'FIT (D1-05)',  data: rt.fit         ?? {}, cls: 'text-amber-600' },
                        { label: 'GIT (06+)',    data: rt.git         ?? {}, cls: 'text-blue-600'  },
                      ].map(({ label, data, cls }) => (
                        <tr key={label} className="border-b border-stone-50">
                          <td className={cn('px-4 py-2 text-[11px] font-bold uppercase', cls)}>{label}</td>
                          {Object.entries(data).map(([col, val]) => (
                            <td key={col} className="px-3 py-2 text-center text-sm text-stone-700">{val || '—'}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))
            ) : (
              <div className="bg-white rounded-xl border border-stone-200 p-8 text-center text-stone-400 text-sm">No room rates configured</div>
            )}
            {vendor.mealExtraServices && vendor.mealExtraServices.length > 0 && (
              <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
                <div className="px-4 py-3 bg-stone-50 border-b border-stone-200">
                  <p className="text-sm font-semibold text-stone-800">Meals &amp; Extra Services</p>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-stone-100">
                      <th className="text-left px-4 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Service</th>
                      <th className="text-center px-3 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Unit</th>
                      <th className="text-center px-3 py-2 text-[10px] font-bold tracking-widest text-amber-500 uppercase">Nett</th>
                      <th className="text-center px-3 py-2 text-[10px] font-bold tracking-widest text-orange-500 uppercase">FIT</th>
                      <th className="text-center px-3 py-2 text-[10px] font-bold tracking-widest text-blue-500 uppercase">GIT</th>
                      <th className="text-center px-3 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Mand.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vendor.mealExtraServices.map((s, i) => (
                      <tr key={i} className="border-b border-stone-50">
                        <td className="px-4 py-2 font-medium text-stone-800">{s.name}</td>
                        <td className="px-3 py-2 text-center text-stone-500">{s.unit}</td>
                        <td className="px-3 py-2 text-center">{s.nettRate != null ? s.nettRate : '—'}</td>
                        <td className="px-3 py-2 text-center">{s.fitRate  != null ? s.fitRate  : '—'}</td>
                        <td className="px-3 py-2 text-center">{s.gitRate  != null ? s.gitRate  : '—'}</td>
                        <td className="px-3 py-2 text-center">{s.mandatory ? '✓' : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ════ DOCUMENTS TAB ════ */}
        {activeTab === 'documents' && (
          <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
            {[
              { key: 'docPanVat',          label: 'PAN / VAT Registration' },
              { key: 'docCompanyReg',      label: 'Company Registration' },
              { key: 'docTaxClearance',    label: 'Tax Clearance Certificate' },
              { key: 'docMasterAgreement', label: 'Signed Master Agreement' },
              { key: 'docBusinessLicense', label: 'Business License' },
            ].map(({ key, label }) => {
              const val = (vendor as any)[key] as string | null;
              return (
                <div key={key} className="flex items-center justify-between px-5 py-4 border-b border-stone-100 last:border-0">
                  <div className="flex items-center gap-3">
                    <div className={cn('w-2 h-2 rounded-full', val ? 'bg-emerald-500' : 'bg-stone-200')} />
                    <span className="text-sm text-stone-700">{label}</span>
                  </div>
                  {val
                    ? <span className="text-xs text-emerald-600 font-medium flex items-center gap-1">✓ Uploaded — {val}</span>
                    : <span className="text-xs text-stone-400">Not uploaded</span>
                  }
                </div>
              );
            })}
          </div>
        )}

        {/* ════ PRODUCTS TAB ════ */}
        {activeTab === 'products' && (
          <div className="space-y-4">
            {/* Meals & Extra Services */}
            {vendor.mealExtraServices && vendor.mealExtraServices.length > 0 && (
              <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
                <div className="px-4 py-3 bg-stone-50 border-b border-stone-200">
                  <p className="text-sm font-semibold text-stone-800">Meals &amp; Extra Services</p>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-stone-100">
                      <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Service</th>
                      <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Unit</th>
                      <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-500 uppercase">Nett</th>
                      <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-orange-500 uppercase">FIT</th>
                      <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-blue-500 uppercase">GIT</th>
                      <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Mand.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vendor.mealExtraServices.map((s, i) => {
                      const nett = s.nettRate ?? (s as any).nett_rate;
                      const fit  = s.fitRate  ?? (s as any).fit_rate;
                      const git  = s.gitRate  ?? (s as any).git_rate;
                      const mand = s.mandatory ?? (s as any).mandatory ?? false;
                      return (
                        <tr key={i} className="border-b border-stone-50 last:border-0">
                          <td className="px-4 py-2.5 font-medium text-stone-800">{s.name ?? '—'}</td>
                          <td className="px-3 py-2.5 text-center text-stone-500">{s.unit ?? '—'}</td>
                          <td className="px-3 py-2.5 text-center text-stone-700">{nett != null ? nett : '—'}</td>
                          <td className="px-3 py-2.5 text-center text-orange-600 font-mono">{fit  != null ? fit  : '—'}</td>
                          <td className="px-3 py-2.5 text-center text-blue-600 font-mono">{git  != null ? git  : '—'}</td>
                          <td className="px-3 py-2.5 text-center">{mand ? <span className="text-emerald-600 font-semibold">✓</span> : <span className="text-stone-300">—</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Additional Products */}
            {vendor.additionalProducts && vendor.additionalProducts.length > 0 && (
              <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
                <div className="px-4 py-3 bg-stone-50 border-b border-stone-200">
                  <p className="text-sm font-semibold text-stone-800">Additional Products &amp; Services</p>
                </div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-stone-100">
                      <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Product</th>
                      <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Unit</th>
                      <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-orange-500 uppercase">FIT Rate</th>
                      <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-blue-500 uppercase">GIT Rate</th>
                      <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Currency</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vendor.additionalProducts.map((p, i) => (
                      <tr key={i} className="border-b border-stone-100 last:border-0">
                        <td className="px-4 py-2.5 font-medium text-stone-800">{p.name ?? (p as any).product_name ?? '—'}</td>
                        <td className="px-3 py-2.5 text-center text-stone-500">{p.unit ?? '—'}</td>
                        <td className="px-3 py-2.5 text-center text-orange-600 font-mono">{p.fitRate ?? (p as any).fit_rate ?? 0}</td>
                        <td className="px-3 py-2.5 text-center text-blue-600 font-mono">{p.gitRate ?? (p as any).git_rate ?? 0}</td>
                        <td className="px-3 py-2.5 text-center text-stone-500">{p.currency ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Empty state */}
            {(!vendor.mealExtraServices || vendor.mealExtraServices.length === 0) &&
             (!vendor.additionalProducts || vendor.additionalProducts.length === 0) && (
              <div className="bg-white rounded-xl border border-stone-200 p-8 text-center text-stone-400 text-sm">
                No products or services configured
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function OverviewPanel({ categories, countMap, onCategoryClick }: {
  categories: VendorCategory[]; countMap: Map<string,number>; onCategoryClick: (id:string)=>void;
}) {
  return (
    <div className="h-full flex flex-col items-center justify-center p-12 gap-10">
      <div className="text-center">
        <div className="text-6xl mb-4 select-none">🏢</div>
        <h2 className="text-3xl font-semibold text-stone-800 tracking-tight">Supplier Network Overview</h2>
        <p className="text-stone-400 mt-2 text-sm max-w-sm mx-auto">Select a vendor from the list to view their profile, rates, and documents.</p>
      </div>
      {categories.length > 0 && (
        <div className="grid grid-cols-3 gap-4 w-full max-w-lg">
          {categories.map(cat => (
            <StatCard key={cat.id} category={cat} count={countMap.get(cat.id) ?? 0} onClick={() => onCategoryClick(cat.id)} />
          ))}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Bulk action bar
// ─────────────────────────────────────────────────────────────────────────────
function BulkBar({ count, onStatus, onGroup, onPriority, onDelete, onExit }: {
  count: number;
  onStatus: () => void;
  onGroup: () => void;
  onPriority: () => void;
  onDelete: () => void;
  onExit: () => void;
}) {
  return (
    <div className="flex items-center gap-2 px-4 py-2.5 bg-stone-900 border-b border-stone-200">
      <span className="text-white text-sm font-semibold mr-1">{count} selected</span>
      <button onClick={onStatus}
        className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-white/10 text-white hover:bg-white/20 transition-colors">
        🚀 Status
      </button>
      <button onClick={onGroup}
        className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-white/10 text-white hover:bg-white/20 transition-colors">
        ⇄ Group
      </button>
      <button onClick={onPriority}
        className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-white/10 text-white hover:bg-white/20 transition-colors">
        ⭐ Priority
      </button>
      <button onClick={onDelete}
        className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-red-500/80 text-white hover:bg-red-500 transition-colors">
        🗑 Delete
      </button>
      <div className="flex-1" />
      <button onClick={onExit}
        className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-white/30 text-white hover:bg-white/10 transition-colors">
        ✕ Exit
      </button>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────────────────────────────────────
export default function VendorsPage() {
  const [vendors,          setVendors]          = useState<Vendor[]>([]);
  const [categories,       setCategories]       = useState<VendorCategory[]>([]);
  const [stats,            setStats]            = useState<CategoryStat[]>([]);
  const [search,           setSearch]           = useState('');
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);
  const [selectedVendor,   setSelectedVendor]   = useState<Vendor | null>(null);
  const [dialogOpen,       setDialogOpen]       = useState(false);
  const [groupsOpen,       setGroupsOpen]       = useState(false);
  const [loading,          setLoading]          = useState(true);
  const [bulkMode,         setBulkMode]         = useState(false);
  const [checkedIds,       setCheckedIds]       = useState<Set<string>>(new Set());

  const loadData = async () => {
    try {
      const [v, s, cats] = await Promise.all([vendorApi.list(), vendorApi.stats(), fetchVendorCategories()]);
      setVendors(v);
      setStats(s);
      setCategories(cats.filter((c: any) => c.isActive));
      // Sync selectedVendor from the fresh list so detail panel shows updated data
      setSelectedVendor(prev => prev ? (v.find((x: any) => x.id === prev.id) ?? prev) : null);
    } finally { setLoading(false); }
  };
  useEffect(() => { loadData(); }, []);

  const countMap = useMemo(() => new Map(stats.map(s => [s.categoryId, s.count])), [stats]);

  const chips = useMemo(() => [
    { id: null, label: 'All', count: vendors.length, emoji: null },
    ...categories.map(cat => ({ id: cat.id, label: stripEmoji(cat.name), count: countMap.get(cat.id) ?? 0, emoji: metaFor(cat.name).emoji })),
  ], [vendors.length, categories, countMap]);

  const filtered = useMemo(() => vendors.filter(v => {
    const matchCat = !activeCategoryId || v.categoryId === activeCategoryId;
    const q = search.toLowerCase();
    const matchSearch = !q || v.name.toLowerCase().includes(q) || v.code.toLowerCase().includes(q) || (v.city ?? '').toLowerCase().includes(q);
    return matchCat && matchSearch;
  }), [vendors, activeCategoryId, search]);

  // Bulk helpers
  const allChecked = filtered.length > 0 && filtered.every(v => checkedIds.has(v.id));
  const toggleAll = () => {
    if (allChecked) setCheckedIds(new Set());
    else setCheckedIds(new Set(filtered.map(v => v.id)));
  };
  const toggleOne = (id: string, v: boolean) => {
    const next = new Set(checkedIds);
    v ? next.add(id) : next.delete(id);
    setCheckedIds(next);
  };
  const exitBulk = () => { setBulkMode(false); setCheckedIds(new Set()); };

  const handleBulkDelete = async () => {
    if (!window.confirm(`Delete ${checkedIds.size} vendors?`)) return;
    await Promise.all([...checkedIds].map(id => vendorApi.remove(id)));
    exitBulk(); loadData();
  };

  const handleBulkStatus = async () => {
    const status = window.prompt('Set status (active/inactive/pending):');
    if (!status) return;
    await Promise.all([...checkedIds].map(id => vendorApi.update(id, { status: status as any })));
    exitBulk(); loadData();
  };

  return (
    <div className="flex h-screen bg-stone-100">
      {/* ── Left pane ── */}
      <div className="w-[360px] shrink-0 flex flex-col border-r border-stone-200 bg-white">
        {/* ── Toolbar ── */}
        {bulkMode && checkedIds.size > 0 ? (
          <BulkBar
            count={checkedIds.size}
            onStatus={handleBulkStatus}
            onGroup={() => {}}
            onPriority={() => {}}
            onDelete={handleBulkDelete}
            onExit={exitBulk}
          />
        ) : (
          <div className="flex items-center gap-2 px-3 py-2.5 bg-white border-b border-stone-200 flex-shrink-0">
            <Button size="sm" className="bg-stone-900 hover:bg-stone-700 text-white text-xs gap-1.5 h-8 flex-1" onClick={() => setDialogOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Add New Vendor
            </Button>
            <Button variant="outline" size="sm" className={cn("gap-1.5 h-8 text-xs px-2.5", bulkMode && "bg-stone-900 text-white hover:bg-stone-700")}
              onClick={() => bulkMode ? exitBulk() : setBulkMode(true)}>
              <List className="h-3.5 w-3.5" /> Bulk
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5 h-8 text-xs px-2.5" onClick={() => setGroupsOpen(true)}>
              <Users2 className="h-3.5 w-3.5" /> Groups
            </Button>
          </div>
        )}
        <div className="px-3 pt-3 pb-2 border-b border-stone-100">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-stone-400" />
            <Input className="pl-8 h-8 text-sm bg-stone-50 border-stone-200" placeholder="Search by name, code or city…"
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 px-3 py-2 border-b border-stone-100">
          {chips.map(chip => {
            const active = chip.id === activeCategoryId;
            return (
              <button key={chip.id ?? '__all__'}
                onClick={() => { setActiveCategoryId(chip.id); setSelectedVendor(null); }}
                className={cn('flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-full border transition-colors',
                  active ? 'bg-stone-900 text-white border-stone-900' : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50')}>
                {chip.emoji && <span className="text-xs">{chip.emoji}</span>}
                {chip.label} {chip.count}
              </button>
            );
          })}
        </div>

        {/* Select all row (bulk mode) */}
        {bulkMode && filtered.length > 0 && (
          <div className="flex items-center gap-3 px-3 py-2 bg-stone-50 border-b border-stone-100">
            <input type="checkbox" checked={allChecked} onChange={toggleAll}
              className="w-4 h-4 accent-stone-900 cursor-pointer rounded" />
            <span className="text-xs text-stone-500">Select all ({filtered.length})</span>
          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center h-24 text-stone-400 text-sm">Loading…</div>
          ) : filtered.length === 0 ? (
            <div className="flex items-center justify-center h-24 text-stone-400 text-sm">No vendors found</div>
          ) : filtered.map(v => (
            <VendorRow
              key={v.id}
              vendor={v}
              selected={selectedVendor?.id === v.id}
              checked={checkedIds.has(v.id)}
              bulkMode={bulkMode}
              onSelect={() => setSelectedVendor(v)}
              onCheck={(val) => toggleOne(v.id, val)}
            />
          ))}
        </div>
      </div>

      {/* ── Right pane ── */}
      <div className="flex-1 overflow-y-auto bg-stone-50">
        {selectedVendor
          ? <VendorDetail vendor={selectedVendor} />
          : <OverviewPanel categories={categories} countMap={countMap}
              onCategoryClick={id => { setActiveCategoryId(id); setSelectedVendor(null); }} />
        }
      </div>

      <AddVendorDialog open={dialogOpen} onOpenChange={setDialogOpen} onSuccess={loadData} />
      <PartnerGroupsModal open={groupsOpen} onClose={() => setGroupsOpen(false)} categories={categories} />
    </div>
  );
}