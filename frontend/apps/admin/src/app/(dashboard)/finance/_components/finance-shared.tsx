"use client";

import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type {
  AccountType,
  FinanceAccount,
  JournalSource,
  JournalStatus,
} from "@/lib/api/financeApi";

// ── Formatting ────────────────────────────────────────────────────────────────

/** 1234.5 → "1,234.50". Zero renders as an em dash when `dashZero` is set. */
export function fmtMoney(value: number | string | null | undefined, dashZero = false): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return "—";
  if (dashZero && n === 0) return "—";
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** YYYY-MM-DD in the browser's local time zone. */
export function todayYmd(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** YYYY-MM-DD → DD-MM-YYYY (matches the rest of the app). */
export function fmtDate(ymd: string | null | undefined): string {
  if (!ymd) return "—";
  const [y, m, d] = ymd.slice(0, 10).split("-");
  return y && m && d ? `${d}-${m}-${y}` : ymd;
}

export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

/** Download rows as a CSV file (Excel-friendly: UTF-8 BOM, quoted cells). */
export function downloadCsv(filename: string, rows: Array<Array<string | number | null | undefined>>) {
  const esc = (v: string | number | null | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = "﻿" + rows.map((r) => r.map(esc).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ── Labels ────────────────────────────────────────────────────────────────────

export const TYPE_LABEL: Record<AccountType, string> = {
  asset: "Asset",
  liability: "Liability",
  equity: "Equity",
  revenue: "Revenue",
  expense: "Expense",
};

export const TYPE_TONE: Record<AccountType, string> = {
  asset: "bg-sky-50 text-sky-700 border-sky-200",
  liability: "bg-amber-50 text-amber-700 border-amber-200",
  equity: "bg-violet-50 text-violet-700 border-violet-200",
  revenue: "bg-emerald-50 text-emerald-700 border-emerald-200",
  expense: "bg-rose-50 text-rose-700 border-rose-200",
};

export const SOURCE_LABEL: Record<JournalSource, string> = {
  manual: "Manual",
  opening: "Opening balance",
  transaction: "Transaction",
  banking: "Banking",
  expense: "Expense",
  system: "System",
  reversal: "Reversal",
};

export function humanize(s: string | null | undefined): string {
  if (!s) return "";
  const t = s.replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// ── Small presentational pieces ───────────────────────────────────────────────

const STATUS_TONE: Record<JournalStatus, string> = {
  draft: "bg-slate-100 text-slate-700 border-slate-200",
  posted: "bg-emerald-50 text-emerald-700 border-emerald-200",
  reversed: "bg-rose-50 text-rose-700 border-rose-200",
};

export function JournalStatusBadge({ status }: { status: JournalStatus }) {
  return (
    <Badge variant="outline" className={cn("shadow-none capitalize", STATUS_TONE[status])}>
      {status}
    </Badge>
  );
}

export function AccountTypeBadge({ type }: { type: AccountType }) {
  return (
    <Badge variant="outline" className={cn("shadow-none", TYPE_TONE[type])}>
      {TYPE_LABEL[type]}
    </Badge>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-lg font-semibold text-slate-800">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">{children}</p>
  );
}

export const PAGE_WRAP = "mx-auto w-full max-w-7xl space-y-5 p-4 md:p-6";
export const INPUT_CLS = "h-9 border-slate-200 bg-slate-50 text-sm";
export const BRAND_BTN = "bg-[#1e3a5f] text-white hover:bg-[#163050]";

// ── Account picker ────────────────────────────────────────────────────────────

/**
 * Dropdown of accounts ("1120 — Bank Account"). Group (heading) accounts are
 * hidden unless `allowGroups` is set, because nothing can be posted to them.
 */
export function AccountSelect({
  accounts,
  value,
  onChange,
  placeholder = "Select account",
  allowGroups = false,
  className,
  allowAll = false,
  allLabel = "All accounts",
}: {
  accounts: FinanceAccount[] | undefined;
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
  allowGroups?: boolean;
  className?: string;
  /** Adds an "All accounts" option that maps to the empty string. */
  allowAll?: boolean;
  allLabel?: string;
}) {
  const list = (accounts ?? []).filter((a) => allowGroups || !a.isGroup);
  const ALL = "__all__";
  return (
    <Select
      value={value === "" && allowAll ? ALL : value || undefined}
      onValueChange={(v) => onChange(v === ALL ? "" : v)}
    >
      <SelectTrigger className={cn("h-9 border-slate-200 bg-slate-50 text-sm", className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {allowAll && <SelectItem value={ALL}>{allLabel}</SelectItem>}
        {list.map((a) => (
          <SelectItem key={a.id} value={a.id}>
            <span className="font-mono text-xs text-slate-500">{a.code}</span>
            <span className="ml-2">{a.name}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
