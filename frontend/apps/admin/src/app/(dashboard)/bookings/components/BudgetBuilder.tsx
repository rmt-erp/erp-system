'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, PlusCircle, Trash2, X, Search, AlertTriangle, Info, Eye, Check, Loader2, CloudOff, RotateCcw } from 'lucide-react';
import type { Booking } from '@/lib/api/bookingApi';
import { bookingBudgetApi, type BookingBudgets } from '@/lib/api/bookingBudgetApi';
import {
  BUDGET_CATEGORIES, BUDGET_SECTIONS, TDS_MODES, DEFAULT_TDS_RATE, EMPTY_HEADER,
  budgetSectionOfItem, categoryLabel, computeItem, computeTotals, defaultTdsFor, fmtNpr,
  normaliseSavedBudget, resolveSavedItems,
  type BudgetCategory, type BudgetItem, type BudgetSection, type SavedBudget, type TdsMode,
} from '@/lib/booking-budget';
import { useBookingBudgetItems } from './useBookingBudgetItems';
import { BudgetPreview } from './BudgetPreview';
import { buildBudgetExcelModel, downloadBudgetExcel, type BudgetHeaderInput } from '@/lib/export/BookingBudgetExcel';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/use-auth';

const field =
  'w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-400 disabled:bg-slate-50 disabled:text-slate-400';

const SOURCE_STYLE: Record<BudgetItem['baseSource'], string> = {
  service: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  vendor: 'bg-sky-50 text-sky-700 border-sky-200',
  manual: 'bg-slate-50 text-slate-600 border-slate-200',
  missing: 'bg-amber-50 text-amber-700 border-amber-200',
};
const SOURCE_LABEL: Record<BudgetItem['baseSource'], string> = {
  service: 'Service base', vendor: 'Vendor base', manual: 'Manual', missing: 'Enter price',
};

type BudgetData = Omit<SavedBudget, 'savedAt' | 'savedBy'>;
type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

/** Older versions kept the budget in this browser only. It is read once, to move it onto the booking. */
const localKey = (bookingId: string, kind: string) => `budget-builder:${bookingId}:${kind}`;

function loadLocal(bookingId: string, kind: string): unknown | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(localKey(bookingId, kind));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Full-page budget builder. Left: every line of the booking's cost breakdown at its BASE price — add them one by one
 * or all at once. Right: the lines in the budget, all editable and removable, with TDS per row.
 *
 * The budget is saved on the booking itself (PUT /bookings/:id/budget/:kind) a moment after every change, so it
 * follows the user across browsers and devices. "Preview" shows the Excel file on this page; "Generate Excel"
 * downloads it.
 */
