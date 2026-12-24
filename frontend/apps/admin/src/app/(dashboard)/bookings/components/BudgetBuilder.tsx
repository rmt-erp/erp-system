'use client';

import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, PlusCircle, ArrowRight, Trash2, X, Search, AlertTriangle, Info, Eye, Check, Loader2, CloudOff, RotateCcw, ChevronDown, ChevronRight, Lock, Clock } from 'lucide-react';
import type { Booking } from '@/lib/api/bookingApi';
import { bookingBudgetApi, HEADER_ROW_KEY, type BookingBudgets, type LockedBudgetField, type LockedHeaderField } from '@/lib/api/bookingBudgetApi';
import { ApprovedHeaderField, ApprovedInput, PendingEditRequests, FIELD_LABEL } from './BudgetEditRequests';
import { extraSalesApi, type BookingGuidePerson } from '@/lib/api/extraSalesApi';
import { brandApi, companyApi } from '@/lib/api/companyApi';
import {
  BUDGET_CATEGORIES, BUDGET_SECTIONS, TDS_MODES, DEFAULT_TDS_RATE, EMPTY_HEADER,
  budgetSectionOfItem, categoryLabel, computeItem, computeTotals, countBookingRooms, shownFigures, defaultTdsFor, fmtNpr,
  guideTitle, normaliseSavedBudget, resolveSavedItems, isTourLeaderKey, sortLikePricingSheet, sheetSectionTitle,
  type BudgetCategory, type BudgetItem, type BudgetSection, type SavedBudget, type TdsMode,
} from '@/lib/booking-budget';
import { BudgetCommentButton } from './BudgetComments';
import { apiClient } from '@/lib/api/client';
import type { BookingTourLeaders } from './TourLeaderFields';
import { useBookingBudgetItems } from './useBookingBudgetItems';
import { firstStayRoomLines } from './BookingItineraryTable';
import { additionalKindOfDay } from '@/lib/booking-additional';
import { BudgetPreview } from './BudgetPreview';
import { ReceiptNoEditor } from './ReceiptNoEditor';
import { parsePaymentTerms } from '../../settings/inventory-setup/types/types';
import { buildBudgetExcelModel, downloadBudgetExcel, type BudgetExcelModel, type BudgetHeaderInput } from '@/lib/export/BookingBudgetExcel';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/use-auth';
import { useIsAdmin } from '@/hooks/use-is-admin';
import { isSalesDepartment } from '@/hooks/use-is-sales';
import { useAuthStore } from '@/store/auth.store';

/** Hides the up/down arrows of number inputs (rendered once as a <style> in the page). */
const NO_SPIN_CSS = `
.no-spin::-webkit-outer-spin-button,.no-spin::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
.no-spin[type=number]{-moz-appearance:textfield;appearance:textfield}`;
/** Inputs of the budget tables: larger, clearer, numbers right-aligned. */
const cellField =
  'no-spin h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-200 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400';
const numCell = `${cellField} text-right tabular-nums`;
/** Amount without the "NPR" prefix (the column headers already say NPR). */
const money = (n: number) => fmtNpr(n).replace(/^NPR\s*/, '');
const field =
  'no-spin w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-400 disabled:bg-slate-50 disabled:text-slate-400';

const SOURCE_STYLE: Record<BudgetItem['baseSource'], string> = {
  service: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  vendor: 'bg-sky-50 text-sky-700 border-sky-200',
  manual: 'bg-slate-50 text-slate-600 border-slate-200',
  missing: 'bg-amber-50 text-amber-700 border-amber-200',
};
const SOURCE_LABEL: Record<BudgetItem['baseSource'], string> = {
  service: 'Service base', vendor: 'Vendor base', manual: 'Manual', missing: 'Enter price',
};

/**
 * The same person is listed once: names that differ only by case, spacing, dots or other punctuation
 * ("Ram  Sharma", "ram sharma", "Ram Sharma.") count as one. The first spelling wins.
 */
const nameKey = (n: string) => n.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const uniqueNames = (list: (string | null | undefined)[]): string[] => {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const n = (raw ?? '').replace(/\s+/g, ' ').trim();
    const k = nameKey(n);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(n);
  }
  return out;
};

/** A drop-down of the people on this booking. */
function PersonSelect({
  value, onChange, people, placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  people: string[];
  placeholder: string;
}) {
  // A value saved earlier must stay visible even when that person is no longer on the booking.
  const known = !value || people.some((n) => nameKey(n) === nameKey(value));
  return (
    <select className={field} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{placeholder}</option>
      {!known && <option value={value}>{value}</option>}
      {people.map((n) => <option key={n} value={n}>{n}</option>)}
    </select>
  );
}

