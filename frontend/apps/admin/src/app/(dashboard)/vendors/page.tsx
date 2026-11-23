'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter, useParams } from 'next/navigation';
import {
  ArrowLeft, Building2, Phone, Mail, MapPin, Star, Hash,
  CreditCard, Calendar, BadgePercent, ShieldCheck, Package,
  Utensils, BedDouble, Users, Ban, Edit3, Trash2, Check,
  AlertCircle, ChevronDown, ChevronUp, ExternalLink,
  TrendingUp, Layers, Tag, Clock, Globe, Wallet,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { vendorApi, partnerGroupApi, type PartnerGroupDetail } from '@/lib/api/vendorApi';
import type { Vendor } from '../../types/vendor';
import { Can } from '@/components/can';
import { usePermission } from '@/hooks/use-permission';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';

// ── Helpers ───────────────────────────────────────────────────────────────────

function calcFIT(nett: number, fitMargin: number): number {
  if (!nett || !fitMargin) return nett;
  return Math.round(nett / (1 - fitMargin / 100));
}
function calcGIT(nett: number, gitMargin: number): number {
  if (!nett || !gitMargin) return nett;
  return Math.round(nett / (1 - gitMargin / 100));
}

function fmt(n: number | null | undefined, currency = 'NPR') {
  if (!n) return '—';
  return `${currency} ${n.toLocaleString()}`;
}

function fmtDate(d: string | null | undefined) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
}

const STATUS_STYLES: Record<string, string> = {
  active:   'bg-emerald-50 text-emerald-700 border-emerald-200 ring-1 ring-emerald-200',
  inactive: 'bg-stone-100 text-stone-500 border-stone-200',
  pending:  'bg-amber-50 text-amber-700 border-amber-200 ring-1 ring-amber-200',
};

const CATEGORY_EMOJI: Record<string, string> = {
  'Hotel / Lodge':   '🏨',
  'Transport':       '🚐',
  'Airline':         '✈️',
  'Guide / Staff':   '🧭',
  'DMC / Receptive': '🌐',
  'Activity Supplier':        '🎯',
  'Partner Inbound': '🤝',
  'Miscellaneous':   '📦',
};

// ── UI primitives ─────────────────────────────────────────────────────────────

function Pill({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn(
      'inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest px-2 py-0.5 rounded-md border',
      className,
    )}>
      {children}
    </span>
  );
}

function Section({
  title, icon, children, collapsible = false, defaultOpen = true, badge,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
  badge?: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="bg-white rounded-2xl border border-stone-200/80 shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={() => collapsible && setOpen(o => !o)}
        className={cn(
          'w-full flex items-center gap-3 px-6 py-4 border-b border-stone-100',
          'bg-gradient-to-r from-stone-50/80 to-white text-left',
          collapsible && 'cursor-pointer hover:bg-stone-50 transition-colors',
          !collapsible && 'cursor-default',
        )}>
        <span className="text-stone-400">{icon}</span>
        <span className="text-sm font-semibold text-stone-800 flex-1">{title}</span>
        {badge}
        {collapsible && (
          open
            ? <ChevronUp className="w-4 h-4 text-stone-400" />
            : <ChevronDown className="w-4 h-4 text-stone-400" />
        )}
      </button>
      {open && <div className="px-6 py-5">{children}</div>}
    </div>
  );
}

function KV({ label, value, mono = false }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="space-y-0.5">
      <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">{label}</p>
      <p className={cn('text-sm text-stone-800', mono && 'font-mono')}>{value || <span className="text-stone-300">—</span>}</p>
    </div>
  );
}

function RateCell({ value, color }: { value: number | null; color: 'amber' | 'blue' | 'stone' }) {
  const styles = {
    amber: 'bg-amber-50 text-amber-700 border-amber-200',
    blue:  'bg-blue-50 text-blue-700 border-blue-200',
    stone: 'bg-stone-50 text-stone-400 border-stone-100',
  };
  return (
    <div className={cn('rounded-lg px-2.5 py-1.5 text-xs font-semibold text-center border', styles[color])}>
      {value ? value.toLocaleString() : '—'}
    </div>
  );
}

