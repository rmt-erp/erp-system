"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookText,
  ChevronDown,
  ChevronRight,
  Loader2,
  Lock,
  Pencil,
  Plus,
  PowerOff,
  Power,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/confirm-model";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { cn } from "@/lib/utils";
import {
  useAccounts,
  useCreateAccount,
  useDeleteAccount,
  useFinanceMeta,
  useSeedDefaultAccounts,
  useUpdateAccount,
} from "@/hooks/use-finance";
import {
  ACCOUNT_SUB_TYPES,
  ACCOUNT_TYPES,
  type AccountSubType,
  type AccountType,
  type FinanceAccount,
} from "@/lib/api/financeApi";
import {
  AccountTypeBadge,
  BRAND_BTN,
  FieldLabel,
  INPUT_CLS,
  PAGE_WRAP,
  PageHeader,
  TYPE_LABEL,
  fmtMoney,
  humanize,
} from "../_components/finance-shared";

// ── Tree helpers ──────────────────────────────────────────────────────────────

interface TreeRow {
  account: FinanceAccount;
  depth: number;
  hasChildren: boolean;
}

/**
 * Flat list → depth-first rows. An account whose parent isn't in the list
 * (because a filter removed it) is promoted to a root so it never disappears.
 */
function buildRows(accounts: FinanceAccount[], collapsed: Set<string>, expandAll: boolean): TreeRow[] {
  const ids = new Set(accounts.map((a) => a.id));
  const kids = new Map<string | null, FinanceAccount[]>();
  for (const a of accounts) {
    const key = a.parentId && ids.has(a.parentId) ? a.parentId : null;
    kids.set(key, [...(kids.get(key) ?? []), a]);
  }
  const out: TreeRow[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const a of kids.get(parent) ?? []) {
      const children = kids.get(a.id) ?? [];
      out.push({ account: a, depth, hasChildren: children.length > 0 });
      if (children.length > 0 && (expandAll || !collapsed.has(a.id))) walk(a.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

// ── Account form dialog ───────────────────────────────────────────────────────

interface FormState {
  code: string;
  name: string;
  type: AccountType;
  subType: AccountSubType | "";
  parentId: string;
  isGroup: boolean;
  currency: string;
  description: string;
}

const BLANK: FormState = {
  code: "",
  name: "",
  type: "asset",
  subType: "",
  parentId: "",
  isGroup: false,
  currency: "",
  description: "",
};

const NONE = "__none__";

function AccountDialog({
  open,
  onClose,
  editing,
  presetParent,
  allAccounts,
}: {
  open: boolean;
  onClose: () => void;
  editing: FinanceAccount | null;
  presetParent: FinanceAccount | null;
  allAccounts: FinanceAccount[];
}) {
  const { data: meta } = useFinanceMeta();
  const create = useCreateAccount();
  const update = useUpdateAccount();
  const [form, setForm] = useState<FormState>(BLANK);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    if (!open) return;
    if (editing) {
      setForm({
        code: editing.code,
        name: editing.name,
        type: editing.type,
        subType: editing.subType ?? "",
        parentId: editing.parentId ?? "",
        isGroup: editing.isGroup,
        currency: editing.currency ?? "",
        description: editing.description ?? "",
      });
    } else if (presetParent) {
      setForm({ ...BLANK, type: presetParent.type, parentId: presetParent.id });
    } else {
      setForm(BLANK);
    }
  }, [open, editing, presetParent]);

  // A parent must be a group of the same type (and never the account itself).
  const parentOptions = useMemo(
    () => allAccounts.filter((a) => a.isGroup && a.type === form.type && a.id !== editing?.id),
    [allAccounts, form.type, editing],
  );

  const isSystem = !!editing?.isSystem;
  const pending = create.isPending || update.isPending;
  const valid = form.code.trim().length > 0 && form.name.trim().length > 0;

  const submit = () => {
    if (!valid) return;
    const payload = {
      code: form.code.trim(),
      name: form.name.trim(),
      type: form.type,
      subType: form.subType || null,
      parentId: form.parentId || null,
      isGroup: form.isGroup,
      currency: form.currency || null,
      description: form.description.trim() || null,
    };
    if (editing) {
      update.mutate({ id: editing.id, dto: payload }, { onSuccess: onClose });
    } else {
      create.mutate(payload, { onSuccess: onClose });
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-sm font-semibold uppercase tracking-wider text-slate-800">
            {editing ? "Edit account" : "New account"}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {isSystem && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800">
              <Lock className="mt-0.5 size-3.5 shrink-0" />
              <span>
                This is a system account used by automatic posting. You can rename or renumber it, but not
                change its type, deactivate or delete it.
              </span>
            </div>
          )}

          <div className="grid grid-cols-3 gap-4">
            <div>
              <FieldLabel>Code</FieldLabel>
              <Input
                value={form.code}
                onChange={(e) => set("code", e.target.value)}
                placeholder="e.g. 1130"
                className={cn(INPUT_CLS, "font-mono")}
              />
            </div>
            <div className="col-span-2">
              <FieldLabel>Name</FieldLabel>
              <Input
                value={form.name}
                onChange={(e) => set("name", e.target.value)}
                placeholder="e.g. Bank Account — USD"
                className={INPUT_CLS}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <FieldLabel>Type</FieldLabel>
              <Select
                value={form.type}
                disabled={isSystem}
                onValueChange={(v) => {
                  set("type", v as AccountType);
                  set("parentId", ""); // parent must match the type
                }}
              >
                <SelectTrigger className={INPUT_CLS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ACCOUNT_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {TYPE_LABEL[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <FieldLabel>Sub-type (optional)</FieldLabel>
              <Select
                value={form.subType || NONE}
                onValueChange={(v) => set("subType", v === NONE ? "" : (v as AccountSubType))}
              >
                <SelectTrigger className={INPUT_CLS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  <SelectItem value={NONE}>None</SelectItem>
                  {ACCOUNT_SUB_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {humanize(t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <FieldLabel>Parent group</FieldLabel>
              <Select
                value={form.parentId || NONE}
                onValueChange={(v) => set("parentId", v === NONE ? "" : v)}
              >
                <SelectTrigger className={INPUT_CLS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  <SelectItem value={NONE}>None (top level)</SelectItem>
                  {parentOptions.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      <span className="font-mono text-xs text-slate-500">{a.code}</span>
                      <span className="ml-2">{a.name}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <FieldLabel>Currency (optional)</FieldLabel>
              <Select
                value={form.currency || NONE}
                onValueChange={(v) => set("currency", v === NONE ? "" : v)}
              >
                <SelectTrigger className={INPUT_CLS}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Any currency</SelectItem>
                  {(meta?.currencies ?? []).map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.code} — {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Switch
              checked={form.isGroup}
              disabled={isSystem}
              onCheckedChange={(v) => set("isGroup", v)}
              className="data-[state=checked]:bg-[#1e3a5f]"
            />
            <div>
              <p className="text-sm font-medium text-slate-700">Group (heading) account</p>
              <p className="text-xs text-slate-500">
                Headings roll up the accounts beneath them; entries cannot be posted to them.
              </p>
            </div>
          </div>

          <div>
            <FieldLabel>Description (optional)</FieldLabel>
            <Textarea
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              rows={2}
              className="border-slate-200 bg-slate-50 text-sm"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button size="sm" className={BRAND_BTN} onClick={submit} disabled={!valid || pending}>
            {pending && <Loader2 className="size-3.5 animate-spin" />}
            {editing ? "Save changes" : "Create account"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function ChartOfAccountsPage() {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<AccountType | "all">("all");
  const [showInactive, setShowInactive] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<FinanceAccount | null>(null);
  const [presetParent, setPresetParent] = useState<FinanceAccount | null>(null);
  const [toDelete, setToDelete] = useState<FinanceAccount | null>(null);

  const { data: meta } = useFinanceMeta();
  const { data: accounts, isLoading, isError, error } = useAccounts({
    search: search.trim() || undefined,
    type: typeFilter === "all" ? undefined : typeFilter,
    includeInactive: showInactive,
    withBalances: true,
  });
  // Unfiltered list feeds the parent picker so it always offers every heading.
  const { data: everyAccount } = useAccounts({ includeInactive: true });

  const update = useUpdateAccount();
  const remove = useDeleteAccount();
  const seed = useSeedDefaultAccounts();

  const searching = search.trim().length > 0;
  // No search, type filter or inactive toggle — an empty list then really means an empty chart.
  const unfiltered = !searching && typeFilter === "all" && !showInactive;
  const rows = useMemo(
    () => buildRows(accounts ?? [], collapsed, searching || typeFilter !== "all"),
    [accounts, collapsed, searching, typeFilter],
  );

  const toggle = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const openCreate = (parent: FinanceAccount | null = null) => {
    setEditing(null);
    setPresetParent(parent);
    setDialogOpen(true);
  };
  const openEdit = (a: FinanceAccount) => {
    setEditing(a);
    setPresetParent(null);
    setDialogOpen(true);
  };

  const base = meta?.baseCurrency ?? "NPR";

  return (
    <Can
      permission="finance.accounts.view"
      fallback={
        <div className={PAGE_WRAP}>
          <AccessDeniedFallback mode="inline" action="view the chart of accounts" />
        </div>
      }
    >
      <div className={PAGE_WRAP}>
        <PageHeader
          title="Chart of Accounts"
          subtitle={`Every account the books are kept in. Balances are in ${base}; a positive figure sits on the account's normal side.`}
          actions={
            <Can permission="finance.accounts.manage">
              <Button
                variant="outline"
                size="sm"
                onClick={() => seed.mutate()}
                disabled={seed.isPending}
                title="Adds any missing accounts from the default Nepal travel-agency chart"
              >
                {seed.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                Add missing defaults
              </Button>
              <Button size="sm" className={BRAND_BTN} onClick={() => openCreate(null)}>
                <Plus className="size-3.5" /> New account
              </Button>
            </Can>
          }
        />

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by code or name"
              className={cn(INPUT_CLS, "pl-8")}
            />
          </div>
          <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as AccountType | "all")}>
            <SelectTrigger className={cn(INPUT_CLS, "w-40")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              {ACCOUNT_TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {TYPE_LABEL[t]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <Switch
              checked={showInactive}
              onCheckedChange={setShowInactive}
              className="data-[state=checked]:bg-[#1e3a5f]"
            />
            Show inactive
          </label>
        </div>

        {/* Table */}
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50 hover:bg-slate-50">
                <TableHead className="w-[130px] text-xs uppercase tracking-wider">Code</TableHead>
                <TableHead className="text-xs uppercase tracking-wider">Account</TableHead>
                <TableHead className="text-xs uppercase tracking-wider">Type</TableHead>
                <TableHead className="hidden text-xs uppercase tracking-wider lg:table-cell">Sub-type</TableHead>
                <TableHead className="text-right text-xs uppercase tracking-wider">Balance ({base})</TableHead>
                <TableHead className="w-[150px] text-right text-xs uppercase tracking-wider">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-sm text-slate-500">
                    <Loader2 className="mx-auto mb-2 size-4 animate-spin" />
                    Loading chart of accounts…
                  </TableCell>
                </TableRow>
              )}
              {isError && (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-sm text-rose-600">
                    {(error as Error)?.message || "Could not load accounts."}
                  </TableCell>
                </TableRow>
              )}
              {!isLoading && !isError && rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-sm text-slate-500">
                    {unfiltered ? (
                      <div className="flex flex-col items-center gap-3">
                        <p>The chart of accounts is empty.</p>
                        <Can permission="finance.accounts.manage">
                          <Button
                            size="sm"
                            className={BRAND_BTN}
                            onClick={() => seed.mutate()}
                            disabled={seed.isPending}
                          >
                            {seed.isPending ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="size-3.5" />
                            )}
                            Load the default chart of accounts
                          </Button>
                        </Can>
                      </div>
                    ) : (
                      "No accounts match these filters."
                    )}
                  </TableCell>
                </TableRow>
              )}
              {rows.map(({ account: a, depth, hasChildren }) => {
                const isOpen = searching || typeFilter !== "all" ? true : !collapsed.has(a.id);
                const shown = a.isGroup ? a.rollupBalance : a.balance;
                return (
                  <TableRow key={a.id} className={cn(!a.isActive && "opacity-60", a.isGroup && "bg-slate-50/60")}>
                    <TableCell className="font-mono text-xs text-slate-600">{a.code}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1" style={{ paddingLeft: depth * 20 }}>
                        {hasChildren ? (
                          <button
                            type="button"
                            onClick={() => toggle(a.id)}
                            aria-label={isOpen ? "Collapse" : "Expand"}
                            className="flex size-5 items-center justify-center rounded text-slate-500 hover:bg-slate-100"
                          >
                            {isOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                          </button>
                        ) : (
                          <span className="size-5" />
                        )}
                        <span className={cn("text-sm", a.isGroup ? "font-semibold text-slate-800" : "text-slate-700")}>
                          {a.name}
                        </span>
                        {a.isSystem && (
                          <Badge variant="outline" className="ml-1 h-5 gap-1 px-1.5 text-[10px] shadow-none">
                            <Lock className="size-2.5" /> System
                          </Badge>
                        )}
                        {!a.isActive && (
                          <Badge variant="outline" className="ml-1 h-5 px-1.5 text-[10px] shadow-none">
                            Inactive
                          </Badge>
                        )}
                        {a.currency && (
                          <Badge variant="outline" className="ml-1 h-5 px-1.5 text-[10px] shadow-none">
                            {a.currency}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <AccountTypeBadge type={a.type} />
                    </TableCell>
                    <TableCell className="hidden text-xs text-slate-500 lg:table-cell">
                      {a.isGroup ? "Heading" : humanize(a.subType) || "—"}
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-mono text-sm tabular-nums",
                        (shown ?? 0) < 0 ? "text-rose-600" : "text-slate-700",
                        a.isGroup && "font-semibold",
                      )}
                    >
                      {fmtMoney(shown)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-0.5">
                        {!a.isGroup && (
                          <Button asChild variant="ghost" size="icon-sm" title="View ledger">
                            <Link href={`/finance/ledger?accountId=${a.id}`}>
                              <BookText className="size-3.5" />
                            </Link>
                          </Button>
                        )}
                        <Can permission="finance.accounts.manage">
                          {a.isGroup && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              title="Add child account"
                              onClick={() => openCreate(a)}
                            >
                              <Plus className="size-3.5" />
                            </Button>
                          )}
                          <Button variant="ghost" size="icon-sm" title="Edit" onClick={() => openEdit(a)}>
                            <Pencil className="size-3.5" />
                          </Button>
                          {!a.isSystem && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              title={a.isActive ? "Deactivate" : "Reactivate"}
                              disabled={update.isPending}
                              onClick={() => update.mutate({ id: a.id, dto: { isActive: !a.isActive } })}
                            >
                              {a.isActive ? <PowerOff className="size-3.5" /> : <Power className="size-3.5" />}
                            </Button>
                          )}
                          {!a.isSystem && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              title="Delete"
                              className="text-rose-600 hover:text-rose-700"
                              onClick={() => setToDelete(a)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          )}
                        </Can>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        <AccountDialog
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          editing={editing}
          presetParent={presetParent}
          allAccounts={everyAccount ?? accounts ?? []}
        />

        <ConfirmDialog
          open={!!toDelete}
          variant="danger"
          title={`Delete ${toDelete?.code ?? ""} — ${toDelete?.name ?? ""}?`}
          description="Accounts that have journal lines cannot be deleted — deactivate them instead."
          confirmLabel="Delete"
          isLoading={remove.isPending}
          onCancel={() => setToDelete(null)}
          onConfirm={() => {
            if (!toDelete) return;
            remove.mutate(toDelete.id, { onSettled: () => setToDelete(null) });
          }}
        />
      </div>
    </Can>
  );
}