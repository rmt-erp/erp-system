'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Plus, X, Trash2, Upload, FileText, Loader2, Phone, Mail,
  Hash, Building2, ChevronRight, Check, User, Users, DollarSign,
  ChevronDown, Shield, Banknote, ExternalLink, AlertCircle, Search,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { apiClient } from '@/lib/api/client';
import { toast } from 'sonner';
import { Can } from '@/components/can';
import { usePermission } from '@/hooks/use-permission';

// ── Types ─────────────────────────────────────────────────────────────────────

interface SelectOption { id: string; name: string; }

interface LicenseEntry {
  id: string;
  type: string;
  number: string;
  expiryDate: string;
}

interface GuideResource {
  url: string;
  name: string;
}

export interface GuideStaffMember {
  id?: string;
  guideName: string;
  contactNumber: string;
  email: string;
  panNo: string;
  bankName: string;
  bankNumber: string;
  bankBranch: string;
  serviceIds: string[];
  licenses: LicenseEntry[];
  resources: GuideResource[];
  roleId: string;
  roleName: string;
}

interface ServiceOption {
  id: string;
  name: string;
  guideStaffRates?: Array<{
    paymentPerDay: number;
    markupPercentage: number;
    baseRateWithMarkup: number;
    totalNpr: number;
    totalUsd: number;
    roleId?: string | null;
    roleName?: string | null;
    numberOGuideDays?: number;
  }> | null;
}

const EMPTY_GUIDE: GuideStaffMember = {
  guideName: '', contactNumber: '', email: '', panNo: '',
  bankName: '', bankNumber: '', bankBranch: '',
  serviceIds: [], licenses: [], resources: [], roleId: '', roleName: '',
};

const LICENSE_TYPE_SUGGESTIONS = ['Tour License', 'Trek License'];

// ── Normalisers ───────────────────────────────────────────────────────────────

function normaliseLicense(raw: any): LicenseEntry {
  return {
    id:         raw.id         ?? raw._id        ?? Math.random().toString(36).slice(2),
    type:       raw.type       ?? raw.licenseType ?? raw.license_type  ?? '',
    number:     raw.number     ?? raw.licenseNo   ?? raw.license_no    ?? raw.licenseNumber ?? raw.license_number ?? '',
    expiryDate: raw.expiryDate ?? raw.expiry_date ?? raw.expirydate    ?? raw.ExpiryDate    ?? '',
  };
}

function normaliseResource(raw: any): GuideResource {
  const url  = raw.url  ?? raw.fileUrl ?? raw.file_url ?? '';
  const name = raw.name ?? raw.fileName ?? raw.file_name
    ?? (url ? url.split('/').pop() ?? 'file' : 'file');
  return { url, name };
}

function formatExpiryDate(dateStr: string | null | undefined): string | null {
  if (!dateStr || dateStr.trim() === '') return null;
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch { return dateStr; }
}