/** A drop-down of the companies set up in Settings → Brand / Company: each company's brands, grouped under the company. */
function CompanySelect({
  value, onChange, groups, placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  groups: { label: string; names: string[] }[];
  placeholder: string;
}) {
  // A value saved earlier must stay visible even when it is no longer in the list.
  const known = !value || groups.some((g) => g.names.includes(value));
  return (
    <select className={field} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{placeholder}</option>
      {!known && <option value={value}>{value}</option>}
      {groups.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.names.map((n) => <option key={`${g.label}:${n}`} value={n}>{n}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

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
  const { items: source, isLoading, hasDays, paxSize, days, tourLeaderCount } = useBookingBudgetItems(booking);
  const { toast } = useToast();
  const { user } = useAuth();
  // Super Admin / Admin, Sales Admin and the Sales department may edit the budget (add / remove items, TDS, header boxes,
  // save). Everyone else gets the preview only (and can download the Excel from it). `authReady` avoids showing the
  // preview to an editor for a moment while the signed-in user is still loading.
  const isAdmin = useIsAdmin();
  const authReady = useAuthStore((s) => s._hasHydrated);
  const authUser = useAuthStore((s) => s.user);
  const isSalesStaff =
    authReady &&
    !!authUser &&
    (isSalesDepartment(authUser.department) ||
      (authUser.roles ?? []).some((r) => (r ?? '').toLowerCase().replace(/[^a-z0-9]/g, '') === 'salesadmin'));
  const mayEdit = isAdmin || isSalesStaff;
  /** Shown in "Budget prepared by" until the first save, when the server records who prepared the budget. */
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
    // Picks up new edit requests and approvals while the page is open.
    refetchInterval: 20_000,
  });

  // ── Review: once the preliminary budget is approved it is locked for everyone ──
  const review = savedQ.data?.prelimReview ?? null;
  const approved = review?.status === 'approved';
  const locked = kind === 'preliminary' && approved;
  const canEdit = mayEdit && !locked;
  const [reviewBusy, setReviewBusy] = useState(false);
  const saveFailed = useRef(false);

  // ── The booking's people: tour leaders, guides and assistant guides (with phone / PAN / bank from Inventory) ──
  // Only help for the drop-downs: when they cannot be loaded the budget works as before.
  const bookingPeopleQ = useQuery({
    queryKey: ['budget-booking-people', booking.id],
    queryFn: () => extraSalesApi.bookingDetail(booking.id),
    staleTime: 0,
    refetchOnMount: 'always',
    retry: false,
    refetchOnWindowFocus: false,
  });
  // ── Companies (Settings → Brand / Company): the "Budget for" box. Only help for the drop-down: when they cannot be
  // loaded the box can still be left empty or keep a saved value. ──
  const brandsQ = useQuery({
    queryKey: ['budget-brands'],
    queryFn: () => brandApi.getBrands(),
    staleTime: 5 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const companiesQ = useQuery({
    queryKey: ['budget-companies'],
    queryFn: () => companyApi.getCompanies(),
    staleTime: 5 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const companyGroups = useMemo(() => {
    const legal = new Map((companiesQ.data ?? []).map((c) => [c.id, c.legalName]));
    const groups = new Map<string, { label: string; names: string[] }>();
    for (const b of brandsQ.data ?? []) {
      if (b.isActive === false || !b.name?.trim()) continue;
      const g = groups.get(b.companyId) ?? { label: legal.get(b.companyId) ?? 'Other', names: [] };
      if (!g.names.includes(b.name)) g.names.push(b.name);
      groups.set(b.companyId, g);
    }
    // A company without any active brand can still be picked by its own name.
    const bare = (companiesQ.data ?? []).filter((c) => c.legalName?.trim() && !groups.has(c.id)).map((c) => c.legalName);
    return [...groups.values(), ...(bare.length ? [{ label: 'Companies', names: bare }] : [])];
  }, [brandsQ.data, companiesQ.data]);
  /** The company / brand of the booking's agent: the agent's "Invoicing Company" field. */
  const agentCompany = useMemo(() => {
    const d = bookingPeopleQ.data;
    const typed = (d?.agentInvoicingCompany ?? '').trim();
    if (typed) return typed;
    const id = d?.agentBrandId;
    return (id && (brandsQ.data ?? []).find((b) => b.id === id)?.name?.trim()) || (d?.agentCompanyName ?? '').trim();
  }, [bookingPeopleQ.data, brandsQ.data]);
  /** The agent's payment terms. */
  const agentPaymentTerms = (bookingPeopleQ.data?.agentPaymentTerms ?? '').trim();

  // The names typed into the tour leader fields (Itinerary table → Guide column), and nothing else.
  const tourLeadersQ = useQuery({
    queryKey: ['booking-tour-leaders', booking.id],
    queryFn: () => apiClient.get<BookingTourLeaders>(`/bookings/${booking.id}/tour-leaders`).then((r) => r.data),
    staleTime: 0,
    refetchOnMount: 'always',
    retry: false,
    refetchOnWindowFocus: false,
  });
  /** "Name of the tour leader": Tour Leader 1 (all days), then 2, …, each name once. Guides are never listed here. */
  const typedTourLeaders = useMemo(() => {
    const { count = 0, assignments = {} } = tourLeadersQ.data ?? {};
    const days = Object.keys(assignments).sort((a, b) => Number(a) - Number(b));
    return uniqueNames(Array.from({ length: count }, (_, slot) => days.map((d) => assignments[d]?.[slot])).flat());
  }, [tourLeadersQ.data]);
  /** Every tour leader on the booking (typed, or assigned to a leader guide line): choices for CEO / leader / guide. */
  const bookingLeaders = useMemo(
    () => uniqueNames([...(bookingPeopleQ.data?.tourLeaderNames ?? []), bookingPeopleQ.data?.tourLeaderName]),
    [bookingPeopleQ.data],
  );
  const guidePeople = useMemo<BookingGuidePerson[]>(() => bookingPeopleQ.data?.guidePeople ?? [], [bookingPeopleQ.data]);
  /** CEO / leader / guide drop-down: every selected guide of the booking except the assistant guides. */
  const ceoOptions = useMemo(
    () => uniqueNames([...bookingLeaders, ...guidePeople.filter((g) => !g.isAssistant).map((g) => g.name)]),
    [bookingLeaders, guidePeople],
  );
  /** Assistant guide drop-down: the booking's selected assistant guides. */
  const assistantOptions = useMemo(
    () => uniqueNames(guidePeople.filter((g) => g.isAssistant).map((g) => g.name)),
    [guidePeople],
  );
  const personByName = useMemo(() => new Map(guidePeople.map((g) => [nameKey(g.name), g])), [guidePeople]);
  const personOf = (name: string) => personByName.get(nameKey(name));

  // ── Boxes that are not typed here ──
  // Payment terms made by the agent form's drop-downs always show the agent's current value (also on budgets saved
  // earlier). For "before arrival" terms the receipt number is the one Super Admin / Admin entered.
  const receiptLock = savedQ.data?.receiptLock;
  const termsNow = receiptLock?.paymentTerms || agentPaymentTerms;
  const fixedTerms = parsePaymentTerms(termsNow) ? termsNow : '';
  const fixedReceiptNo = receiptLock?.applies ? receiptLock.receiptNo : '';
  const withFixed = (h: BudgetHeaderInput): BudgetHeaderInput => ({
    ...h,
    ...(fixedTerms ? { paymentTerms: fixedTerms } : {}),
    ...(fixedReceiptNo ? { receiptNo: fixedReceiptNo } : {}),
    ...(porterQty ? { porterRequired: porterQty } : {}),
    ...(roomQty ? { roomRequired: roomQty } : {}),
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
  // "Cost breakdown items" panel: collapse the whole panel (the budget gets the full width) or single sections of it.
  const [sourceOpen, setSourceOpen] = useState(true);
  const [collapsedSections, setCollapsedSections] = useState<string[]>([]);
  const toggleSection = (id: string) => setCollapsedSections((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  // Edit mode vs preview lives in the URL (?view=preview), so the browser's Back button and the page's Back link return
  // from the preview to edit mode instead of leaving the budget page. Going back to editing replaces the preview entry.
  const router = useRouter();
  const pathname = usePathname();
  const urlParams = useSearchParams();
  const view: 'build' | 'preview' = urlParams.get('view') === 'preview' ? 'preview' : 'build';
  const setView = (v: 'build' | 'preview') => {
    if (v === 'preview') router.push(`${pathname}?kind=${kind}&view=preview`);
    else router.replace(`${pathname}?kind=${kind}`);
  };
  const [exporting, setExporting] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [savedInfo, setSavedInfo] = useState<{ at?: string; by?: string | null }>({});

  const lastSaved = useRef('');                                           // snapshot the server has
  const pending = useRef<{ snapshot: string; data: BudgetData } | null>(null);
  const chain = useRef<Promise<unknown>>(Promise.resolve());              // keeps saves in order
  const touched = useRef<Set<string>>(new Set());                          // header boxes the user has edited by hand
  const seenApplied = useRef<Set<string>>(new Set());                      // approved updates already on this page
  const modelRef = useRef<() => BudgetExcelModel | undefined>(() => undefined); // the document stored with each save
  const [requesting, setRequesting] = useState<string[]>([]);             // "row|column" requests being sent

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
    // Values saved through an approval are already part of what was just loaded.
    seenApplied.current = new Set(
      (savedQ.data?.editRequests ?? []).flatMap((r) => Object.keys(r.applied).map((f) => `${r.id}:${f}`)),
    );
    // A top section value saved through an approval is not replaced by what the booking says.
    for (const r of savedQ.data?.editRequests ?? []) {
      if (r.kind === kind && r.rowKey === HEADER_ROW_KEY) Object.keys(r.applied).forEach((f) => touched.current.add(f));
    }
    setHydrated(true);
  }, [hydrated, savedQ.isSuccess, savedQ.isFetching, savedQ.data, kind, booking.id]);

  const data: BudgetData = useMemo(
    () => ({ added, edits, custom, header, catTds, removed }),
    [added, edits, custom, header, catTds, removed],
  );
  const snapshot = useMemo(() => JSON.stringify(data), [data]);

  const persist = (snap: string, d: BudgetData) => {
    if (!canEdit) return;
    chain.current = chain.current.then(async () => {
      if (snap === lastSaved.current) return;
      setSaveState('saving');
      saveFailed.current = false;
      try {
        const res = await bookingBudgetApi.save(booking.id, kind, { ...d, header: withFixed(d.header), model: modelRef.current() });
        const fresh = (res?.[kind] ?? null) as (Partial<SavedBudget> & Record<string, unknown>) | null;
        // The server records who prepared the budget: show that name without saving again.
        const preparedBy = fresh?.header?.preparedBy ?? '';
        if (preparedBy && !d.header.preparedBy) {
          lastSaved.current = JSON.stringify({ ...d, header: { ...d.header, preparedBy } });
          setHeader((h) => (h.preparedBy ? h : { ...h, preparedBy }));
        } else {
          lastSaved.current = snap;
        }
        qc.setQueryData<BookingBudgets>(queryKey, (old) => ({
          ...old, preliminary: old?.preliminary ?? null, final: old?.final ?? null, [kind]: fresh,
        }));
        setSavedInfo({ at: fresh?.savedAt, by: fresh?.savedBy ?? null });
        // If the user kept editing while this save ran, the next one is already queued.
        setSaveState(pending.current && pending.current.snapshot !== snap ? 'dirty' : 'saved');
        if (pending.current?.snapshot === snap) pending.current = null;
        try { window.localStorage.removeItem(localKey(booking.id, kind)); } catch { /* ignore */ }
      } catch (e: any) {
        setSaveState('error');
        saveFailed.current = true;
        // Refused: the budget may have become locked while it was open (the agent's terms changed).
        if (e?.response?.status === 403) void qc.invalidateQueries({ queryKey });
      }
    });
  };

  // Save a moment after the last change.
  useEffect(() => {
    if (!hydrated || !canEdit) return;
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
  }, [snapshot, hydrated, canEdit]);

  // ── Header boxes taken from the booking ──
  // Company ← the agent's company / brand · Supplier agency ← booking agent · Payment terms ← the agent's payment terms ·
  // QT reference ← booking QT · Room required ← Itinerary tab → Stay → "No. of Rooms" (first stay; the booking's room count
  // when no stay lists rooms) · Assistant guide ← the booking's first assistant guide ·
  // ("Porter required" is not filled here: it always follows the porter line's Qty, see `porterQty`.)
  // Name of the tour leader ← the typed tour leader names only · CEO / leader / guide ← the booking's first leader, and its
  // phone / PAN / bank details ← that guide's Inventory record.
  const bookingDefaults = useMemo(() => {
    const d: Partial<Record<keyof BudgetHeaderInput, string>> = {};
    if (agentCompany) d.company = agentCompany;
    const agency = (booking.agentName ?? '').trim();
    if (agency) d.supplierAgency = agency;
    if (agentPaymentTerms) d.paymentTerms = agentPaymentTerms;
    const qt = (booking.bookingNumber ?? '').trim();
    if (qt) d.qtNumber = qt;
    // The same days the Itinerary tab shows first: the main trip, without pre / post nights and airport transfers.
    const allDays: any[] = booking.itinerarySnapshot ?? [];
    const mainDays = allDays.filter((day) => additionalKindOfDay(day) === null);
    const roomLines = firstStayRoomLines(mainDays.length ? mainDays : allDays, booking.roomAssignments ?? []);
    const rooms = countBookingRooms(booking);
    if (roomLines.length) d.roomRequired = roomLines.join(', ');
    else if (rooms > 0) d.roomRequired = String(rooms);
    if (typedTourLeaders.length) d.tourLeader = typedTourLeaders.join(', ');
    if (ceoOptions[0]) d.ceoLeader = ceoOptions[0];
    if (assistantOptions[0]) d.assistantGuide = assistantOptions[0];
    return d;
  }, [booking, typedTourLeaders, ceoOptions, assistantOptions, agentCompany, agentPaymentTerms]);

  // Fills a box only while it is empty and the user has not typed in it, so a saved or hand-typed value is never replaced.
  useEffect(() => {
    if (!hydrated) return;
    const next = { ...header };
    const state = { changed: false };
    const fill = (k: keyof BudgetHeaderInput, v: string | undefined) => {
      if (!v || touched.current.has(k) || next[k].trim()) return;
      next[k] = v;
      state.changed = true;
    };
    for (const k of Object.keys(bookingDefaults) as (keyof BudgetHeaderInput)[]) fill(k, bookingDefaults[k]);
    // Guide names follow the Guide column as it is now: a saved name of a guide who is no longer selected is replaced.
    // (Only once the fresh list has arrived, and never over a box changed by hand on this visit.)
    const fresh = bookingPeopleQ.isFetchedAfterMount && bookingPeopleQ.isSuccess;
    const replace = (k: keyof BudgetHeaderInput, v: string) => {
      if (touched.current.has(k) || next[k] === v) return;
      next[k] = v;
      state.changed = true;
    };
    const listed = (names: string[], v: string) => names.some((n) => nameKey(n) === nameKey(v));
    if (tourLeadersQ.isFetchedAfterMount && tourLeadersQ.isSuccess) {
      if (typedTourLeaders.length) replace('tourLeader', typedTourLeaders.join(', '));
      // Nothing typed: clear a saved value made only of this booking's guides (filled in by the earlier behaviour).
      else if (fresh && next.tourLeader.trim() && next.tourLeader.split(',').every((n) => listed(guidePeople.map((g) => g.name), n))) {
        replace('tourLeader', '');
      }
    }
    if (fresh && ceoOptions.length && !listed(ceoOptions, next.ceoLeader)) replace('ceoLeader', ceoOptions[0]);
    if (fresh && guidePeople.length && !listed(assistantOptions, next.assistantGuide)) {
      replace('assistantGuide', assistantOptions[0] ?? '');
      if (!assistantOptions.length) {
        replace('assistantPhone', '');
        replace('assistantPan', '');
      }
    }
    // Contact details: the Inventory record wins over an older saved copy; an empty record keeps what was saved.
    const follow = (k: keyof BudgetHeaderInput, v: string | undefined) => { if (fresh && v) replace(k, v); else fill(k, v); };
    // The phone / PAN / bank boxes follow the CEO / leader / guide in the box; the assistant's follow the assistant guide.
    const ceo = personOf(next.ceoLeader);
    if (ceo) {
      // A different person than saved: none of the previous person's details may stay.
      if (next.ceoLeader !== header.ceoLeader && header.ceoLeader) {
        replace('ceoPhone', ceo.phone);
        replace('ceoPan', ceo.panNo);
        replace('bankDetails', ceo.bankDetails);
      }
      follow('ceoPhone', ceo.phone);
      follow('ceoPan', ceo.panNo);
      follow('bankDetails', ceo.bankDetails);
    }
    const asst = personOf(next.assistantGuide);
    if (asst) {
      if (next.assistantGuide !== header.assistantGuide && header.assistantGuide) {
        replace('assistantPhone', asst.phone);
        replace('assistantPan', asst.panNo);
      }
      follow('assistantPhone', asst.phone);
      follow('assistantPan', asst.panNo);
    }
    if (!state.changed) return;
    // Filling the boxes is not a change to save: when nothing else is waiting, the server's copy counts as up to date
    // (the boxes are filled again the same way next time), so just opening a budget never saves it.
    if (snapshot === lastSaved.current) lastSaved.current = JSON.stringify({ ...data, header: next });
    setHeader(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, bookingDefaults, personByName, bookingPeopleQ.isFetchedAfterMount, tourLeadersQ.isFetchedAfterMount]);

  const setField = (k: keyof BudgetHeaderInput, v: string) => {
    touched.current.add(k);
    setHeader((h) => ({ ...h, [k]: v }));
  };
  /** Picking a CEO / leader / guide fills that guide's phone number, PAN no and bank details (blank when none is saved). */
  const pickCeo = (name: string) => {
    (['ceoLeader', 'ceoPhone', 'ceoPan', 'bankDetails'] as const).forEach((k) => touched.current.add(k));
    const p = personOf(name);
    setHeader((h) => ({ ...h, ceoLeader: name, ceoPhone: p?.phone ?? '', ceoPan: p?.panNo ?? '', bankDetails: p?.bankDetails ?? '' }));
  };
  /** Picking an assistant guide fills that guide's phone number and PAN no. */
  const pickAssistant = (name: string) => {
    (['assistantGuide', 'assistantPhone', 'assistantPan'] as const).forEach((k) => touched.current.add(k));
    const p = personOf(name);
    setHeader((h) => ({ ...h, assistantGuide: name, assistantPhone: p?.phone ?? '', assistantPan: p?.panNo ?? '' }));
  };

  // Leaving the page with an unsaved change: send it now, and warn on a tab close / refresh.
  useEffect(() => {
    return () => {
      const p = pending.current;
      if (p && p.snapshot !== lastSaved.current) void bookingBudgetApi.save(booking.id, kind, { ...p.data, model: modelRef.current() }).catch(() => undefined);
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
  /**
   * The itinerary's tour leader lines are part of the budget automatically (both kinds): they are not stored in `added`,
   * only taken out through `removed`. Lines the user removed stay out; everything else is added to `keys`.
   */
  const withTourLeaders = (keys: string[], removedKeys: string[]) => [
    ...keys,
    ...source.filter((s) => isTourLeaderKey(s.key) && !keys.includes(s.key) && !removedKeys.includes(s.key)).map((s) => s.key),
  ];
  const addedAll = useMemo(
    () => withTourLeaders(added, removed),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [added, removed, source],
  );
  const addedSet = useMemo(() => new Set(addedAll), [addedAll]);

  const budgetItems: BudgetItem[] = useMemo(
    () => resolveSavedItems({ ...normaliseSavedBudget(null), added: addedAll, edits, custom }, sourceByKey),
    [addedAll, sourceByKey, edits, custom],
  );
  const totals = useMemo(() => computeTotals(budgetItems), [budgetItems]);

  /**
   * "Porter required" = the Qty of the porter line in the budget (before it is added: of the porter in the cost
   * breakdown list), so the two always match, also on budgets saved earlier with another number. Blank when the
   * booking has no porter line: the box can then be typed by hand.
   */
  const porterQty = useMemo(() => {
    const isPorter = (i: BudgetItem) => i.category === 'guide' && (i.sheetLabel ?? i.label).toLowerCase().includes('porter');
    const inBudget = budgetItems.filter(isPorter);
    const lines = inBudget.length ? inBudget : source.filter(isPorter);
    return lines.length ? String(Math.max(...lines.map((i) => Number(i.quantity) || 0))) : '';
  }, [budgetItems, source]);

  /**
   * "Room required" = the Qty of the hotel room lines (before they are added: of those in the cost breakdown list).
   * Hotels of the same day are added up; the day with the most rooms counts. Tour leader rooms are not included.
   * Blank when there is no room line: the box then works as before.
   */
  const roomQty = useMemo(() => {
    const isRoom = (i: BudgetItem) => !!i.roomLines?.length && !isTourLeaderKey(i.key);
    const inBudget = budgetItems.filter(isRoom);
    const perDay = new Map<number, number>();
    for (const i of inBudget.length ? inBudget : source.filter(isRoom)) {
      for (const d of i.dayNumbers ?? [i.dayNumber ?? 0]) perDay.set(d, (perDay.get(d) ?? 0) + shownFigures(i).quantity);
    }
    return perDay.size ? String(Math.round(Math.max(...perDay.values()) * 100) / 100) : '';
  }, [budgetItems, source]);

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
    // The approved lines, exactly as approved.
    if (review?.status === 'approved' && review.items?.length) return review.items;
    return prelimSaved
      ? resolveSavedItems({ ...prelimSaved, added: withTourLeaders(prelimSaved.added, prelimSaved.removed) }, sourceByKey)
      : source;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, prelimSaved, sourceByKey, source, review]);
  /** Lines that were in the preliminary budget but are not in the final one — listed with a zero final amount. */
  const removedItems: BudgetItem[] = useMemo(() => {
    if (kind !== 'final') return [];
    const current = new Set(budgetItems.map((i) => i.key));
    if (prelimSaved) return baselineItems.filter((b) => !current.has(b.key));
    const explicit = new Set(removed);
    return baselineItems.filter((b) => explicit.has(b.key) && !current.has(b.key));
  }, [kind, prelimSaved, baselineItems, budgetItems, removed]);

  // The "Cost breakdown items" list reads like the Pricing Sheet's left column: the same item names, grouped by section in
  // the sheet's order (Transportation, Flights, Accommodation, Guide & Staff, Permits & Fees, Activities, …). The filters
  // still narrow it by category, and the "Add all" button adds what is shown.
  const visibleSource = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortLikePricingSheet(
      source.filter(
        (s) => (filter === 'all' || s.category === filter) && (!q || `${s.label} ${s.sheetLabel ?? ''} ${s.detail} ${s.assignees?.join(' ') ?? ''}`.toLowerCase().includes(q)),
      ),
    );
  }, [source, filter, search]);
  const pool = visibleSource.filter((s) => !addedSet.has(s.key));

  /**
   * The list shows an item once, like the Pricing Sheet: the same item picked several times (on several days) is ONE row
   * with "× N". A guide is merged across days ("× N (N Days)"), but the same guide added twice on one day stays two rows;
   * porters merge whatever the day. Clicking a merged row adds every line behind it to the budget.
   */
  const sourceGroups = useMemo(() => {
    type Group = { id: string; items: BudgetItem[]; selections: Set<string>; days: Set<number> };
    const groups = new Map<string, Group>();
    const perDay = new Map<string, number>();
    for (const it of visibleSource) {
      const label = it.sheetLabel ?? it.label;
      let lane = 1;
      let porter = false;
      if (it.sheetSection === 'guide') {
        porter = label.toLowerCase().includes('porter');
        if (!porter) {
          const dk = `${it.dayNumber}|${it.sheetTl ? 1 : 0}|${label}`;
          lane = (perDay.get(dk) ?? 0) + 1;
          perDay.set(dk, lane);
        }
      }
      const id = `${it.sheetSection}|${it.sheetTl ? 1 : 0}|${label}|${it.sheetAddOn ? 1 : 0}|${porter ? 'p' : lane}`;
      const g = groups.get(id) ?? { id, items: [], selections: new Set<string>(), days: new Set<number>() };
      g.items.push(it);
      // One day selection can hold several lines (one per room type): they are still ONE selection of the item.
      if (it.dayNumbers && it.dayNumbers.length > 0) {
        // A hotel stay merged over several days: one selection per day it was booked.
        it.dayNumbers.forEach((d, n) => g.selections.add(`${it.key}#${n}`));
        it.dayNumbers.forEach((d) => g.days.add(d));
      } else {
        g.selections.add(it.key.split(':').slice(0, 3).join(':'));
        if (it.dayNumber) g.days.add(it.dayNumber);
      }
      groups.set(id, g);
    }
    return [...groups.values()].map((g) => {
      const first = g.items[0];
      const count = g.selections.size;
      // Guide lines (not porters) are named after the assigned person.
      const label = guideTitle(g.items) ?? first.sheetLabel ?? first.label;
      const suffix = count > 1 ? (first.sheetSection === 'guide' ? ` × ${count} (${count} Days)` : ` × ${count}`) : '';
      const rates = new Set(g.items.map((i) => shownFigures(i).rate));
      return {
        id: g.id,
        items: g.items,
        keys: g.items.map((i) => i.key),
        first,
        title: `${label}${suffix}`,
        days: [...g.days].sort((a, b) => a - b),
        rateText: rates.size > 1 ? 'Various' : first.rate ? fmtNpr(shownFigures(first).rate) : '—',
        source: g.items.find((i) => i.baseSource === 'missing') ?? first,
      };
    });
  }, [visibleSource]);

  const presentCategories = useMemo(
    () => BUDGET_CATEGORIES.filter((c) => budgetItems.some((i) => i.category === c.key)),
    [budgetItems],
  );

  const add = (keys: string[]) => {
    setAdded((cur) => [...cur, ...keys.filter((k) => !cur.includes(k))]);
    setRemoved((cur) => cur.filter((k) => !keys.includes(k)));
  };
  /**
   * A guide line taken out forgets its saved price, so adding it again reads the current rate. Admin only: for everyone
   * else the server keeps saved prices (locked columns).
   */
  const forgetGuideRates = (keys: string[]) => {
    if (!isAdmin) return;
    setEdits((cur) => {
      const next = { ...cur };
      for (const k of keys) {
        if (!k.startsWith('guide:') || !next[k]) continue;
        const { rate: _rate, baseSource: _source, ...rest } = next[k];
        next[k] = rest;
      }
      return next;
    });
  };
  const remove = (key: string) => {
    forgetGuideRates([key]);
    if (key.startsWith('custom:')) {
      setCustom((cur) => cur.filter((c) => c.key !== key));
    } else {
      setAdded((cur) => cur.filter((k) => k !== key));
      if (kind === 'final' || isTourLeaderKey(key)) setRemoved((cur) => (cur.includes(key) ? cur : [...cur, key]));
    }
  };
  const removeAll = () => {
    forgetGuideRates(addedAll);
    const autoNow = addedAll.filter((k) => isTourLeaderKey(k));
    setRemoved((cur) => [...new Set([...cur, ...autoNow, ...(kind === 'final' ? added : [])])]);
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
    setRemoved(prelimSaved.removed.filter((k) => isTourLeaderKey(k)));
    // The boxes filled from the booking are already there, so take the preliminary budget's value for every box still empty.
    setHeader((h) => {
      const merged = { ...prelimSaved.header };
      for (const k of Object.keys(h) as (keyof BudgetHeaderInput)[]) if (h[k].trim()) merged[k] = h[k];
      // The final budget has its own preparer.
      merged.preparedBy = h.preparedBy;
      return merged;
    });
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

  // ── Locked columns: Super Admin / Admin edit freely, everyone else through an approved request ──
  const editRequests = (savedQ.data?.editRequests ?? []).filter((r) => r.kind === kind);
  const refreshRequests = () => qc.invalidateQueries({ queryKey });
  const grantFor = (rowKey: string, f: LockedBudgetField | LockedHeaderField) =>
    editRequests.find((r) => r.status === 'approved' && r.rowKey === rowKey && r.requestedById === authUser?.id && r.remaining.includes(f));
  // A value saved through an approval (here or by someone else) is put on the page, so a later save keeps it.
  useEffect(() => {
    if (!hydrated) return;
    for (const r of savedQ.data?.editRequests ?? []) {
      if (r.kind !== kind) continue;
      for (const [f, value] of Object.entries(r.applied)) {
        const id = `${r.id}:${f}`;
        if (seenApplied.current.has(id)) continue;
        seenApplied.current.add(id);
        if (r.rowKey === HEADER_ROW_KEY) {
          applyHeader(f as LockedHeaderField, String(value));
          continue;
        }
        const missingPrice = f === 'rate' && source.find((s) => s.key === r.rowKey)?.baseSource === 'missing';
        patch(r.rowKey, { [f]: value, ...(missingPrice ? { baseSource: 'manual' } : {}) } as Partial<BudgetItem>);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, savedQ.data]);
  /** Puts an approved top section value on the page (a new person brings their own phone / PAN / bank details). */
  const applyHeader = (k: LockedHeaderField, v: string) => {
    touched.current.add(k);
    const p = personOf(v);
    setHeader((h) => ({
      ...h,
      [k]: v,
      ...(k === 'ceoLeader' && h.ceoLeader !== v ? { ceoPhone: p?.phone ?? '', ceoPan: p?.panNo ?? '', bankDetails: p?.bankDetails ?? '' } : {}),
      ...(k === 'assistantGuide' && h.assistantGuide !== v ? { assistantPhone: p?.phone ?? '', assistantPan: p?.panNo ?? '' } : {}),
    }));
  };
  /** Asks Super Admin / Admin to unlock one top section box (they are notified and get a task). */
  const requestHeader = async (k: LockedHeaderField) => {
    const id = `${HEADER_ROW_KEY}|${k}`;
    setRequesting((cur) => [...cur, id]);
    try {
      // The budget must be on the booking before one of its boxes can be requested.
      if (!savedQ.data?.[kind]) lastSaved.current = '';
      persist(snapshot, data);
      await chain.current;
      await bookingBudgetApi.requestEdit(booking.id, { kind, rowKey: HEADER_ROW_KEY, rowLabel: `Top section · ${FIELD_LABEL[k]}`, fields: [k], note: '' });
      await refreshRequests();
      void qc.invalidateQueries({ queryKey: ['my-tasks'] });
      toast({ title: 'Request sent', description: `Super Admin / Admin have been asked to unlock ${FIELD_LABEL[k]}.` });
    } catch (e: any) {
      const m = e?.response?.data?.message;
      toast({ title: 'Could not send the request', description: Array.isArray(m) ? m.join(', ') : m || 'Please try again.', variant: 'destructive' });
    } finally {
      setRequesting((cur) => cur.filter((x) => x !== id));
    }
  };
  /** A top section box for non-admins: read-only with a request button, or open once the request is approved. */
  const lockedBox = (k: LockedHeaderField, hint: string) => {
    const shown = k === 'paymentTerms' && fixedTerms ? fixedTerms
      : k === 'porterRequired' && porterQty ? porterQty
      : k === 'roomRequired' && roomQty ? roomQty
      : header[k];
    const grant = grantFor(HEADER_ROW_KEY, k);
    // These two follow the agent / the porter line, so there is nothing to request here.
    const derived = (k === 'paymentTerms' && !!fixedTerms) || (k === 'porterRequired' && !!porterQty) || (k === 'roomRequired' && !!roomQty);
    if (grant && !derived) {
      return (
        <ApprovedHeaderField key={grant.id} bookingId={booking.id} requestId={grant.id} field={k} value={header[k]} onSaved={refreshRequests}>
          {(draft, setDraft) =>
            k === 'company' ? <CompanySelect value={draft} onChange={setDraft} groups={companyGroups} placeholder="— Select company —" />
            : k === 'ceoLeader' ? <PersonSelect value={draft} onChange={setDraft} people={ceoOptions} placeholder="— Select CEO / leader / guide —" />
            : k === 'assistantGuide' ? <PersonSelect value={draft} onChange={setDraft} people={assistantOptions} placeholder="— None —" />
            : <input className={`${field} border-emerald-400`} value={draft} placeholder={hint} onChange={(e) => setDraft(e.target.value)} />}
        </ApprovedHeaderField>
      );
    }
    const waiting = editRequests.some((r) => r.status === 'pending' && r.rowKey === HEADER_ROW_KEY && r.requestedById === authUser?.id && r.fields.includes(k));
    const sending = requesting.includes(`${HEADER_ROW_KEY}|${k}`);
    const source = k === 'paymentTerms' ? 'Set on the agent (Settings → Inventory Setup → Agents)' : 'Follows the porter Qty in the budget';
    return (
      <div className="flex items-center gap-1">
        <input className={`${field} min-w-0 flex-1 cursor-not-allowed bg-slate-100`} value={shown} readOnly title={derived ? source : 'Locked'} />
        {!derived && (
          <button
            type="button" disabled={waiting || sending} onClick={() => void requestHeader(k)}
            title={waiting ? 'Waiting for Super Admin / Admin' : `Request to update ${FIELD_LABEL[k]}`}
            aria-label={waiting ? `${FIELD_LABEL[k]} update requested` : `Request to update ${FIELD_LABEL[k]}`}
            className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-1 text-[10px] font-medium disabled:cursor-default ${waiting ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}
          >
            {sending ? <Loader2 className="h-3 w-3 animate-spin" /> : waiting ? <Clock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
            {waiting ? 'Requested' : 'Request'}
          </button>
        )}
      </div>
    );
  };
  /** Asks Super Admin / Admin to unlock one column of one row (they are notified). */
  const requestColumn = async (it: BudgetItem, f: LockedBudgetField) => {
    const id = `${it.key}|${f}`;
    setRequesting((cur) => [...cur, id]);
    try {
      // A row just added must be on the booking before it can be requested.
      persist(snapshot, data);
      await chain.current;
      const rowLabel = [guideTitle([it]) ?? it.label, it.roomCategory, it.assignees ? '' : it.detail].filter(Boolean).join(' · ').slice(0, 300);
      await bookingBudgetApi.requestEdit(booking.id, { kind, rowKey: it.key, rowLabel, fields: [f], note: '' });
      await refreshRequests();
      void qc.invalidateQueries({ queryKey: ['my-tasks'] });
      toast({ title: 'Request sent', description: `Super Admin / Admin have been asked to unlock ${FIELD_LABEL[f]}.` });
    } catch (e: any) {
      const m = e?.response?.data?.message;
      toast({ title: 'Could not send the request', description: Array.isArray(m) ? m.join(', ') : m || 'Please try again.', variant: 'destructive' });
    } finally {
      setRequesting((cur) => cur.filter((x) => x !== id));
    }
  };
  /** The input of a locked column: editable for admins and for an approved column, else read-only with a request button. */
  const cell = (it: BudgetItem, f: LockedBudgetField, open: ReactNode) => {
    if (isAdmin) return open;
    // Rooms and permits show totals that differ from the saved figure (see shownFigures).
    const s = shownFigures(it);
    const per = f === 'quantity' ? s.qtyPer : f === 'rate' ? s.ratePer : 1;
    const shown = f === 'quantity' ? s.quantity : f === 'rate' ? s.rate : it[f];
    const grant = grantFor(it.key, f);
    if (grant) {
      return <ApprovedInput bookingId={booking.id} requestId={grant.id} field={f} value={shown} per={per} className={numCell} onSaved={refreshRequests} />;
    }
    const waiting = editRequests.some((r) => r.status === 'pending' && r.rowKey === it.key && r.requestedById === authUser?.id && r.fields.includes(f));
    const sending = requesting.includes(`${it.key}|${f}`);
    return (
      <div className="space-y-1">
        <input className={numCell} disabled value={shown} title="Locked" aria-label={`${FIELD_LABEL[f]} (locked)`} readOnly />
        <button
          type="button" disabled={waiting || sending} onClick={() => void requestColumn(it, f)}
          title={waiting ? 'Waiting for Super Admin / Admin' : `Request to update ${FIELD_LABEL[f]}`}
          aria-label={waiting ? `${FIELD_LABEL[f]} update requested` : `Request to update ${FIELD_LABEL[f]}`}
          className={`inline-flex w-full items-center justify-center gap-1 rounded-md border px-1 py-0.5 text-[10px] font-medium disabled:cursor-default ${waiting ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}
        >
          {sending ? <Loader2 className="h-3 w-3 animate-spin" /> : waiting ? <Clock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
          {waiting ? 'Requested' : 'Request'}
        </button>
      </div>
    );
  };

  const num = (v: string) => (v === '' ? 0 : Math.max(0, Number(v) || 0));

  const excelModel = () =>
    buildBudgetExcelModel(
      kind, booking, budgetItems, days,
      { ...withFixed(header), preparedBy: header.preparedBy.trim() || (canEdit ? userName : '') },
      baselineItems, removedItems, tourLeaderCount,
    );
  // Not while prices are still loading: a half-priced document must never be stored.
  modelRef.current = () => (isLoading ? undefined : excelModel());
  /** Saves now, even when nothing changed (also stores the document for budgets saved earlier). */
  const saveNow = () => {
    lastSaved.current = '';
    persist(snapshot, data);
  };
  /** Everyone but Super Admin / Admin only ever sees the preview. */
  const effectiveView = canEdit ? view : 'preview';
  const previewModel = useMemo(
    // A locked budget shows what was approved, not today's prices.
    () => (effectiveView === 'preview' ? (locked && review?.model) || excelModel() : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [effectiveView, kind, booking, budgetItems, days, header, userName, baselineItems, removedItems, tourLeaderCount, fixedTerms, fixedReceiptNo, porterQty, roomQty, locked, review],
  );

  // The Excel download is switched off for the preliminary budget for now (the preview still works); the final budget keeps it.
  const canDownload = kind === 'final';

  async function handleExport() {
    if (!canDownload || budgetItems.length === 0) return;
    setExporting(true);
    try {
      await downloadBudgetExcel(excelModel());
    } catch (e) {
      toast({ title: 'Could not create the Excel file', description: e instanceof Error ? e.message : 'Please try again.', variant: 'destructive' });
    } finally {
      setExporting(false);
    }
  }

  /** Saves what is on screen, then sends it for review or (Super Admin / Admin) approves it. */
  async function submitReview(action: 'request' | 'approve') {
    if (action === 'approve' && !window.confirm('Approve the preliminary budget? It will be locked and can no longer be edited.')) return;
    setReviewBusy(true);
    try {
      const model = excelModel();
      lastSaved.current = '';
      persist(snapshot, data);
      await chain.current;
      if (saveFailed.current) throw new Error('The budget could not be saved, so nothing was sent.');
      if (action === 'approve') await bookingBudgetApi.approveReview(booking.id, { model, items: budgetItems });
      else await bookingBudgetApi.requestReview(booking.id);
      await qc.invalidateQueries({ queryKey });
      void qc.invalidateQueries({ queryKey: ['my-tasks'] });
      toast({ title: action === 'approve' ? 'Preliminary budget approved' : 'Sent to Super Admin / Admin for review' });
    } catch (e: any) {
      const m = e?.response?.data?.message;
      toast({ title: 'Could not complete the request', description: Array.isArray(m) ? m.join(', ') : m || e?.message || 'Please try again.', variant: 'destructive' });
    } finally {
      setReviewBusy(false);
    }
  }

  async function rejectReview() {
    if (!window.confirm('Reject this budget approval request?')) return;
    setReviewBusy(true);
    try {
      await bookingBudgetApi.rejectReview(booking.id);
      await qc.invalidateQueries({ queryKey });
      void qc.invalidateQueries({ queryKey: ['my-tasks'] });
      toast({ title: 'Preliminary budget rejected' });
    } catch (e: any) {
      const m = e?.response?.data?.message;
      toast({ title: 'Could not complete the request', description: Array.isArray(m) ? m.join(', ') : m || e?.message || 'Please try again.', variant: 'destructive' });
    } finally {
      setReviewBusy(false);
    }
  }

  /** The review bar at the bottom of the preliminary budget (edit mode and preview). */
  const reviewBar = () => {
    if (kind !== 'preliminary' || (!mayEdit && !review)) return null;
    const when = (v?: string) => (v ? ` on ${new Date(v).toLocaleString()}` : '');
    const pending = review?.status === 'pending';
    const primary = 'inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40';
    return (
      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${approved ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-white'}`}>
        <p className="text-xs text-slate-600">
          {approved ? `Approved by ${review?.approvedByName ?? 'an admin'}${when(review?.approvedAt)}. The preliminary budget is locked.`
            : review?.status === 'rejected' ? `Rejected by ${review.rejectedByName ?? 'an admin'}${when(review.rejectedAt)}. Update the budget and send it again.`
            : review ? `Waiting for Super Admin / Admin review — sent by ${review.requestedByName}${when(review.requestedAt)}.`
            : 'The final budget opens after Super Admin / Admin approve this preliminary budget.'}
        </p>
        {approved ? (
          <button type="button" className={primary} onClick={() => router.push(`${pathname}?kind=final`)}>
            Open final budget <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : isAdmin ? (
          <div className="flex flex-wrap items-center gap-2">
          {pending && (
            <button type="button" className="inline-flex items-center gap-1.5 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-40" disabled={reviewBusy} onClick={() => void rejectReview()}>
              <X className="h-3.5 w-3.5" /> Reject
            </button>
          )}
          <button type="button" className={primary} disabled={reviewBusy || budgetItems.length === 0} onClick={() => void submitReview('approve')}>
            {reviewBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} Approve preliminary budget
          </button>
          </div>
        ) : mayEdit ? (
          <button type="button" className={primary} disabled={reviewBusy || pending || budgetItems.length === 0} onClick={() => void submitReview('request')}>
            {reviewBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : pending ? <Clock className="h-3.5 w-3.5" /> : <ArrowRight className="h-3.5 w-3.5" />}
            {pending ? 'Sent for review' : 'Send request to review and verify'}
          </button>
        ) : null}
      </div>
    );
  };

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

  if (!authReady) {
    return <div className="p-10 text-sm text-slate-500">Loading…</div>;
  }
  if (savedQ.isError && !hydrated) {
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

  /** "Day 3", or "Days 3, 4" for a hotel stay booked on several days. */
  const budgetDayText = (it: BudgetItem) => {
    const ds = it.dayNumbers && it.dayNumbers.length > 1 ? [...new Set(it.dayNumbers)].sort((a, b) => a - b) : [];
    if (ds.length > 1) return `Days ${ds.join(', ')}`;
    return it.dayNumber ? `Day ${it.dayNumber}` : '—';
  };

  const renderRow = (it: BudgetItem, showTdsRate: boolean) => {
    const amt = computeItem(it);
    const view = shownFigures(it);
    const isCustom = it.key.startsWith('custom:');
    return (
      <tr key={it.key} className="border-t border-slate-100 align-top transition-colors hover:bg-slate-50/70">
        <td className="min-w-[210px] px-4 py-3">
          {isCustom ? (
            <div className="space-y-1.5">
              <input className={cellField} value={it.label} onChange={(e) => patch(it.key, { label: e.target.value })} />
              <select
                className={cellField}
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
              <div className="text-sm font-semibold leading-snug text-slate-900">{guideTitle([it]) ?? it.label}</div>
              {it.roomCategory && (
                <div className="mt-1">
                  <span className="inline-block rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700" title="Room inventory / category">{it.roomCategory}</span>
                </div>
              )}
              {it.detail && !it.assignees && <div className="mt-0.5 text-xs leading-snug text-slate-500">{it.detail}</div>}
            </>
          )}
          {it.roomLines && it.roomLines.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5" title="Rooms of the stay × nett price per room, per night">
              {it.roomLines.map((l) => (
                <span key={l.name} className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs tabular-nums text-slate-700">
                  <b className="font-semibold">{l.qty}</b> × {l.name} @ {money(l.nett)}
                </span>
              ))}
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span
              title={it.baseNote}
              className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-medium ${SOURCE_STYLE[it.baseSource]}`}
            >
              {SOURCE_LABEL[it.baseSource]}
            </span>
            {it.category === 'permit' && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600" title="Special (restricted) area permits are printed in section C">
                <input
                  type="checkbox" className="h-3.5 w-3.5 rounded border-slate-300"
                  checked={budgetSectionOfItem(it) === 'C'}
                  onChange={(e) => patch(it.key, { special: e.target.checked })}
                />
                Special area (C)
              </label>
            )}
          </div>
        </td>
        <td className="w-20 px-2 py-3">
          {cell(it, 'quantity', <input type="number" min={0} className={numCell} value={view.quantity} onChange={(e) => patch(it.key, { quantity: num(e.target.value) / view.qtyPer })} />)}
        </td>
        <td className="w-20 px-2 py-3">
          {cell(it, 'days', <input type="number" min={0} className={numCell} value={it.days} title={budgetDayText(it)} onChange={(e) => patch(it.key, { days: num(e.target.value) })} />)}
          <div className="mt-1 text-right text-[11px] text-slate-500">{it.days === 1 ? 'day' : 'days'}</div>
        </td>
        <td className="w-28 px-2 py-3">
          {cell(it, 'rate', <input type="number" min={0} className={numCell} value={view.rate} onChange={(e) => patch(it.key, { rate: num(e.target.value) / view.ratePer, baseSource: it.baseSource === 'missing' ? 'manual' : it.baseSource })} />)}
          {it.roomLines && it.roomLines.length > 1 && (
            <div className="mt-1 text-right text-[11px] leading-snug text-slate-500">
              {it.roomLines.map((l, n) => <div key={l.name}>{n > 0 ? '+ ' : ''}{l.name} {money(l.nett)}</div>)}
            </div>
          )}
        </td>
        <td className="w-36 px-2 py-3">
          <select className={cellField} value={it.tdsMode} onChange={(e) => patch(it.key, { tdsMode: e.target.value as TdsMode })}>
            {TDS_MODES.map((m) => <option key={m.mode} value={m.mode}>{m.label}</option>)}
          </select>
        </td>
        {showTdsRate && (
          <td className="w-20 px-2 py-3">
            {it.tdsMode !== 'none' && (
              <>
                <input type="number" min={0} max={99} className={numCell} value={it.tdsRate} onChange={(e) => patch(it.key, { tdsRate: num(e.target.value) })} />
                <div className="mt-1 text-right text-[11px] text-slate-500">%</div>
              </>
            )}
          </td>
        )}
        <td className="whitespace-nowrap px-3 pb-3 pt-[18px] text-right text-sm tabular-nums text-slate-700">{money(amt.gross)}</td>
        <td className="whitespace-nowrap px-3 pb-3 pt-[18px] text-right text-sm tabular-nums text-slate-500">{money(amt.tds)}</td>
        <td className="whitespace-nowrap px-3 pb-3 pt-[18px] text-right text-sm font-semibold tabular-nums text-slate-900">{money(amt.payable)}</td>
        <td className="w-24 px-2 py-3">
          <div className="flex items-center justify-end gap-1">
            <BudgetCommentButton bookingId={booking.id} kind={kind} rowKeys={[it.key]} label={guideTitle([it]) ?? it.label} />
            <button type="button" onClick={() => remove(it.key)} title="Remove from budget" className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </td>
      </tr>
    );
  };

  const renderSection = (section: BudgetSection, title: string) => {
    const list = rows(section);
    // The TDS % column only appears when a row of this section has TDS.
    const showTdsRate = list.some((i) => i.tdsMode !== 'none');
    const sub = totals.sections[section];
    const th = 'px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500';
    return (
      <div className="w-full min-w-0 max-w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3">
          <div className="flex items-center gap-3">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-xs font-bold text-white">{section}</span>
            <h3 className="text-base font-semibold text-slate-900">{title}</h3>
            <BudgetCommentButton bookingId={booking.id} kind={kind} rowKeys={[`section:${section}`]} label={title} />
          </div>
          <div className="flex items-center gap-3 text-sm text-slate-500">
            <span>{list.length} item{list.length === 1 ? '' : 's'}</span>
            <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-slate-600">
              Payable <b className="font-semibold tabular-nums text-slate-900">{fmtNpr(sub.payable)}</b>
            </span>
          </div>
        </div>
          <div className="w-full max-w-full overflow-x-auto [contain:inline-size]">
            <table className="w-full min-w-[960px] text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-white">
                  <th className={`${th} px-4`}>Item</th>
                  <th className={`${th} text-right`}>Qty</th>
                  <th className={`${th} text-right`}>Days</th>
                  <th className={`${th} text-right`}>Base rate (NPR)</th>
                  <th className={th}>TDS</th>
                  {showTdsRate && <th className={`${th} text-right`}>TDS %</th>}
                  <th className={`${th} text-right`}>Amount (NPR)</th>
                  <th className={`${th} text-right`}>TDS (NPR)</th>
                  <th className={`${th} text-right`}>Payable (NPR)</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody>{list.map((it) => renderRow(it, showTdsRate))}</tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50">
                  <td colSpan={showTdsRate ? 6 : 5} className="px-4 py-3 text-sm font-semibold text-slate-700">Sub total {section}</td>
                  <td className="px-3 py-3 text-right text-sm font-semibold tabular-nums text-slate-800">{money(sub.gross)}</td>
                  <td className="px-3 py-3 text-right text-sm font-semibold tabular-nums text-slate-600">{money(sub.tds)}</td>
                  <td className="px-3 py-3 text-right text-sm font-bold tabular-nums text-slate-900">{money(sub.payable)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
      </div>
    );
  };

  const kindLabel = kind === 'final' ? 'Final budget' : 'Preliminary budget';

  if (!canEdit && !locked && budgetItems.length === 0) {
    return (
      <div className="mx-auto max-w-[1500px] space-y-2 p-10 text-sm text-slate-500">
        <h1 className="text-lg font-semibold text-slate-900">{kindLabel}</h1>
        <p>No {kindLabel.toLowerCase()} has been prepared for this booking yet. Only the Sales department or an Admin can prepare it.</p>
      </div>
    );
  }

  if (effectiveView === 'preview' && previewModel) {
    return (
      <div className="mx-auto max-w-[1500px] space-y-3 p-4 md:p-6">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">{kindLabel} — preview</h1>
          <p className="text-[11px]">
            {canEdit ? saveBadge : <span className="text-slate-500">{locked ? 'View only — this budget is approved and locked.' : 'View only — only the Sales department or an Admin can edit this budget.'}</span>}
          </p>
        </div>
        <BudgetPreview bookingId={booking.id} model={previewModel} onBack={canEdit ? () => setView('build') : undefined} onDownload={canDownload ? handleExport : undefined} downloading={exporting} />
        {reviewBar()}
      </div>
    );
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1500px] space-y-4 p-4 md:p-6">
      <style>{NO_SPIN_CSS}</style>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">{kindLabel}</h1>
          <p className="text-xs text-slate-500">
            {booking.bookingNumber || booking.bookingFileName || 'Booking'} · {paxSize} pax · base prices from the service and vendor modules (never selling prices), in NPR
          </p>
          <p className="mt-0.5 text-[11px]">{saveBadge}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-right">
          <div className="text-[11px] uppercase tracking-wide text-slate-400">Total payable (A to H)</div>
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
          {orphaned} saved item{orphaned === 1 ? ' is' : 's are'} no longer in the booking’s cost breakdown (the itinerary changed, or the price is now 0), so {orphaned === 1 ? 'it was' : 'they were'} skipped.
        </div>
      )}

      {/* The boxes of the sheet's header block (BUDGET FOR / TRIP CODE / PAX / STATUS come from the booking). */}
      <div className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2 xl:grid-cols-4">
        {([
          ['company', 'Company (budget for)', ''],
          ['supplierAgency', 'Supplier agency', ''],
          ['qtNumber', 'QT reference number', ''],
          ['paymentTerms', 'Payment terms', '15 days after invoice date'],
          ['receiptNo', 'Receipt no', kind === 'final' ? '0' : ''],
          ['roomRequired', 'Room required', '0'],
          ['porterRequired', 'Porter required', '0'],
          ['preparedBy', 'Budget prepared by', userName],
          ['finalizedBy', 'Budget finalized by', ''],
          ['tourLeader', 'Name of the tour leader (optional)', 'Type the tour leader name(s)'],
          ['ceoLeader', 'CEO / leader / guide', ''],
          ['ceoPhone', 'Phone no (CEO / leader / guide)', ''],
          ['ceoPan', 'PAN no (CEO / leader / guide)', ''],
          ['bankDetails', 'Bank details', ''],
          ['assistantGuide', 'Assistant guide', ''],
          ['assistantPhone', 'Phone no (assistant guide)', ''],
          ['assistantPan', 'PAN no (assistant guide)', ''],
        ] as const).map(([k, label, hint]) => (
          <label key={k} className={`space-y-1 text-[11px] font-medium text-slate-500 ${k === 'bankDetails' || k === 'tourLeader' ? 'sm:col-span-2' : ''}`}>
            {label}
            {!isAdmin && k !== 'receiptNo' && k !== 'finalizedBy' ? (
              lockedBox(k, hint)
            ) : k === 'company' ? (
              <CompanySelect
                value={header.company} onChange={(v) => setField('company', v)} groups={companyGroups}
                placeholder={brandsQ.isLoading || companiesQ.isLoading ? 'Loading companies…' : '— Select company —'}
              />
            ) : k === 'ceoLeader' ? (
              <PersonSelect
                value={header.ceoLeader} onChange={pickCeo} people={ceoOptions}
                placeholder={bookingPeopleQ.isLoading ? 'Loading guides…' : '— Select CEO / leader / guide —'}
              />
            ) : k === 'assistantGuide' ? (
              <PersonSelect
                value={header.assistantGuide} onChange={pickAssistant} people={assistantOptions}
                placeholder={bookingPeopleQ.isLoading ? 'Loading guides…' : assistantOptions.length ? '— Select assistant guide —' : '— None (not required) —'}
              />
            ) : k === 'receiptNo' && receiptLock?.applies ? (
              isAdmin ? (
                <ReceiptNoEditor key={fixedReceiptNo} bookingId={booking.id} value={fixedReceiptNo} className={field} />
              ) : (
                <input className={`${field} cursor-not-allowed bg-slate-100`} value={fixedReceiptNo} readOnly title="Only Super Admin / Admin can change this" />
              )
            ) : k === 'paymentTerms' && fixedTerms ? (
              <input className={`${field} bg-slate-50`} value={fixedTerms} readOnly title="Set on the agent (Settings → Inventory Setup → Agents)" />
            ) : k === 'porterRequired' && porterQty ? (
              <input className={`${field} bg-slate-50`} value={porterQty} readOnly title="Follows the porter Qty in the budget" />
            ) : k === 'roomRequired' && roomQty ? (
              <input className={`${field} bg-slate-50`} value={roomQty} readOnly title="Follows the hotel room Qty in the budget" />
            ) : (
              <input
                className={field} value={header[k]} placeholder={hint}
                onChange={(e) => setField(k, e.target.value)}
              />
            )}
          </label>
        ))}
      </div>

      <div className={`grid gap-4 ${sourceOpen ? 'lg:grid-cols-[minmax(320px,380px)_minmax(0,1fr)]' : 'grid-cols-1'}`}>
        {/* ── Available items ── */}
        <div className={`rounded-xl border border-slate-200 bg-white ${sourceOpen ? 'lg:sticky lg:top-4 lg:self-start' : ''}`}>
          <div className={`space-y-2 p-3 ${sourceOpen ? 'border-b border-slate-100' : ''}`}>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button" onClick={() => setSourceOpen((o) => !o)} aria-expanded={sourceOpen}
                title={sourceOpen ? 'Collapse to give the budget more space' : 'Show the cost breakdown items'}
                className="flex items-center gap-1.5 rounded-md text-left hover:text-slate-950"
              >
                {sourceOpen ? <ChevronDown className="h-4 w-4 text-slate-500" /> : <ChevronRight className="h-4 w-4 text-slate-500" />}
                <h2 className="text-sm font-semibold text-slate-800">Cost breakdown items</h2>
                {!sourceOpen && <span className="text-xs font-normal text-slate-500">· {pool.length} not added yet · {budgetItems.length} in the budget</span>}
              </button>
              <button
                type="button" disabled={pool.length === 0} onClick={() => add(pool.map((p) => p.key))}
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40"
              >
                <PlusCircle className="h-3.5 w-3.5" /> Add all{filter !== 'all' || search ? ' shown' : ''} ({pool.length})
              </button>
            </div>
            {sourceOpen && (<>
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
            </>)}
          </div>
          {sourceOpen && (
          <div className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto">
            {visibleSource.length === 0 && <div className="p-4 text-center text-xs text-slate-400">No items match.</div>}
            {sourceGroups.map((g, idx) => {
              const s = g.first;
              const allAdded = g.keys.every((k) => addedSet.has(k));
              const someAdded = !allAdded && g.keys.some((k) => addedSet.has(k));
              const startsSection = idx === 0 || sourceGroups[idx - 1].first.sheetSection !== s.sheetSection;
              // sheetSection is optional on an item — a plain string id for the collapse state ('other' when it has none).
              const secId: string = s.sheetSection ?? 'other';
              const secCollapsed = collapsedSections.includes(secId);
              const addGroup = () => add(g.keys.filter((k) => !addedSet.has(k)));
              return (
                <Fragment key={g.id}>
                  {startsSection && (
                    <button
                      type="button" onClick={() => toggleSection(secId)} aria-expanded={!secCollapsed}
                      title={secCollapsed ? 'Expand this section' : 'Collapse this section'}
                      className="sticky top-0 z-10 flex w-full items-center justify-between bg-slate-100 px-3 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-600 hover:bg-slate-200/70"
                    >
                      <span className="flex items-center gap-1">
                        {secCollapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        {sheetSectionTitle(s.sheetSection)}
                      </span>
                      <span className="font-normal normal-case text-slate-400">
                        {sourceGroups.filter((x) => x.first.sheetSection === s.sheetSection).length}
                      </span>
                    </button>
                  )}
                  {!secCollapsed && (
                  <div
                    role={allAdded ? undefined : 'button'}
                    tabIndex={allAdded ? undefined : 0}
                    title={allAdded ? undefined : 'Click to add to the budget'}
                    onClick={allAdded ? undefined : addGroup}
                    onKeyDown={allAdded ? undefined : (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); addGroup(); } }}
                    className={`flex items-start gap-2 px-3 py-2 ${allAdded ? 'bg-slate-50' : 'cursor-pointer hover:bg-emerald-50/60 focus:outline-none focus-visible:bg-emerald-50'} ${s.sheetAddOn ? 'pl-7' : ''}`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-slate-800" title={g.title}>{g.title}</div>
                      {s.roomCategory && (
                        <span className="inline-block rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700" title="Room inventory / category">{s.roomCategory}</span>
                      )}
                      <div className="text-[11px] text-slate-400">
                        {g.days.length > 1 ? `Days ${g.days.join(', ')}` : `Day ${s.dayNumber}`} · {s.detail} · {categoryLabel(s.category)}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-600">
                        <span className="tabular-nums">{g.rateText}</span>
                        <span className={`rounded border px-1 text-[10px] ${SOURCE_STYLE[g.source.baseSource]}`} title={g.source.baseNote}>{SOURCE_LABEL[g.source.baseSource]}</span>
                        {someAdded && <span className="rounded border border-slate-200 bg-white px-1 text-[10px] text-slate-500">Partly added</span>}
                      </div>
                    </div>
                    {allAdded || someAdded ? (
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); g.keys.filter((k) => addedSet.has(k)).forEach(remove); }}
                        title="Remove from budget"
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    ) : (
                      <span aria-hidden className="mt-0.5 rounded p-1 text-slate-500"><ArrowRight className="h-4 w-4" /></span>
                    )}
                  </div>
                  )}
                </Fragment>
              );
            })}
          </div>
          )}
        </div>

        {/* ── Budget ── */}
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Info className="h-3.5 w-3.5" /> {budgetItems.length} item{budgetItems.length === 1 ? '' : 's'} in the budget. Every value is editable.
              {tourLeaderCount > 0 && ` The itinerary has ${tourLeaderCount} tour leader${tourLeaderCount === 1 ? '' : 's'} — their lines are added automatically.`}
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
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-base font-semibold text-slate-900">TDS by category</h3>
              <p className="mb-4 mt-1 text-sm text-slate-500">
                Pick how TDS is worked out for each kind of item, then apply it to that category’s rows. You can still change any single row below.
                Guide rows start with their group’s TDS (RMT Regular 1%, Freelance 15%; other guides 15%), none on permits. Apply on the Guide card sets one rate on every guide row.
              </p>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {presentCategories.map((c) => {
                  const t = catTdsOf(c.key);
                  return (
                    <div key={c.key} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <div className="mb-2 text-sm font-semibold text-slate-800">{c.label}</div>
                      <div className="flex items-center gap-2">
                        <select className={cellField} value={t.mode} onChange={(e) => setCatTds((cur) => ({ ...cur, [c.key]: { ...catTdsOf(c.key), mode: e.target.value as TdsMode } }))}>
                          {TDS_MODES.map((m) => <option key={m.mode} value={m.mode}>{m.label}</option>)}
                        </select>
                        {t.mode !== 'none' && (
                        <div className="relative w-24 shrink-0">
                          <input type="number" min={0} max={99} className={`${numCell} pr-6`} value={t.rate} onChange={(e) => setCatTds((cur) => ({ ...cur, [c.key]: { ...catTdsOf(c.key), rate: num(e.target.value) || DEFAULT_TDS_RATE } }))} />
                          <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">%</span>
                        </div>
                        )}
                        <button type="button" onClick={() => applyTdsToCategory(c.key, t.mode, t.rate)} className="h-9 shrink-0 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-700">Apply</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {isAdmin && <PendingEditRequests
            bookingId={booking.id} requests={editRequests}
            onDecided={() => { void refreshRequests(); void qc.invalidateQueries({ queryKey: ['my-tasks'] }); }}
          />}
          {/* Only the sections that hold at least one item. */}
          {BUDGET_SECTIONS.filter(({ key }) => rows(key).length > 0).map(({ key, title }) => (
            <Fragment key={key}>{renderSection(key, title)}</Fragment>
          ))}
          {budgetItems.length === 0 && (
            <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-8 text-center text-sm text-slate-400">
              Nothing added yet.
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
                      <div className="truncate text-xs text-slate-700">{guideTitle([b]) ?? b.label}</div>
                      <div className="text-[11px] text-slate-400">{b.dayNumber ? `Day ${b.dayNumber} · ` : ''}{categoryLabel(b.category)} · preliminary {fmtNpr(computeItem(b).payable)}</div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <BudgetCommentButton bookingId={booking.id} kind={kind} rowKeys={[b.key]} label={guideTitle([b]) ?? b.label} />
                      <button type="button" onClick={() => restore(b)} className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50">Restore</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <div className="text-xs text-slate-500">Total A to H · amount {fmtNpr(totals.all.gross)} · TDS {fmtNpr(totals.all.tds)}</div>
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-slate-900">Payable {fmtNpr(totals.all.payable)}</span>
              <button
                type="button"
                onClick={saveNow}
                disabled={!hydrated || isLoading || saveState === 'saving'}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <Check className="h-3.5 w-3.5" /> Save budget
              </button>
              <button
                type="button"
                disabled={budgetItems.length === 0}
                onClick={() => setView('preview')}
                title={budgetItems.length === 0 ? 'Add items first' : 'See the Excel file on this page'}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <Eye className="h-3.5 w-3.5" /> Preview
              </button>
              {canDownload && (
                <button
                  type="button"
                  disabled={budgetItems.length === 0 || exporting}
                  onClick={handleExport}
                  title={budgetItems.length === 0 ? 'Add items first' : 'Download the final budget'}
                  className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-40"
                >
                  {exporting ? 'Creating…' : 'Generate Excel'}
                </button>
              )}
            </div>
          </div>
          {reviewBar()}
        </div>
      </div>
    </div>
  );
}