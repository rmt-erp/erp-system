'use client';

import {
  Info, AlertTriangle, CheckCircle2, Lightbulb, ChevronRight,
  ArrowRight, ArrowLeftRight, Check, MousePointerClick, Database,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

// ── Section shell ────────────────────────────────────────────────────────────
export function DocSection({
  id, icon: Icon, accent, eyebrow, title, description, children,
}: {
  id: string;
  icon: LucideIcon;
  accent: { text: string; bg: string; border: string };
  eyebrow: string;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 pt-2">
      <div className="flex items-start gap-4 mb-6">
        <div className={cn('w-10 h-10 rounded-lg flex items-center justify-center shrink-0 border', accent.bg, accent.border)}>
          <Icon className={cn('w-5 h-5', accent.text)} />
        </div>
        <div>
          <p className={cn('text-[10px] font-bold uppercase tracking-widest mb-1', accent.text)}>{eyebrow}</p>
          <h2 className="text-xl font-semibold text-slate-900">{title}</h2>
          <p className="text-sm text-slate-500 mt-1 max-w-2xl leading-relaxed">{description}</p>
        </div>
      </div>
      <div className="space-y-5">{children}</div>
    </section>
  );
}

// ── Card — mirrors the real app's "Sec" component ───────────────────────────
// bg-white rounded-xl border border-stone-200 shadow-sm overflow-hidden
export function DocCard({
  title, subtitle, icon: Icon, badge, children,
}: {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-xl border border-stone-200 shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-stone-100 flex items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          {Icon && <Icon className="w-4 h-4 text-stone-500 mt-0.5 shrink-0" />}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-stone-900">{title}</p>
            {subtitle && <p className="text-xs text-stone-500 mt-0.5 leading-relaxed">{subtitle}</p>}
          </div>
        </div>
        {badge && <div className="shrink-0">{badge}</div>}
      </div>
      <div className="px-6 py-5 space-y-4">{children}</div>
    </div>
  );
}

// ── StepBar — mirrors the real app's wizard progress bar ───────────────────
// Identical look: circles with done/active/pending states, connecting line
export interface FlowNode { icon: LucideIcon; label: string; sub?: string; }

export function FlowStrip({ steps }: { steps: FlowNode[] }) {
  return (
    <div className="flex items-center mb-2">
      {steps.map((s, i) => {
        const Icon = s.icon;
        return (
          <div key={i} className="flex items-center flex-1 last:flex-none">
            {i > 0 && <div className="flex-1 h-px mx-3 bg-stone-200" />}
            <div className="flex flex-col items-center gap-1.5 shrink-0">
              <div className="w-9 h-9 rounded-full flex items-center justify-center border border-stone-200 text-stone-400 bg-white">
                <Icon className="w-3.5 h-3.5" />
              </div>
              <span className="text-[9px] font-semibold tracking-widest uppercase whitespace-nowrap text-stone-400">
                {s.label}
              </span>
              {s.sub && <span className="text-[9px] text-stone-400 -mt-1">{s.sub}</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── StepList + Step — numbered walkthrough inside a DocCard ─────────────────
export function StepList({ children }: { children: React.ReactNode }) {
  return <div className="relative space-y-5">{children}</div>;
}

export function Step({
  number, title, where, children,
}: {
  number: number;
  title: string;
  where?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-4">
      <div className="flex flex-col items-center shrink-0">
        <div className="w-7 h-7 rounded-full bg-slate-900 text-white text-xs font-bold flex items-center justify-center">
          {number}
        </div>
        <div className="w-px flex-1 bg-stone-200 mt-1.5" />
      </div>
      <div className="flex-1 pb-2 min-w-0 space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
          {where && (
            <span className="text-[10px] font-mono text-slate-400 bg-stone-50 border border-stone-200 px-1.5 py-0.5 rounded">
              {where}
            </span>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

// ── FieldList + FieldRow — mirrors the real app's bordered field table ──────
export function FieldList({ children }: { children: React.ReactNode }) {
  return (
    <div className="border border-stone-200 rounded-lg divide-y divide-stone-100 overflow-hidden">
      {children}
    </div>
  );
}

export function FieldRow({
  name, required, type, children,
}: {
  name: string;
  required?: boolean;
  type?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 px-4 py-2.5 bg-white">
      <div className="w-44 sm:w-52 shrink-0 pt-0.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs font-medium text-slate-800">{name}</span>
          {required
            ? <span className="text-[9px] font-bold uppercase tracking-wide text-red-600 bg-red-50 border border-red-100 px-1.5 py-0.5 rounded">Required</span>
            : <span className="text-[9px] font-bold uppercase tracking-wide text-slate-400 bg-stone-50 border border-stone-200 px-1.5 py-0.5 rounded">Optional</span>
          }
        </div>
        {type && <span className="text-[10px] text-stone-400 font-mono mt-0.5 block">{type}</span>}
      </div>
      <p className="text-xs text-slate-500 leading-relaxed flex-1 pt-0.5">{children}</p>
    </div>
  );
}

export function RequiredTag() {
  return <span className="text-[9px] font-bold uppercase tracking-wide text-red-600 bg-red-50 border border-red-100 px-1.5 py-0.5 rounded">Required</span>;
}
export function OptionalTag() {
  return <span className="text-[9px] font-bold uppercase tracking-wide text-slate-400 bg-stone-50 border border-stone-200 px-1.5 py-0.5 rounded">Optional</span>;
}

// ── Callout — mirrors the real app's inline info/warning boxes ──────────────
// e.g. p-3 bg-blue-50 border border-blue-100 rounded-lg flex items-start gap-2
const CALLOUT_STYLES = {
  info:    { bg: 'bg-blue-50',    border: 'border-blue-100',    text: 'text-blue-700',    icon: Info,          iconColor: 'text-blue-600'    },
  warning: { bg: 'bg-amber-50',   border: 'border-amber-200',   text: 'text-amber-700',   icon: AlertTriangle,  iconColor: 'text-amber-500'   },
  success: { bg: 'bg-emerald-50', border: 'border-emerald-100', text: 'text-emerald-700', icon: CheckCircle2,  iconColor: 'text-emerald-600' },
  tip:     { bg: 'bg-violet-50',  border: 'border-violet-100',  text: 'text-violet-700',  icon: Lightbulb,     iconColor: 'text-violet-600'  },
};

export function Callout({
  tone = 'info', title, children,
}: {
  tone?: 'info' | 'warning' | 'success' | 'tip';
  title?: string;
  children: React.ReactNode;
}) {
  const s = CALLOUT_STYLES[tone];
  const Icon = s.icon;
  return (
    <div className={cn('flex items-start gap-2 p-3 rounded-lg border', s.bg, s.border)}>
      <Icon className={cn('w-3.5 h-3.5 shrink-0 mt-0.5', s.iconColor)} />
      <div className={cn('text-xs leading-relaxed', s.text)}>
        {title && <p className="font-semibold mb-0.5">{title}</p>}
        {children}
      </div>
    </div>
  );
}

// ── Small badges ─────────────────────────────────────────────────────────────
export function PathTag({ children }: { children: React.ReactNode }) {
  return (
    <code className="text-[11px] font-mono text-slate-500 bg-stone-100 border border-stone-200 px-1.5 py-0.5 rounded">
      {children}
    </code>
  );
}

export function PrefixBadge({ code, color }: { code: string; color?: string }) {
  return (
    <span className={cn('text-[10px] font-mono font-bold px-2 py-0.5 rounded border', color ?? 'bg-stone-50 text-slate-600 border-stone-200')}>
      {code}
    </span>
  );
}

export function KindBadge({ kind, label, color }: { kind: 'vendor' | 'service'; label: string; color: string }) {
  return (
    <span className={cn('text-[10px] font-semibold px-2 py-0.5 rounded border', color)}>
      {kind === 'vendor' ? 'Vendor · ' : 'Service · '}{label}
    </span>
  );
}

export function NoteList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1.5">
      {items.map((item, i) => (
        <li key={i} className="flex items-start gap-2 text-xs text-slate-600 leading-relaxed">
          <span className="w-1 h-1 rounded-full bg-stone-400 mt-1.5 shrink-0" />
          {item}
        </li>
      ))}
    </ul>
  );
}

// ── NavPath — breadcrumb nav showing where to go in the app ─────────────────
// Matches the real app's breadcrumb/step path style
export function NavPath({ path, end }: { path: string[]; end?: string }) {
  return (
    <div className="flex items-center gap-1 flex-wrap p-3 bg-stone-50 border border-stone-200 rounded-lg">
      {path.map((p, i) => (
        <span key={i} className="flex items-center gap-1">
          <span className="text-[11px] font-medium text-slate-500">{p}</span>
          <ChevronRight className="w-3 h-3 text-stone-300" />
        </span>
      ))}
      {end && (
        <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-900 bg-white border border-stone-200 rounded px-2 py-0.5">
          <MousePointerClick className="w-3 h-3" />
          {end}
        </span>
      )}
    </div>
  );
}

// ── RelationDiagram ──────────────────────────────────────────────────────────
export function RelationDiagram({
  left, right, connector,
}: {
  left: { icon: LucideIcon; title: string; subtitle: string; color: string };
  right: { icon: LucideIcon; title: string; subtitle: string; color: string };
  connector?: string;
}) {
  const Box = ({ box }: { box: typeof left }) => {
    const Icon = box.icon;
    return (
      <div className={cn('flex-1 rounded-lg border p-4 flex items-center gap-3', box.color)}>
        <div className="w-8 h-8 rounded-lg bg-white/70 border border-white/50 flex items-center justify-center shrink-0">
          <Icon className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-tight">{box.title}</p>
          <p className="text-[11px] opacity-70 leading-tight mt-0.5">{box.subtitle}</p>
        </div>
      </div>
    );
  };
  return (
    <div className="flex items-center gap-3">
      <Box box={left} />
      <div className="flex flex-col items-center gap-1 shrink-0">
        <ArrowLeftRight className="w-4 h-4 text-stone-400" />
        {connector && <span className="text-[9px] font-semibold uppercase tracking-wide text-stone-400 whitespace-nowrap">{connector}</span>}
      </div>
      <Box box={right} />
    </div>
  );
}

// ── InventorySource ──────────────────────────────────────────────────────────
// Shows which fields are pulled from master data — styled to match the real
// app's stone-50 section background with border-stone-200 border.
export interface SourceItem {
  field: string;
  path: string[];
  add: string;
}

export function InventorySource({ items }: { items: SourceItem[] }) {
  return (
    <div className="rounded-lg border border-stone-200 overflow-hidden">
      <div className="px-4 py-2 bg-stone-50 border-b border-stone-200 flex items-center gap-2">
        <Database className="w-3.5 h-3.5 text-stone-400" />
        <span className="text-[10px] font-bold uppercase tracking-widest text-stone-500">
          Pulled from master data — where to add new options
        </span>
      </div>
      <div className="divide-y divide-stone-100">
        {items.map((it, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-2.5 bg-white flex-wrap">
            {/* Field name chip — same style as the real app's code/tag chips */}
            <span className="text-[10px] font-semibold text-slate-700 bg-stone-50 border border-stone-200 rounded px-2 py-1 shrink-0 font-mono">
              {it.field}
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-stone-300 shrink-0" />
            {/* NavPath inline */}
            <div className="flex items-center gap-1 flex-wrap">
              {it.path.map((p, j) => (
                <span key={j} className="flex items-center gap-1">
                  <span className="text-[11px] text-slate-500">{p}</span>
                  <ChevronRight className="w-3 h-3 text-stone-300" />
                </span>
              ))}
              <span className="text-[11px] font-semibold text-slate-900 bg-white border border-stone-200 rounded px-2 py-0.5 flex items-center gap-1">
                <MousePointerClick className="w-3 h-3" />
                {it.add}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── DetailPreview ────────────────────────────────────────────────────────────
// Replicates the real vendor/service detail page header + tab bar exactly.
// Uses the same: slate-900 status bar, slate bg header, border-b-2 active tab.
export interface DetailTab {
  icon: LucideIcon;
  label: string;
}

export function DetailPreview({
  title, subtitle, tabs, activeTab, viewPath,
}: {
  title: string;
  subtitle: string;
  tabs: DetailTab[];
  activeTab?: string;
  viewPath: string[];
}) {
  return (
    <div className="rounded-xl border border-stone-200 overflow-hidden shadow-sm bg-white">
      {/* Mimics the real app's top status bar */}
      <div className="h-0.5 w-full bg-slate-900" />

      {/* Breadcrumb path showing where to find it */}
      <div className="px-4 py-2 bg-stone-50 border-b border-stone-100 flex items-center gap-1">
        {viewPath.map((p, i) => (
          <span key={i} className="flex items-center gap-1">
            <span className="text-[10px] text-slate-400">{p}</span>
            {i < viewPath.length - 1 && <ChevronRight className="w-3 h-3 text-stone-300" />}
          </span>
        ))}
      </div>

      {/* Header — same layout as VendorDetailHeader / ServiceDetailPage header */}
      <div className="flex items-start gap-3 px-5 py-4 border-b border-stone-100">
        <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
          <span className="text-slate-400 text-sm font-bold">
            {title.charAt(0)}
          </span>
        </div>
        <div className="flex-1 min-w-0">
          <h1 className="text-sm font-semibold text-slate-900 leading-tight truncate">{title}</h1>
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            <span className="text-[10px] font-mono text-slate-400 bg-slate-50 px-1.5 py-0.5 rounded border border-slate-200">
              {subtitle.split('·')[0]?.trim()}
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded border bg-emerald-50 text-emerald-700 border-emerald-200">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Active
            </span>
          </div>
        </div>
      </div>

      {/* Tab bar — exact match to the real app's border-b-2 -mb-px pattern */}
      <div className="flex overflow-x-auto border-t border-slate-100 bg-white" style={{ scrollbarWidth: 'none' }}>
        {tabs.map((t, i) => {
          const Icon = t.icon;
          const isActive = t.label === activeTab;
          return (
            <div
              key={i}
              className={cn(
                'flex items-center gap-1.5 px-3 sm:px-4 py-2.5 text-[11px] font-medium whitespace-nowrap border-b-2 -mb-px shrink-0',
                isActive
                  ? 'text-slate-900 border-slate-900 bg-slate-50/60'
                  : 'text-slate-400 border-transparent',
              )}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              {t.label}
            </div>
          );
        })}
      </div>
    </div>
  );
}