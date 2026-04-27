'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import {
  Plus, X, Trash2, Upload, FileText, Loader2, Phone, Mail,
  Hash, Building2, ChevronRight, Check, User, Users, DollarSign,
  ChevronDown,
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
  guideName:     '',
  contactNumber: '',
  email:         '',
  panNo:         '',
  bankName:      '',
  bankNumber:    '',
  bankBranch:    '',
  serviceIds:    [],
  licenses:      [],
  resources:     [],
  roleId:        '',
  roleName:      '',
};

const LICENSE_TYPE_SUGGESTIONS = ['Tour License', 'Trek License'];

// ── Normalise a raw license object from the backend ───────────────────────────
// The DB stores jsonb — TypeORM may return camelCase or snake_case depending on
// the ORM version / transformer configuration.  We handle both forms here so
// the UI always gets a consistent shape.
function normaliseLicense(raw: any): LicenseEntry {
  return {
    // Generate a stable client-side id if the stored object lacks one
    id:         raw.id         ?? raw._id        ?? Math.random().toString(36).slice(2),
    type:       raw.type       ?? raw.licenseType ?? raw.license_type  ?? '',
    number:     raw.number     ?? raw.licenseNo   ?? raw.license_no    ?? raw.licenseNumber ?? raw.license_number ?? '',
    // Accept both camelCase and snake_case expiry date variants
    expiryDate: raw.expiryDate ?? raw.expiry_date ?? raw.expirydate    ?? raw.ExpiryDate    ?? '',
  };
}

// ── Normalise a raw resource object ───────────────────────────────────────────
function normaliseResource(raw: any): GuideResource {
  const url  = raw.url  ?? raw.fileUrl ?? raw.file_url ?? '';
  const name = raw.name ?? raw.fileName ?? raw.file_name
    ?? (url ? url.split('/').pop() ?? 'file' : 'file');
  return { url, name };
}

// ── API helpers ───────────────────────────────────────────────────────────────