// Used for name / email comparisons: ignores case and extra spaces.
function normaliseText(value: string | null | undefined): string {
  return (value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

// Compares phone numbers by digits only, so "+977 98-1234-5678" and "9812345678" are the same number.
function normalisePhone(value: string | null | undefined): string {
  const digits = (value ?? '').replace(/\D/g, '').replace(/^00/, '');
  return digits.length > 10 && digits.startsWith('977') ? digits.slice(3) : digits;
}

// ── API ───────────────────────────────────────────────────────────────────────

async function fetchGuideStaffMembers(): Promise<GuideStaffMember[]> {
  const r = await apiClient.get<any[]>('/inventory/guide-staff');
  return (r.data ?? []).map((item: any) => ({
    id:            item.id,
    guideName:     item.guideName     ?? item.guide_name     ?? '',
    contactNumber: item.contactNumber ?? item.contact_number ?? '',
    email:         item.email         ?? '',
    panNo:         item.panNo         ?? item.pan_no         ?? '',
    bankName:      item.bankName      ?? item.bank_name      ?? '',
    bankNumber:    item.bankNumber    ?? item.bank_number    ?? '',
    bankBranch:    item.bankBranch    ?? item.bank_branch    ?? '',
    serviceIds:    Array.isArray(item.serviceIds) ? item.serviceIds : Array.isArray(item.service_ids) ? item.service_ids : [],
    roleId:        item.roleId        ?? item.role_id        ?? '',
    roleName:      item.roleName      ?? item.role_name      ?? '',
    licenses:      Array.isArray(item.licenses)  ? item.licenses.map(normaliseLicense)  : [],
    resources:     Array.isArray(item.resources) ? item.resources.map(normaliseResource) : [],
  }));
}

async function createGuideStaffMember(data: GuideStaffMember): Promise<GuideStaffMember> {
  const r = await apiClient.post<GuideStaffMember>('/inventory/guide-staff', data);
  return r.data;
}

async function updateGuideStaffMember(id: string, data: GuideStaffMember): Promise<GuideStaffMember> {
  const r = await apiClient.patch<GuideStaffMember>(`/inventory/guide-staff/${id}`, data);
  return r.data;
}

async function deleteGuideStaffMember(id: string): Promise<void> {
  await apiClient.delete(`/inventory/guide-staff/${id}`);
}

async function uploadGuideResources(files: File[]): Promise<string[]> {
  const form = new FormData();
  files.forEach(f => form.append('files', f));
  const r = await apiClient.post<any>('/inventory/upload/person-resource/guide-staff', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  const data = r.data;
  if (Array.isArray(data?.urls) && data.urls.length > 0) return data.urls;
  if (typeof data?.url === 'string' && data.url) return [data.url];
  if (typeof data === 'string' && data) return [data];
  throw new Error('Upload succeeded but no URLs were returned.');
}

// Backend caps /services at 200 per page (see service.service.ts). We loop
// pages — same contract the Service Master page (serviceApi.list) relies on
// { data, total, page, limit } — until everything matching the filters is in.
const SERVICES_PAGE_LIMIT = 200;

async function fetchAllServicesPaginated(params?: Record<string, string>): Promise<any[]> {
  const all: any[] = [];
  let page = 1;
  // Safety cap so an unexpected backend response can't loop forever.
  for (let i = 0; i < 50; i++) {
    const r = await apiClient.get<any>('/services', { params: { ...params, page, limit: SERVICES_PAGE_LIMIT } });
    const data: any[] = Array.isArray(r.data) ? r.data : (Array.isArray(r.data?.data) ? r.data.data : []);
    const total: number = typeof r.data?.total === 'number' ? r.data.total : all.length + data.length;
    all.push(...data);
    if (data.length === 0 || all.length >= total) break;
    page += 1;
  }
  return all;
}

// Resolves the "Guide / Staff" vendor-category id — same source the Service
// Master page uses (fetchServiceCategories / /inventory/vendor-categories) —
// so we can filter server-side via categoryId instead of pulling every
// service across every category down to the browser.
async function fetchGuideStaffCategoryId(): Promise<string | null> {
  try {
    const r = await apiClient.get<any[]>('/inventory/vendor-categories');
    const cats = Array.isArray(r.data) ? r.data : [];
    const guideCat = cats.find((c: any) => {
      const n = (c.name ?? '').toLowerCase().trim();
      return n === 'guide / staff' || n === 'guide/staff' || n === 'guide staff';
    });
    return guideCat?.id ?? null;
  } catch {
    return null;
  }
}

async function fetchAllServices(): Promise<ServiceOption[]> {
  try {
    const raw = await fetchAllServicesPaginated();
    return raw.map((s: any) => ({
      id: s.id, name: s.name,
      guideStaffRates: s.guideStaffRates ?? s.guide_staff_rates ?? null,
    }));
  } catch { return []; }
}

// All services under the Guide / Staff category, fetched server-side-filtered
// and fully paginated — scales to however many guide services exist.
async function fetchAllGuideServices(): Promise<ServiceOption[]> {
  try {
    const categoryId = await fetchGuideStaffCategoryId();
    const raw = categoryId
      ? await fetchAllServicesPaginated({ categoryId })
      : (await fetchAllServicesPaginated()).filter((s: any) => {
          const n = (s.category?.name ?? '').toLowerCase().trim();
          return n === 'guide / staff' || n === 'guide/staff' || n === 'guide staff';
        });
    return raw.map((s: any) => ({
      id: s.id, name: s.name,
      guideStaffRates: s.guideStaffRates ?? s.guide_staff_rates ?? null,
    }));
  } catch { return []; }
}

// ── Shared primitives ─────────────────────────────────────────────────────────

function SectionLabel({ icon: Icon, label }: { icon: React.ElementType; label: string }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <Icon className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{label}</span>
    </div>
  );
}

const fieldCls = 'w-full text-sm text-slate-800 placeholder:text-slate-300 bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-slate-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-100 rounded-lg px-3 py-2 transition-all disabled:opacity-50';
const labelCls = 'text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1.5';

// ── License Row ───────────────────────────────────────────────────────────────

function LicenseRow({
  entry, onChange, onRemove, allLicenses,
}: {
  entry: LicenseEntry;
  onChange: (id: string, fields: Partial<LicenseEntry>) => void;
  onRemove: (id: string) => void;
  allLicenses: LicenseEntry[];
}) {
  const existingTypes = Array.from(new Set(allLicenses.map(l => l.type).filter(Boolean)));
  const allTypes = Array.from(new Set([...LICENSE_TYPE_SUGGESTIONS, ...existingTypes]));

  return (
    <div className="grid grid-cols-[1fr_1fr_1fr_32px] gap-2 items-end p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
      <div>
        <label className={labelCls}>License Type</label>
        <input
          list={`license-types-${entry.id}`}
          value={entry.type ?? ''}
          onChange={e => onChange(entry.id, { type: e.target.value })}
          placeholder="e.g. Tour License"
          className={fieldCls}
        />
        <datalist id={`license-types-${entry.id}`}>
          {allTypes.map(t => <option key={t} value={t} />)}
        </datalist>
      </div>
      <div>
        <label className={labelCls}>License Number</label>
        <input
          value={entry.number ?? ''}
          onChange={e => onChange(entry.id, { number: e.target.value })}
          placeholder="e.g. TL-12345"
          className={fieldCls}
        />
      </div>
      <div>
        <label className={labelCls}>Expiry Date</label>
        <input
          type="date"
          value={entry.expiryDate ?? ''}
          onChange={e => onChange(entry.id, { expiryDate: e.target.value })}
          className={fieldCls}
        />
      </div>
      <button
        type="button"
        onClick={() => onRemove(entry.id)}
        className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-red-500 hover:bg-red-50 transition-all self-end"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

// ── Service Pricing Panel ─────────────────────────────────────────────────────

function ServicePricingPanel({ serviceIds }: { serviceIds: string[] }) {
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [usdRate,  setUsdRate]  = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const all = await fetchAllServices();
        if (!cancelled) setServices(all);
        const fyRes = await apiClient.get<any[]>('/settings/fiscal-years').catch(() => ({ data: [] }));
        const fiscalYears = Array.isArray(fyRes.data) ? fyRes.data : [];
        const bestFY = fiscalYears.find((fy: any) => fy.isActive && !fy.isClosed)
          ?? fiscalYears.find((fy: any) => !fy.isClosed)
          ?? fiscalYears.sort((a: any, b: any) => new Date(b.startDateAd).getTime() - new Date(a.startDateAd).getTime())[0];
        if (bestFY) {
          const currRes = await apiClient.get<any[]>('/settings/currency', { params: { fiscalYearId: bestFY.id } }).catch(() => ({ data: [] }));
          const currencies = Array.isArray(currRes.data) ? currRes.data : [];
          const usd = currencies.find((c: any) => String(c.code ?? '').toUpperCase() === 'USD');
          if (!cancelled) setUsdRate(usd?.currentRateToNpr ? Number(usd.currentRateToNpr) : null);
        }
      } catch { } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  const assignedServices  = services.filter(s => serviceIds.includes(s.id));
  const servicesWithRates = assignedServices.filter(s => s.guideStaffRates && s.guideStaffRates.length > 0);

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-3 text-xs text-slate-400">
        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading service rates…
      </div>
    );
  }

  if (assignedServices.length === 0) {
    return <p className="text-xs text-slate-400 italic py-2">No assigned services found.</p>;
  }

  if (servicesWithRates.length === 0) {
    return (
      <div className="space-y-1.5">
        {assignedServices.map(svc => (
          <div key={svc.id} className="flex items-center gap-2 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="text-xs font-medium text-slate-600 flex-1">{svc.name}</span>
            <span className="text-[10px] text-slate-400">No rates configured</span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {servicesWithRates.map(svc => {
        const rates    = svc.guideStaffRates!;
        const totalNpr = rates.reduce((s, r) => s + (r.totalNpr ?? 0), 0);
        const totalUsd = rates.reduce((s, r) => s + (r.totalUsd ?? 0), 0);

        return (
          <div key={svc.id} className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-50 border-b border-slate-100">
              <span className="text-xs font-semibold text-slate-700">{svc.name}</span>
              {usdRate && <span className="text-[10px] text-slate-400 tabular-nums">1 USD = NPR {usdRate.toLocaleString()}</span>}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[380px]">
                <thead>
                  <tr className="bg-white border-b border-slate-100">
                    <th className="text-left px-3.5 py-2 text-[10px] font-bold tracking-widest text-slate-400 uppercase">Role</th>
                    <th className="text-right px-3.5 py-2 text-[10px] font-bold tracking-widest text-slate-400 uppercase">Base/Day</th>
                    <th className="text-right px-3.5 py-2 text-[10px] font-bold tracking-widest text-amber-600 uppercase">w/ Markup</th>
                    <th className="text-right px-3.5 py-2 text-[10px] font-bold tracking-widest text-slate-400 uppercase">Markup%</th>
                    {usdRate && <th className="text-right px-3.5 py-2 text-[10px] font-bold tracking-widest text-emerald-600 uppercase">Total USD</th>}
                  </tr>
                </thead>
                <tbody>
                  {rates.map((row, idx) => (
                    <tr key={idx} className={cn('border-b border-slate-50 last:border-0 hover:bg-slate-50/60', idx % 2 ? 'bg-slate-50/30' : 'bg-white')}>
                      <td className="px-3.5 py-2.5 font-semibold text-slate-700">{row.roleName || '—'}</td>
                      <td className="px-3.5 py-2.5 text-right text-slate-500 tabular-nums">NPR {Number(row.paymentPerDay).toLocaleString()}</td>
                      <td className="px-3.5 py-2.5 text-right">
                        <span className="font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-0.5 tabular-nums">
                          NPR {Math.round(row.baseRateWithMarkup ?? 0).toLocaleString()}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right text-slate-400 tabular-nums">{row.markupPercentage ?? 0}%</td>
                      {usdRate && (
                        <td className="px-3.5 py-2.5 text-right">
                          <span className="font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-0.5 tabular-nums">
                            ${(row.totalUsd ?? 0).toLocaleString()}
                          </span>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {rates.length > 1 && (
              <div className="flex items-center justify-between px-4 py-2.5 bg-slate-900">
                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Total · {rates.length} rates</span>
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <p className="text-[10px] text-slate-500 font-semibold uppercase tracking-widest">NPR</p>
                    <p className="text-xs font-bold text-amber-300 tabular-nums">{Math.round(totalNpr).toLocaleString()}</p>
                  </div>
                  {usdRate && <>
                    <div className="w-px h-6 bg-slate-700" />
                    <div className="text-right">
                      <p className="text-[10px] text-slate-500 font-semibold uppercase tracking-widest">USD</p>
                      <p className="text-xs font-bold text-emerald-300 tabular-nums">${totalUsd.toLocaleString()}</p>
                    </div>
                  </>}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Service Multi-Select Dropdown ─────────────────────────────────────────────
// Closed by default. Opens into a searchable checklist so picking from a large
// pool of Guide / Staff services doesn't mean scrolling a giant always-open list.

function ServiceMultiSelect({
  services, loading, selectedIds, onToggle, disabled,
}: {
  services: SelectOption[];
  loading: boolean;
  selectedIds: string[];
  onToggle: (id: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [open]);

  useEffect(() => { if (!open) setSearch(''); }, [open]);

  const filtered = services.filter(s => s.name.toLowerCase().includes(search.toLowerCase()));
  const selected = services.filter(s => selectedIds.includes(s.id));

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(o => !o)}
        className={cn(
          'w-full flex items-center justify-between gap-2 px-4 py-2.5 rounded-xl border text-left transition-all disabled:opacity-50',
          open ? 'border-slate-400 bg-white ring-2 ring-slate-100' : 'border-slate-200 bg-white hover:border-slate-300',
        )}
      >
        <span className="flex-1 min-w-0 truncate">
          {selectedIds.length === 0 ? (
            <span className="text-sm text-slate-400">{loading ? 'Loading services…' : 'Select services…'}</span>
          ) : (
            <span className="text-sm font-medium text-slate-900">
              Select Service
            </span>
          )}
        </span>
        {loading
          ? <Loader2 className="w-3.5 h-3.5 text-slate-300 animate-spin shrink-0" />
          : <ChevronDown className={cn('w-4 h-4 text-slate-400 transition-transform shrink-0', open && 'rotate-180')} />}
      </button>

      {open && (
        <div className="absolute z-30 mt-1.5 w-full bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
          <div className="p-2 border-b border-slate-100">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
              <input
                autoFocus
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search services…"
                className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-200 focus:border-slate-400"
              />
            </div>
          </div>
          <div className="max-h-60 overflow-y-auto p-1.5">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading services…
              </div>
            ) : filtered.length === 0 ? (
              <div className="flex items-center gap-2 px-3 py-4 text-xs text-slate-400">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 text-slate-300" strokeWidth={1.75} />
                {search ? 'No services match your search.' : 'No Guide / Staff services found.'}
              </div>
            ) : (
              filtered.map(svc => {
                const checked = selectedIds.includes(svc.id);
                return (
                  <button
                    key={svc.id}
                    type="button"
                    onClick={() => onToggle(svc.id)}
                    className={cn(
                      'w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-left transition-colors',
                      checked ? 'bg-slate-50' : 'hover:bg-slate-50',
                    )}
                  >
                    <span className={cn('w-4 h-4 rounded border-2 flex items-center justify-center shrink-0', checked ? 'bg-slate-900 border-slate-900' : 'border-slate-300')}>
                      {checked && <Check className="w-2.5 h-2.5 text-white" />}
                    </span>
                    <span className={cn('text-sm flex-1 truncate', checked ? 'font-medium text-slate-900' : 'text-slate-600')}>{svc.name}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}

      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2">
          {selected.map(svc => (
            <span key={svc.id} className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-600">
              {svc.name}
              {!disabled && (
                <button type="button" onClick={() => onToggle(svc.id)} className="text-slate-400 hover:text-red-500">
                  <X className="w-3 h-3" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Guide Form Drawer ─────────────────────────────────────────────────────────

function GuideFormDrawer({
  open, onClose, initial, onSaved, existingGuides,
}: {
  open: boolean; onClose: () => void;
  initial: GuideStaffMember | null; onSaved: () => void;
  existingGuides: GuideStaffMember[];
}) {
  const canManageA = usePermission('inventory.lookups.guideStaff.manage');
  const canManageFromSettings = usePermission('settings.manage');
  const canManage = canManageA || canManageFromSettings;
  const [form, setForm] = useState<GuideStaffMember>({ ...EMPTY_GUIDE });
  const [guideServices, setGuideServices] = useState<SelectOption[]>([]);
  const [guideServicesLoading, setGuideServicesLoading] = useState(false);
  const [pending, setPending] = useState(false);
  const [resourceUploading, setResourceUploading] = useState(false);
  const fileRef   = useRef<HTMLInputElement>(null);
  const [formKey, setFormKey] = useState(0);
  const prevIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setGuideServicesLoading(true);
    fetchAllGuideServices()
      .then(svcs => { if (!cancelled) setGuideServices(svcs.map(s => ({ id: s.id, name: s.name }))); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setGuideServicesLoading(false); });
    return () => { cancelled = true; };
  }, [open]);

  useEffect(() => {
    const newId = initial?.id ?? null;
    if (newId === prevIdRef.current) return;
    prevIdRef.current = newId;
    if (initial) {
      setForm({
        ...EMPTY_GUIDE, ...initial,
        serviceIds: Array.isArray(initial.serviceIds) ? [...initial.serviceIds] : [],
        licenses:   Array.isArray(initial.licenses)   ? initial.licenses.map(normaliseLicense)  : [],
        resources:  Array.isArray(initial.resources)  ? initial.resources.map(normaliseResource) : [],
      });
    } else {
      setForm({ ...EMPTY_GUIDE });
    }
    setFormKey(k => k + 1);
  }, [initial]);

  if (!open) return null;

  // Duplicate checks apply only while creating, not while editing.
  const nameKey  = normaliseText(form.guideName);
  const emailKey = normaliseText(form.email);
  const emailMatch = !initial && emailKey
    ? existingGuides.find(g => normaliseText(g.email) === emailKey)
    : undefined;
  const nameMatch = !initial && nameKey
    ? existingGuides.find(g => normaliseText(g.guideName) === nameKey)
    : undefined;
  // A shared phone number only warns, the guide can still be created. Very short input is not compared.
  const phoneKey = normalisePhone(form.contactNumber);
  const phoneMatches = !initial && phoneKey.length >= 7
    ? existingGuides.filter(g => normalisePhone(g.contactNumber) === phoneKey)
    : [];

  const set = (key: keyof GuideStaffMember) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm(f => ({ ...f, [key]: e.target.value }));

  const toggleService = (id: string) =>
    setForm(f => ({
      ...f,
      serviceIds: f.serviceIds.includes(id) ? f.serviceIds.filter(x => x !== id) : [...f.serviceIds, id],
    }));

  const addLicense = () =>
    setForm(f => ({ ...f, licenses: [...f.licenses, { id: Math.random().toString(36).slice(2), type: '', number: '', expiryDate: '' }] }));

  const updateLicense = (id: string, fields: Partial<LicenseEntry>) =>
    setForm(f => ({ ...f, licenses: f.licenses.map(l => l.id === id ? { ...l, ...fields } : l) }));

  const removeLicense = (id: string) =>
    setForm(f => ({ ...f, licenses: f.licenses.filter(l => l.id !== id) }));

  const handleResourceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setResourceUploading(true);
    try {
      const urls = await uploadGuideResources(files);
      setForm(f => ({
        ...f,
        resources: [...f.resources, ...urls.map(url => ({ url, name: decodeURIComponent(url.split('/').pop() ?? 'file') }))],
      }));
      toast.success(`${urls.length} file${urls.length > 1 ? 's' : ''} uploaded`);
    } catch (err) {
      toast.error('Upload failed');
    } finally {
      setResourceUploading(false);
      if (e.target) e.target.value = '';
    }
  };

  const removeResource = (idx: number) =>
    setForm(f => ({ ...f, resources: f.resources.filter((_, i) => i !== idx) }));

  const handleSubmit = async () => {
    if (!canManage || !form.guideName.trim() || emailMatch) return;
    setPending(true);
    try {
      const cleanedLicenses  = form.licenses.filter(l => (l.type ?? '').trim() !== '' || (l.number ?? '').trim() !== '');
      const cleanedResources = form.resources.filter(r => (r.url ?? '').trim() !== '');
      const { id: _formId, ...formWithoutId } = form as any;
      const payload: GuideStaffMember = { ...formWithoutId, licenses: cleanedLicenses as any, resources: cleanedResources };
      if (initial?.id) { await updateGuideStaffMember(initial.id, payload); toast.success('Guide updated'); }
      else {
        await createGuideStaffMember(payload);
        toast.success('Guide created');
        setForm({ ...EMPTY_GUIDE }); // so the next "Add" starts with a blank form
      }
      onSaved(); onClose();
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : 'Failed to save guide');
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 bg-slate-900/30 backdrop-blur-[2px] z-40" onClick={onClose} />
      <div className="fixed inset-y-0 right-0 w-full max-w-[480px] bg-white shadow-2xl z-50 flex flex-col border-l border-slate-200">

        {/* Header */}
        <div className="flex items-center gap-3.5 px-6 py-5 border-b border-slate-100 shrink-0">
          <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
            <User className="w-4.5 h-4.5 text-slate-600" strokeWidth={1.75} />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-[15px] font-semibold text-slate-900 leading-tight tracking-tight">
              {initial ? 'Edit Guide / Staff' : 'New Guide / Staff'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 truncate">
              {initial ? `Editing: ${initial.guideName}` : 'Fill in the guide / staff details'}
            </p>
          </div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div key={formKey} className="flex-1 overflow-y-auto px-6 py-5 space-y-7">

          {/* Personal Details */}
          <div>
            <SectionLabel icon={User} label="Personal Details" />
            <div className="space-y-3">
              <div>
                <label className={labelCls}>Guide / Staff Name <span className="text-red-400">*</span></label>
                <input value={form.guideName} onChange={set('guideName')} placeholder="Full name" className={fieldCls} disabled={!canManage} />
                {nameMatch && (
                  <p role="alert" className="flex items-start gap-1.5 mt-1.5 text-xs text-amber-700">
                    <AlertCircle className="w-3.5 h-3.5 mt-px shrink-0" />
                    <span>
                      A guide / staff named &quot;{nameMatch.guideName}&quot; already exists
                      {nameMatch.email ? ` (${nameMatch.email})` : ''}. Create only if this is a different person.
                    </span>
                  </p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Contact Number</label>
                  <input value={form.contactNumber} onChange={set('contactNumber')} placeholder="+977-98-XXXXXXXX" className={fieldCls} disabled={!canManage} />
                </div>
                <div>
                  <label className={labelCls}>Email (optional)</label>
                  <input type="email" value={form.email} onChange={set('email')} placeholder="guide@example.com" className={fieldCls} disabled={!canManage} />
                </div>
              </div>
              {phoneMatches.length > 0 && (
                <p role="alert" className="flex items-start gap-1.5 text-xs text-amber-700">
                  <AlertCircle className="w-3.5 h-3.5 mt-px shrink-0" />
                  <span>
                    This phone number is already used by {phoneMatches.map(g => `"${g.guideName}"`).join(', ')}.
                    You can still create this guide if it is a different person.
                  </span>
                </p>
              )}
              {emailMatch && (
                <p role="alert" className="flex items-start gap-1.5 text-xs text-red-600">
                  <AlertCircle className="w-3.5 h-3.5 mt-px shrink-0" />
                  <span>This email is already used by &quot;{emailMatch.guideName}&quot;. Please use a different email.</span>
                </p>
              )}
              <div>
                <label className={labelCls}>PAN Number</label>
                <input value={form.panNo} onChange={set('panNo')} placeholder="e.g. 123456789" className={fieldCls} disabled={!canManage} />
              </div>
            </div>
          </div>

          {/* Banking */}
          <div>
            <SectionLabel icon={Building2} label="Banking Details" />
            <div className="space-y-3">
              <div>
                <label className={labelCls}>Bank Name</label>
                <input value={form.bankName} onChange={set('bankName')} placeholder="e.g. Nepal Investment Bank" className={fieldCls} disabled={!canManage} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Account Number</label>
                  <input value={form.bankNumber} onChange={set('bankNumber')} placeholder="e.g. 0123456789" className={fieldCls} disabled={!canManage} />
                </div>
                <div>
                  <label className={labelCls}>Branch</label>
                  <input value={form.bankBranch} onChange={set('bankBranch')} placeholder="e.g. Thamel" className={fieldCls} disabled={!canManage} />
                </div>
              </div>
            </div>
          </div>

          {/* Assigned Services */}
          <div>
            <SectionLabel icon={Users} label="Assigned Services" />
            <ServiceMultiSelect
              services={guideServices}
              loading={guideServicesLoading}
              selectedIds={form.serviceIds}
              onToggle={toggleService}
              disabled={!canManage}
            />
          </div>

          {/* Licenses */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <SectionLabel icon={Shield} label="Licenses" />
              {canManage && (
                <button type="button" onClick={addLicense}
                  className="flex items-center gap-1 text-[10px] font-semibold text-slate-600 hover:text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg px-2.5 py-1.5 transition-colors">
                  <Plus className="w-3 h-3" /> Add License
                </button>
              )}
            </div>
            {form.licenses.length === 0 ? (
              <div className="flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl px-4 py-4 bg-slate-50">
                No licenses added yet
              </div>
            ) : (
              <div className="space-y-2">
                {form.licenses.map(l => (
                  <LicenseRow key={l.id} entry={l} onChange={updateLicense} onRemove={removeLicense} allLicenses={form.licenses} />
                ))}
              </div>
            )}
          </div>

          {/* Resources */}
          <div>
            <SectionLabel icon={FileText} label="Documents & Resources" />
            <p className="text-xs text-slate-400 mb-3">Upload certificates, ID copies, license scans, or any relevant documents.</p>

            {form.resources.length > 0 && (
              <div className="space-y-1.5 mb-3">
                {form.resources.map((r, idx) => (
                  <div key={idx} className="flex items-center gap-2 px-3 py-2.5 bg-white border border-slate-200 rounded-lg">
                    <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    {r.url ? (
                      <a href={r.url} target="_blank" rel="noopener noreferrer"
                        className="flex-1 text-xs font-medium text-slate-600 truncate hover:text-slate-900">
                        {r.name || r.url.split('/').pop() || 'file'}
                      </a>
                    ) : (
                      <span className="flex-1 text-xs font-medium text-slate-500 truncate">{r.name || 'file'}</span>
                    )}
                    {canManage && (
                      <button type="button" onClick={() => removeResource(idx)} className="w-5 h-5 flex items-center justify-center text-slate-300 hover:text-red-400 transition-colors shrink-0">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <label className={cn(
              'flex items-center justify-center gap-2 w-full h-10 rounded-xl border-2 border-dashed text-xs font-medium cursor-pointer transition-colors',
              canManage
                ? 'border-slate-200 text-slate-400 hover:border-slate-400 hover:text-slate-600 bg-slate-50 hover:bg-white'
                : 'border-slate-100 text-slate-300 pointer-events-none',
            )}>
              {resourceUploading
                ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading…</>
                : <><Upload className="w-3.5 h-3.5" /> Choose files to upload</>
              }
              <input ref={fileRef} type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" className="sr-only"
                disabled={!canManage || resourceUploading} onChange={handleResourceUpload} />
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-2 shrink-0 bg-slate-50/60">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-sm font-medium text-slate-500 hover:bg-slate-100 transition-colors">
            Cancel
          </button>
          <Can permissions={['inventory.lookups.guideStaff.manage', 'settings.manage']}>
            <button type="button" onClick={handleSubmit} disabled={pending || !form.guideName.trim() || !!emailMatch}
              className="flex items-center gap-1.5 px-6 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium disabled:opacity-40 transition-colors">
              {pending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {initial ? 'Save Changes' : nameMatch || phoneMatches.length ? 'Create Anyway' : 'Create Guide'}
            </button>
          </Can>
        </div>
      </div>
    </>
  );
}

// ── Guide Detail Card ─────────────────────────────────────────────────────────

function GuideDetailCard({
  guide, allServices, onEdit, onDelete,
}: {
  guide: GuideStaffMember;
  allServices: ServiceOption[];
  onEdit: (g: GuideStaffMember) => void;
  onDelete: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const initials = (guide.guideName ?? '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();

  // Deterministic color based on name
  const palette = [
    'bg-blue-50 text-blue-700 border-blue-100',
    'bg-violet-50 text-violet-700 border-violet-100',
    'bg-emerald-50 text-emerald-700 border-emerald-100',
    'bg-amber-50 text-amber-700 border-amber-100',
    'bg-rose-50 text-rose-700 border-rose-100',
  ];
  const avatarCls = palette[(guide.guideName?.charCodeAt(0) ?? 0) % palette.length];

  const assignedServiceNames = allServices.filter(s => guide.serviceIds.includes(s.id)).map(s => s.name);
  const licenses  = Array.isArray(guide.licenses)  ? guide.licenses.map(normaliseLicense)  : [];
  const resources = Array.isArray(guide.resources) ? guide.resources.map(normaliseResource) : [];

  return (
    <div className={cn(
      'bg-white border rounded-xl overflow-hidden shadow-sm transition-all duration-200',
      expanded ? 'border-slate-300 shadow-md' : 'border-slate-200 hover:border-slate-300',
    )}>
      {/* Card header */}
      <button type="button" onClick={() => setExpanded(e => !e)} className="w-full flex items-center gap-4 px-5 py-4 text-left">
        <div className={cn('w-9 h-9 rounded-xl border flex items-center justify-center text-xs font-bold shrink-0', avatarCls)}>
          {initials}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-semibold text-slate-900">{guide.guideName}</p>
            {guide.roleName && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                {guide.roleName}
              </span>
            )}
            {licenses.length > 0 && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center gap-1">
                <Shield className="w-2.5 h-2.5" /> {licenses.length} license{licenses.length > 1 ? 's' : ''}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 mt-0.5 flex-wrap">
            {guide.contactNumber && (
              <span className="text-[10px] text-slate-400 flex items-center gap-1">
                <Phone className="w-2.5 h-2.5" /> {guide.contactNumber}
              </span>
            )}
            {guide.email && (
              <span className="text-[10px] text-slate-400 flex items-center gap-1">
                <Mail className="w-2.5 h-2.5" /> {guide.email}
              </span>
            )}
            {guide.serviceIds.length > 0 && (
              <span className="text-[10px] text-slate-400">
                {guide.serviceIds.length} service{guide.serviceIds.length > 1 ? 's' : ''}
              </span>
            )}
          </div>
        </div>

        <ChevronDown className={cn('w-4 h-4 text-slate-400 transition-transform duration-200 shrink-0', expanded && 'rotate-180')} />
      </button>

      {/* Expanded detail */}
      {expanded && (
        <div className="border-t border-slate-100 bg-slate-50/40 px-5 py-4 space-y-3">

          {/* Contact */}
          {(guide.contactNumber || guide.email) && (
            <DetailSection label="Contact Information" icon={Phone}>
              <div className="space-y-2">
                {guide.contactNumber && (
                  <InfoRow icon={Phone} label="Phone" value={guide.contactNumber} mono />
                )}
                {guide.email && (
                  <InfoRow icon={Mail} label="Email" value={guide.email} />
                )}
              </div>
            </DetailSection>
          )}

          {/* Financial */}
          {(guide.bankName || guide.bankNumber || guide.bankBranch || guide.panNo) && (
            <DetailSection label="Financial Details" icon={Banknote}>
              <div className="space-y-2">
                {guide.panNo && <InfoRow icon={Hash} label="PAN" value={guide.panNo} mono />}
                {(guide.bankName || guide.bankNumber || guide.bankBranch) && (
                  <div className="flex items-start gap-2.5">
                    <div className="w-6 h-6 rounded-lg bg-slate-100 flex items-center justify-center shrink-0 mt-0.5">
                      <Building2 className="w-3 h-3 text-slate-400" />
                    </div>
                    <div>
                      <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest mb-0.5">Banking</p>
                      {guide.bankName   && <p className="text-xs text-slate-700">{guide.bankName}</p>}
                      {guide.bankNumber && <p className="text-xs text-slate-500 font-mono">{guide.bankNumber}</p>}
                      {guide.bankBranch && <p className="text-xs text-slate-400">{guide.bankBranch} branch</p>}
                    </div>
                  </div>
                )}
              </div>
            </DetailSection>
          )}

          {/* Licenses */}
          {licenses.length > 0 && (
            <DetailSection label={`Licenses (${licenses.length})`} icon={Shield}>
              <div className="space-y-1.5">
                {licenses.map((lic, i) => {
                  const expiry = formatExpiryDate(lic.expiryDate);
                  return (
                    <div key={lic.id ?? i} className="flex items-center justify-between px-3 py-2.5 bg-white border border-slate-200 rounded-lg">
                      <div>
                        <p className="text-xs font-semibold text-slate-700">
                          {lic.type || <span className="text-slate-300 italic font-normal">No type</span>}
                        </p>
                        <p className="text-[10px] text-slate-400 font-mono">
                          {lic.number || <span className="italic">No number</span>}
                        </p>
                      </div>
                      {expiry ? (
                        <span className="text-[10px] font-semibold text-slate-500 bg-slate-50 border border-slate-200 px-2 py-1 rounded-lg">
                          Exp: {expiry}
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-300 italic">No expiry</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </DetailSection>
          )}

          {/* Resources */}
          {resources.length > 0 && (
            <DetailSection label={`Resources (${resources.length})`} icon={FileText}>
              <div className="space-y-1.5">
                {resources.map((r, i) => (
                  r.url ? (
                    <a key={i} href={r.url} target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-2 px-3 py-2.5 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors group">
                      <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="text-xs text-slate-600 font-medium truncate flex-1">{r.name || r.url.split('/').pop() || 'file'}</span>
                      <ExternalLink className="w-3 h-3 text-slate-300 group-hover:text-slate-500 shrink-0" />
                    </a>
                  ) : (
                    <div key={i} className="flex items-center gap-2 px-3 py-2.5 bg-slate-50 border border-slate-100 rounded-lg opacity-60">
                      <FileText className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                      <span className="text-xs text-slate-400 truncate">{r.name || 'Unknown file'}</span>
                    </div>
                  )
                ))}
              </div>
            </DetailSection>
          )}

          {/* Services + Pricing */}
          {guide.serviceIds.length > 0 && (
            <DetailSection label="Assigned Services & Pricing" icon={DollarSign}>
              {assignedServiceNames.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {assignedServiceNames.map((name, i) => (
                    <span key={i} className="text-[10px] font-semibold px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200 text-slate-600">
                      {name}
                    </span>
                  ))}
                </div>
              )}
              <ServicePricingPanel serviceIds={guide.serviceIds} />
            </DetailSection>
          )}

          {/* Actions */}
          <div className="flex items-center gap-2 pt-1">
            <Can permissions={['inventory.lookups.guideStaff.manage', 'settings.manage']}>
              <button type="button" onClick={() => onEdit(guide)}
                className="flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-medium text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 transition-colors">
                <ChevronRight className="w-3.5 h-3.5" /> Edit
              </button>
              <button type="button" onClick={() => guide.id && onDelete(guide.id)}
                className="flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-medium text-red-500 bg-white border border-red-100 hover:bg-red-50 transition-colors">
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </Can>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Small helpers ─────────────────────────────────────────────────────────────

function DetailSection({
  label, icon: Icon, children,
}: { label: string; icon: React.ElementType; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4">
      <div className="flex items-center gap-2 mb-3">
        <Icon className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} />
        <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">{label}</p>
      </div>
      {children}
    </div>
  );
}

function InfoRow({
  icon: Icon, label, value, mono,
}: { icon: React.ElementType; label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="w-6 h-6 rounded-lg bg-slate-100 flex items-center justify-center shrink-0">
        <Icon className="w-3 h-3 text-slate-400" />
      </div>
      <div>
        <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest">{label}</p>
        <p className={cn('text-xs text-slate-700 font-medium', mono && 'font-mono')}>{value}</p>
      </div>
    </div>
  );
}

// ── Main exported tab ─────────────────────────────────────────────────────────

export function GuideStaffInventoryTab() {
  const [guides,      setGuides]      = useState<GuideStaffMember[]>([]);
  const [allServices, setAllServices] = useState<ServiceOption[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [drawerOpen,  setDrawerOpen]  = useState(false);
  const [editGuide,   setEditGuide]   = useState<GuideStaffMember | null>(null);
  const [search,      setSearch]      = useState('');

  // A→Z by name, then narrowed by the search box.
  const visibleGuides = useMemo(() => {
    const query = normaliseText(search);
    return guides
      .filter(g => normaliseText(g.guideName).includes(query))
      .sort((a, b) => a.guideName.trim().localeCompare(b.guideName.trim(), undefined, { sensitivity: 'base' }));
  }, [guides, search]);

  const loadGuides = useCallback(async () => {
    setLoading(true);
    try {
      const [data, svcs] = await Promise.all([fetchGuideStaffMembers(), fetchAllServices()]);
      setGuides(data); setAllServices(svcs);
    } catch {
      toast.error('Failed to load guides');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadGuides(); }, [loadGuides]);

  const openCreate  = () => { setEditGuide(null);  setDrawerOpen(true); };
  const openEdit    = (g: GuideStaffMember) => { setEditGuide(g); setDrawerOpen(true); };
  const closeDrawer = () => { setDrawerOpen(false); setEditGuide(null); };

  const handleDelete = async (id: string) => {
    try {
      await deleteGuideStaffMember(id);
      toast.success('Guide deleted');
      loadGuides();
    } catch {
      toast.error('Failed to delete guide');
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Tab header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[15px] font-semibold text-slate-900 tracking-tight">Guide / Staff</h2>
          <p className="text-sm text-slate-400 mt-0.5 leading-relaxed">
            Manage your pool of guides and staff. Link them to services and track licenses and documents.
          </p>
        </div>
        <Can permissions={['inventory.lookups.guideStaff.manage', 'settings.manage']}>
          <button type="button" onClick={openCreate}
            className="flex items-center gap-1.5 h-9 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg transition-colors shrink-0">
            <Plus className="w-3.5 h-3.5" /> Add Guide / Staff
          </button>
        </Can>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-slate-300" />
        </div>
      ) : guides.length === 0 ? (
        <div className="flex flex-col items-center py-14 gap-3 border border-dashed border-slate-200 rounded-xl bg-slate-50/60">
          <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center">
            <Users className="w-5 h-5 text-slate-400" strokeWidth={1.5} />
          </div>
          <p className="text-sm font-medium text-slate-500">No guides / staff added yet</p>
          <p className="text-xs text-slate-400">Click "Add Guide / Staff" to create your first entry.</p>
          <button type="button" onClick={openCreate}
            className="flex items-center gap-1.5 h-9 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg transition-colors mt-1">
            <Plus className="w-3.5 h-3.5" /> Add Guide / Staff
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400 pointer-events-none" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search guide / staff by name…"
              aria-label="Search guide / staff by name"
              className={cn(fieldCls, 'pl-9 pr-9')}
            />
            {search && (
              <button type="button" onClick={() => setSearch('')} aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {visibleGuides.length === 0 ? (
            <div className="text-center text-sm text-slate-400 py-10 border border-dashed border-slate-200 rounded-xl bg-slate-50/60">
              No guide / staff found for &quot;{search.trim()}&quot;
            </div>
          ) : (
            <div className="space-y-2">
              {visibleGuides.map(g => (
                <GuideDetailCard key={g.id} guide={g} allServices={allServices} onEdit={openEdit} onDelete={handleDelete} />
              ))}
            </div>
          )}
        </div>
      )}

      <GuideFormDrawer open={drawerOpen} onClose={closeDrawer} initial={editGuide} onSaved={loadGuides} existingGuides={guides} />
    </div>
  );
}