// ── Skeleton loader ────────────────────────────────────────────────────────────
function SkeletonBlock({ className }: { className?: string }) {
  return <div className={cn('animate-pulse bg-stone-100 rounded-xl', className)} />;
}

function LoadingSkeleton() {
  return (
    <div className="space-y-5">
      <SkeletonBlock className="h-48" />
      <div className="grid grid-cols-3 gap-4">
        <SkeletonBlock className="h-24" />
        <SkeletonBlock className="h-24" />
        <SkeletonBlock className="h-24" />
      </div>
      <SkeletonBlock className="h-64" />
      <SkeletonBlock className="h-48" />
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function VendorDetailPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [vendor, setVendor] = useState<Vendor | null>(null);
  const [group, setGroup] = useState<PartnerGroupDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const canView   = usePermission('vendors.view');
  const canEdit   = usePermission('vendors.edit');
  const canDelete = usePermission('vendors.delete');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Single endpoint returns vendor + resolved partner group
      const { vendor: v, partnerGroup: g } = await vendorApi.getWithGroup(id);
      setVendor(v);
      setGroup(g);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load vendor.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async () => {
    if (!canDelete) return;
    if (!deleteConfirm) { setDeleteConfirm(true); return; }
    setDeleting(true);
    try {
      await vendorApi.remove(id);
      router.push('/vendors');
    } catch (e: any) {
      setError(e?.message ?? 'Failed to delete vendor.');
      setDeleting(false);
      setDeleteConfirm(false);
    }
  };

  // Derived margin values — from partner group when available
  const fitMargin  = group?.fitMargin        ?? 0;
  const gitMargin  = group?.gitMargin        ?? 0;
  const commMargin = group?.commissionMargin ?? 0;

  if (!canView) {
    return (
      <div className="min-h-screen bg-[#f5f4f0] flex items-center justify-center p-8">
        <AccessDeniedFallback mode="inline" action="view this vendor" />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f5f4f0]">
        <div className="bg-white border-b border-stone-200 px-8 py-4">
          <SkeletonBlock className="h-6 w-48" />
        </div>
        <div className="max-w-4xl mx-auto px-6 py-8">
          <LoadingSkeleton />
        </div>
      </div>
    );
  }

  if (error || !vendor) {
    return (
      <div className="min-h-screen bg-[#f5f4f0] flex items-center justify-center">
        <div className="bg-white rounded-2xl border border-red-200 px-8 py-10 text-center max-w-sm shadow-sm">
          <AlertCircle className="w-10 h-10 text-red-400 mx-auto mb-3" />
          <p className="text-sm font-semibold text-stone-800 mb-1">Failed to load vendor</p>
          <p className="text-xs text-stone-500 mb-5">{error}</p>
          <button onClick={load}
            className="px-5 py-2 bg-slate-900 text-white text-sm rounded-xl hover:bg-slate-700 transition-colors">
            Try again
          </button>
        </div>
      </div>
    );
  }

  const catEmoji = CATEGORY_EMOJI[vendor.category?.name ?? ''] ?? '🏢';
  const currency  = vendor.currency ?? 'NPR';

  // Normalise room type data — support both legacy flat and new seasons[] shape
  const roomTypes: {
    roomTypeName: string;
    seasons: { name: string; dateFrom: string; dateTo: string; nettPayable: Record<string, number> }[];
  }[] = (vendor.roomTypeRates ?? []).map((r: any) => ({
    roomTypeName: r.roomTypeName ?? '',
    seasons: Array.isArray(r.seasons) && r.seasons.length > 0
      ? r.seasons
      : [{ name: 'Default', dateFrom: '', dateTo: '', nettPayable: r.nettPayable ?? {} }],
  }));

  const meals      = vendor.mealExtraServices ?? [];
  const children   = (vendor as any).childPricing ?? [];
  const cancelPols = (vendor.cancellationPolicy ?? []) as any[];

  const docCount = [
    vendor.docPanVat, vendor.docCompanyReg, vendor.docTaxClearance,
    vendor.docMasterAgreement, vendor.docBusinessLicense,
  ].filter(Boolean).length;

  return (
    <div className="min-h-screen bg-[#f5f4f0]">
      {/* ── Sticky top bar ─────────────────────────────────────────────────── */}
      <div className="bg-white border-b border-stone-200 px-6 py-3 flex items-center gap-3 sticky top-0 z-20 shadow-sm">
        <button onClick={() => router.back()}
          className="flex items-center gap-1.5 text-stone-500 hover:text-stone-800 transition-colors text-sm font-medium group shrink-0">
          <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-0.5" /> Back
        </button>
        <div className="w-px h-5 bg-stone-200 shrink-0" />
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-lg shrink-0">{catEmoji}</span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-stone-900 truncate">{vendor.name}</p>
            <p className="text-[10px] text-stone-400 font-mono">{vendor.code}</p>
          </div>
        </div>

        <div className="ml-auto flex items-center gap-2 shrink-0">
          <span className={cn('text-[10px] font-bold px-2.5 py-1 rounded-full border capitalize', STATUS_STYLES[vendor.status])}>
            {vendor.status}
          </span>
          <Can permission="vendors.edit">
            <button
              onClick={() => router.push(`/vendors/${id}/edit`)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-700 transition-colors">
              <Edit3 className="w-3.5 h-3.5" /> Edit
            </button>
          </Can>
          <Can permission="vendors.delete">
            <button
              onClick={handleDelete}
              disabled={deleting}
              className={cn(
                'flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-all',
                deleteConfirm
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'border border-stone-200 text-stone-500 hover:border-red-300 hover:text-red-600 hover:bg-red-50',
              )}>
              {deleting
                ? <span className="w-3.5 h-3.5 border-2 border-current/30 border-t-current rounded-full animate-spin" />
                : <Trash2 className="w-3.5 h-3.5" />}
              {deleteConfirm ? 'Confirm delete' : 'Delete'}
            </button>
          </Can>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-6 py-7 space-y-5">

        {/* ── Hero card ──────────────────────────────────────────────────────── */}
        <div className="bg-white rounded-2xl border border-stone-200/80 shadow-sm overflow-hidden">
          {/* Colour stripe top */}
          <div className="h-1.5 w-full bg-gradient-to-r from-slate-700 via-slate-500 to-slate-300" />

          <div className="px-6 py-6">
            <div className="flex items-start gap-5">
              {/* Avatar */}
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-slate-100 to-slate-200 border border-slate-200 flex items-center justify-center text-3xl shrink-0 shadow-sm">
                {catEmoji}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div>
                    <h1 className="text-xl font-bold text-stone-900 leading-tight">{vendor.name}</h1>
                    {vendor.businessName && (
                      <p className="text-sm text-stone-500 mt-0.5">{vendor.businessName}</p>
                    )}
                    <div className="flex items-center flex-wrap gap-1.5 mt-2">
                      <Pill className="bg-slate-50 text-slate-600 border-slate-200">{vendor.category?.name ?? 'Uncategorised'}</Pill>
                      <Pill className={STATUS_STYLES[vendor.status]}>{vendor.status}</Pill>
                      {vendor.starRating ? (
                        <Pill className="bg-amber-50 text-amber-700 border-amber-200">
                          {'★'.repeat(vendor.starRating)} {vendor.starRating}★
                        </Pill>
                      ) : null}
                      {vendor.tier && (
                        <Pill className="bg-violet-50 text-violet-700 border-violet-200">{vendor.tier}</Pill>
                      )}
                    </div>
                  </div>
                  <div className="font-mono text-xs text-stone-400 bg-stone-50 px-3 py-1.5 rounded-lg border border-stone-200 shrink-0">
                    {vendor.code}
                  </div>
                </div>

                {vendor.description && (
                  <p className="text-sm text-stone-500 mt-3 leading-relaxed max-w-2xl">{vendor.description}</p>
                )}
              </div>
            </div>

            {/* Contact strip */}
            <div className="mt-5 pt-5 border-t border-stone-100 flex items-center flex-wrap gap-5">
              {vendor.contactPerson && (
                <div className="flex items-center gap-2 text-sm text-stone-600">
                  <Users className="w-4 h-4 text-stone-400" />
                  <span>{vendor.contactPerson}</span>
                  {vendor.position && <span className="text-stone-400 text-xs">· {vendor.position}</span>}
                </div>
              )}
              {vendor.phone && (
                <a href={`tel:${vendor.phone}`} className="flex items-center gap-2 text-sm text-stone-600 hover:text-slate-900 transition-colors">
                  <Phone className="w-4 h-4 text-stone-400" /> {vendor.phone}
                </a>
              )}
              {vendor.email && (
                <a href={`mailto:${vendor.email}`} className="flex items-center gap-2 text-sm text-stone-600 hover:text-slate-900 transition-colors">
                  <Mail className="w-4 h-4 text-stone-400" /> {vendor.email}
                </a>
              )}
              {vendor.city && (
                <div className="flex items-center gap-2 text-sm text-stone-500">
                  <MapPin className="w-4 h-4 text-stone-400" /> {vendor.city}
                  {vendor.address && <span className="text-stone-400 text-xs truncate max-w-xs">· {vendor.address}</span>}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── KPI strip ─────────────────────────────────────────────────────── */}
        {group && (
          <div className="grid grid-cols-3 gap-4">
            {[
              {
                label: 'FIT Margin',
                value: `${fitMargin}%`,
                sub: 'Individual traveller',
                icon: <TrendingUp className="w-4 h-4" />,
                color: 'amber',
              },
              {
                label: 'GIT Margin',
                value: `${gitMargin}%`,
                sub: 'Group inclusive tour',
                icon: <Users className="w-4 h-4" />,
                color: 'blue',
              },
              {
                label: 'Commission',
                value: `${commMargin}%`,
                sub: group.name,
                icon: <BadgePercent className="w-4 h-4" />,
                color: 'violet',
              },
            ].map(card => {
              const colorMap: Record<string, string> = {
                amber:  'from-amber-50 to-white border-amber-200 text-amber-700',
                blue:   'from-blue-50 to-white border-blue-200 text-blue-700',
                violet: 'from-violet-50 to-white border-violet-200 text-violet-700',
              };
              const iconMap: Record<string, string> = {
                amber:  'text-amber-500',
                blue:   'text-blue-500',
                violet: 'text-violet-500',
              };
              return (
                <div key={card.label}
                  className={cn('rounded-2xl border bg-gradient-to-br px-5 py-4 shadow-sm', colorMap[card.color])}>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-[10px] font-bold uppercase tracking-widest opacity-70">{card.label}</p>
                    <span className={cn('opacity-60', iconMap[card.color])}>{card.icon}</span>
                  </div>
                  <p className="text-2xl font-bold">{card.value}</p>
                  <p className="text-[10px] opacity-60 mt-0.5 truncate">{card.sub}</p>
                </div>
              );
            })}
          </div>
        )}

        {/* ── Financial & Contract ───────────────────────────────────────────── */}
        <Section title="Financial & Contract" icon={<BadgePercent className="w-4 h-4" />}>
          <div className="grid grid-cols-2 gap-x-8 gap-y-5">
            <KV label="VAT / PAN" value={vendor.vatPan} mono />
            <KV label="Currency" value={vendor.currency} />
            <KV label="Bank Name" value={vendor.bankName} />
            <KV label="Account Number" value={vendor.accountNumber} mono />
            <KV label="Contract Period" value={
              vendor.contractStart && vendor.contractEnd
                ? `${fmtDate(vendor.contractStart)} → ${fmtDate(vendor.contractEnd)}`
                : vendor.contractStart ? `From ${fmtDate(vendor.contractStart)}` : undefined
            } />
            <KV label="Internal Rating" value={
              vendor.internalRating
                ? <span className="text-amber-500">{'★'.repeat(vendor.internalRating)}<span className="text-stone-200">{'★'.repeat(5 - vendor.internalRating)}</span></span>
                : undefined
            } />
            {vendor.tdsApplicable && (
              <div className="col-span-2 flex items-center gap-3 p-3 bg-amber-50 rounded-xl border border-amber-200">
                <BadgePercent className="w-4 h-4 text-amber-600 shrink-0" />
                <p className="text-xs text-amber-800">
                  <strong>TDS Applicable</strong> — Effective rate: <strong>
                    {vendor.tdsRateOverride ?? '(policy default)'}%
                  </strong>
                </p>
              </div>
            )}
          </div>
        </Section>

        {/* ── Partner Group ─────────────────────────────────────────────────── */}
        {group && (
          <Section title="Partner Group" icon={<Layers className="w-4 h-4" />}>
            <div className="flex items-center gap-4 p-4 bg-stone-50 rounded-xl border border-stone-200">
              <div className="w-12 h-12 rounded-xl flex items-center justify-center text-white text-sm font-bold shadow-sm shrink-0"
                style={{ background: group.color ?? '#6b7280' }}>
                {group.code?.slice(0, 2) ?? group.name.slice(0, 2).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-stone-800">{group.name}</p>
                {group.description && <p className="text-xs text-stone-500 mt-0.5">{group.description}</p>}
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                {[
                  { label: 'FIT',  value: group.fitMargin,        cls: 'bg-amber-50 text-amber-700 border-amber-200' },
                  { label: 'GIT',  value: group.gitMargin,        cls: 'bg-blue-50 text-blue-700 border-blue-200' },
                  { label: 'Comm', value: group.commissionMargin, cls: 'bg-violet-50 text-violet-700 border-violet-200' },
                  { label: 'Base', value: group.baseCommPct,      cls: 'bg-stone-100 text-stone-600 border-stone-200' },
                ].map(b => (
                  <span key={b.label} className={cn('text-[10px] font-bold px-2 py-1 rounded-lg border', b.cls)}>
                    {b.label} {b.value}%
                  </span>
                ))}
              </div>
            </div>
          </Section>
        )}

        {/* ── Room Types & Seasonal Rates ───────────────────────────────────── */}
        {roomTypes.length > 0 && (
          <Section
            title="Room Types & Rates"
            icon={<BedDouble className="w-4 h-4" />}
            collapsible
            badge={
              <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                {roomTypes.length} room{roomTypes.length !== 1 ? 's' : ''}
              </span>
            }>
            <div className="space-y-4">
              {roomTypes.map((room, rIdx) => (
                <div key={rIdx} className="border border-stone-200 rounded-xl overflow-hidden">
                  <div className="flex items-center gap-2.5 px-4 py-3 bg-gradient-to-r from-slate-50 to-white border-b border-stone-100">
                    <span className="text-base">🛏️</span>
                    <p className="text-sm font-semibold text-stone-800">{room.roomTypeName}</p>
                    <span className="ml-auto text-[10px] text-stone-400 font-medium">
                      {room.seasons.length} season{room.seasons.length !== 1 ? 's' : ''}
                    </span>
                  </div>

                  {room.seasons.map((season, sIdx) => {
                    const hasAnyNett = Object.values(season.nettPayable ?? {}).some(v => v > 0);
                    return (
                      <div key={sIdx} className={cn('', sIdx < room.seasons.length - 1 && 'border-b border-stone-100')}>
                        {/* Season header */}
                        {(season.name !== 'Default' || room.seasons.length > 1) && (
                          <div className="flex items-center gap-2 px-4 py-2 bg-stone-50/60">
                            <Calendar className="w-3.5 h-3.5 text-stone-400" />
                            <span className="text-xs font-semibold text-stone-600">{season.name}</span>
                            {(season.dateFrom || season.dateTo) && (
                              <span className="text-[10px] text-stone-400 ml-auto">
                                {fmtDate(season.dateFrom)} → {fmtDate(season.dateTo)}
                              </span>
                            )}
                          </div>
                        )}
                        {/* Rate table */}
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-stone-50">
                              <th className="text-left px-4 py-2 text-[10px] font-bold tracking-widest text-stone-400 uppercase w-28">Tier</th>
                              <th className="px-2 py-2 text-[10px] font-bold tracking-widest text-stone-500 uppercase text-center">Net Payable</th>
                              <th className="px-2 py-2 text-[10px] font-bold tracking-widest text-amber-600 uppercase text-center">FIT</th>
                              <th className="px-2 py-2 text-[10px] font-bold tracking-widest text-blue-600 uppercase text-center">GIT</th>
                            </tr>
                          </thead>
                          <tbody>
                            {['Single', 'Double', 'Extra Bed'].map((tier, tIdx) => {
                              const nett = season.nettPayable?.[tier] ?? 0;
                              const fit  = nett ? calcFIT(nett, fitMargin) : 0;
                              const git  = nett ? calcGIT(nett, gitMargin) : 0;
                              return (
                                <tr key={tier} className={cn('last:border-0 border-b border-stone-50', tIdx % 2 ? 'bg-stone-50/30' : 'bg-white')}>
                                  <td className="px-4 py-2 font-semibold text-stone-700">{tier}</td>
                                  <td className="px-2 py-1.5"><RateCell value={nett || null} color="stone" /></td>
                                  <td className="px-2 py-1.5"><RateCell value={fit || null} color={fit ? 'amber' : 'stone'} /></td>
                                  <td className="px-2 py-1.5"><RateCell value={git || null} color={git ? 'blue' : 'stone'} /></td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                        {!hasAnyNett && (
                          <p className="text-center text-[11px] text-stone-300 py-2 italic">No rates entered for this season</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}

              {/* Margin legend */}
              {(fitMargin > 0 || gitMargin > 0) && (
                <div className="flex items-center gap-3 px-1">
                  <span className="text-[10px] text-stone-400">Margins from partner group:</span>
                  <span className="text-[10px] font-semibold text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">FIT {fitMargin}%</span>
                  <span className="text-[10px] font-semibold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">GIT {gitMargin}%</span>
                </div>
              )}
            </div>
          </Section>
        )}

        {/* ── Meals & Extra Services ─────────────────────────────────────────── */}
        {meals.length > 0 ? (
          <Section
            title="Meals & Extra Services"
            icon={<Utensils className="w-4 h-4" />}
            collapsible
            badge={
              <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                {meals.length} service{meals.length !== 1 ? 's' : ''}
              </span>
            }>
            <div className="border border-stone-200 rounded-xl overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-stone-50 border-b border-stone-200">
                    <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Service</th>
                    <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Unit</th>
                    <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-600 uppercase">Net Payable</th>
                    <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-600 uppercase">FIT</th>
                    <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-blue-600 uppercase">GIT</th>
                    <th className="text-center px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-400 uppercase">Mand.</th>
                  </tr>
                </thead>
                <tbody>
                  {meals.map((m: any, idx: number) => {
                    // Recalculate FIT/GIT from nett + current group margins
                    // (in case the stored values were created before the group was assigned)
                    const nett = m.nettRate ?? 0;
                    const fit  = nett ? calcFIT(nett, fitMargin) : (m.fitRate ?? 0);
                    const git  = nett ? calcGIT(nett, gitMargin) : (m.gitRate ?? 0);
                    return (
                      <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/40' : 'bg-white')}>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="text-base">{m.emoji ?? '🍴'}</span>
                            <span className="font-medium text-stone-800">{m.name}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center text-stone-500 text-xs">{m.unit ?? '—'}</td>
                        <td className="px-2 py-2"><RateCell value={nett || null} color="stone" /></td>
                        <td className="px-2 py-2"><RateCell value={fit || null} color={fit ? 'amber' : 'stone'} /></td>
                        <td className="px-2 py-2"><RateCell value={git || null} color={git ? 'blue' : 'stone'} /></td>
                        <td className="px-3 py-2.5 text-center">
                          {m.mandatory
                            ? <span className="w-5 h-5 rounded-full bg-emerald-100 inline-flex items-center justify-center"><Check className="w-3 h-3 text-emerald-600" /></span>
                            : <span className="text-stone-200 text-xs">—</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Section>
        ) : (
          /* ── Empty state for meals ─────────────────────────────────────────── */
          <Section title="Meals & Extra Services" icon={<Utensils className="w-4 h-4" />}>
            <div className="text-center py-8 border-2 border-dashed border-stone-200 rounded-xl">
              <Utensils className="w-6 h-6 text-stone-200 mx-auto mb-2" />
              <p className="text-xs text-stone-400">No meals or services configured.</p>
            </div>
          </Section>
        )}

        {/* ── Child Policy ───────────────────────────────────────────────────── */}
        {children.length > 0 && (
          <Section title="Child Policy" icon={<Users className="w-4 h-4" />} collapsible>
            <div className="space-y-3">
              {children.map((b: any, idx: number) => {
                const fitVal = b.fitValue ?? b.fitPct ?? 0;
                const gitVal = b.gitValue ?? b.gitPct ?? 0;
                return (
                  <div key={idx} className="border border-stone-200 rounded-xl overflow-hidden">
                    <div className="flex items-center gap-3 px-4 py-3 bg-stone-50/70 border-b border-stone-100">
                      <span className="text-base">👦</span>
                      <p className="text-sm font-semibold text-stone-800">
                        {b.label || `Bracket ${idx + 1}`}
                      </p>
                      <span className="ml-auto text-xs text-stone-500">
                        Age {b.ageFrom} – {b.ageTo}
                      </span>
                      {b.withExtraBed && (
                        <Pill className="bg-slate-100 text-slate-600 border-slate-200">Extra Bed</Pill>
                      )}
                    </div>
                    <div className="px-4 py-3">
                      <table className="w-full text-xs">
                        <thead>
                          <tr>
                            <th className="text-left py-1.5 text-[10px] font-bold tracking-wider text-stone-400 uppercase">Tier</th>
                            <th className="text-center py-1.5 text-[10px] font-bold tracking-wider text-stone-500 uppercase">
                              {b.chargeType === 'fixed' ? 'Net Amount' : 'Net %'}
                            </th>
                            <th className="text-center py-1.5 text-[10px] font-bold tracking-wider text-amber-600 uppercase">FIT</th>
                            <th className="text-center py-1.5 text-[10px] font-bold tracking-wider text-blue-600 uppercase">GIT</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="border-t border-stone-50">
                            <td className="py-2 font-semibold text-stone-700">FIT Rate</td>
                            <td className="py-1.5 px-2">
                              <RateCell value={fitVal || null} color="stone" />
                            </td>
                            <td className="py-1.5 px-2" colSpan={2}>
                              <div className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-center border bg-amber-50 text-amber-700 border-amber-200">
                                {fitVal
                                  ? b.chargeType === 'percent'
                                    ? `${fitVal}% of adult FIT`
                                    : calcFIT(fitVal, fitMargin).toLocaleString()
                                  : '—'}
                              </div>
                            </td>
                          </tr>
                          <tr className="border-t border-stone-50">
                            <td className="py-2 font-semibold text-stone-700">GIT Rate</td>
                            <td className="py-1.5 px-2">
                              <RateCell value={gitVal || null} color="stone" />
                            </td>
                            <td className="py-1.5 px-2" colSpan={2}>
                              <div className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-center border bg-blue-50 text-blue-700 border-blue-200">
                                {gitVal
                                  ? b.chargeType === 'percent'
                                    ? `${gitVal}% of adult GIT`
                                    : calcGIT(gitVal, gitMargin).toLocaleString()
                                  : '—'}
                              </div>
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          </Section>
        )}

        {/* ── Cancellation Policy ────────────────────────────────────────────── */}
        {cancelPols.length > 0 && (
          <Section title="Cancellation Policy" icon={<Ban className="w-4 h-4" />} collapsible>
            <div className="space-y-2">
              {cancelPols.map((t: any, idx: number) => (
                <div key={idx} className="flex items-center gap-3 p-3 bg-stone-50 rounded-xl border border-stone-200 text-sm">
                  <div className="w-8 h-8 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                    <Ban className="w-4 h-4 text-red-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-stone-700">
                      Cancel <strong>{t.daysBeforeArrival}</strong> days before arrival →{' '}
                      charge <strong>{t.chargeValue ?? t.chargePct}{t.chargeType === 'percent' ? '%' : ` ${currency}`}</strong>
                    </p>
                    {t.note && <p className="text-[11px] text-stone-400 mt-0.5">{t.note}</p>}
                  </div>
                </div>
              ))}
            </div>
          </Section>
        )}

        {/* ── Agent Pricing ──────────────────────────────────────────────────── */}
        {vendor.agentPricing && vendor.agentPricing.length > 0 && (
          <Section title="Agent-Specific Pricing" icon={<Tag className="w-4 h-4" />} collapsible defaultOpen={false}>
            <div className="space-y-2">
              {vendor.agentPricing.map((ap: any, idx: number) => (
                <div key={idx} className="flex items-center gap-3 p-3 bg-stone-50 rounded-xl border border-stone-200 text-sm">
                  <Users className="w-4 h-4 text-stone-400 shrink-0" />
                  <span className="font-medium text-stone-800 flex-1">{ap.agent || '—'}</span>
                  <Pill className="bg-stone-100 text-stone-600 border-stone-200">{ap.currency}</Pill>
                  <span className="text-xs font-semibold text-violet-700 bg-violet-50 px-2 py-0.5 rounded-md border border-violet-200">
                    +{ap.markup}% markup
                  </span>
                </div>
              ))}
            </div>
          </Section>
        )}

        {/* ── KYC & Compliance ───────────────────────────────────────────────── */}
        <Section
          title="KYC & Compliance"
          icon={<ShieldCheck className="w-4 h-4" />}
          badge={
            <span className={cn(
              'text-[10px] font-bold px-2 py-0.5 rounded-full',
              docCount === 5 ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700',
            )}>
              {docCount}/5 docs
            </span>
          }>
          <div className="divide-y divide-stone-100">
            {[
              { key: 'docPanVat',          label: 'PAN / VAT Registration',   icon: '📄' },
              { key: 'docCompanyReg',      label: 'Company Registration',      icon: '🏢' },
              { key: 'docTaxClearance',    label: 'Tax Clearance Certificate', icon: '✅' },
              { key: 'docMasterAgreement', label: 'Signed Master Agreement',   icon: '📝' },
              { key: 'docBusinessLicense', label: 'Business License',          icon: '🪪' },
            ].map(({ key, label, icon }) => {
              const val = (vendor as any)[key];
              return (
                <div key={key} className="flex items-center justify-between py-3.5">
                  <div className="flex items-center gap-3">
                    <span className="text-lg">{icon}</span>
                    <span className="text-sm text-stone-700">{label}</span>
                  </div>
                  {val ? (
                    <span className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-full">
                      <Check className="w-3 h-3" />
                      {String(val).split('/').pop()?.slice(0, 24)}
                    </span>
                  ) : (
                    <span className="text-xs text-stone-400 border border-stone-200 px-3 py-1.5 rounded-full bg-stone-50">
                      Not uploaded
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </Section>

        {/* ── Metadata footer ────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between text-[11px] text-stone-400 px-1 pb-4">
          <span>Created {fmtDate(vendor.createdAt?.toString())}</span>
          <span>Last updated {fmtDate(vendor.updatedAt?.toString())}</span>
        </div>
      </div>
    </div>
  );
}