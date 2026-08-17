'use client';

import { useState } from 'react';
import { Copy, Loader2, CheckCircle2, AlertCircle, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { vendorApi } from '@/lib/api/vendorApi';
import { serviceApi } from '@/lib/api/serviceApi';
import { itineraryApi } from '@/lib/api/itineraryApi';
import { usePermission } from '@/hooks/use-permission';

interface FiscalYearOption {
  id:       string;
  name:     string;
  isActive: boolean;
  isClosed: boolean;
}

interface ImportResult {
  vendors:     number;
  services:    number;
  itineraries: number;
}

interface Props {
  /** The FY the user is currently viewing — data will be copied INTO this */
  targetFyId:   string;
  targetFyName: string;
  /** All fiscal years (to pick a source from) */
  years:        FiscalYearOption[];
  isFyClosed?:  boolean;
}

type ImportStatus = 'idle' | 'running' | 'done' | 'error';

export function ImportFromFiscalYear({ targetFyId, targetFyName, years, isFyClosed }: Props) {
  const canImportVendors     = usePermission('vendors.create');
  const canImportServices    = usePermission('services.create');
  const canImportItineraries = usePermission('itinerary.import');

  const [sourceFyId,  setSourceFyId]  = useState('');
  const [what,        setWhat]        = useState<{ vendors: boolean; services: boolean; itineraries: boolean }>({
    vendors:     true,
    services:    true,
    itineraries: true,
  });
  const [status,      setStatus]      = useState<ImportStatus>('idle');
  const [result,      setResult]      = useState<ImportResult | null>(null);
  const [error,       setError]       = useState<string | null>(null);
  const [confirmed,   setConfirmed]   = useState(false);

  // Sources = all FYs except the target itself
  const sources = years.filter(y => y.id !== targetFyId);

  const handleImport = async () => {
    if (!sourceFyId || !confirmed) return;
    setStatus('running');
    setError(null);
    setResult(null);

    try {
      const [v, s, i] = await Promise.all([
        what.vendors && canImportVendors         ? vendorApi.importFromFiscalYear(sourceFyId, targetFyId)     : Promise.resolve({ imported: 0 }),
        what.services && canImportServices        ? serviceApi.importFromFiscalYear(sourceFyId, targetFyId)    : Promise.resolve({ imported: 0 }),
        what.itineraries && canImportItineraries  ? itineraryApi.importFromFiscalYear(sourceFyId, targetFyId)  : Promise.resolve({ imported: 0 }),
      ]);
      setResult({ vendors: v.imported, services: s.imported, itineraries: i.imported });
      setStatus('done');
      setConfirmed(false);
    } catch (e: any) {
      setError(e?.message ?? 'Import failed. Please try again.');
      setStatus('error');
    }
  };

  if (isFyClosed) return null;
  if (!canImportVendors && !canImportServices && !canImportItineraries) return null;

  return (
    <div className="overflow-hidden border rounded-xl border-border/70 bg-card shadow-sm">
      {/* Header */}
      <div className="flex items-center gap-3 p-5 bg-muted/50 border-b border-border/40">
        <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-violet-500 shadow-lg shadow-violet-500/20">
          <Copy className="w-5 h-5 text-white" />
        </div>
        <div>
          <p className="text-xs font-medium tracking-wider uppercase text-muted-foreground">
            Data import
          </p>
          <h2 className="text-base font-bold tracking-tight">
            Import from another fiscal year
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Copy vendors, services, and/or itineraries into <strong>{targetFyName}</strong>. Existing records are not affected.
          </p>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {sources.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">
            No other fiscal years available to import from.
          </p>
        ) : (
          <>
            {/* Source FY picker */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Copy from
              </label>
              <div className="relative">
                <select
                  value={sourceFyId}
                  onChange={e => { setSourceFyId(e.target.value); setConfirmed(false); setStatus('idle'); }}
                  disabled={status === 'running'}
                  className="w-full appearance-none h-10 pl-3 pr-8 text-sm rounded-lg border border-input bg-background hover:border-ring/50 focus:outline-none focus:ring-2 focus:ring-ring/30 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <option value="">Select a fiscal year…</option>
                  {sources.map(fy => (
                    <option key={fy.id} value={fy.id}>
                      {fy.name}
                      {fy.isActive ? ' (Active)' : ''}
                      {fy.isClosed ? ' (Closed)' : ''}
                    </option>
                  ))}
                </select>
                <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
              </div>
            </div>

            {/* What to import */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                What to import
              </label>
              <div className="flex flex-wrap gap-2">
                {([
                  { key: 'vendors',     label: '🏢 Vendors',     allowed: canImportVendors     },
                  { key: 'services',    label: '⚙️ Services',    allowed: canImportServices    },
                  { key: 'itineraries', label: '🗺️ Itineraries', allowed: canImportItineraries },
                ] as const)
                  .filter(({ allowed }) => allowed)
                  .map(({ key, label }) => (
                  <button
                    key={key}
                    type="button"
                    disabled={status === 'running'}
                    onClick={() => setWhat(w => ({ ...w, [key]: !w[key] }))}
                    className={cn(
                      'flex items-center gap-2 h-9 px-3 text-xs font-semibold rounded-lg border transition-all',
                      what[key]
                        ? 'bg-violet-50 border-violet-300 text-violet-700'
                        : 'bg-background border-border text-muted-foreground hover:border-ring/40',
                      'disabled:opacity-50',
                    )}
                  >
                    <span className={cn(
                      'w-3.5 h-3.5 rounded border-2 flex items-center justify-center flex-shrink-0 transition-colors',
                      what[key] ? 'border-violet-500 bg-violet-500' : 'border-muted-foreground/40',
                    )}>
                      {what[key] && <CheckCircle2 className="w-2.5 h-2.5 text-white" />}
                    </span>
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Confirm checkbox */}
            {sourceFyId && (
              <label className={cn(
                'flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors',
                confirmed ? 'bg-amber-50 border-amber-200' : 'bg-muted/30 border-border hover:bg-muted/60',
              )}>
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={e => setConfirmed(e.target.checked)}
                  disabled={status === 'running'}
                  className="mt-0.5 w-4 h-4 accent-amber-500 cursor-pointer"
                />
                <span className="text-xs text-foreground leading-relaxed">
                  I understand this will <strong>duplicate</strong> records from{' '}
                  <strong>{sources.find(y => y.id === sourceFyId)?.name}</strong> into{' '}
                  <strong>{targetFyName}</strong>. Existing records will not be changed or deleted.
                </span>
              </label>
            )}

            {/* Action button */}
            <button
              type="button"
              onClick={handleImport}
              disabled={!sourceFyId || !confirmed || status === 'running' || !Object.values(what).some(Boolean)}
              className={cn(
                'flex items-center justify-center gap-2 w-full h-10 rounded-lg text-sm font-semibold transition-all',
                sourceFyId && confirmed && Object.values(what).some(Boolean) && status !== 'running'
                  ? 'bg-violet-600 hover:bg-violet-700 text-white shadow-sm'
                  : 'bg-muted text-muted-foreground cursor-not-allowed',
              )}
            >
              {status === 'running' ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Importing…</>
              ) : (
                <><Copy className="w-4 h-4" /> Import data</>
              )}
            </button>

            {/* Results */}
            {status === 'done' && result && (
              <div className="flex items-start gap-3 p-4 rounded-lg bg-emerald-50 border border-emerald-200">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div className="text-sm text-emerald-800 space-y-0.5">
                  <p className="font-semibold">Import complete</p>
                  <p className="text-xs text-emerald-700">
                    {result.vendors} vendor{result.vendors !== 1 ? 's' : ''},{' '}
                    {result.services} service{result.services !== 1 ? 's' : ''},{' '}
                    {result.itineraries} itinerar{result.itineraries !== 1 ? 'ies' : 'y'} copied into <strong>{targetFyName}</strong>.
                  </p>
                </div>
              </div>
            )}

            {status === 'error' && error && (
              <div className="flex items-start gap-3 p-4 rounded-lg bg-destructive/5 border border-destructive/20">
                <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
                <div className="text-sm text-destructive">
                  <p className="font-semibold">Import failed</p>
                  <p className="text-xs mt-0.5">{error}</p>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}