async function fetchGuideStaffMembers(): Promise<GuideStaffMember[]> {
  const r = await apiClient.get<any[]>('/inventory/guide-staff');
  const raw = r.data ?? [];

  // ── DEBUG: log the raw first record so the API shape is visible in devtools
  if (raw.length > 0) {
    console.log('[guide-staff] raw API record[0]:', JSON.stringify(raw[0], null, 2));
  }

  return raw.map((item: any) => ({
    id:            item.id,
    guideName:     item.guideName     ?? item.guide_name     ?? '',
    contactNumber: item.contactNumber ?? item.contact_number ?? '',
    email:         item.email         ?? '',
    panNo:         item.panNo         ?? item.pan_no         ?? '',
    bankName:      item.bankName      ?? item.bank_name      ?? '',
    bankNumber:    item.bankNumber    ?? item.bank_number    ?? '',
    bankBranch:    item.bankBranch    ?? item.bank_branch    ?? '',
    serviceIds:    Array.isArray(item.serviceIds)
      ? item.serviceIds
      : Array.isArray(item.service_ids) ? item.service_ids : [],
    roleId:        item.roleId        ?? item.role_id        ?? '',
    roleName:      item.roleName      ?? item.role_name      ?? '',
    // ── FIX: always normalise every element of the jsonb arrays ──
    licenses:  Array.isArray(item.licenses)
      ? item.licenses.map(normaliseLicense)
      : [],
    resources: Array.isArray(item.resources)
      ? item.resources.map(normaliseResource)
      : [],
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

async function uploadGuideResource(file: File): Promise<string> {
  const form = new FormData();
  form.append('files', file);

  const r = await apiClient.post<any>(
    '/inventory/upload/person-resource/guide-staff',
    form,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );

  // The backend can return { urls: string[] } OR { url: string } — handle both.
  const data = r.data;
  const url: string =
    (Array.isArray(data?.urls) && data.urls[0])   ? data.urls[0]  :
    (typeof data?.url === 'string' && data.url)   ? data.url      :
    (typeof data === 'string'      && data)        ? data          :
    '';

  if (!url) {
    console.error('[uploadGuideResource] Unexpected response shape:', data);
    throw new Error('Upload succeeded but no URL was returned. Check the API response shape.');
  }

  return url;
}

async function fetchAllServices(): Promise<ServiceOption[]> {
  try {
    const r = await apiClient.get<any[]>('/services');
    return (r.data ?? []).map((s: any) => ({
      id: s.id,
      name: s.name,
      guideStaffRates: s.guideStaffRates ?? s.guide_staff_rates ?? null,
    }));
  } catch {
    return [];
  }
}

// ── License row ───────────────────────────────────────────────────────────────

function LicenseRow({
  entry, onChange, onRemove, allLicenses,
}: {
  entry: LicenseEntry;
  onChange: (id: string, fields: Partial<LicenseEntry>) => void;
  onRemove: (id: string) => void;
  allLicenses: LicenseEntry[];
}) {
  const inputCls = 'w-full text-sm text-stone-800 placeholder:text-stone-300 bg-stone-50 border border-stone-200 hover:border-stone-300 focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-100 rounded-lg px-3 py-2 transition-all';
  const labelCls = 'text-[10px] font-bold text-stone-400 uppercase tracking-widest block mb-1';

  const existingTypes = Array.from(new Set(allLicenses.map(l => l.type).filter(Boolean)));
  const allTypes      = Array.from(new Set([...LICENSE_TYPE_SUGGESTIONS, ...existingTypes]));

  return (
    <div className="grid grid-cols-[1fr_1fr_1fr_32px] gap-2 items-end p-3 bg-stone-50 border border-stone-200 rounded-xl">
      <div>
        <label className={labelCls}>License Type</label>
        <input
          list={`license-types-${entry.id}`}
          value={entry.type ?? ''}
          onChange={e => onChange(entry.id, { type: e.target.value })}
          placeholder="e.g. Tour License"
          className={inputCls}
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
          className={inputCls}
        />
      </div>
      <div>
        <label className={labelCls}>Expiry Date</label>
        <input
          type="date"
          value={entry.expiryDate ?? ''}
          onChange={e => onChange(entry.id, { expiryDate: e.target.value })}
          className={inputCls}
        />
      </div>
      <button
        type="button"
        onClick={() => onRemove(entry.id)}
        className="w-8 h-8 rounded-lg flex items-center justify-center text-stone-300 hover:text-red-500 hover:bg-red-50 transition-all self-end"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

// ── Guide Form Drawer ─────────────────────────────────────────────────────────

function GuideFormDrawer({
  open, onClose, initial, onSaved,
}: {
  open:    boolean;
  onClose: () => void;
  initial: GuideStaffMember | null;
  onSaved: () => void;
}) {
  const canManage = usePermission('settings.manage');
  const [form, setForm] = useState<GuideStaffMember>({ ...EMPTY_GUIDE });
  const [guideServices, setGuideServices] = useState<SelectOption[]>([]);
  const [pending,           setPending]           = useState(false);
  const [resourceUploading, setResourceUploading] = useState(false);
  const fileRef    = useRef<HTMLInputElement>(null);
  const [formKey,   setFormKey]   = useState(0);
  const prevIdRef  = useRef<string | null | undefined>(undefined);

  // Load guide services once on open
  useEffect(() => {
    if (!open) return;
    Promise.all([
      apiClient.get<any[]>('/services'),
      apiClient.get<any[]>('/inventory/vendor-categories'),
    ])
      .then(([svcsRes, catsRes]) => {
        const allServices   = Array.isArray(svcsRes.data) ? svcsRes.data : [];
        const allCategories = Array.isArray(catsRes.data) ? catsRes.data : [];

        const guideCat = allCategories.find(
          (c: any) => c.name?.toLowerCase() === 'guide / staff' || c.name?.toLowerCase() === 'guide/staff'
        );

        if (!guideCat) {
          setGuideServices(allServices.map((s: any) => ({ id: s.id, name: s.name })));
          return;
        }

        const filtered = allServices.filter((s: any) => s.categoryId === guideCat.id);
        setGuideServices(filtered.map((s: any) => ({ id: s.id, name: s.name })));
      })
      .catch(() => {});
  }, [open]);

  // Sync form whenever `initial` changes
  useEffect(() => {
    const newId = initial?.id ?? null;
    if (newId === prevIdRef.current) return;
    prevIdRef.current = newId;

    if (initial) {
      setForm({
        ...EMPTY_GUIDE,
        ...initial,
        serviceIds: Array.isArray(initial.serviceIds) ? [...initial.serviceIds] : [],
        // ── FIX: normalise licenses coming from the parent (already normalised
        //    by fetchGuideStaffMembers, but guard here too in case `initial` is
        //    passed directly from an API response elsewhere in the app)
        licenses: Array.isArray(initial.licenses)
          ? initial.licenses.map(l => normaliseLicense(l))
          : [],
        resources: Array.isArray(initial.resources)
          ? initial.resources.map(r => normaliseResource(r))
          : [],
      });
    } else {
      setForm({ ...EMPTY_GUIDE });
    }
    setFormKey(k => k + 1);
  }, [initial]);

  if (!open) return null;

  const set = (key: keyof GuideStaffMember) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm(f => ({ ...f, [key]: e.target.value }));

  const toggleService = (id: string) =>
    setForm(f => ({
      ...f,
      serviceIds: f.serviceIds.includes(id)
        ? f.serviceIds.filter(x => x !== id)
        : [...f.serviceIds, id],
    }));

  const addLicense = () =>
    setForm(f => ({
      ...f,
      licenses: [...f.licenses, { id: Math.random().toString(36).slice(2), type: '', number: '', expiryDate: '' }],
    }));

  const updateLicense = (id: string, fields: Partial<LicenseEntry>) =>
    setForm(f => ({ ...f, licenses: f.licenses.map(l => l.id === id ? { ...l, ...fields } : l) }));

  const removeLicense = (id: string) =>
    setForm(f => ({ ...f, licenses: f.licenses.filter(l => l.id !== id) }));

  const handleResourceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    setResourceUploading(true);
    try {
      // Upload all files; collect results including failures
      const results = await Promise.allSettled(files.map(uploadGuideResource));

      const succeeded: string[] = [];
      const failed: string[]    = [];

      results.forEach((r, i) => {
        if (r.status === 'fulfilled' && r.value) {
          succeeded.push(r.value);
        } else {
          failed.push(files[i].name);
          console.error(`[upload] Failed for "${files[i].name}":`,
            r.status === 'rejected' ? r.reason : 'Empty URL returned');
        }
      });

      if (succeeded.length > 0) {
        setForm(f => ({
          ...f,
          resources: [
            ...f.resources,
            ...succeeded.map(url => ({
              url,
              // Use the last path segment as the display name
              name: decodeURIComponent(url.split('/').pop() ?? 'file'),
            })),
          ],
        }));
        toast.success(`${succeeded.length} file${succeeded.length > 1 ? 's' : ''} uploaded`);
      }

      if (failed.length > 0) {
        toast.error(`Failed to upload: ${failed.join(', ')}`);
      }
    } catch (err) {
      console.error('[handleResourceUpload] Unexpected error:', err);
      toast.error('Upload failed');
    } finally {
      setResourceUploading(false);
      if (e.target) e.target.value = '';
    }
  };

  const removeResource = (idx: number) =>
    setForm(f => ({ ...f, resources: f.resources.filter((_, i) => i !== idx) }));

  const handleSubmit = async () => {
    if (!canManage || !form.guideName.trim()) return;
    setPending(true);
    try {
      // Strip licenses that have no meaningful data at all (all fields blank).
      // A license is considered "real" if it has at least a type OR a number.
      const cleanedLicenses = form.licenses.filter(
        l => (l.type ?? '').trim() !== '' || (l.number ?? '').trim() !== '',
      );

      // Strip resources where the URL is blank — these are upload failures
      // that slipped through and would corrupt the stored array.
      const cleanedResources = form.resources.filter(
        r => (r.url ?? '').trim() !== '',
      );

      // Keep `id` on each license — the backend LicenseEntryDto declares it as
      // a required @IsString() field.  Do NOT strip it here.
      const licensesForApi = cleanedLicenses;

      // Strip `id` from the body — the backend DTO forbids it on PATCH
      // (class-validator whitelist will 400 with "property id should not exist").
      const { id: _formId, ...formWithoutId } = form as any;

      const payload: GuideStaffMember = {
        ...formWithoutId,
        licenses:  licensesForApi as any,
        resources: cleanedResources,
      };

      if (initial?.id) {
        await updateGuideStaffMember(initial.id, payload);
        toast.success('Guide updated');
      } else {
        await createGuideStaffMember(payload);
        toast.success('Guide created');
      }
      onSaved();
      onClose();
    } catch (e: any) {
      toast.error(e instanceof Error ? e.message : 'Failed to save guide');
    } finally {
      setPending(false);
    }
  };

  const inputCls  = 'w-full text-sm text-stone-800 placeholder:text-stone-300 bg-stone-50 border border-stone-200 hover:border-stone-300 focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-100 rounded-lg px-3 py-2 transition-all';
  const labelCls  = 'text-[10px] font-bold text-stone-400 uppercase tracking-widest block mb-1';

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/20 backdrop-blur-[1px] z-40" onClick={onClose} />

      {/* Drawer */}
      <div className="fixed inset-y-0 right-0 w-full max-w-lg bg-white shadow-2xl z-50 flex flex-col overflow-hidden border-l border-stone-200">

        {/* ── Header ── */}
        <div className="flex items-center gap-3 px-6 py-4 border-b border-stone-200 shrink-0">
          <div className="w-9 h-9 rounded-lg bg-orange-50 border border-orange-200 flex items-center justify-center text-lg shrink-0">🧭</div>
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-semibold text-stone-900 leading-tight">
              {initial ? 'Edit Guide / Staff' : 'Add Guide / Staff'}
            </h2>
            <p className="text-xs text-stone-400 mt-0.5">
              {initial ? `Editing: ${initial.guideName}` : 'Fill in the guide / staff details'}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-stone-400 hover:text-stone-600 hover:bg-stone-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* ── Body ── */}
        <div key={formKey} className="flex-1 overflow-y-auto px-6 py-5 space-y-6">

          {/* Personal Details */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <User className="w-3.5 h-3.5 text-stone-400" />
              <span className="text-xs font-semibold text-stone-500 uppercase tracking-wider">Personal Details</span>
            </div>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Guide / Staff Name *</label>
                  <input
                    value={form.guideName}
                    onChange={set('guideName')}
                    placeholder="Full name"
                    className={inputCls}
                    disabled={!canManage}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>
                    <span className="flex items-center gap-1"><Phone className="w-2.5 h-2.5" /> Contact Number</span>
                  </label>
                  <input
                    value={form.contactNumber}
                    onChange={set('contactNumber')}
                    placeholder="+977-98-XXXXXXXX"
                    className={inputCls}
                    disabled={!canManage}
                  />
                </div>
                <div>
                  <label className={labelCls}>
                    <span className="flex items-center gap-1">
                      <Mail className="w-2.5 h-2.5" /> Email
                      <span className="normal-case font-normal opacity-60">(optional)</span>
                    </span>
                  </label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={set('email')}
                    placeholder="guide@example.com"
                    className={inputCls}
                    disabled={!canManage}
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>
                  <span className="flex items-center gap-1"><Hash className="w-2.5 h-2.5" /> PAN No</span>
                </label>
                <input
                  value={form.panNo}
                  onChange={set('panNo')}
                  placeholder="e.g. 123456789"
                  className={inputCls}
                  disabled={!canManage}
                />
              </div>
            </div>
          </div>

          {/* Banking Details */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Building2 className="w-3.5 h-3.5 text-stone-400" />
              <span className="text-xs font-semibold text-stone-500 uppercase tracking-wider">Banking Details</span>
            </div>
            <div className="space-y-3">
              <div>
                <label className={labelCls}>Bank Name</label>
                <input
                  value={form.bankName}
                  onChange={set('bankName')}
                  placeholder="e.g. Nepal Investment Bank"
                  className={inputCls}
                  disabled={!canManage}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Account Number</label>
                  <input
                    value={form.bankNumber}
                    onChange={set('bankNumber')}
                    placeholder="e.g. 0123456789"
                    className={inputCls}
                    disabled={!canManage}
                  />
                </div>
                <div>
                  <label className={labelCls}>Branch</label>
                  <input
                    value={form.bankBranch}
                    onChange={set('bankBranch')}
                    placeholder="e.g. Thamel"
                    className={inputCls}
                    disabled={!canManage}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Assigned Services */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Users className="w-3.5 h-3.5 text-stone-400" />
              <span className="text-xs font-semibold text-stone-500 uppercase tracking-wider">Assigned Services</span>
            </div>
            {guideServices.length === 0 ? (
              <p className="text-xs text-stone-400 bg-stone-50 border border-stone-200 rounded-lg px-4 py-3">
                No Guide / Staff services found. Add them in the Services module first.
              </p>
            ) : (
              <div className="space-y-1.5">
                {guideServices.map(svc => {
                  const checked = form.serviceIds.includes(svc.id);
                  return (
                    <button
                      key={svc.id}
                      type="button"
                      disabled={!canManage}
                      onClick={() => toggleService(svc.id)}
                      className={cn(
                        'w-full flex items-center gap-3 px-4 py-2.5 rounded-lg border text-left transition-all disabled:opacity-50',
                        checked
                          ? 'border-orange-400 bg-orange-50'
                          : 'border-stone-200 bg-white hover:border-stone-300',
                      )}
                    >
                      <span className={cn(
                        'w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition-colors',
                        checked ? 'bg-orange-500 border-orange-500' : 'border-stone-300 bg-white',
                      )}>
                        {checked && <Check className="w-2.5 h-2.5 text-white" />}
                      </span>
                      <span className={cn('text-sm font-medium flex-1 text-left', checked ? 'text-orange-700' : 'text-stone-700')}>
                        {svc.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {form.serviceIds.length > 0 && (
              <p className="text-xs text-stone-400 mt-2 pl-1">
                {form.serviceIds.length} service{form.serviceIds.length > 1 ? 's' : ''} selected
              </p>
            )}
          </div>

          {/* Licenses */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <FileText className="w-3.5 h-3.5 text-stone-400" />
                <span className="text-xs font-semibold text-stone-500 uppercase tracking-wider">Licenses</span>
              </div>
              {canManage && (
                <button
                  type="button"
                  onClick={addLicense}
                  className="flex items-center gap-1 text-[10px] font-semibold text-orange-600 hover:text-orange-700 bg-orange-50 border border-orange-200 rounded-lg px-2 py-1 transition-colors"
                >
                  <Plus className="w-3 h-3" /> Add License
                </button>
              )}
            </div>
            {form.licenses.length === 0 ? (
              <div className="text-xs text-stone-400 bg-stone-50 border border-dashed border-stone-200 rounded-lg px-4 py-3 text-center">
                No licenses added yet — click "Add License" to add Tour, Trek, or custom license types
              </div>
            ) : (
              <div className="space-y-2">
                {form.licenses.map(l => (
                  <LicenseRow
                    key={l.id}
                    entry={l}
                    onChange={updateLicense}
                    onRemove={removeLicense}
                    allLicenses={form.licenses}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Resources / Documents */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Upload className="w-3.5 h-3.5 text-stone-400" />
              <span className="text-xs font-semibold text-stone-500 uppercase tracking-wider">Resources & Documents</span>
            </div>
            <p className="text-xs text-stone-400 mb-3">
              Upload certificates, ID copies, license scans, or any documents. Multiple files allowed.
            </p>

            {form.resources.length > 0 && (
              <div className="space-y-1.5 mb-3">
                {form.resources.map((r, idx) => (
                  <div key={idx} className="flex items-center gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg">
                    <FileText className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    {/* ── FIX: guard against blank / malformed URLs before rendering the anchor */}
                    {r.url ? (
                      <a
                        href={r.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 text-xs font-medium text-emerald-800 truncate hover:underline"
                      >
                        {r.name || r.url.split('/').pop() || 'file'}
                      </a>
                    ) : (
                      <span className="flex-1 text-xs font-medium text-emerald-800 truncate">
                        {r.name || 'file'}
                      </span>
                    )}
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => removeResource(idx)}
                        className="w-5 h-5 flex items-center justify-center text-stone-300 hover:text-red-400 transition-colors shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <label className={cn(
              'flex items-center justify-center gap-2 w-full h-10 rounded-lg border-2 border-dashed text-xs font-medium cursor-pointer transition-colors',
              canManage
                ? 'border-stone-300 text-stone-500 hover:border-orange-400 hover:text-orange-600 hover:bg-orange-50 bg-stone-50'
                : 'border-stone-200 text-stone-300 pointer-events-none bg-stone-50',
            )}>
              {resourceUploading
                ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading…</>
                : <><Upload className="w-3.5 h-3.5" /> Upload files (PDF, images, etc.)</>
              }
              <input
                ref={fileRef}
                type="file"
                multiple
                accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
                className="sr-only"
                disabled={!canManage || resourceUploading}
                onChange={handleResourceUpload}
              />
            </label>
          </div>

        </div>

        {/* ── Footer ── */}
        <div className="px-6 py-4 border-t border-stone-200 flex items-center justify-end gap-2 shrink-0 bg-stone-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-medium text-stone-600 hover:bg-stone-100 transition-colors"
          >
            Cancel
          </button>
          <Can permissions={['settings.manage']}>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={pending || !form.guideName.trim()}
              className="flex items-center gap-1.5 px-6 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold disabled:opacity-40 shadow-sm transition-colors"
            >
              {pending ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              {initial ? 'Save Changes' : 'Add Guide'}
            </button>
          </Can>
        </div>
      </div>
    </>
  );
}

// ── Service Pricing Sub-panel ─────────────────────────────────────────────────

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
        const bestFY =
          fiscalYears.find((fy: any) => fy.isActive && !fy.isClosed) ??
          fiscalYears.find((fy: any) => !fy.isClosed) ??
          fiscalYears.sort((a: any, b: any) =>
            new Date(b.startDateAd).getTime() - new Date(a.startDateAd).getTime()
          )[0];

        if (bestFY) {
          const currRes = await apiClient.get<any[]>('/settings/currency', {
            params: { fiscalYearId: bestFY.id },
          }).catch(() => ({ data: [] }));
          const currencies = Array.isArray(currRes.data) ? currRes.data : [];
          const usd = currencies.find((c: any) => String(c.code ?? '').toUpperCase() === 'USD');
          if (!cancelled) setUsdRate(usd?.currentRateToNpr ? Number(usd.currentRateToNpr) : null);
        }
      } catch {
        // silent
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => { cancelled = true; };
  }, []);

  const assignedServices    = services.filter(s => serviceIds.includes(s.id));
  const servicesWithRates   = assignedServices.filter(s => s.guideStaffRates && s.guideStaffRates.length > 0);

  if (loading) {
    return (
      <div className="flex items-center gap-2 px-4 py-3 text-xs text-stone-400">
        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading service rates…
      </div>
    );
  }

  if (assignedServices.length === 0) {
    return (
      <div className="px-4 py-3 text-xs text-stone-400 italic">
        No assigned services found.
      </div>
    );
  }

  if (servicesWithRates.length === 0) {
    return (
      <div className="space-y-1.5">
        {assignedServices.map(svc => (
          <div key={svc.id} className="flex items-center gap-2 px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg">
            <span className="text-xs font-medium text-stone-600">{svc.name}</span>
            <span className="text-[10px] text-stone-400 ml-auto">No rates configured</span>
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
          <div key={svc.id} className="border border-stone-200 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 bg-stone-50 border-b border-stone-100">
              <span className="text-xs font-semibold text-stone-700">{svc.name}</span>
              {usdRate && (
                <span className="text-[10px] text-stone-400">1 USD = NPR {usdRate.toLocaleString()}</span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs min-w-[380px]">
                <thead>
                  <tr className="bg-white border-b border-stone-100">
                    <th className="text-left px-3 py-2 text-[10px] font-bold tracking-widest text-stone-400 uppercase">Role</th>
                    <th className="text-right px-3 py-2 text-[10px] font-bold tracking-widest text-stone-400 uppercase">Base/Day</th>
                    <th className="text-right px-3 py-2 text-[10px] font-bold tracking-widest text-amber-600 uppercase">w/ Markup</th>
                    <th className="text-right px-3 py-2 text-[10px] font-bold tracking-widest text-stone-400 uppercase">Markup%</th>
                    {usdRate && (
                      <th className="text-right px-3 py-2 text-[10px] font-bold tracking-widest text-emerald-600 uppercase">Total USD</th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {rates.map((row, idx) => (
                    <tr key={idx} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/40' : 'bg-white')}>
                      <td className="px-3 py-2.5 font-semibold text-stone-700">{row.roleName || '—'}</td>
                      <td className="px-3 py-2.5 text-right text-stone-500 tabular-nums">
                        NPR {Number(row.paymentPerDay).toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <span className="font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 tabular-nums">
                          NPR {Math.round(row.baseRateWithMarkup ?? 0).toLocaleString()}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right text-stone-400 tabular-nums">
                        {row.markupPercentage ?? 0}%
                      </td>
                      {usdRate && (
                        <td className="px-3 py-2.5 text-right">
                          <span className="font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-1.5 py-0.5 tabular-nums">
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
              <div className="flex items-center justify-between px-3 py-2.5 bg-stone-800">
                <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">Total · {rates.length} rates</span>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="text-[10px] text-stone-400">NPR</p>
                    <p className="text-xs font-bold text-orange-300 tabular-nums">{Math.round(totalNpr).toLocaleString()}</p>
                  </div>
                  {usdRate && (
                    <>
                      <div className="w-px h-6 bg-stone-600" />
                      <div className="text-right">
                        <p className="text-[10px] text-stone-400">USD</p>
                        <p className="text-xs font-bold text-emerald-300 tabular-nums">${totalUsd.toLocaleString()}</p>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Helper: safely format a date string ──────────────────────────────────────
// Returns a display string or null if the input is blank/invalid.
function formatExpiryDate(dateStr: string | null | undefined): string | null {
  if (!dateStr || dateStr.trim() === '') return null;
  try {
    const d = new Date(dateStr);
    // new Date('') returns Invalid Date — guard that
    if (isNaN(d.getTime())) return dateStr; // fall back to raw string
    return d.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return dateStr;
  }
}

// ── Guide Detail Card (accordion) ─────────────────────────────────────────────

function GuideDetailCard({
  guide, allServices, onEdit, onDelete,
}: {
  guide:       GuideStaffMember;
  allServices: ServiceOption[];
  onEdit:      (g: GuideStaffMember) => void;
  onDelete:    (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);

  const initials = (guide.guideName ?? '?')
    .split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();

  const avatarColors = [
    'bg-orange-100 text-orange-700 border-orange-200',
    'bg-violet-100 text-violet-700 border-violet-200',
    'bg-emerald-100 text-emerald-700 border-emerald-200',
    'bg-blue-100 text-blue-700 border-blue-200',
    'bg-rose-100 text-rose-700 border-rose-200',
  ];
  const avatarCls = avatarColors[(guide.guideName?.charCodeAt(0) ?? 0) % avatarColors.length];

  const assignedServiceNames = allServices
    .filter(s => guide.serviceIds.includes(s.id))
    .map(s => s.name);

  // ── FIX: ensure we always work with proper arrays even if the prop was
  //    mutated elsewhere or came from a stale cache entry.
  const licenses  = Array.isArray(guide.licenses)  ? guide.licenses.map(normaliseLicense)  : [];
  const resources = Array.isArray(guide.resources) ? guide.resources.map(normaliseResource) : [];

  return (
    <div className={cn(
      'bg-white border rounded-2xl overflow-hidden shadow-sm transition-all duration-200',
      expanded ? 'border-orange-300 shadow-md' : 'border-stone-200 hover:border-stone-300',
    )}>

      {/* ── Card header ── */}
      <button
        type="button"
        onClick={() => setExpanded(e => !e)}
        className="w-full flex items-center gap-4 px-5 py-4 text-left"
      >
        <div className={cn(
          'w-10 h-10 rounded-xl border-2 flex items-center justify-center text-sm font-bold shrink-0',
          avatarCls,
        )}>
          {initials}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-sm font-bold text-stone-900">{guide.guideName}</p>
            {guide.roleName && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-orange-50 border border-orange-200 text-orange-700">
                {guide.roleName}
              </span>
            )}
            {licenses.length > 0 && (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700">
                {licenses.length} license{licenses.length > 1 ? 's' : ''}
              </span>
            )}
          </div>
          <div className="flex items-center gap-3 mt-1 flex-wrap">
            {guide.contactNumber && (
              <span className="text-[10px] text-stone-400 flex items-center gap-1">
                <Phone className="w-2.5 h-2.5" />{guide.contactNumber}
              </span>
            )}
            {guide.email && (
              <span className="text-[10px] text-stone-400 flex items-center gap-1">
                <Mail className="w-2.5 h-2.5" />{guide.email}
              </span>
            )}
            {guide.serviceIds.length > 0 && (
              <span className="text-[10px] text-stone-400">
                {guide.serviceIds.length} service{guide.serviceIds.length > 1 ? 's' : ''}
              </span>
            )}
          </div>
        </div>

        <div className={cn(
          'w-5 h-5 rounded-full border flex items-center justify-center transition-transform duration-200 shrink-0',
          expanded ? 'border-orange-300 bg-orange-50 rotate-180' : 'border-stone-200 bg-stone-50',
        )}>
          <ChevronDown className={cn('w-2.5 h-2.5', expanded ? 'text-orange-500' : 'text-stone-400')} />
        </div>
      </button>

      {/* ── Expanded detail ── */}
      {expanded && (
        <div className="border-t border-stone-100 bg-stone-50/50">
          <div className="px-5 py-4 space-y-4">

            {/* Contact Info */}
            {(guide.contactNumber || guide.email) && (
              <div className="bg-white rounded-xl border border-stone-200 p-4">
                <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400 mb-3">Contact Information</p>
                <div className="space-y-2">
                  {guide.contactNumber && (
                    <div className="flex items-center gap-2.5">
                      <div className="w-6 h-6 rounded-lg bg-stone-100 flex items-center justify-center shrink-0">
                        <Phone className="w-3 h-3 text-stone-400" />
                      </div>
                      <div>
                        <p className="text-[9px] text-stone-400 font-semibold uppercase tracking-wider">Phone</p>
                        <p className="text-xs text-stone-700 font-medium">{guide.contactNumber}</p>
                      </div>
                    </div>
                  )}
                  {guide.email && (
                    <div className="flex items-center gap-2.5">
                      <div className="w-6 h-6 rounded-lg bg-stone-100 flex items-center justify-center shrink-0">
                        <Mail className="w-3 h-3 text-stone-400" />
                      </div>
                      <div>
                        <p className="text-[9px] text-stone-400 font-semibold uppercase tracking-wider">Email</p>
                        <p className="text-xs text-stone-700 font-medium">{guide.email}</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Banking / PAN */}
            {(guide.bankName || guide.bankNumber || guide.bankBranch || guide.panNo) && (
              <div className="bg-white rounded-xl border border-stone-200 p-4">
                <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400 mb-3">Financial Details</p>
                <div className="space-y-2">
                  {guide.panNo && (
                    <div className="flex items-center gap-2.5">
                      <div className="w-6 h-6 rounded-lg bg-stone-100 flex items-center justify-center shrink-0">
                        <Hash className="w-3 h-3 text-stone-400" />
                      </div>
                      <div>
                        <p className="text-[9px] text-stone-400 font-semibold uppercase tracking-wider">PAN</p>
                        <p className="text-xs text-stone-700 font-medium font-mono">{guide.panNo}</p>
                      </div>
                    </div>
                  )}
                  {(guide.bankName || guide.bankNumber || guide.bankBranch) && (
                    <div className="flex items-start gap-2.5">
                      <div className="w-6 h-6 rounded-lg bg-stone-100 flex items-center justify-center shrink-0 mt-0.5">
                        <Building2 className="w-3 h-3 text-stone-400" />
                      </div>
                      <div>
                        <p className="text-[9px] text-stone-400 font-semibold uppercase tracking-wider mb-0.5">Banking</p>
                        {guide.bankName   && <p className="text-xs text-stone-700">{guide.bankName}</p>}
                        {guide.bankNumber && <p className="text-xs text-stone-500 font-mono">{guide.bankNumber}</p>}
                        {guide.bankBranch && <p className="text-xs text-stone-400">{guide.bankBranch} branch</p>}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ── FIX: Licenses — use normalised local array, guard every field ── */}
            {licenses.length > 0 && (
              <div className="bg-white rounded-xl border border-stone-200 p-4">
                <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400 mb-3">
                  Licenses ({licenses.length})
                </p>
                <div className="space-y-2">
                  {licenses.map((lic, i) => {
                    const expiry = formatExpiryDate(lic.expiryDate);
                    return (
                      <div
                        key={lic.id ?? i}
                        className="flex items-center justify-between px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg"
                      >
                        <div>
                          <p className="text-xs font-semibold text-emerald-800">
                            {lic.type   || <span className="text-emerald-400 italic">No type</span>}
                          </p>
                          <p className="text-[10px] text-emerald-600 font-mono">
                            {lic.number || <span className="text-emerald-400 italic">No number</span>}
                          </p>
                        </div>
                        {expiry ? (
                          <span className="text-[10px] font-semibold text-stone-500 bg-white border border-stone-200 px-2 py-0.5 rounded-lg">
                            Exp: {expiry}
                          </span>
                        ) : (
                          <span className="text-[10px] text-stone-300 italic">No expiry</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ── FIX: Resources — use normalised local array, guard URLs ── */}
            {resources.length > 0 && (
              <div className="bg-white rounded-xl border border-stone-200 p-4">
                <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400 mb-3">
                  Resources ({resources.length})
                </p>
                <div className="space-y-1.5">
                  {resources.map((r, i) => (
                    r.url ? (
                      <a
                        key={i}
                        href={r.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg hover:bg-stone-100 transition-colors group"
                      >
                        <FileText className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        <span className="text-xs text-stone-700 font-medium truncate flex-1">
                          {r.name || r.url.split('/').pop() || 'file'}
                        </span>
                        <span className="text-[10px] text-stone-400 group-hover:text-stone-600">View ↗</span>
                      </a>
                    ) : (
                      <div
                        key={i}
                        className="flex items-center gap-2 px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg opacity-50"
                      >
                        <FileText className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                        <span className="text-xs text-stone-500 font-medium truncate flex-1">
                          {r.name || 'Unknown file'}
                        </span>
                        <span className="text-[10px] text-stone-400">No URL</span>
                      </div>
                    )
                  ))}
                </div>
              </div>
            )}

            {/* Assigned Services + Pricing */}
            {guide.serviceIds.length > 0 && (
              <div className="bg-white rounded-xl border border-stone-200 p-4">
                <div className="flex items-center gap-2 mb-3">
                  <DollarSign className="w-3.5 h-3.5 text-stone-400" />
                  <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">
                    Assigned Services & Pricing
                  </p>
                </div>

                {assignedServiceNames.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-3">
                    {assignedServiceNames.map((name, i) => (
                      <span
                        key={i}
                        className="text-[10px] font-semibold px-2.5 py-1 rounded-full bg-orange-50 border border-orange-200 text-orange-700"
                      >
                        {name}
                      </span>
                    ))}
                  </div>
                )}

                <ServicePricingPanel serviceIds={guide.serviceIds} />
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="px-5 pb-4 flex items-center gap-2">
            <Can permissions={['settings.manage']}>
              <button
                type="button"
                onClick={() => onEdit(guide)}
                className="flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-medium text-stone-600 bg-white border border-stone-200 hover:bg-stone-100 transition-colors"
              >
                <ChevronRight className="w-3.5 h-3.5" /> Edit
              </button>
              <button
                type="button"
                onClick={() => guide.id && onDelete(guide.id)}
                className="flex items-center gap-1.5 px-3 h-8 rounded-lg text-xs font-medium text-red-500 bg-white border border-red-200 hover:bg-red-50 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </Can>
          </div>
        </div>
      )}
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

  const loadGuides = useCallback(async () => {
    setLoading(true);
    try {
      const [data, svcs] = await Promise.all([
        fetchGuideStaffMembers(),
        fetchAllServices(),
      ]);
      setGuides(data);
      setAllServices(svcs);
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
    <div className="flex flex-col">
      <div className="flex items-start justify-between mb-4">
        <p className="text-sm text-stone-500 max-w-lg">
          Manage your pool of guides and staff. Link them to services and track licenses and documents.
        </p>
        <Can permissions={['settings.manage']}>
          <button
            type="button"
            onClick={openCreate}
            className="flex items-center gap-1.5 px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold rounded-xl shadow-sm transition-colors shrink-0 ml-4"
          >
            <Plus className="w-3.5 h-3.5" /> Add Guide / Staff
          </button>
        </Can>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-stone-300" />
        </div>
      ) : guides.length === 0 ? (
        <div className="flex flex-col items-center py-16 gap-3 border-2 border-dashed border-stone-200 rounded-2xl bg-stone-50/50">
          <div className="text-4xl">🧭</div>
          <p className="text-sm font-semibold text-stone-500">No guides / staff added yet</p>
          <p className="text-xs text-stone-400">Click "Add Guide / Staff" to create your first entry.</p>
          <button
            type="button"
            onClick={openCreate}
            className="flex items-center gap-1.5 px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold rounded-xl shadow-sm transition-colors mt-1"
          >
            <Plus className="w-3.5 h-3.5" /> Add Guide / Staff
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {guides.map(g => (
            <GuideDetailCard
              key={g.id}
              guide={g}
              allServices={allServices}
              onEdit={openEdit}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}

      <GuideFormDrawer
        open={drawerOpen}
        onClose={closeDrawer}
        initial={editGuide}
        onSaved={loadGuides}
      />
    </div>
  );
}