"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Loader2, Plus, Search, Send, X } from "lucide-react";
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
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { cn } from "@/lib/utils";
import {
  useAccounts,
  useAutoPostingStatus,
  useFinanceMeta,
  useJournalEntries,
  usePostPendingPayments,
} from "@/hooks/use-finance";
import type { JournalSource, JournalStatus } from "@/lib/api/financeApi";
import {
  AccountSelect,
  INPUT_CLS,
  BRAND_BTN,
  JournalStatusBadge,
  PAGE_WRAP,
  PageHeader,
  SOURCE_LABEL,
  fmtDate,
  fmtMoney,
} from "../_components/finance-shared";

const PAGE_SIZE = 25;
const ALL = "all";

export default function JournalListPage() {
  const [page, setPage] = useState(1);
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<JournalStatus | typeof ALL>(ALL);
  const [source, setSource] = useState<JournalSource | typeof ALL>(ALL);
  const [fiscalYearId, setFiscalYearId] = useState(ALL);
  const [accountId, setAccountId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  // Debounce the search box so we don't query on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchText.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchText]);

  const { data: meta } = useFinanceMeta();
  const { data: accounts } = useAccounts({ postableOnly: true });
  const { data: autoStatus } = useAutoPostingStatus();
  const postPending = usePostPendingPayments();
  const pendingPosts = autoStatus?.total ?? 0;
  const { data, isLoading, isFetching, isError, error } = useJournalEntries({
    page,
    limit: PAGE_SIZE,
    search: search || undefined,
    status: status === ALL ? undefined : status,
    source: source === ALL ? undefined : source,
    fiscalYearId: fiscalYearId === ALL ? undefined : fiscalYearId,
    accountId: accountId || undefined,
    from: from || undefined,
    to: to || undefined,
  });

  const filtered = !!(search || status !== ALL || source !== ALL || fiscalYearId !== ALL || accountId || from || to);
  const reset = () => {
    setSearchText("");
    setSearch("");
    setStatus(ALL);
    setSource(ALL);
    setFiscalYearId(ALL);
    setAccountId("");
    setFrom("");
    setTo("");
    setPage(1);
  };
  /** Wrap a setter so changing any filter returns to page 1. */
  const onFilter =
    <T,>(setter: (v: T) => void) =>
    (v: T) => {
      setter(v);
      setPage(1);
    };

  const items = data?.items ?? [];
  const totalPages = data?.totalPages ?? 1;

  return (
    <Can
      permission="finance.journal.view"
      fallback={
        <div className={PAGE_WRAP}>
          <AccessDeniedFallback mode="inline" action="view journal entries" />
        </div>
      }
    >
      <div className={PAGE_WRAP}>
        <PageHeader
          title="Journal Entries"
          subtitle="Every debit and credit in the books — manual entries and those posted automatically."
          actions={
            <div className="flex items-center gap-2">
              {pendingPosts > 0 && (
                <Can permission="finance.journal.post">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={postPending.isPending}
                    onClick={() => postPending.mutate()}
                    title={`${autoStatus?.unpostedPayments ?? 0} booking payment(s) and ${autoStatus?.unpostedVendorInvoices ?? 0} approved vendor invoice(s) and ${autoStatus?.unpostedRevenue ?? 0} finished booking(s) have no ledger entry (older records, or ones that failed to post)`}
                  >
                    {postPending.isPending ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Send className="size-3.5" />
                    )}
                    Post pending ({pendingPosts})
                  </Button>
                </Can>
              )}
              <Can permission="finance.journal.create">
                <Button asChild size="sm" className={BRAND_BTN}>
                  <Link href="/finance/journal/new">
                    <Plus className="size-3.5" /> New entry
                  </Link>
                </Button>
              </Can>
            </div>
          }
        />

        {/* Filters */}
        <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search entry no., description or reference"
                className={cn(INPUT_CLS, "pl-8")}
              />
            </div>
            <Select value={status} onValueChange={onFilter((v: string) => setStatus(v as JournalStatus | typeof ALL))}>
              <SelectTrigger className={cn(INPUT_CLS, "w-36")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All statuses</SelectItem>
                <SelectItem value="draft">Draft</SelectItem>
                <SelectItem value="posted">Posted</SelectItem>
                <SelectItem value="reversed">Reversed</SelectItem>
              </SelectContent>
            </Select>
            <Select value={source} onValueChange={onFilter((v: string) => setSource(v as JournalSource | typeof ALL))}>
              <SelectTrigger className={cn(INPUT_CLS, "w-44")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All sources</SelectItem>
                {(Object.keys(SOURCE_LABEL) as JournalSource[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {SOURCE_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="w-40">
              <DatePickerInput value={from} onChange={onFilter(setFrom)} placeholder="From (DD-MM-YYYY)" className={INPUT_CLS} />
            </div>
            <div className="w-40">
              <DatePickerInput value={to} onChange={onFilter(setTo)} placeholder="To (DD-MM-YYYY)" className={INPUT_CLS} />
            </div>
            <Select value={fiscalYearId} onValueChange={onFilter(setFiscalYearId)}>
              <SelectTrigger className={cn(INPUT_CLS, "w-44")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All fiscal years</SelectItem>
                {(meta?.fiscalYears ?? []).map((fy) => (
                  <SelectItem key={fy.id} value={fy.id}>
                    {fy.name}
                    {fy.isActive ? " (active)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <div className="w-64">
              <AccountSelect
                accounts={accounts}
                value={accountId}
                onChange={onFilter(setAccountId)}
                allowAll
                allLabel="Any account"
                placeholder="Any account"
              />
            </div>
            {filtered && (
              <Button variant="ghost" size="sm" onClick={reset} className="text-slate-500">
                <X className="size-3.5" /> Clear filters
              </Button>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50 hover:bg-slate-50">
                <TableHead className="w-[140px] text-xs uppercase tracking-wider">Entry no.</TableHead>
                <TableHead className="w-[110px] text-xs uppercase tracking-wider">Date</TableHead>
                <TableHead className="text-xs uppercase tracking-wider">Description</TableHead>
                <TableHead className="hidden text-xs uppercase tracking-wider md:table-cell">Source</TableHead>
                <TableHead className="text-xs uppercase tracking-wider">Status</TableHead>
                <TableHead className="text-right text-xs uppercase tracking-wider">Amount</TableHead>
                <TableHead className="hidden text-xs uppercase tracking-wider lg:table-cell">Created by</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading && (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-sm text-slate-500">
                    <Loader2 className="mx-auto mb-2 size-4 animate-spin" />
                    Loading journal entries…
                  </TableCell>
                </TableRow>
              )}
              {isError && (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-sm text-rose-600">
                    {(error as Error)?.message || "Could not load journal entries."}
                  </TableCell>
                </TableRow>
              )}
              {!isLoading && !isError && items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-10 text-center text-sm text-slate-500">
                    {filtered ? "No entries match these filters." : "No journal entries yet."}
                  </TableCell>
                </TableRow>
              )}
              {items.map((e) => (
                <TableRow key={e.id} className="cursor-pointer">
                  <TableCell>
                    <Link
                      href={`/finance/journal/${e.id}`}
                      className="font-mono text-xs font-semibold text-[#1e3a5f] hover:underline"
                    >
                      {e.entryNumber}
                    </Link>
                  </TableCell>
                  <TableCell className="text-sm text-slate-600">{fmtDate(e.entryDate)}</TableCell>
                  <TableCell className="max-w-[360px]">
                    <p className="truncate text-sm text-slate-800">{e.description}</p>
                    {e.reference && <p className="truncate text-xs text-slate-500">Ref: {e.reference}</p>}
                  </TableCell>
                  <TableCell className="hidden text-xs text-slate-500 md:table-cell">{SOURCE_LABEL[e.source]}</TableCell>
                  <TableCell>
                    <JournalStatusBadge status={e.status} />
                  </TableCell>
                  <TableCell className="text-right font-mono text-sm tabular-nums text-slate-800">
                    <span className="mr-1 text-xs text-slate-400">{e.currency}</span>
                    {fmtMoney(e.totalDebit)}
                  </TableCell>
                  <TableCell className="hidden text-xs text-slate-500 lg:table-cell">{e.createdByName ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {/* Pagination */}
          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-500">
            <span>
              {data ? `${data.total} entr${data.total === 1 ? "y" : "ies"}` : ""}
              {isFetching && !isLoading && <Loader2 className="ml-2 inline size-3 animate-spin" />}
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon-xs"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous page"
              >
                <ChevronLeft className="size-3.5" />
              </Button>
              <span>
                Page {page} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="icon-xs"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                aria-label="Next page"
              >
                <ChevronRight className="size-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </Can>
  );
}