export function BudgetBuilder({ booking, kind }: { booking: Booking; kind: 'preliminary' | 'final' }) {
  const { items: source, isLoading, hasDays, paxSize, days } = useBookingBudgetItems(booking);
  const { toast } = useToast();
  const { user } = useAuth();
  /** "Budget prepared by" falls back to the signed-in user while the box is empty (nothing is saved for it). */
  const userName = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim();
  const qc = useQueryClient();
  const queryKey = ['booking-budget', booking.id];

  // ── The saved budgets of this booking ──
  const savedQ = useQuery({
    queryKey,
    queryFn: () => bookingBudgetApi.get(booking.id),
    retry: 1,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const [hydrated, setHydrated] = useState(false);
  const [header, setHeader] = useState<BudgetHeaderInput>(EMPTY_HEADER);
  const [added, setAdded] = useState<string[]>([]);                       // keys of source items in the budget
  const [edits, setEdits] = useState<Record<string, Partial<BudgetItem>>>({});
  const [custom, setCustom] = useState<BudgetItem[]>([]);
  const [catTds, setCatTds] = useState<Record<string, { mode: TdsMode; rate: number }>>({});
  const [removed, setRemoved] = useState<string[]>([]);                   // final budget: lines taken out
  const [filter, setFilter] = useState<BudgetCategory | 'all'>('all');
  const [search, setSearch] = useState('');
  const [view, setView] = useState<'build' | 'preview'>('build');
  const [exporting, setExporting] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [savedInfo, setSavedInfo] = useState<{ at?: string; by?: string | null }>({});

  const lastSaved = useRef('');                                           // snapshot the server has
  const pending = useRef<{ snapshot: string; data: BudgetData } | null>(null);
  const chain = useRef<Promise<unknown>>(Promise.resolve());              // keeps saves in order

  // Load once the server answered: the booking's saved budget, else (one time) the old browser-only copy.
  useEffect(() => {
    if (hydrated || !savedQ.isSuccess || savedQ.isFetching) return;
    const server = savedQ.data?.[kind] ?? null;
    const local = server ? null : loadLocal(booking.id, kind);
    const p = normaliseSavedBudget(server ?? local);
    setAdded(p.added); setEdits(p.edits); setCustom(p.custom); setHeader(p.header); setCatTds(p.catTds); setRemoved(p.removed);
    setSavedInfo({ at: p.savedAt, by: p.savedBy });
    const loaded: BudgetData = { added: p.added, edits: p.edits, custom: p.custom, header: p.header, catTds: p.catTds, removed: p.removed };
    // A browser-only copy is not on the server yet: leave "last saved" empty so it is pushed up straight away.
    lastSaved.current = server || !local ? JSON.stringify(loaded) : '';
    setSaveState(server ? 'saved' : 'idle');
    setHydrated(true);
  }, [hydrated, savedQ.isSuccess, savedQ.isFetching, savedQ.data, kind, booking.id]);

  const data: BudgetData = useMemo(
    () => ({ added, edits, custom, header, catTds, removed }),
    [added, edits, custom, header, catTds, removed],
  );
  const snapshot = useMemo(() => JSON.stringify(data), [data]);

  const persist = (snap: string, d: BudgetData) => {
    chain.current = chain.current.then(async () => {
      if (snap === lastSaved.current) return;
      setSaveState('saving');
      try {
        const res = await bookingBudgetApi.save(booking.id, kind, d);
        lastSaved.current = snap;
        const fresh = (res?.[kind] ?? null) as (Partial<SavedBudget> & Record<string, unknown>) | null;
        qc.setQueryData<BookingBudgets>(queryKey, (old) => ({
          preliminary: old?.preliminary ?? null, final: old?.final ?? null, [kind]: fresh,
        }));
        setSavedInfo({ at: fresh?.savedAt, by: fresh?.savedBy ?? null });
        // If the user kept editing while this save ran, the next one is already queued.
        setSaveState(pending.current && pending.current.snapshot !== snap ? 'dirty' : 'saved');
        if (pending.current?.snapshot === snap) pending.current = null;
        try { window.localStorage.removeItem(localKey(booking.id, kind)); } catch { /* ignore */ }
      } catch {
        setSaveState('error');
      }
    });
  };

  // Save a moment after the last change.
  useEffect(() => {
    if (!hydrated) return;
    if (snapshot === lastSaved.current) {
      pending.current = null;
      setSaveState((s) => (s === 'dirty' ? 'saved' : s));
      return;
    }
    pending.current = { snapshot, data };
    setSaveState('dirty');
    const t = setTimeout(() => persist(snapshot, data), 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, hydrated]);

  // Leaving the page with an unsaved change: send it now, and warn on a tab close / refresh.
  useEffect(() => {
    return () => {
      const p = pending.current;
      if (p && p.snapshot !== lastSaved.current) void bookingBudgetApi.save(booking.id, kind, p.data).catch(() => undefined);
    };
  }, [booking.id, kind]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (pending.current && pending.current.snapshot !== lastSaved.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  // ── Rows ──
  const sourceByKey = useMemo(() => new Map(source.map((s) => [s.key, s])), [source]);
  const addedSet = useMemo(() => new Set(added), [added]);

  const budgetItems: BudgetItem[] = useMemo(
    () => resolveSavedItems({ ...normaliseSavedBudget(null), added, edits, custom }, sourceByKey),
    [added, sourceByKey, edits, custom],
  );
  const totals = useMemo(() => computeTotals(budgetItems), [budgetItems]);

  /** Saved lines whose cost-breakdown line no longer exists (the itinerary changed since). */
  const orphaned = useMemo(
    () => (isLoading ? 0 : added.filter((k) => !sourceByKey.has(k)).length),
    [isLoading, added, sourceByKey],
  );

  // ── Final budget: the preliminary side ──
  const prelimSaved = useMemo(
    () => (kind === 'final' && savedQ.data?.preliminary ? normaliseSavedBudget(savedQ.data.preliminary) : null),
    [kind, savedQ.data],
  );
  /** The lines of the preliminary budget: the one saved on the booking, else every line at its current base price. */
  const baselineItems: BudgetItem[] = useMemo(() => {
    if (kind !== 'final') return [];
    return prelimSaved ? resolveSavedItems(prelimSaved, sourceByKey) : source;
  }, [kind, prelimSaved, sourceByKey, source]);
  /** Lines that were in the preliminary budget but are not in the final one — listed with a zero final amount. */
  const removedItems: BudgetItem[] = useMemo(() => {
    if (kind !== 'final') return [];
    const current = new Set(budgetItems.map((i) => i.key));
    if (prelimSaved) return baselineItems.filter((b) => !current.has(b.key));
    const explicit = new Set(removed);
    return baselineItems.filter((b) => explicit.has(b.key) && !current.has(b.key));
  }, [kind, prelimSaved, baselineItems, budgetItems, removed]);

  const visibleSource = useMemo(() => {
    const q = search.trim().toLowerCase();
    return source.filter(
      (s) => (filter === 'all' || s.category === filter) && (!q || `${s.label} ${s.detail}`.toLowerCase().includes(q)),
    );
  }, [source, filter, search]);
  const pool = visibleSource.filter((s) => !addedSet.has(s.key));

  const presentCategories = useMemo(
    () => BUDGET_CATEGORIES.filter((c) => budgetItems.some((i) => i.category === c.key)),
    [budgetItems],
  );

  const add = (keys: string[]) => {
    setAdded((cur) => [...cur, ...keys.filter((k) => !cur.includes(k))]);
    setRemoved((cur) => cur.filter((k) => !keys.includes(k)));
  };
  const remove = (key: string) => {
    if (key.startsWith('custom:')) {
      setCustom((cur) => cur.filter((c) => c.key !== key));
    } else {
      setAdded((cur) => cur.filter((k) => k !== key));
      if (kind === 'final') setRemoved((cur) => (cur.includes(key) ? cur : [...cur, key]));
    }
  };
  const removeAll = () => {
    if (kind === 'final') setRemoved((cur) => [...new Set([...cur, ...added])]);
    setAdded([]);
    setCustom([]);
  };
  /** Puts a removed line back into the final budget, with the figures it had in the preliminary budget. */
  const restore = (b: BudgetItem) => {
    if (b.key.startsWith('custom:')) {
      setCustom((cur) => (cur.some((c) => c.key === b.key) ? cur : [...cur, b]));
      return;
    }
    const keep: Partial<BudgetItem> = { quantity: b.quantity, days: b.days, rate: b.rate, tdsMode: b.tdsMode, tdsRate: b.tdsRate };
    if (b.special !== undefined) keep.special = b.special;
    setAdded((cur) => (cur.includes(b.key) ? cur : [...cur, b.key]));
    setEdits((cur) => ({ ...cur, [b.key]: { ...cur[b.key], ...keep } }));
    setRemoved((cur) => cur.filter((k) => k !== b.key));
  };
  /** Final budget: begin from the saved preliminary budget instead of an empty one. */
  const startFromPreliminary = () => {
    if (!prelimSaved) return;
    setAdded(prelimSaved.added);
    setEdits(prelimSaved.edits);
    setCustom(prelimSaved.custom);
    setCatTds(prelimSaved.catTds);
    setRemoved([]);
    setHeader((h) => (Object.values(h).some(Boolean) ? h : prelimSaved.header));
  };
  const patch = (key: string, p: Partial<BudgetItem>) => {
    if (key.startsWith('custom:')) setCustom((cur) => cur.map((c) => (c.key === key ? { ...c, ...p } : c)));
    else setEdits((cur) => ({ ...cur, [key]: { ...cur[key], ...p } }));
  };
  const addCustom = () => {
    const d = defaultTdsFor('other');
    setCustom((cur) => [
      ...cur,
      {
        key: `custom:${Date.now()}`, category: 'other', label: 'New item', detail: '', dayNumber: null,
        quantity: 1, days: 1, rate: 0, baseSource: 'manual', baseNote: 'Entered by hand',
        tdsMode: d.mode, tdsRate: d.rate,
      },
    ]);
  };
  /** Sets TDS mode/rate on every budget row of a category. */
  const applyTdsToCategory = (cat: BudgetCategory, mode: TdsMode, rate: number) => {
    budgetItems.filter((i) => i.category === cat).forEach((i) => patch(i.key, { tdsMode: mode, tdsRate: rate }));
  };
  const catTdsOf = (cat: BudgetCategory) => catTds[cat] ?? defaultTdsFor(cat);

  const num = (v: string) => (v === '' ? 0 : Math.max(0, Number(v) || 0));

  const excelModel = () =>
    buildBudgetExcelModel(
      kind, booking, budgetItems, days,
      { ...header, preparedBy: header.preparedBy.trim() || userName },
      baselineItems, removedItems,
    );
  const previewModel = useMemo(
    () => (view === 'preview' ? excelModel() : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view, kind, booking, budgetItems, days, header, userName, baselineItems, removedItems],
  );

  async function handleExport() {
    if (budgetItems.length === 0) return;
    setExporting(true);
    try {
      await downloadBudgetExcel(excelModel());
    } catch (e) {
      toast({ title: 'Could not create the Excel file', description: e instanceof Error ? e.message : 'Please try again.', variant: 'destructive' });
    } finally {
      setExporting(false);
    }
  }

  const saveBadge = (() => {
    const when = savedInfo.at ? new Date(savedInfo.at).toLocaleString() : '';
    const by = savedInfo.by ? ` by ${savedInfo.by}` : '';
    if (saveState === 'saving') return <span className="inline-flex items-center gap-1 text-slate-500"><Loader2 className="h-3 w-3 animate-spin" /> Saving…</span>;
    if (saveState === 'dirty') return <span className="text-slate-500">Unsaved changes…</span>;
    if (saveState === 'error') {
      return (
        <span className="inline-flex items-center gap-1 text-rose-600">
          <CloudOff className="h-3 w-3" /> Could not save
          <button type="button" onClick={() => persist(snapshot, data)} className="ml-1 inline-flex items-center gap-0.5 underline"><RotateCcw className="h-3 w-3" /> Retry</button>
        </span>
      );
    }
    if (saveState === 'saved') return <span className="inline-flex items-center gap-1 text-emerald-700"><Check className="h-3 w-3" /> Saved on the booking{when ? ` · ${when}` : ''}{by}</span>;
    return <span className="text-slate-400">Saved on the booking automatically as you work</span>;
  })();

  if (savedQ.isError) {
    return (
      <div className="space-y-3 p-10 text-sm text-slate-600">
        <p>The saved budget could not be loaded, so nothing was changed. Editing is paused so that nothing saved is overwritten.</p>
        <button type="button" onClick={() => savedQ.refetch()} className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700">Try again</button>
      </div>
    );
  }
  if (!hydrated) {
    return <div className="p-10 text-sm text-slate-500">Loading the saved budget…</div>;
  }
  if (isLoading) {
    return <div className="p-10 text-sm text-slate-500">Reading base prices from the service and vendor modules…</div>;
  }
  if (!hasDays) {
    return <div className="p-10 text-sm text-slate-500">This booking has no days, so there is nothing to budget.</div>;
  }

  const rows = (section: BudgetSection) => budgetItems.filter((i) => budgetSectionOfItem(i) === section);

  const renderRow = (it: BudgetItem) => {
    const amt = computeItem(it);
    return (
      <tr key={it.key} className="border-t border-slate-100 align-top">
        <td className="px-2 py-2 text-xs text-slate-500 whitespace-nowrap">{it.dayNumber ? `Day ${it.dayNumber}` : '—'}</td>
        <td className="px-2 py-2 min-w-[200px]">
          {it.key.startsWith('custom:') ? (
            <div className="space-y-1">
              <input className={field} value={it.label} onChange={(e) => patch(it.key, { label: e.target.value })} />
              <select
                className={field}
                value={it.category}
                onChange={(e) => {
                  const cat = e.target.value as BudgetCategory;
                  const d = defaultTdsFor(cat);
                  patch(it.key, { category: cat, tdsMode: d.mode, tdsRate: d.rate });
                }}
              >
                {BUDGET_CATEGORIES.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </select>
            </div>
          ) : (
            <>
              <div className="text-xs font-medium text-slate-800">{it.label}</div>
              <div className="text-[11px] text-slate-400">{it.detail}</div>
            </>
          )}
          <span
            title={it.baseNote}
            className={`mt-1 inline-block rounded border px-1.5 py-0.5 text-[10px] ${SOURCE_STYLE[it.baseSource]}`}
          >
            {SOURCE_LABEL[it.baseSource]}
          </span>
          {it.category === 'permit' && (
            <label className="ml-2 mt-1 inline-flex items-center gap-1 text-[10px] text-slate-500" title="Special (restricted) area permits are printed in section C">
              <input
                type="checkbox" className="h-3 w-3"
                checked={budgetSectionOfItem(it) === 'C'}
                onChange={(e) => patch(it.key, { special: e.target.checked })}
              />
              Special area (C)
            </label>
          )}
        </td>
        <td className="px-2 py-2 w-16"><input type="number" min={0} className={field} value={it.quantity} onChange={(e) => patch(it.key, { quantity: num(e.target.value) })} /></td>
        <td className="px-2 py-2 w-16"><input type="number" min={0} className={field} value={it.days} onChange={(e) => patch(it.key, { days: num(e.target.value) })} /></td>
        <td className="px-2 py-2 w-28"><input type="number" min={0} className={field} value={it.rate} onChange={(e) => patch(it.key, { rate: num(e.target.value), baseSource: it.baseSource === 'missing' ? 'manual' : it.baseSource })} /></td>
        <td className="px-2 py-2 w-40">
          <select className={field} value={it.tdsMode} onChange={(e) => patch(it.key, { tdsMode: e.target.value as TdsMode })}>
            {TDS_MODES.map((m) => <option key={m.mode} value={m.mode}>{m.label}</option>)}
          </select>
        </td>
        <td className="px-2 py-2 w-16">
          <div className="relative">
            <input type="number" min={0} max={99} disabled={it.tdsMode === 'none'} className={field} value={it.tdsRate} onChange={(e) => patch(it.key, { tdsRate: num(e.target.value) })} />
          </div>
        </td>
        <td className="px-2 py-2 text-right text-xs tabular-nums text-slate-700 whitespace-nowrap">{fmtNpr(amt.gross)}</td>
        <td className="px-2 py-2 text-right text-xs tabular-nums text-slate-500 whitespace-nowrap">{fmtNpr(amt.tds)}</td>
        <td className="px-2 py-2 text-right text-xs font-semibold tabular-nums text-slate-900 whitespace-nowrap">{fmtNpr(amt.payable)}</td>
        <td className="px-2 py-2 w-8">
          <button type="button" onClick={() => remove(it.key)} title="Remove from budget" className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </td>
      </tr>
    );
  };

  const renderSection = (section: BudgetSection, title: string) => {
    const list = rows(section);
    const sub = section === 'A' ? totals.sectionA : section === 'B' ? totals.sectionB : totals.sectionC;
    return (
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
          <h3 className="text-sm font-semibold text-slate-800">{section}. {title}</h3>
          <span className="text-xs text-slate-500">{list.length} item{list.length === 1 ? '' : 's'} · payable <b className="text-slate-800">{fmtNpr(sub.payable)}</b></span>
        </div>
        {list.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-slate-400">Nothing added yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="text-[11px] uppercase tracking-wide text-slate-400">
                  <th className="px-2 py-2 font-medium">Day</th><th className="px-2 py-2 font-medium">Item</th>
                  <th className="px-2 py-2 font-medium">Qty</th><th className="px-2 py-2 font-medium">Days</th>
                  <th className="px-2 py-2 font-medium">Base rate (NPR)</th><th className="px-2 py-2 font-medium">TDS</th>
                  <th className="px-2 py-2 font-medium">%</th><th className="px-2 py-2 text-right font-medium">Amount</th>
                  <th className="px-2 py-2 text-right font-medium">TDS</th><th className="px-2 py-2 text-right font-medium">Payable</th><th />
                </tr>
              </thead>
              <tbody>{list.map(renderRow)}</tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  const kindLabel = kind === 'final' ? 'Final budget' : 'Preliminary budget';

  if (view === 'preview' && previewModel) {
    return (
      <div className="mx-auto max-w-[1500px] space-y-3 p-4 md:p-6">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">{kindLabel} — preview</h1>
          <p className="text-[11px]">{saveBadge}</p>
        </div>
        <BudgetPreview model={previewModel} onBack={() => setView('build')} onDownload={handleExport} downloading={exporting} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1500px] space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">{kindLabel}</h1>
          <p className="text-xs text-slate-500">
            {booking.bookingNumber || booking.bookingFileName || 'Booking'} · {paxSize} pax · base prices from the service and vendor modules (never selling prices), in NPR
          </p>
          <p className="mt-0.5 text-[11px]">{saveBadge}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-right">
          <div className="text-[11px] uppercase tracking-wide text-slate-400">Total payable (A + B + C)</div>
          <div className="text-lg font-semibold tabular-nums text-slate-900">{fmtNpr(totals.all.payable)}</div>
          <div className="text-[11px] text-slate-500">Amount {fmtNpr(totals.all.gross)} · TDS {fmtNpr(totals.all.tds)}</div>
        </div>
      </div>

      {kind === 'final' && (
        <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-800">
          <div className="flex items-start gap-2">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              {prelimSaved
                ? `“Preliminary payable” comes from the preliminary budget saved on this booking${prelimSaved.savedAt ? ` (${new Date(prelimSaved.savedAt).toLocaleDateString()})` : ''}.`
                : 'No preliminary budget is saved on this booking yet, so “Preliminary payable” uses the current base prices.'}
              {' '}Enter the final amounts by editing the rows; the file shows the difference per row and a reconciliation at the end.
            </span>
          </div>
          {prelimSaved && budgetItems.length === 0 && (
            <button type="button" onClick={startFromPreliminary} className="shrink-0 rounded-md bg-sky-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-sky-800">
              Start from the preliminary budget
            </button>
          )}
        </div>
      )}

      {orphaned > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {orphaned} saved item{orphaned === 1 ? ' is' : 's are'} no longer in the booking’s cost breakdown (the itinerary changed), so {orphaned === 1 ? 'it was' : 'they were'} skipped.
        </div>
      )}

      {/* The boxes of the sheet's header block (BUDGET FOR / TRIP CODE / PAX / STATUS come from the booking). */}
      <div className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2 xl:grid-cols-4">
        {([
          ['supplierAgency', 'Supplier agency', ''],
          ['qtNumber', 'QT reference number', ''],
          ['paymentTerms', 'Payment terms', '15 days after invoice date'],
          ['receiptNo', 'Receipt no', kind === 'final' ? '0' : ''],
          ['roomRequired', 'Room required', '0'],
          ['porterRequired', 'Porter required', '0'],
          ['preparedBy', 'Budget prepared by', userName],
          ['finalizedBy', 'Budget finalized by', ''],
          ['tourLeader', 'Name of the tour leader', ''],
          ['tourLeaderPan', 'PAN no / mobile number', ''],
          ['assistantGuide', 'Assistant guide & PAN no', 'NOT REQUIRED'],
          ['bankDetails', 'CEO / leader / guide banking details', ''],
        ] as const).map(([k, label, hint]) => (
          <label key={k} className={`space-y-1 text-[11px] font-medium text-slate-500 ${k === 'bankDetails' ? 'sm:col-span-2' : ''}`}>
            {label}
            <input
              className={field} value={header[k]} placeholder={hint}
              onChange={(e) => setHeader((h) => ({ ...h, [k]: e.target.value }))}
            />
          </label>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(320px,380px)_1fr]">
        {/* ── Available items ── */}
        <div className="rounded-xl border border-slate-200 bg-white lg:sticky lg:top-4 lg:self-start">
          <div className="space-y-2 border-b border-slate-100 p-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-800">Cost breakdown items</h2>
              <button
                type="button" disabled={pool.length === 0} onClick={() => add(pool.map((p) => p.key))}
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40"
              >
                <PlusCircle className="h-3.5 w-3.5" /> Add all{filter !== 'all' || search ? ' shown' : ''} ({pool.length})
              </button>
            </div>
            <div className="relative">
              <Search className="absolute left-2 top-1.5 h-3.5 w-3.5 text-slate-400" />
              <input className={`${field} pl-7`} placeholder="Search items" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <div className="flex flex-wrap gap-1">
              {[{ key: 'all', label: 'All' }, ...BUDGET_CATEGORIES.filter((c) => source.some((s) => s.category === c.key))].map((c) => (
                <button
                  key={c.key} type="button" onClick={() => setFilter(c.key as BudgetCategory | 'all')}
                  className={`rounded-full border px-2 py-0.5 text-[11px] ${filter === c.key ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <div className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto">
            {visibleSource.length === 0 && <div className="p-4 text-center text-xs text-slate-400">No items match.</div>}
            {visibleSource.map((s) => {
              const isAdded = addedSet.has(s.key);
              return (
                <div key={s.key} className={`flex items-start gap-2 px-3 py-2 ${isAdded ? 'bg-slate-50' : ''}`}>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-slate-800">{s.label}</div>
                    <div className="text-[11px] text-slate-400">
                      Day {s.dayNumber} · {s.detail} · {categoryLabel(s.category)}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-600">
                      <span className="tabular-nums">{s.rate ? fmtNpr(s.rate) : '—'}</span>
                      <span className={`rounded border px-1 text-[10px] ${SOURCE_STYLE[s.baseSource]}`} title={s.baseNote}>{SOURCE_LABEL[s.baseSource]}</span>
                    </div>
                  </div>
                  {isAdded ? (
                    <button type="button" onClick={() => remove(s.key)} title="Remove from budget" className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><X className="h-4 w-4" /></button>
                  ) : (
                    <button type="button" onClick={() => add([s.key])} title="Add to budget" className="rounded p-1 text-slate-500 hover:bg-emerald-50 hover:text-emerald-600"><Plus className="h-4 w-4" /></button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* ── Budget ── */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Info className="h-3.5 w-3.5" /> {budgetItems.length} item{budgetItems.length === 1 ? '' : 's'} in the budget. Every value is editable.
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={addCustom} className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50"><Plus className="h-3.5 w-3.5" /> Custom item</button>
              <button type="button" disabled={budgetItems.length === 0} onClick={removeAll} className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5" /> Remove all</button>
            </div>
          </div>

          {budgetItems.some((i) => i.baseSource === 'missing' && i.rate === 0) && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Some items have no base price on their service or vendor record (hover the amber tag to see why). Enter the price by hand, or remove them.
            </div>
          )}

          {presentCategories.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <h3 className="mb-2 text-sm font-semibold text-slate-800">TDS by category</h3>
              <p className="mb-2 text-[11px] text-slate-500">
                Pick how TDS is worked out for each kind of item, then apply it to that category’s rows. You can still change any single row below.
                The defaults follow the workbook: 15% deducted on guide salary, none on permits.
              </p>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {presentCategories.map((c) => {
                  const t = catTdsOf(c.key);
                  return (
                    <div key={c.key} className="flex items-center gap-1.5 rounded-lg border border-slate-100 bg-slate-50 p-2">
                      <span className="w-24 shrink-0 text-[11px] font-medium text-slate-700">{c.label}</span>
                      <select className={field} value={t.mode} onChange={(e) => setCatTds((cur) => ({ ...cur, [c.key]: { ...catTdsOf(c.key), mode: e.target.value as TdsMode } }))}>
                        {TDS_MODES.map((m) => <option key={m.mode} value={m.mode}>{m.label}</option>)}
                      </select>
                      <input type="number" min={0} max={99} disabled={t.mode === 'none'} className={`${field} w-14`} value={t.rate} onChange={(e) => setCatTds((cur) => ({ ...cur, [c.key]: { ...catTdsOf(c.key), rate: num(e.target.value) || DEFAULT_TDS_RATE } }))} />
                      <button type="button" onClick={() => applyTdsToCategory(c.key, t.mode, t.rate)} className="shrink-0 rounded-md bg-slate-900 px-2 py-1 text-[11px] text-white hover:bg-slate-700">Apply</button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {renderSection('A', BUDGET_SECTIONS[0].title)}
          {renderSection('B', BUDGET_SECTIONS[1].title)}
          {rows('C').length > 0 ? (
            renderSection('C', BUDGET_SECTIONS[2].title)
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-400">
              C. {BUDGET_SECTIONS[2].title} — none. Permits for restricted areas (Mustang, Dolpo, Manaslu, Tsum, Nar Phu, Kanchenjunga, Humla…) move here automatically; tick “Special area” on a permit row to move one by hand.
            </div>
          )}

          {kind === 'final' && removedItems.length > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/50">
              <div className="border-b border-rose-100 px-4 py-2.5">
                <h3 className="text-sm font-semibold text-slate-800">Removed from the final budget ({removedItems.length})</h3>
                <p className="text-[11px] text-slate-500">
                  {prelimSaved ? 'In the saved preliminary budget, not in this one.' : 'Taken out of this budget.'} They are listed in the Excel file with a zero final amount, so the reconciliation shows each as a saving.
                </p>
              </div>
              <div className="divide-y divide-rose-100">
                {removedItems.map((b) => (
                  <div key={b.key} className="flex items-center justify-between gap-2 px-4 py-1.5">
                    <div className="min-w-0">
                      <div className="truncate text-xs text-slate-700">{b.label}</div>
                      <div className="text-[11px] text-slate-400">{b.dayNumber ? `Day ${b.dayNumber} · ` : ''}{categoryLabel(b.category)} · preliminary {fmtNpr(computeItem(b).payable)}</div>
                    </div>
                    <button type="button" onClick={() => restore(b)} className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50">Restore</button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <div className="text-xs text-slate-500">Total A + B + C · amount {fmtNpr(totals.all.gross)} · TDS {fmtNpr(totals.all.tds)}</div>
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-slate-900">Payable {fmtNpr(totals.all.payable)}</span>
              <button
                type="button"
                disabled={budgetItems.length === 0}
                onClick={() => setView('preview')}
                title={budgetItems.length === 0 ? 'Add items first' : 'See the Excel file on this page'}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <Eye className="h-3.5 w-3.5" /> Preview
              </button>
              <button
                type="button"
                disabled={budgetItems.length === 0 || exporting}
                onClick={handleExport}
                title={budgetItems.length === 0 ? 'Add items first' : kind === 'final' ? 'Download the final budget' : 'Download the preliminary budget'}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40"
              >
                {exporting ? 'Creating…' : 'Generate Excel'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}