"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Download, Loader2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePickerInput } from "@/components/ui/date-picker-input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { useFinanceMeta, useTrialBalance } from "@/hooks/use-finance";
import { ACCOUNT_TYPES } from "@/lib/api/financeApi";
import {
  FieldLabel,
  INPUT_CLS,
  PAGE_WRAP,
  PageHeader,
  TYPE_LABEL,
  downloadCsv,
  fmtDate,
  fmtMoney,
  todayYmd,
} from "../_components/finance-shared";

const CUSTOM = "custom";

/**
 * A balance sits in ONE column; the other shows a dash. An account with nothing
 * posted (zero both sides) is still listed, with 0.00 in both columns.
 */
function balanceCell(r: { debit: number; credit: number }, side: "debit" | "credit"): string {
  const zeroRow = r.debit === 0 && r.credit === 0;
  return zeroRow || r[side] !== 0 ? fmtMoney(r[side]) : "—";
}

export default function TrialBalancePage() {
  const { data: meta } = useFinanceMeta();
  const [asOf, setAsOf] = useState(todayYmd());
  const [from, setFrom] = useState("");
  const [hideZero, setHideZero] = useState(false); // list every account, even at zero
  const [fy, setFy] = useState(CUSTOM);

  const { data, isLoading, isFetching, isError, error } = useTrialBalance({
    asOf: asOf || undefined,
    from: from || undefined,
    hideZero,
  });

  const base = data?.baseCurrency ?? meta?.baseCurrency ?? "NPR";

  const pickFiscalYear = (id: string) => {
    setFy(id);
    const f = meta?.fiscalYears.find((x) => x.id === id);
    if (f) {
      setFrom(f.startDate);
      // A running year reports to today; a finished one to its last day.
      const today = todayYmd();
      setAsOf(today >= f.startDate && today <= f.endDate ? today : f.endDate);
    }
  };

  const grouped = useMemo(
    () =>
      ACCOUNT_TYPES.map((t) => ({
        type: t,
        rows: (data?.rows ?? []).filter((r) => r.type === t),
        totals: data?.byType.find((b) => b.type === t),
      })).filter((g) => g.rows.length > 0),
    [data],
  );

  const ledgerHref = (accountId: string) => {
    const q = new URLSearchParams({ accountId });
    if (from) q.set("from", from);
    if (asOf) q.set("to", asOf);
    return `/finance/ledger?${q.toString()}`;
  };

  const exportCsv = () => {
    if (!data) return;
    downloadCsv(`trial-balance-${data.asOf}.csv`, [
      ["Code", "Account", "Type", `Debit (${base})`, `Credit (${base})`],
      ...data.rows.map((r) => [r.code, r.name, TYPE_LABEL[r.type], r.debit, r.credit]),
      ["", "Total", "", data.totalDebit, data.totalCredit],
    ]);
  };

  return (
    <Can
      permission="finance.reports.view"
      fallback={
        <div className={PAGE_WRAP}>
          <AccessDeniedFallback mode="inline" action="view finance reports" />
        </div>
      }
    >
      <div className={PAGE_WRAP}>
        <PageHeader
          title="Trial Balance"
          subtitle={`Net balance of every account in ${base}. Total debits must equal total credits.`}
          actions={
            <>
              <Button variant="outline" size="sm" onClick={exportCsv} disabled={!data}>
                <Download className="size-3.5" /> CSV
              </Button>
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="size-3.5" /> Print
              </Button>
            </>
          }
        />

        {/* Filters */}
        <div className="flex flex-wrap items-end gap-4 rounded-lg border border-slate-200 bg-white p-3 print:hidden">
          <div className="w-48">
            <FieldLabel>Fiscal year</FieldLabel>
            <Select value={fy} onValueChange={(v) => (v === CUSTOM ? setFy(CUSTOM) : pickFiscalYear(v))}>
              <SelectTrigger className={INPUT_CLS}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={CUSTOM}>Custom dates</SelectItem>
                {(meta?.fiscalYears ?? []).map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.name}
                    {f.isActive ? " (active)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="w-40">
            <FieldLabel>From (optional)</FieldLabel>
            <DatePickerInput
              value={from}
              onChange={(v) => {
                setFrom(v);
                setFy(CUSTOM);
              }}
              placeholder="Since inception"
              className={INPUT_CLS}
            />
          </div>
          <div className="w-40">
            <FieldLabel>As of</FieldLabel>
            <DatePickerInput
              value={asOf}
              onChange={(v) => {
                setAsOf(v);
                setFy(CUSTOM);
              }}
              className={INPUT_CLS}
            />
          </div>
          <label className="flex items-center gap-2 pb-2 text-sm text-slate-600">
            <Switch checked={hideZero} onCheckedChange={setHideZero} className="data-[state=checked]:bg-[#1e3a5f]" />
            Hide zero balances
          </label>
          {isFetching && !isLoading && <Loader2 className="mb-2.5 size-4 animate-spin text-slate-400" />}
        </div>

        {isLoading && (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="size-4 animate-spin" /> Calculating trial balance…
          </div>
        )}
        {isError && (
          <p className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            {(error as Error)?.message || "Could not load the trial balance."}
          </p>
        )}

        {data && (
          <>
            <div
              className={
                data.isBalanced
                  ? "flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"
                  : "flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800"
              }
            >
              {data.isBalanced ? (
                <>
                  <CheckCircle2 className="size-4" /> The books balance
                  {data.from ? ` for ${fmtDate(data.from)} to ${fmtDate(data.asOf)}.` : ` as of ${fmtDate(data.asOf)}.`}
                </>
              ) : (
                <>
                  <AlertTriangle className="size-4" /> Out of balance by {fmtMoney(Math.abs(data.difference))} — a
                  journal entry has been posted unevenly. Check the latest postings.
                </>
              )}
            </div>

            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50 hover:bg-slate-50">
                    <TableHead className="w-[110px] text-xs uppercase tracking-wider">Code</TableHead>
                    <TableHead className="text-xs uppercase tracking-wider">Account</TableHead>
                    <TableHead className="w-[170px] text-right text-xs uppercase tracking-wider">Debit ({base})</TableHead>
                    <TableHead className="w-[170px] text-right text-xs uppercase tracking-wider">Credit ({base})</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.rows.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={4} className="py-10 text-center text-sm text-slate-500">
                        No accounts to show.
                      </TableCell>
                    </TableRow>
                  )}
                  {grouped.map((g) => (
                    <Fragment key={g.type}>
                      <TableRow className="bg-slate-50/70 hover:bg-slate-50/70">
                        <TableCell colSpan={4} className="py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                          {TYPE_LABEL[g.type]}
                        </TableCell>
                      </TableRow>
                      {g.rows.map((r) => (
                        <TableRow key={r.accountId} className={r.isActive ? "" : "opacity-60"}>
                          <TableCell className="font-mono text-xs text-slate-600">{r.code}</TableCell>
                          <TableCell>
                            <Link href={ledgerHref(r.accountId)} className="text-sm text-slate-800 hover:text-[#1e3a5f] hover:underline">
                              {r.name}
                            </Link>
                          </TableCell>
                          <TableCell className="text-right font-mono text-sm tabular-nums">{balanceCell(r, "debit")}</TableCell>
                          <TableCell className="text-right font-mono text-sm tabular-nums">{balanceCell(r, "credit")}</TableCell>
                        </TableRow>
                      ))}
                      <TableRow className="hover:bg-transparent">
                        <TableCell />
                        <TableCell className="text-xs font-medium text-slate-500">Total {TYPE_LABEL[g.type].toLowerCase()}</TableCell>
                        <TableCell className="text-right font-mono text-xs font-medium tabular-nums text-slate-600">
                          {fmtMoney(g.totals?.debit)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-xs font-medium tabular-nums text-slate-600">
                          {fmtMoney(g.totals?.credit)}
                        </TableCell>
                      </TableRow>
                    </Fragment>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow className="bg-slate-100 hover:bg-slate-100">
                    <TableCell colSpan={2} className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                      Total
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm font-semibold tabular-nums">{fmtMoney(data.totalDebit)}</TableCell>
                    <TableCell className="text-right font-mono text-sm font-semibold tabular-nums">{fmtMoney(data.totalCredit)}</TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            </div>
          </>
        )}
      </div>
    </Can>
  );
}