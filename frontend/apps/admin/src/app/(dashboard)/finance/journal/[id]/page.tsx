"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Pencil,
  RotateCcw,
  Send,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DatePickerInput } from "@/components/ui/date-picker-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/confirm-model";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import {
  useDeleteJournal,
  useFinanceMeta,
  useJournalEntry,
  usePostJournal,
  useReverseJournal,
} from "@/hooks/use-finance";
import type { JournalEntry } from "@/lib/api/financeApi";
import {
  BRAND_BTN,
  FieldLabel,
  INPUT_CLS,
  JournalStatusBadge,
  PAGE_WRAP,
  PageHeader,
  SOURCE_LABEL,
  fmtDate,
  fmtDateTime,
  fmtMoney,
  todayYmd,
} from "../../_components/finance-shared";

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
      <div className="mt-0.5 text-sm text-slate-800">{children}</div>
    </div>
  );
}

/** Only manual / opening entries can be reversed by hand (mirrors the backend rule). */
const canReverseSource = (e: JournalEntry) => e.source === "manual" || e.source === "opening";

export default function JournalDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: entry, isLoading, isError, error } = useJournalEntry(id);
  const { data: meta } = useFinanceMeta();

  const post = usePostJournal();
  const reverse = useReverseJournal();
  const remove = useDeleteJournal();

  const [confirmPost, setConfirmPost] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reverseOpen, setReverseOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [reversalDate, setReversalDate] = useState(todayYmd());

  if (isLoading) {
    return (
      <div className={PAGE_WRAP}>
        <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Loading entry…
        </div>
      </div>
    );
  }
  if (isError || !entry) {
    return (
      <div className={PAGE_WRAP}>
        <p className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {(error as Error)?.message || "Journal entry not found."}
        </p>
        <Button asChild variant="outline" size="sm">
          <Link href="/finance/journal">
            <ArrowLeft className="size-3.5" /> Back to journal
          </Link>
        </Button>
      </div>
    );
  }

  const base = meta?.baseCurrency ?? "NPR";
  const foreign = entry.currency !== base;
  const lines = entry.lines ?? [];
  const isDraft = entry.status === "draft";
  const isPosted = entry.status === "posted";
  const balanced = entry.totalDebit === entry.totalCredit && entry.totalDebit > 0;
  const fiscalYear = meta?.fiscalYears.find((f) => f.id === entry.fiscalYearId);
  const sumBase = (key: "baseDebit" | "baseCredit") => lines.reduce((s, l) => s + Math.round(l[key] * 100), 0) / 100;

  const canEdit = isDraft && entry.source === "manual";
  const canReverse = isPosted && canReverseSource(entry) && !entry.reversalOfId;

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
          title={entry.entryNumber}
          subtitle={entry.description}
          actions={
            <>
              <Button asChild variant="outline" size="sm">
                <Link href="/finance/journal">
                  <ArrowLeft className="size-3.5" /> All entries
                </Link>
              </Button>
              {canEdit && (
                <Can permission="finance.journal.create">
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/finance/journal/${entry.id}/edit`}>
                      <Pencil className="size-3.5" /> Edit
                    </Link>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-rose-600 hover:text-rose-700"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 className="size-3.5" /> Delete
                  </Button>
                </Can>
              )}
              {isDraft && (
                <Can permission="finance.journal.post">
                  <Button size="sm" className={BRAND_BTN} disabled={!balanced} onClick={() => setConfirmPost(true)}>
                    <Send className="size-3.5" /> Post entry
                  </Button>
                </Can>
              )}
              {canReverse && (
                <Can permission="finance.journal.post">
                  <Button variant="outline" size="sm" onClick={() => setReverseOpen(true)}>
                    <RotateCcw className="size-3.5" /> Reverse
                  </Button>
                </Can>
              )}
            </>
          }
        />

        {/* Status banners */}
        {isDraft && !balanced && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>
              This draft is out of balance (debits {fmtMoney(entry.totalDebit)} vs credits{" "}
              {fmtMoney(entry.totalCredit)}). Edit it before posting.
            </span>
          </div>
        )}
        {entry.status === "reversed" && entry.reversedById && (
          <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            <RotateCcw className="mt-0.5 size-4 shrink-0" />
            <span>
              This entry has been reversed by{" "}
              <Link href={`/finance/journal/${entry.reversedById}`} className="font-semibold underline">
                its reversal entry
              </Link>
              . Both stay in the ledger and net to zero.
            </span>
          </div>
        )}
        {entry.reversalOfId && (
          <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
            <RotateCcw className="mt-0.5 size-4 shrink-0" />
            <span>
              This is a reversal of{" "}
              <Link href={`/finance/journal/${entry.reversalOfId}`} className="font-semibold text-[#1e3a5f] underline">
                the original entry
              </Link>
              .
            </span>
          </div>
        )}
        {isPosted && !canReverseSource(entry) && !entry.reversalOfId && (
          <p className="text-xs text-slate-500">
            This entry was created automatically from another record — cancel or reverse that record instead.
          </p>
        )}

        {/* Facts */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-lg border border-slate-200 bg-white p-4 md:grid-cols-4">
          <Fact label="Status">
            <JournalStatusBadge status={entry.status} />
          </Fact>
          <Fact label="Entry date">{fmtDate(entry.entryDate)}</Fact>
          <Fact label="Source">{SOURCE_LABEL[entry.source]}</Fact>
          <Fact label="Reference">{entry.reference || "—"}</Fact>
          <Fact label="Currency">
            {entry.currency}
            {foreign && (
              <span className="ml-1 text-xs text-slate-500">
                @ {entry.exchangeRate} {base}
              </span>
            )}
          </Fact>
          <Fact label="Fiscal year">{fiscalYear?.name ?? (entry.fiscalYearId ? "—" : "Set on posting")}</Fact>
          <Fact label="Created by">
            {entry.createdByName ?? "—"}
            <span className="block text-xs text-slate-500">{fmtDateTime(entry.createdAt)}</span>
          </Fact>
          <Fact label="Posted by">
            {entry.postedByName ?? "—"}
            {entry.postedAt && <span className="block text-xs text-slate-500">{fmtDateTime(entry.postedAt)}</span>}
          </Fact>
        </div>

        {/* Lines */}
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50 hover:bg-slate-50">
                <TableHead className="w-10 text-xs uppercase tracking-wider">#</TableHead>
                <TableHead className="text-xs uppercase tracking-wider">Account</TableHead>
                <TableHead className="hidden text-xs uppercase tracking-wider md:table-cell">Note</TableHead>
                <TableHead className="text-right text-xs uppercase tracking-wider">Debit ({entry.currency})</TableHead>
                <TableHead className="text-right text-xs uppercase tracking-wider">Credit ({entry.currency})</TableHead>
                {foreign && (
                  <>
                    <TableHead className="hidden text-right text-xs uppercase tracking-wider lg:table-cell">
                      Debit ({base})
                    </TableHead>
                    <TableHead className="hidden text-right text-xs uppercase tracking-wider lg:table-cell">
                      Credit ({base})
                    </TableHead>
                  </>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="text-xs text-slate-400">{l.lineNumber}</TableCell>
                  <TableCell>
                    <Link
                      href={`/finance/ledger?accountId=${l.accountId}`}
                      className="text-sm text-slate-800 hover:text-[#1e3a5f] hover:underline"
                    >
                      <span className="mr-2 font-mono text-xs text-slate-500">{l.account?.code}</span>
                      {l.account?.name ?? l.accountId}
                    </Link>
                  </TableCell>
                  <TableCell className="hidden max-w-[280px] truncate text-xs text-slate-500 md:table-cell">
                    {l.description || l.partyName || "—"}
                  </TableCell>
                  <TableCell className="text-right font-mono text-sm tabular-nums">{fmtMoney(l.debit, true)}</TableCell>
                  <TableCell className="text-right font-mono text-sm tabular-nums">{fmtMoney(l.credit, true)}</TableCell>
                  {foreign && (
                    <>
                      <TableCell className="hidden text-right font-mono text-xs tabular-nums text-slate-500 lg:table-cell">
                        {fmtMoney(l.baseDebit, true)}
                      </TableCell>
                      <TableCell className="hidden text-right font-mono text-xs tabular-nums text-slate-500 lg:table-cell">
                        {fmtMoney(l.baseCredit, true)}
                      </TableCell>
                    </>
                  )}
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow className="bg-slate-50 hover:bg-slate-50">
                <TableCell colSpan={2} className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Total
                </TableCell>
                <TableCell className="hidden md:table-cell" />
                <TableCell className="text-right font-mono text-sm font-semibold tabular-nums">
                  {fmtMoney(entry.totalDebit)}
                </TableCell>
                <TableCell className="text-right font-mono text-sm font-semibold tabular-nums">
                  {fmtMoney(entry.totalCredit)}
                </TableCell>
                {foreign && (
                  <>
                    <TableCell className="hidden text-right font-mono text-xs font-semibold tabular-nums text-slate-600 lg:table-cell">
                      {fmtMoney(sumBase("baseDebit"))}
                    </TableCell>
                    <TableCell className="hidden text-right font-mono text-xs font-semibold tabular-nums text-slate-600 lg:table-cell">
                      {fmtMoney(sumBase("baseCredit"))}
                    </TableCell>
                  </>
                )}
              </TableRow>
            </TableFooter>
          </Table>
          {balanced && (
            <div className="flex items-center gap-1.5 border-t border-slate-200 px-4 py-2 text-xs font-medium text-emerald-600">
              <CheckCircle2 className="size-3.5" /> Debits equal credits
            </div>
          )}
        </div>

        {/* Post confirmation */}
        <ConfirmDialog
          open={confirmPost}
          variant="info"
          title={`Post ${entry.entryNumber}?`}
          description="Posted entries are final. To correct one later you reverse it and enter a new entry."
          confirmLabel="Post entry"
          isLoading={post.isPending}
          onCancel={() => setConfirmPost(false)}
          onConfirm={() => post.mutate(entry.id, { onSettled: () => setConfirmPost(false) })}
        />

        {/* Delete confirmation */}
        <ConfirmDialog
          open={confirmDelete}
          variant="danger"
          title={`Delete draft ${entry.entryNumber}?`}
          description="This draft will be removed permanently. It has not affected any balance."
          confirmLabel="Delete draft"
          isLoading={remove.isPending}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() =>
            remove.mutate(entry.id, {
              onSuccess: () => router.push("/finance/journal"),
              onSettled: () => setConfirmDelete(false),
            })
          }
        />

        {/* Reverse dialog */}
        <Dialog open={reverseOpen} onOpenChange={(o) => !o && setReverseOpen(false)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="text-sm font-semibold uppercase tracking-wider text-slate-800">
                Reverse {entry.entryNumber}
              </DialogTitle>
              <DialogDescription className="text-xs">
                A mirror-image entry (debits and credits swapped) is posted on the date below. The original is
                marked reversed and both stay in the ledger.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-1">
              <div>
                <FieldLabel>Reversal date</FieldLabel>
                <DatePickerInput value={reversalDate} onChange={setReversalDate} className={INPUT_CLS} />
              </div>
              <div>
                <FieldLabel>Reason (optional)</FieldLabel>
                <Input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={300}
                  placeholder="e.g. Wrong account used"
                  className={INPUT_CLS}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setReverseOpen(false)} disabled={reverse.isPending}>
                Cancel
              </Button>
              <Button
                size="sm"
                className={BRAND_BTN}
                disabled={reverse.isPending || !reversalDate}
                onClick={() =>
                  reverse.mutate(
                    { id: entry.id, reason: reason.trim() || undefined, reversalDate },
                    {
                      onSuccess: (rev) => {
                        setReverseOpen(false);
                        setReason("");
                        router.push(`/finance/journal/${rev.id}`);
                      },
                    },
                  )
                }
              >
                {reverse.isPending && <Loader2 className="size-3.5 animate-spin" />}
                Reverse entry
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </Can>
  );
}
