'use client';

import { useRef, useEffect, useState } from 'react';
import { Plus, Trash2, Upload, FileText, Loader2, User, Phone, Mail, Hash, Building2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { type GuideStaffRow, type S4GuideStaff, calcGuideRate, uid } from './ServiceShared';
import { apiClient } from '@/lib/api/client';

interface SelectOption { id: string; name: string; }

async function uploadGuideLicense(file: File): Promise<string> {
  const form = new FormData();
  form.append('file', file);
  const res = await apiClient.post<{ url: string }>('/inventory/upload/guide-license', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data.url;
}

function resolveFileUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (url.startsWith('http')) return url;
  // Prepend backend origin for relative static paths
  return `${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001'}${url}`;
}

function emptyRow(): GuideStaffRow {
  return {
    id: uid(), guideName: '', paymentPerDay: 0, numberOfDays: 1,
    guideLicenseUrl: null, contactNumber: '', email: '', panNo: '',
    bankingDetails: '', statusId: '', statusName: '', roleId: '', roleName: '',
  };
}

// ── Pricing preview table ─────────────────────────────────────────────────────

function PricingTable({ rows, markupPercentage, usdRate }: {
  rows: GuideStaffRow[]; markupPercentage: number; usdRate: number | null;
}) {
  const validRows = rows.filter(r => r.guideName.trim() && r.paymentPerDay > 0);
  if (validRows.length === 0) return null;

  return (
    <div className="mt-6 border border-stone-200 rounded-2xl overflow-hidden shadow-sm">
      <div className="flex items-center gap-2 px-4 py-3 bg-gradient-to-r from-orange-50 to-white border-b border-stone-200">
        <span className="text-xs font-bold text-stone-600 uppercase tracking-wider">Pricing Summary</span>
        {usdRate && (
          <span className="ml-auto text-[10px] font-semibold text-stone-400">
            1 USD = NPR {usdRate.toLocaleString()}
          </span>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[520px]">
          <thead>
            <tr className="bg-stone-50 border-b border-stone-100">
              <th className="text-left px-4 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Guide Name</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Role</th>
              <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-stone-500 uppercase">Base Rate / Day</th>
              <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-amber-600 uppercase">Rate w/ Markup</th>
              <th className="text-right px-3 py-2.5 text-[10px] font-bold tracking-widest text-emerald-600 uppercase">Total (USD)</th>
            </tr>
          </thead>
          <tbody>
            {validRows.map((row, idx) => {
              const { baseRateWithMarkup, totalUsd } = calcGuideRate({
                paymentPerDay: row.paymentPerDay,
                numberOfDays: row.numberOfDays,
                markupPercentage,
                usdRate: usdRate ?? 0,
              });
              return (
                <tr key={row.id} className={cn('border-b border-stone-50 last:border-0', idx % 2 ? 'bg-stone-50/40' : 'bg-white')}>
                  <td className="px-4 py-2.5 text-sm font-semibold text-stone-800">{row.guideName}</td>
                  <td className="px-3 py-2.5 text-xs text-stone-500">
                    {row.roleName || <span className="text-stone-300">—</span>}
                  </td>
                  <td className="px-3 py-2.5 text-right text-xs text-stone-600 tabular-nums">
                    NPR {row.paymentPerDay.toLocaleString()}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1 tabular-nums">
                      NPR {Math.round(baseRateWithMarkup).toLocaleString()}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {usdRate ? (
                      <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1 tabular-nums">
                        $ {totalUsd.toLocaleString()}
                      </span>
                    ) : <span className="text-xs text-stone-400">—</span>}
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

// ── Individual guide row ──────────────────────────────────────────────────────

function GuideRow({
  row, onChange, onChangeBatch, onRemove, onUploadLicense, guideRoles, guideStatuses,
}: {
  row:             GuideStaffRow;
  onChange:        (id: string, field: keyof GuideStaffRow, value: any) => void;
  onChangeBatch:   (id: string, fields: Partial<GuideStaffRow>) => void;  // ← NEW
  onRemove:        (id: string) => void;
  onUploadLicense: (id: string, file: File) => void;
  guideRoles:      SelectOption[];
  guideStatuses:   SelectOption[];
}) {
  const fileRef = useRef<HTMLInputElement>(null);

  const inputCls   = "w-full text-sm font-medium text-stone-800 placeholder:text-stone-300 placeholder:font-normal bg-stone-50 border border-stone-200 hover:border-stone-300 focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-100 rounded-lg px-3 py-2 transition-all";
  const selectCls  = "w-full text-sm text-stone-800 bg-stone-50 border border-stone-200 hover:border-stone-300 focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-100 rounded-lg px-3 py-2 transition-all appearance-none";
  const labelCls   = "text-[10px] font-bold text-stone-400 uppercase tracking-widest block mb-1";
  const chevronSvg = (
    <div className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center">
      <svg className="w-3.5 h-3.5 text-stone-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
      </svg>
    </div>
  );

  return (
    <div className="border border-stone-200 rounded-xl bg-white overflow-hidden shadow-sm hover:border-stone-300 transition-all">
      <div className="h-1 w-full bg-gradient-to-r from-orange-400 to-amber-400" />
      <div className="p-4 space-y-4">

        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-full bg-orange-50 border border-orange-200 flex items-center justify-center">
              <User className="w-3.5 h-3.5 text-orange-600" />
            </div>
            <span className="text-xs font-bold text-stone-500 uppercase tracking-wider">Guide / Staff</span>
          </div>
          <button type="button" onClick={() => onRemove(row.id)}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-stone-300 hover:text-red-500 hover:bg-red-50 transition-all">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Row 1: Name + Role */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Guide Name *</label>
            <input
              value={row.guideName}
              onChange={e => onChange(row.id, 'guideName', e.target.value)}
              placeholder="Enter guide / staff name"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Role in RMT</label>
            <div className="relative">
              <select
                value={row.roleId}
                onChange={e => {
                  const opt = guideRoles.find(r => r.id === e.target.value);
                  onChangeBatch(row.id, {       // ← batch: both fields in one update
                    roleId:   e.target.value,
                    roleName: opt?.name ?? '',
                  });
                }}
                className={selectCls}
              >
                <option value="">— Select role —</option>
                {guideRoles.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
              {chevronSvg}
            </div>
          </div>
        </div>

        {/* Row 2: Status + Contact */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Status</label>
            <div className="relative">
              <select
                value={row.statusId}
                onChange={e => {
                  const opt = guideStatuses.find(s => s.id === e.target.value);
                  onChangeBatch(row.id, {       // ← batch: both fields in one update
                    statusId:   e.target.value,
                    statusName: opt?.name ?? '',
                  });
                }}
                className={selectCls}
              >
                <option value="">— Select status —</option>
                {guideStatuses.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              {chevronSvg}
            </div>
          </div>
          <div>
            <label className={labelCls}>
              <span className="flex items-center gap-1"><Phone className="w-2.5 h-2.5" />Contact Number</span>
            </label>
            <input
              value={row.contactNumber}
              onChange={e => onChange(row.id, 'contactNumber', e.target.value)}
              placeholder="+977-98-XXXXXXXX"
              className={inputCls}
            />
          </div>
        </div>

        {/* Row 3: Email + PAN */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>
              <span className="flex items-center gap-1">
                <Mail className="w-2.5 h-2.5" />Email Address
                <span className="normal-case font-normal opacity-60">(optional)</span>
              </span>
            </label>
            <input
              type="email"
              value={row.email}
              onChange={e => onChange(row.id, 'email', e.target.value)}
              placeholder="guide@example.com"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>
              <span className="flex items-center gap-1"><Hash className="w-2.5 h-2.5" />PAN No</span>
            </label>
            <input
              value={row.panNo}
              onChange={e => onChange(row.id, 'panNo', e.target.value)}
              placeholder="e.g. 123456789"
              className={inputCls}
            />
          </div>
        </div>

        {/* Row 4: Banking Details */}
        <div>
          <label className={labelCls}>
            <span className="flex items-center gap-1"><Building2 className="w-2.5 h-2.5" />Banking Details</span>
          </label>
          <textarea
            value={row.bankingDetails}
            onChange={e => onChange(row.id, 'bankingDetails', e.target.value)}
            placeholder="Bank name, account number, branch…"
            rows={2}
            className="w-full text-sm text-stone-800 placeholder:text-stone-300 bg-stone-50 border border-stone-200 hover:border-stone-300 focus:border-orange-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-100 rounded-lg px-3 py-2 transition-all resize-none"
          />
        </div>

        {/* Row 5: Rate fields */}
        <div className="grid grid-cols-2 gap-3 pt-1 border-t border-stone-100">
          <div>
            <label className={labelCls}>Payment / Day (NPR) *</label>
            <input
              type="number" min={0}
              value={row.paymentPerDay === 0 ? '' : row.paymentPerDay}
              onChange={e => onChange(row.id, 'paymentPerDay', e.target.value === '' ? 0 : +e.target.value)}
              placeholder="e.g. 3500"
              className={cn(inputCls, 'tabular-nums')}
            />
          </div>
          <div>
            <label className={labelCls}>Number of Days *</label>
            <input
              type="number" min={1}
              value={row.numberOfDays === 0 ? '' : row.numberOfDays}
              onChange={e => onChange(row.id, 'numberOfDays', e.target.value === '' ? 0 : Math.max(1, +e.target.value))}
              placeholder="e.g. 7"
              className={cn(inputCls, 'tabular-nums')}
            />
          </div>
        </div>

        {/* License upload */}
        <div>
          <label className={labelCls}>Guide License (optional)</label>
          {row.guideLicenseUrl ? (
            <div className="flex items-center gap-2 px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg">
                <FileText className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <a
                href={resolveFileUrl(row.guideLicenseUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-emerald-700 font-medium hover:underline truncate flex-1"
                >
                {row.guideLicenseUrl.split('/').pop() ?? 'License uploaded'} ↗
                </a>
                <button type="button" onClick={() => onChange(row.id, 'guideLicenseUrl', null)}
                className="text-[10px] text-stone-400 hover:text-red-500 shrink-0">
                Remove
                </button>
            </div>
          ) : row._uploading ? (
            <div className="flex items-center gap-2 px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg">
              <Loader2 className="w-3.5 h-3.5 text-stone-400 animate-spin" />
              <span className="text-xs text-stone-400">Uploading…</span>
            </div>
          ) : (
            <>
              <input ref={fileRef} type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
                className="hidden"
                onChange={e => { const f = e.target.files?.[0]; if (f) onUploadLicense(row.id, f); }}
              />
              <button type="button" onClick={() => fileRef.current?.click()}
                className="flex items-center gap-2 w-full px-3 py-2 border border-dashed border-stone-300 rounded-lg text-xs text-stone-500 hover:border-orange-400 hover:text-orange-600 hover:bg-orange-50 transition-all">
                <Upload className="w-3.5 h-3.5" />
                Upload license document (PDF / Image)
              </button>
            </>
          )}
        </div>

      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function GuideStaffStep({
  data, onChange, markupPercentage, usdRate,
}: {
  data:             S4GuideStaff;
  onChange:         (next: S4GuideStaff) => void;
  markupPercentage: number;
  usdRate:          number | null;
}) {
  const [guideRoles,    setGuideRoles]    = useState<SelectOption[]>([]);
  const [guideStatuses, setGuideStatuses] = useState<SelectOption[]>([]);

  useEffect(() => {
    apiClient.get<SelectOption[]>('/inventory/guide-roles')
      .then(r => setGuideRoles(r.data ?? [])).catch(() => {});
    apiClient.get<SelectOption[]>('/inventory/guide-statuses')
      .then(r => setGuideStatuses(r.data ?? [])).catch(() => {});
  }, []);

  const addRow = () =>
    onChange({ ...data, rows: [...data.rows, emptyRow()] });

  const removeRow = (id: string) =>
    onChange({ ...data, rows: data.rows.filter(r => r.id !== id) });

  // Single-field update
  const updateRow = (id: string, field: keyof GuideStaffRow, value: any) =>
    onChange({ ...data, rows: data.rows.map(r => r.id === id ? { ...r, [field]: value } : r) });

  // ── Multi-field update (fixes the stale-closure bug for selects) ───────────
  const updateRowBatch = (id: string, fields: Partial<GuideStaffRow>) =>
    onChange({ ...data, rows: data.rows.map(r => r.id === id ? { ...r, ...fields } : r) });

  const handleUpload = async (id: string, file: File) => {
    updateRow(id, '_uploading', true);
    try {
      const url = await uploadGuideLicense(file);
      onChange({
        ...data,
        rows: data.rows.map(r =>
          r.id === id ? { ...r, guideLicenseUrl: url, _uploading: false, _licenseFile: null } : r
        ),
      });
    } catch {
      updateRow(id, '_uploading', false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-base font-bold text-stone-900">Guide / Staff Pricing</h2>
          <p className="text-xs text-stone-500 mt-0.5">
            Add guides or staff. Rate = Payment/Day × (1 + {markupPercentage}% markup) × Days.
          </p>
        </div>
        <button type="button" onClick={addRow}
          className="flex items-center gap-1.5 px-3.5 py-2 bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold rounded-xl shadow-sm transition-colors">
          <Plus className="w-3.5 h-3.5" /> Add Guide
        </button>
      </div>

      {markupPercentage > 0 && (
        <div className="flex items-center gap-2 px-4 py-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-700 font-medium">
          <span className="font-bold">Markup: {markupPercentage}%</span>
          <span className="text-amber-500">·</span>
          <span>Applied from partner group · Rate with markup = Payment/Day + {markupPercentage}%</span>
        </div>
      )}

      {data.rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-14 border-2 border-dashed border-stone-200 rounded-2xl bg-stone-50/50">
          <div className="text-4xl mb-3">🧭</div>
          <p className="text-sm font-semibold text-stone-500 mb-1">No guides added yet</p>
          <p className="text-xs text-stone-400 mb-4">Add at least one guide or staff member</p>
          <button type="button" onClick={addRow}
            className="flex items-center gap-1.5 px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold rounded-xl shadow-sm transition-colors">
            <Plus className="w-3.5 h-3.5" /> Add First Guide
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {data.rows.map(row => (
            <GuideRow
              key={row.id}
              row={row}
              onChange={updateRow}
              onChangeBatch={updateRowBatch}   // ← pass batch updater
              onRemove={removeRow}
              onUploadLicense={handleUpload}
              guideRoles={guideRoles}
              guideStatuses={guideStatuses}
            />
          ))}
        </div>
      )}

      <PricingTable rows={data.rows} markupPercentage={markupPercentage} usdRate={usdRate} />
    </div>
  );
}