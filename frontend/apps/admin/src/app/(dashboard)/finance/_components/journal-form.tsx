"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Loader2, Plus, Save, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePickerInput } from "@/components/ui/date-picker-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Can } from "@/components/can";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  useAccounts,
  useCreateJournal,
  useFinanceMeta,
  usePostJournal,
  useUpdateJournal,
} from "@/hooks/use-finance";
import type { CreateJournalInput, JournalEntry } from "@/lib/api/financeApi";
import {
  AccountSelect,
  BRAND_BTN,
  FieldLabel,
  INPUT_CLS,
  fmtMoney,
  todayYmd,
} from "./finance-shared";

// ── Local line state ──────────────────────────────────────────────────────────

interface LineState {
  key: string;
  accountId: string;
  description: string;
  debit: string; // raw text, "" when empty
  credit: string;
}

let keySeq = 0;
const newKey = () => `l${++keySeq}`;
const blankLine = (): LineState => ({ key: newKey(), accountId: "", description: "", debit: "", credit: "" });

/** "1,234.5" / "1234.567" → integer minor units; invalid or empty → 0. */
function toCents(text: string): number {
  const n = Number(text.replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

/** Keep digits and a single dot, max two decimals. */
function cleanAmount(raw: string): string {
  let s = raw.replace(/[^0-9.]/g, "");
  const dot = s.indexOf(".");
  if (dot !== -1) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, "").slice(0, 2);
  return s;
}

function fromEntry(entry: JournalEntry): LineState[] {
  const lines = (entry.lines ?? []).map((l) => ({
    key: newKey(),
    accountId: l.accountId,
    description: l.description ?? "",
    debit: l.debit > 0 ? String(l.debit) : "",
    credit: l.credit > 0 ? String(l.credit) : "",
  }));
  while (lines.length < 2) lines.push(blankLine());
  return lines;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function JournalForm({ initial }: { initial?: JournalEntry }) {
  const router = useRouter();
  const { data: meta } = useFinanceMeta();
  const { data: accounts, isLoading: accountsLoading } = useAccounts({ postableOnly: true });
  const create = useCreateJournal();
  const update = useUpdateJournal();
  const post = usePostJournal();

  const base = meta?.baseCurrency ?? "NPR";
  const [entryDate, setEntryDate] = useState(initial?.entryDate?.slice(0, 10) ?? todayYmd());
  const [description, setDescription] = useState(initial?.description ?? "");
  const [reference, setReference] = useState(initial?.reference ?? "");
  const [currency, setCurrency] = useState<string>(initial?.currency ?? "");
  const [rate, setRate] = useState(initial && initial.currency !== base ? String(initial.exchangeRate) : "");
  const [lines, setLines] = useState<LineState[]>(
    initial ? fromEntry(initial) : [blankLine(), blankLine()],
  );

  const effectiveCurrency = currency || base;
  const foreign = effectiveCurrency !== base;

  const totals = useMemo(() => {
    let d = 0;
    let c = 0;
    for (const l of lines) {
      d += toCents(l.debit);
      c += toCents(l.credit);
    }
    return { d, c, diff: d - c };
  }, [lines]);
  const balanced = totals.d > 0 && totals.diff === 0;

  const setLine = (key: string, patch: Partial<LineState>) =>
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const addLine = () =>
    setLines((prev) => {
      // Pre-fill the outstanding difference on the opposite side to save typing.
      const diff = prev.reduce((s, l) => s + toCents(l.debit) - toCents(l.credit), 0);
      const fresh = blankLine();
      if (diff > 0) fresh.credit = (diff / 100).toFixed(2);
      else if (diff < 0) fresh.debit = (-diff / 100).toFixed(2);
      return [...prev, fresh];
    });

  const removeLine = (key: string) =>
    setLines((prev) => (prev.length > 2 ? prev.filter((l) => l.key !== key) : prev));

  const busy = create.isPending || update.isPending || post.isPending;

  /** Validate and shape the form into the API payload, or toast why not. */
  function buildPayload(): CreateJournalInput | null {
    const problem = (message: string) => {
      toast({ title: "Check the entry", description: message, variant: "destructive" });
      return null;
    };
    if (!entryDate) return problem("Choose an entry date.");
    if (!description.trim()) return problem("Add a description.");

    const used = lines
      .map((l, i) => ({ l, n: i + 1 }))
      .filter(({ l }) => l.accountId || l.debit.trim() || l.credit.trim());
    if (used.length < 2) return problem("A journal entry needs at least two lines.");

    const apiLines: CreateJournalInput["lines"] = [];
    for (const { l, n } of used) {
      if (!l.accountId) return problem(`Line ${n}: choose an account.`);
      const d = toCents(l.debit);
      const c = toCents(l.credit);
      if ((d > 0) === (c > 0)) return problem(`Line ${n}: enter either a debit or a credit amount.`);
      apiLines.push({
        accountId: l.accountId,
        description: l.description.trim() || null,
        ...(d > 0 ? { debit: d / 100 } : { credit: c / 100 }),
      });
    }

    const payload: CreateJournalInput = {
      entryDate,
      description: description.trim(),
      reference: reference.trim() || null,
      lines: apiLines,
    };
    if (currency) payload.currency = currency;
    if (foreign && rate.trim()) {
      const r = Number(rate);
      if (!Number.isFinite(r) || r <= 0) return problem("Exchange rate must be a positive number.");
      payload.exchangeRate = r;
    }
    return payload;
  }

  /** Save as draft; optionally post straight afterwards. */
  async function save(thenPost: boolean) {
    const payload = buildPayload();
    if (!payload) return;
    if (thenPost && !balanced) {
      toast({
        title: "Entry is not balanced",
        description: "Debits must equal credits before an entry can be posted.",
        variant: "destructive",
      });
      return;
    }

    let saved: JournalEntry;
    try {
      saved = initial
        ? await update.mutateAsync({ id: initial.id, dto: payload })
        : await create.mutateAsync(payload);
    } catch {
      return; // the mutation's onError already toasted
    }

    if (thenPost) {
      try {
        await post.mutateAsync(saved.id);
      } catch {
        // Draft is safely stored; land on it so the problem can be fixed.
        router.push(`/finance/journal/${saved.id}`);
        return;
      }
    }
    router.push(`/finance/journal/${saved.id}`);
  }

  return (
    <div className="space-y-5">
      {/* Header fields */}
      <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-white p-4 md:grid-cols-4">
        <div>
          <FieldLabel>Entry date</FieldLabel>
          <DatePickerInput value={entryDate} onChange={setEntryDate} className={INPUT_CLS} />
        </div>
        <div className="md:col-span-2">
          <FieldLabel>Description</FieldLabel>
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What is this entry for?"
            maxLength={500}
            className={INPUT_CLS}
          />
        </div>
        <div>
          <FieldLabel>Reference (optional)</FieldLabel>
          <Input
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="Cheque / voucher no."
            maxLength={100}
            className={INPUT_CLS}
          />
        </div>

        <div>
          <FieldLabel>Currency</FieldLabel>
          <Select value={effectiveCurrency} onValueChange={(v) => setCurrency(v === base ? "" : v)}>
            <SelectTrigger className={INPUT_CLS}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(meta?.currencies ?? [{ code: base, name: "Base currency", isBase: true }]).map((c) => (
                <SelectItem key={c.code} value={c.code}>
                  {c.code} — {c.name}
                  {c.isBase ? " (base)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {foreign && (
          <div className="md:col-span-2">
            <FieldLabel>{`Exchange rate (${base} per 1 ${effectiveCurrency})`}</FieldLabel>
            <Input
              value={rate}
              onChange={(e) => setRate(e.target.value.replace(/[^0-9.]/g, ""))}
              inputMode="decimal"
              placeholder="Leave blank to use the rate from Settings → Currency"
              className={cn(INPUT_CLS, "font-mono")}
            />
          </div>
        )}
      </div>

      {/* Lines */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50 hover:bg-slate-50">
              <TableHead className="w-10 text-xs uppercase tracking-wider">#</TableHead>
              <TableHead className="min-w-[260px] text-xs uppercase tracking-wider">Account</TableHead>
              <TableHead className="min-w-[180px] text-xs uppercase tracking-wider">Line note</TableHead>
              <TableHead className="w-[150px] text-right text-xs uppercase tracking-wider">
                Debit ({effectiveCurrency})
              </TableHead>
              <TableHead className="w-[150px] text-right text-xs uppercase tracking-wider">
                Credit ({effectiveCurrency})
              </TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l, i) => (
              <TableRow key={l.key} className="align-top hover:bg-transparent">
                <TableCell className="pt-4 text-xs text-slate-400">{i + 1}</TableCell>
                <TableCell>
                  <AccountSelect
                    accounts={accounts}
                    value={l.accountId}
                    onChange={(id) => setLine(l.key, { accountId: id })}
                    placeholder={accountsLoading ? "Loading accounts…" : "Select account"}
                  />
                </TableCell>
                <TableCell>
                  <Input
                    value={l.description}
                    onChange={(e) => setLine(l.key, { description: e.target.value })}
                    placeholder="Optional"
                    maxLength={500}
                    className={INPUT_CLS}
                  />
                </TableCell>
                <TableCell>
                  <Input
                    value={l.debit}
                    inputMode="decimal"
                    onChange={(e) => {
                      const v = cleanAmount(e.target.value);
                      setLine(l.key, v ? { debit: v, credit: "" } : { debit: "" });
                    }}
                    placeholder="0.00"
                    className={cn(INPUT_CLS, "text-right font-mono tabular-nums")}
                  />
                </TableCell>
                <TableCell>
                  <Input
                    value={l.credit}
                    inputMode="decimal"
                    onChange={(e) => {
                      const v = cleanAmount(e.target.value);
                      setLine(l.key, v ? { credit: v, debit: "" } : { credit: "" });
                    }}
                    placeholder="0.00"
                    className={cn(INPUT_CLS, "text-right font-mono tabular-nums")}
                  />
                </TableCell>
                <TableCell>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    title="Remove line"
                    disabled={lines.length <= 2}
                    onClick={() => removeLine(l.key)}
                    className="text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-3">
          <Button variant="outline" size="sm" onClick={addLine}>
            <Plus className="size-3.5" /> Add line
          </Button>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
            <span className="text-slate-500">
              Total debit{" "}
              <span className="ml-1 font-mono font-semibold tabular-nums text-slate-800">
                {fmtMoney(totals.d / 100)}
              </span>
            </span>
            <span className="text-slate-500">
              Total credit{" "}
              <span className="ml-1 font-mono font-semibold tabular-nums text-slate-800">
                {fmtMoney(totals.c / 100)}
              </span>
            </span>
            {balanced ? (
              <span className="flex items-center gap-1 font-medium text-emerald-600">
                <CheckCircle2 className="size-4" /> Balanced
              </span>
            ) : (
              <span className="flex items-center gap-1 font-medium text-amber-600">
                <AlertTriangle className="size-4" />
                {totals.d === 0 && totals.c === 0
                  ? "Enter amounts"
                  : `Out of balance by ${fmtMoney(Math.abs(totals.diff) / 100)}`}
              </span>
            )}
          </div>
        </div>
      </div>

      {foreign && (
        <p className="text-xs text-slate-500">
          Amounts are entered in {effectiveCurrency}; the ledger and every report store them in {base} at the
          exchange rate above.
        </p>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" size="sm" disabled={busy} onClick={() => router.back()}>
          Cancel
        </Button>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => save(false)}>
          {busy && !post.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
          Save draft
        </Button>
        <Can permission="finance.journal.post">
          <Button size="sm" className={BRAND_BTN} disabled={busy || !balanced} onClick={() => save(true)}>
            {post.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
            Save &amp; post
          </Button>
        </Can>
      </div>
    </div>
  );
}
