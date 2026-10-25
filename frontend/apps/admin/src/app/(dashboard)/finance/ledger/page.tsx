"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BookText, Download, Loader2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePickerInput } from "@/components/ui/date-picker-input";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { useAccountLedger, useAccounts } from "@/hooks/use-finance";
import { cn } from "@/lib/utils";
import {
  AccountSelect,
  AccountTypeBadge,
  FieldLabel,
  INPUT_CLS,
  JournalStatusBadge,
  PAGE_WRAP,
  PageHeader,
  downloadCsv,
  fmtDate,
  fmtMoney,
} from "../_components/finance-shared";

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <p className={cn("mt-1 font-mono text-lg font-semibold tabular-nums text-slate-800", tone)}>{value}</p>
    </div>
  );
}

export default function AccountLedgerPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const accountId = params.get("accountId") ?? "";
  const [from, setFrom] = useState(params.get("from") ?? "");
  const [to, setTo] = useState(params.get("to") ?? "");

  // Headings are allowed here: a group's ledger lists everything beneath it.
  const { data: accounts } = useAccounts({ includeInactive: true });
  const { data, isLoading, isFetching, isError, error } = useAccountLedger(accountId || undefined, {
    from: from || undefined,
    to: to || undefined,
  });

  const selectAccount = (id: string) => {
    const q = new URLSearchParams(params.toString());
    if (id) q.set("accountId", id);
    else q.delete("accountId");
    router.replace(`${pathname}?${q.toString()}`);
  };

  const base = data?.baseCurrency ?? "NPR";
  const isGroup = !!data?.account.isGroup;
  const side = data?.normalBalance === "credit" ? "Cr" : "Dr";

  /** Balances are signed so the account's normal side is positive. */
  const fmtBalance = (n: number) => `${fmtMoney(Math.abs(n))} ${n < 0 ? (side === "Dr" ? "Cr" : "Dr") : side}`;

  const exportCsv = () => {
    if (!data) return;
    downloadCsv(`ledger-${data.account.code}.csv`, [
      ["Date", "Entry", "Description", "Account", "Reference", `Debit (${base})`, `Credit (${base})`, `Balance (${base})`],
      ["", "", "Opening balance", "", "", "", "", data.openingBalance],
      ...data.rows.map((r) => [
        r.date,
        r.entryNumber,
        r.description,
        `${r.accountCode} ${r.accountName}`,
        r.reference ?? "",
        r.debit || "",
        r.credit || "",
        r.balance,
      ]),
      ["", "", "Total / closing", "", "", data.totalDebit, data.totalCredit, data.closingBalance],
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
          title="Account Ledger"
          subtitle="Every posting to one account with a running balance."
          actions={
            data && (
              <>
                <Button variant="outline" size="sm" onClick={exportCsv}>
                  <Download className="size-3.5" /> CSV
                </Button>
                <Button variant="outline" size="sm" onClick={() => window.print()}>
                  <Printer className="size-3.5" /> Print
                </Button>
              </>
            )
          }
        />

        {/* Filters */}
        <div className="flex flex-wrap items-end gap-4 rounded-lg border border-slate-200 bg-white p-3 print:hidden">
          <div className="min-w-[280px] flex-1">
            <FieldLabel>Account</FieldLabel>
            <AccountSelect
              accounts={accounts}
              value={accountId}
              onChange={selectAccount}
              allowGroups
              placeholder="Choose an account…"
            />
          </div>
          <div className="w-40">
            <FieldLabel>From</FieldLabel>
            <DatePickerInput value={from} onChange={setFrom} placeholder="All time" className={INPUT_CLS} />
          </div>
          <div className="w-40">
            <FieldLabel>To</FieldLabel>
            <DatePickerInput value={to} onChange={setTo} placeholder="Today" className={INPUT_CLS} />
          </div>
          {isFetching && !isLoading && <Loader2 className="mb-2.5 size-4 animate-spin text-slate-400" />}
        </div>

        {!accountId && (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white py-16 text-center">
            <BookText className="size-7 text-slate-300" />
            <p className="text-sm text-slate-500">Choose an account above to see its ledger.</p>
          </div>
        )}

        {accountId && isLoading && (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="size-4 animate-spin" /> Loading ledger…
          </div>
        )}
        {accountId && isError && (
          <p className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            {(error as Error)?.message || "Could not load the ledger."}
          </p>
        )}

        {data && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm text-slate-500">{data.account.code}</span>
              <h2 className="text-base font-semibold text-slate-800">{data.account.name}</h2>
              <AccountTypeBadge type={data.account.type} />
              {isGroup && <span className="text-xs text-slate-500">Heading — includes every account beneath it</span>}
            </div>

            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Opening balance" value={fmtBalance(data.openingBalance)} />
              <Stat label={`Total debit (${base})`} value={fmtMoney(data.totalDebit)} />
              <Stat label={`Total credit (${base})`} value={fmtMoney(data.totalCredit)} />
              <Stat
                label="Closing balance"
                value={fmtBalance(data.closingBalance)}
                tone={data.closingBalance < 0 ? "text-rose-600" : undefined}
              />
            </div>

            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50 hover:bg-slate-50">
                    <TableHead className="w-[110px] text-xs uppercase tracking-wider">Date</TableHead>
                    <TableHead className="w-[140px] text-xs uppercase tracking-wider">Entry</TableHead>
                    <TableHead className="text-xs uppercase tracking-wider">Description</TableHead>
                    <TableHead className="text-right text-xs uppercase tracking-wider">Debit</TableHead>
                    <TableHead className="text-right text-xs uppercase tracking-wider">Credit</TableHead>
                    <TableHead className="text-right text-xs uppercase tracking-wider">Balance</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow className="bg-slate-50/60 hover:bg-slate-50/60">
                    <TableCell className="text-xs text-slate-500">{data.from ? fmtDate(data.from) : ""}</TableCell>
                    <TableCell />
                    <TableCell className="text-sm italic text-slate-500">Opening balance</TableCell>
                    <TableCell />
                    <TableCell />
                    <TableCell className="text-right font-mono text-sm tabular-nums text-slate-600">
                      {fmtBalance(data.openingBalance)}
                    </TableCell>
                  </TableRow>

                  {data.rows.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="py-10 text-center text-sm text-slate-500">
                        No postings in this period.
                      </TableCell>
                    </TableRow>
                  )}

                  {data.rows.map((r) => (
                    <TableRow key={r.lineId}>
                      <TableCell className="text-sm text-slate-600">{fmtDate(r.date)}</TableCell>
                      <TableCell>
                        <Link
                          href={`/finance/journal/${r.entryId}`}
                          className="font-mono text-xs font-semibold text-[#1e3a5f] hover:underline"
                        >
                          {r.entryNumber}
                        </Link>
                        {r.entryStatus === "reversed" && (
                          <span className="ml-1 align-middle">
                            <JournalStatusBadge status="reversed" />
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="max-w-[360px]">
                        <p className="truncate text-sm text-slate-800">{r.description}</p>
                        <p className="truncate text-xs text-slate-500">
                          {isGroup && <span className="mr-2 font-mono">{r.accountCode} {r.accountName}</span>}
                          {r.reference && <span className="mr-2">Ref: {r.reference}</span>}
                          {r.partyName && <span>{r.partyName}</span>}
                        </p>
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm tabular-nums">
                        {fmtMoney(r.debit, true)}
                        {r.currency !== base && r.foreignDebit > 0 && (
                          <span className="block text-[11px] text-slate-400">
                            {r.currency} {fmtMoney(r.foreignDebit)}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-mono text-sm tabular-nums">
                        {fmtMoney(r.credit, true)}
                        {r.currency !== base && r.foreignCredit > 0 && (
                          <span className="block text-[11px] text-slate-400">
                            {r.currency} {fmtMoney(r.foreignCredit)}
                          </span>
                        )}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "text-right font-mono text-sm tabular-nums",
                          r.balance < 0 ? "text-rose-600" : "text-slate-800",
                        )}
                      >
                        {fmtBalance(r.balance)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow className="bg-slate-100 hover:bg-slate-100">
                    <TableCell colSpan={3} className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                      Totals
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm font-semibold tabular-nums">{fmtMoney(data.totalDebit)}</TableCell>
                    <TableCell className="text-right font-mono text-sm font-semibold tabular-nums">{fmtMoney(data.totalCredit)}</TableCell>
                    <TableCell className="text-right font-mono text-sm font-semibold tabular-nums">{fmtBalance(data.closingBalance)}</TableCell>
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
