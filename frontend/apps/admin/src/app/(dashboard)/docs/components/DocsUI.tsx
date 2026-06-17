'use client';

import {
  Info, AlertTriangle, CheckCircle2, Lightbulb,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

// ── Section shell ───────────────────────────────────────────────────────────
// Top-level wrapper for each category (Hotels, Transportation, Airline, ...).
// Renders the anchor id used by the sidebar's scroll-spy.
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
        <div className={cn('w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border', accent.bg, accent.border)}>
          <Icon className={cn('w-5 h-5', accent.text)} />
        </div>
        <div>
          <p className={cn('text-[10px] font-bold uppercase tracking-widest mb-1', accent.text)}>{eyebrow}</p>
          <h2 className="text-xl font-bold text-stone-900">{title}</h2>
          <p className="text-sm text-stone-500 mt-1 max-w-2xl leading-relaxed">{description}</p>
        </div>
      </div>
      <div className="space-y-5">{children}</div>
    </section>
  );
}

// ── Card ────────────────────────────────────────────────────────────────────
// Mirrors the `Sec` card pattern used throughout vendors/services forms:
// white surface, stone border, rounded-xl, icon + title + subtitle header.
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
    <div className="bg-white border border-stone-200 rounded-xl shadow-sm overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-stone-100">
        <div className="flex items-center gap-2.5 min-w-0">
          {Icon && (
            <div className="w-7 h-7 rounded-md bg-stone-100 flex items-center justify-center shrink-0">
              <Icon className="w-3.5 h-3.5 text-stone-500" />
            </div>
          )}
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-stone-900 truncate">{title}</h3>
            {subtitle && <p className="text-xs text-stone-400 mt-0.5">{subtitle}</p>}
          </div>
        </div>
        {badge && <div className="shrink-0">{badge}</div>}
      </div>
      <div className="p-5">{children}</div>
    </div>
  );
}

// ── Step timeline ───────────────────────────────────────────────────────────
export function StepList({ children }: { children: React.ReactNode }) {
  return <div className="relative space-y-4">{children}</div>;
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
        <div className="w-7 h-7 rounded-full bg-stone-900 text-white text-xs font-bold flex items-center justify-center">
          {number}
        </div>
        <div className="w-px flex-1 bg-stone-200 mt-1.5" />
      </div>
      <div className="flex-1 pb-2 min-w-0">
        <div className="flex items-center gap-2 mb-2 flex-wrap">
          <h4 className="text-sm font-semibold text-stone-900">{title}</h4>
          {where && (
            <span className="text-[10px] font-semibold text-stone-400 bg-stone-50 border border-stone-200 px-1.5 py-0.5 rounded">
              {where}
            </span>
          )}
        </div>
        <div className="space-y-3">{children}</div>
      </div>
    </div>
  );
}

// ── Field rows ──────────────────────────────────────────────────────────────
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
    <div className="flex items-start gap-3 px-3.5 py-2.5 bg-white">
      <div className="w-44 sm:w-52 shrink-0 pt-0.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-xs font-semibold text-stone-800">{name}</span>
          {required ? <RequiredTag /> : <OptionalTag />}
        </div>
        {type && <span className="text-[10px] text-stone-400 font-mono mt-0.5 block">{type}</span>}
      </div>
      <p className="text-xs text-stone-500 leading-relaxed flex-1 pt-0.5">{children}</p>
    </div>
  );
}

export function RequiredTag() {
  return (
    <span className="text-[9px] font-bold uppercase tracking-wide text-red-600 bg-red-50 border border-red-100 px-1.5 py-0.5 rounded">
      Required
    </span>
  );
}

export function OptionalTag() {
  return (
    <span className="text-[9px] font-bold uppercase tracking-wide text-stone-400 bg-stone-50 border border-stone-200 px-1.5 py-0.5 rounded">
      Optional
    </span>
  );
}

// ── Callouts ────────────────────────────────────────────────────────────────
const CALLOUT_STYLES: Record<string, { bg: string; border: string; text: string; icon: LucideIcon; iconColor: string }> = {
  info:    { bg: 'bg-blue-50',    border: 'border-blue-100',    text: 'text-blue-700',    icon: Info,         iconColor: 'text-blue-600' },
  warning: { bg: 'bg-amber-50',   border: 'border-amber-200',   text: 'text-amber-700',   icon: AlertTriangle, iconColor: 'text-amber-500' },
  success: { bg: 'bg-emerald-50', border: 'border-emerald-100', text: 'text-emerald-700', icon: CheckCircle2, iconColor: 'text-emerald-600' },
  tip:     { bg: 'bg-violet-50',  border: 'border-violet-100',  text: 'text-violet-700',  icon: Lightbulb,    iconColor: 'text-violet-600' },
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
    <div className={cn('flex items-start gap-2.5 px-4 py-3 rounded-lg border', s.bg, s.border)}>
      <Icon className={cn('w-4 h-4 shrink-0 mt-0.5', s.iconColor)} />
      <div className={cn('text-xs leading-relaxed', s.text)}>
        {title && <p className="font-semibold mb-0.5">{title}</p>}
        {children}
      </div>
    </div>
  );
}

// ── Small badges / tags used in card headers ───────────────────────────────
export function PathTag({ children }: { children: React.ReactNode }) {
  return (
    <code className="text-[11px] font-mono text-stone-500 bg-stone-100 border border-stone-200 px-1.5 py-0.5 rounded">
      {children}
    </code>
  );
}

export function PrefixBadge({ code, color }: { code: string; color?: string }) {
  return (
    <span className={cn(
      'text-[10px] font-mono font-bold px-2 py-0.5 rounded border',
      color ?? 'bg-stone-50 text-stone-600 border-stone-200',
    )}>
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

// ── Simple ordered/unordered note list (for short reference lists) ─────────
export function NoteList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-1.5">
      {items.map((item, i) => (
        <li key={i} className="flex items-start gap-2 text-xs text-stone-600 leading-relaxed">
          <span className="w-1 h-1 rounded-full bg-stone-400 mt-1.5 shrink-0" />
          {item}
        </li>
      ))}
    </ul>
  );
}