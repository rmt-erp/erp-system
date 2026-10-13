// vendor-detail/ChangeLogsTab.tsx
'use client';

import React, { useState, useCallback, useEffect } from 'react';
import {
  History, Filter, ChevronLeft, ChevronRight, ChevronDown, ChevronUp,
  RotateCcw, AlertCircle, X, Check, Plus, Pencil, AlertTriangle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { vendorApi } from '@/lib/api/vendorApi';
import type { VendorChangeLog, VendorChangeLogQuery, PaginatedChangeLogs } from '../../../../types/vendor';
import { EmptyState, fmtRelative, fieldLabel } from './Shared';
import { usePermission } from '@/hooks/use-permission';
import { useIsSales } from '@/hooks/use-is-sales';

// ── Local type cfg (avoids importing from Shared to prevent circular dep) ─────
const CHANGE_TYPE_CFG = {
  CREATE: { label: 'Created', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: Plus },
  UPDATE: { label: 'Updated', badge: 'bg-amber-50 text-amber-700 border-amber-200',       icon: Pencil },
  DELETE: { label: 'Deleted', badge: 'bg-red-50 text-red-700 border-red-200',             icon: X },
} as const;

// ── Helpers ───────────────────────────────────────────────────────────────────
function buildChangeDescription(log: VendorChangeLog): string {
  if ((log as any).newData?.__revertOf) return 'Reverted to earlier state';
  if (log.changeType === 'CREATE') return 'Vendor created';
  if (log.changeType === 'DELETE') return 'Vendor deleted';
  if (!log.changes?.length) return 'No changes recorded';
  const labels = log.changes.slice(0, 3).map(c => fieldLabel(c.field).toLowerCase());
  const suffix = log.changes.length > 3 ? ` +${log.changes.length - 3} more` : '';
  return `Updated ${labels.join(', ')}${suffix}`;
}

function userDisplayName(log: VendorChangeLog): string {
  if (log.changedByUser) return `${log.changedByUser.firstName} ${log.changedByUser.lastName}`.trim();
  return 'System';
}

function canRevert(log: VendorChangeLog): boolean {
  return log.changeType !== 'CREATE' && !!log.previousData && Object.keys(log.previousData).length > 0;
}

function fmtDateTime(d: string): string {
  try {
    return new Date(d).toLocaleString('en-US', {
      day: 'numeric', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch { return d; }
}

// ── Diff value display ────────────────────────────────────────────────────────
function DiffValue({ value, colorCls }: { value: any; colorCls: string }) {
  if (value === null || value === undefined) {
    return <span className="text-slate-300 italic text-[11px]">null</span>;
  }
  if (typeof value === 'boolean') {
    return <span className={cn('font-semibold text-xs', colorCls)}>{value ? 'true' : 'false'}</span>;
  }
  if (typeof value === 'object') {
    const str = JSON.stringify(value, null, 2);
    if (str.length < 120) {
      return <span className={cn('font-mono text-[10px] leading-relaxed break-all', colorCls)}>{str}</span>;
    }
    return (
      <details className="group">
        <summary className="cursor-pointer text-[10px] font-semibold text-slate-400 hover:text-slate-700 list-none select-none underline underline-offset-2">
          Show JSON
        </summary>
        <pre className={cn('mt-1 text-[10px] font-mono whitespace-pre-wrap break-all leading-relaxed max-h-40 overflow-y-auto', colorCls)}>
          {str}
        </pre>
      </details>
    );
  }
  return <span className={cn('text-xs font-medium break-all', colorCls)}>{String(value)}</span>;
}

// ── Revert confirmation modal ─────────────────────────────────────────────────
function RevertModal({
  log, onConfirm, onCancel, loading,
}: {
  log: VendorChangeLog;
  onConfirm: () => void;
  onCancel: () => void;
  loading: boolean;
}) {
  const isDelete = log.changeType === 'DELETE';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-sm">
      <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md overflow-hidden shadow-xl">
        <div className="flex items-center gap-3 px-5 py-4 border-b border-amber-100 bg-amber-50">
          <div className="w-8 h-8 rounded-lg bg-amber-100 border border-amber-200 flex items-center justify-center shrink-0">
            <RotateCcw className="w-4 h-4 text-amber-700" />
          </div>
          <div>
            <p className="text-sm font-semibold text-amber-900">Revert Change</p>
            <p className="text-xs text-amber-600 mt-0.5">This will overwrite the current vendor state</p>
          </div>
        </div>

        <div className="px-5 py-4 space-y-3">
          <p className="text-sm text-slate-600">
            Reverting vendor to the state before:
          </p>
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 space-y-1">
            <p className="text-xs font-semibold text-slate-700">{buildChangeDescription(log)}</p>
            <p className="text-[11px] text-slate-400">
              by {userDisplayName(log)} · {fmtDateTime(log.createdAt as any)}
            </p>
            {log.changes?.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-2">
                {log.changes.slice(0, 6).map((c, i) => (
                  <span key={i} className="text-[10px] bg-white border border-slate-200 px-1.5 py-0.5 rounded font-mono text-slate-600">
                    {fieldLabel(c.field)}
                  </span>
                ))}
                {log.changes.length > 6 && (
                  <span className="text-[10px] text-slate-400">+{log.changes.length - 6} more</span>
                )}
              </div>
            )}
          </div>

          {isDelete && (
            <div className="flex items-start gap-2 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
              <AlertTriangle className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
              <p className="text-xs text-emerald-700">
                This vendor was <strong>deleted</strong> at this point. Reverting will restore it.
              </p>
            </div>
          )}

          <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
            <p className="text-xs text-amber-700">
              The revert will be recorded as a new change-log entry so it can be undone.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 px-5 py-4 border-t border-slate-100 bg-slate-50/50">
          <button
            onClick={onCancel}
            disabled={loading}
            className="flex-1 py-2 text-sm font-medium text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={loading}
            className="flex-1 py-2 text-sm font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {loading
              ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              : <RotateCcw className="w-3.5 h-3.5" />
            }
            Revert
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main ChangeLogsTab ────────────────────────────────────────────────────────
interface Props {
  vendorId: string;
  onRevertSuccess: () => void;
}

export function ChangeLogsTab({ vendorId, onRevertSuccess }: Props) {
  const isSales       = useIsSales();
  const canRevertLogs = usePermission('vendors.edit') && !isSales;
  const [result,       setResult]       = useState<PaginatedChangeLogs | null>(null);
  const [loading,      setLoading]      = useState(true);
  const [filters,      setFilters]      = useState<VendorChangeLogQuery>({ page: 1, limit: 20 });
  const [expanded,     setExpanded]     = useState<Record<string, boolean>>({});
  const [revertTarget, setRevertTarget] = useState<VendorChangeLog | null>(null);
  const [reverting,    setReverting]    = useState(false);
  const [revertError,  setRevertError]  = useState<string | null>(null);
  const [revertOkId,   setRevertOkId]   = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await vendorApi.getChangeLogs(vendorId, filters);
      setResult(data);
    } catch {
      setResult(null);
    } finally {
      setLoading(false);
    }
  }, [vendorId, filters]);

  useEffect(() => { load(); }, [load]);

  const setPage = (p: number) => setFilters(f => ({ ...f, page: p }));
  const setType = (t: VendorChangeLogQuery['changeType'] | undefined) =>
    setFilters(f => ({ ...f, changeType: t, page: 1 }));

  const handleRevertConfirm = async () => {
    if (!revertTarget || !canRevertLogs) return;
    setReverting(true);
    setRevertError(null);
    try {
      await vendorApi.revertToLog(vendorId, revertTarget.id);
      setRevertOkId(revertTarget.id);
      setRevertTarget(null);
      await load();
      onRevertSuccess();
    } catch (e: any) {
      setRevertError(e?.response?.data?.message ?? e?.message ?? 'Revert failed. Please try again.');
    } finally {
      setReverting(false);
    }
  };

  const TYPE_FILTERS: { label: string; value: VendorChangeLogQuery['changeType'] | undefined }[] = [
    { label: 'All',     value: undefined   },
    { label: 'Created', value: 'CREATE'    },
    { label: 'Updated', value: 'UPDATE'    },
    { label: 'Deleted', value: 'DELETE'    },
  ];

  return (
    <div className="space-y-4">
      {/* Revert modal */}
      {revertTarget && (
        <RevertModal
          log={revertTarget}
          onConfirm={handleRevertConfirm}
          onCancel={() => { setRevertTarget(null); setRevertError(null); }}
          loading={reverting}
        />
      )}

      {/* Revert error */}
      {revertError && (
        <div className="flex items-start gap-2.5 px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-500" />
          <div className="flex-1">{revertError}</div>
          <button onClick={() => setRevertError(null)} className="shrink-0 text-red-400 hover:text-red-700">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Revert success */}
      {revertOkId && (
        <div className="flex items-center gap-2.5 px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-700">
          <Check className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
          <span className="flex-1 font-medium">Vendor successfully reverted. A new log entry has been recorded.</span>
          <button onClick={() => setRevertOkId(null)} className="shrink-0 text-emerald-400 hover:text-emerald-700">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-2">
        <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        <div className="flex items-center gap-1">
          {TYPE_FILTERS.map(f => (
            <button
              key={String(f.value)}
              onClick={() => setType(f.value)}
              className={cn(
                'text-xs font-medium px-2.5 py-1.5 rounded-lg border transition-all',
                filters.changeType === f.value
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 ml-auto">
          <input
            type="date"
            value={filters.startDate ?? ''}
            onChange={e => setFilters(f => ({ ...f, startDate: e.target.value || undefined, page: 1 }))}
            className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 text-slate-600 bg-white focus:outline-none focus:ring-1 focus:ring-slate-300"
          />
          <span className="text-slate-300 text-xs">→</span>
          <input
            type="date"
            value={filters.endDate ?? ''}
            onChange={e => setFilters(f => ({ ...f, endDate: e.target.value || undefined, page: 1 }))}
            className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 text-slate-600 bg-white focus:outline-none focus:ring-1 focus:ring-slate-300"
          />
        </div>
      </div>

      {/* Log list */}
      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[1, 2, 3].map(i => <div key={i} className="h-20 bg-slate-100 rounded-xl" />)}
        </div>
      ) : !result || result.data.length === 0 ? (
        <EmptyState icon={<History className="w-8 h-8" />} text="No change logs found for this vendor." />
      ) : (
        <div className="space-y-2">
          {result.data.map(log => {
            const isRevert   = !!(log as any).newData?.__revertOf;
            const cfg        = CHANGE_TYPE_CFG[log.changeType];
            const LogIcon    = cfg.icon;
            const isOpen     = expanded[log.id] ?? false;
            const hasDetail  = (log.changes?.length > 0) || !!log.previousData || !!log.newData;
            const revertable = canRevert(log);
            const wasOk      = revertOkId === log.id;

            return (
              <div
                key={log.id}
                className={cn(
                  'bg-white border rounded-xl overflow-hidden transition-all',
                  wasOk ? 'border-emerald-300' : 'border-slate-200',
                )}
              >
                <div className="flex items-start gap-3 px-4 py-3.5">
                  <div className={cn(
                    'w-7 h-7 rounded-full flex items-center justify-center shrink-0 mt-0.5 border',
                    isRevert ? 'bg-violet-50 border-violet-200' : cfg.badge,
                  )}>
                    {isRevert
                      ? <RotateCcw className="w-3 h-3 text-violet-600" />
                      : <LogIcon className="w-3 h-3" />
                    }
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <span className={cn(
                        'text-[10px] font-semibold px-1.5 py-0.5 rounded border uppercase tracking-wide',
                        isRevert ? 'bg-violet-50 text-violet-700 border-violet-200' : cfg.badge,
                      )}>
                        {isRevert ? 'Reverted' : cfg.label}
                      </span>
                      <span className="text-xs font-medium text-slate-700">{buildChangeDescription(log)}</span>
                      {log.changes?.length > 0 && (
                        <span className="text-[10px] text-slate-400 bg-slate-50 px-1.5 py-0.5 rounded border border-slate-100">
                          {log.changes.length} field{log.changes.length !== 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                      <span>{userDisplayName(log)}</span>
                      <span className="text-slate-200">·</span>
                      <span title={fmtDateTime(log.createdAt as any)}>{fmtRelative(log.createdAt as any)}</span>
                      <span className="text-slate-200">·</span>
                      <span className="font-mono">{fmtDateTime(log.createdAt as any)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {revertable && !isRevert && canRevertLogs && (
                      <button
                        onClick={() => { setRevertTarget(log); setRevertError(null); setRevertOkId(null); }}
                        className="flex items-center gap-1 text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg hover:bg-amber-100 transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span className="hidden sm:inline">Revert</span>
                      </button>
                    )}
                    {hasDetail && (
                      <button
                        onClick={() => setExpanded(p => ({ ...p, [log.id]: !isOpen }))}
                        className="p-1.5 rounded-lg hover:bg-slate-100 transition-colors text-slate-400"
                        title={isOpen ? 'Collapse' : 'Show changes'}
                      >
                        {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                    )}
                  </div>
                </div>

                {/* Expanded detail */}
                {isOpen && (
                  <div className="border-t border-slate-100">
                    {/* Field diff table */}
                    {log.changeType === 'UPDATE' && log.changes?.length > 0 && (
                      <div className="px-4 py-4">
                        <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 mb-3">
                          {isRevert ? 'Fields Restored' : 'Field Changes'}
                        </p>
                        <div className="border border-slate-200 rounded-lg overflow-hidden">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200">
                                <th className="text-left px-3 py-2 text-[10px] font-semibold tracking-widest text-slate-400 uppercase w-1/4">
                                  Field
                                </th>
                                <th className="text-left px-3 py-2 text-[10px] font-semibold tracking-widest text-red-400 uppercase">
                                  {isRevert ? 'Reverted From' : 'Before'}
                                </th>
                                <th className="text-left px-3 py-2 text-[10px] font-semibold tracking-widest text-emerald-600 uppercase">
                                  {isRevert ? 'Restored To' : 'After'}
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {log.changes.map((change, idx) => (
                                <tr key={idx} className={cn('border-b border-slate-50 last:border-0 align-top', idx % 2 ? 'bg-slate-50/30' : 'bg-white')}>
                                  <td className="px-3 py-2.5 font-medium text-slate-700 whitespace-nowrap">
                                    {fieldLabel(change.field)}
                                  </td>
                                  <td className="px-3 py-2.5 max-w-[200px]">
                                    <DiffValue value={change.oldValue} colorCls="text-red-600" />
                                  </td>
                                  <td className="px-3 py-2.5 max-w-[200px]">
                                    <DiffValue value={change.newValue} colorCls="text-emerald-700" />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {log.changeType === 'CREATE' && (
                      <div className="px-4 py-3 bg-emerald-50/40">
                        <p className="text-xs text-emerald-700 font-semibold">Vendor Created</p>
                        <p className="text-[11px] text-emerald-600 mt-0.5">
                          Initial snapshot is stored below. This entry cannot be reverted.
                        </p>
                      </div>
                    )}

                    {log.changeType === 'DELETE' && (
                      <div className="px-4 py-3 bg-red-50/60">
                        <p className="text-xs font-semibold text-red-700">Vendor was deleted at this point.</p>
                        <p className="text-[11px] text-red-600 mt-0.5">
                          Reverting will restore the vendor from the snapshot below.
                        </p>
                      </div>
                    )}

                    {/* Full JSON snapshots */}
                    {(log.previousData || log.newData) && (
                      <div className="px-4 pb-4 space-y-2 mt-1">
                        {log.previousData && (
                          <details className="group">
                            <summary className="cursor-pointer flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-slate-700 transition-colors py-1.5 select-none list-none">
                              <ChevronDown className="w-3.5 h-3.5 group-open:rotate-180 transition-transform shrink-0" />
                              {isRevert ? 'State Before Revert' : 'Previous Snapshot'}
                            </summary>
                            <pre className="mt-2 text-[10px] font-mono bg-slate-50 border border-slate-200 rounded-lg p-3 overflow-x-auto text-slate-500 max-h-52 leading-relaxed">
                              {JSON.stringify(log.previousData, null, 2)}
                            </pre>
                          </details>
                        )}
                        {log.newData && (
                          <details className="group">
                            <summary className="cursor-pointer flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-slate-700 transition-colors py-1.5 select-none list-none">
                              <ChevronDown className="w-3.5 h-3.5 group-open:rotate-180 transition-transform shrink-0" />
                              {isRevert ? 'State After Revert (Current)' : 'New Snapshot'}
                            </summary>
                            <pre className="mt-2 text-[10px] font-mono bg-emerald-50/50 border border-emerald-100 rounded-lg p-3 overflow-x-auto text-slate-500 max-h-52 leading-relaxed">
                              {JSON.stringify(
                                Object.fromEntries(
                                  Object.entries(log.newData).filter(([k]) => !k.startsWith('__'))
                                ),
                                null, 2,
                              )}
                            </pre>
                          </details>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {result && result.totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <p className="text-xs text-slate-400">
            {((result.page - 1) * result.limit) + 1}–{Math.min(result.page * result.limit, result.total)} of {result.total}
          </p>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setPage(result.page - 1)}
              disabled={result.page <= 1}
              className="p-1.5 rounded-lg border border-slate-200 hover:border-slate-300 disabled:opacity-30 transition-colors"
            >
              <ChevronLeft className="w-4 h-4 text-slate-500" />
            </button>
            {Array.from({ length: Math.min(result.totalPages, 7) }, (_, i) => i + 1).map(p => (
              <button
                key={p}
                onClick={() => setPage(p)}
                className={cn(
                  'w-8 h-8 rounded-lg text-xs font-medium transition-colors',
                  result.page === p
                    ? 'bg-slate-800 text-white'
                    : 'border border-slate-200 text-slate-600 hover:border-slate-300',
                )}
              >
                {p}
              </button>
            ))}
            <button
              onClick={() => setPage(result.page + 1)}
              disabled={result.page >= result.totalPages}
              className="p-1.5 rounded-lg border border-slate-200 hover:border-slate-300 disabled:opacity-30 transition-colors"
            >
              <ChevronRight className="w-4 h-4 text-slate-500" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}