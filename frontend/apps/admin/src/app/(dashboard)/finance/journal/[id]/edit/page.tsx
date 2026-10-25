"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { useFinanceMeta, useJournalEntry } from "@/hooks/use-finance";
import { JournalForm } from "../../../_components/journal-form";
import { PAGE_WRAP, PageHeader } from "../../../_components/finance-shared";

export default function EditJournalEntryPage() {
  const { id } = useParams<{ id: string }>();
  const { data: entry, isLoading, isError, error } = useJournalEntry(id);
  // The form derives "is this a foreign-currency entry?" from the base
  // currency, so wait for it rather than render with a guessed default.
  const { data: meta } = useFinanceMeta();

  const editable = entry && entry.status === "draft" && entry.source === "manual";

  return (
    <Can
      permission="finance.journal.create"
      fallback={
        <div className={PAGE_WRAP}>
          <AccessDeniedFallback mode="inline" action="edit journal entries" />
        </div>
      }
    >
      <div className={PAGE_WRAP}>
        <PageHeader
          title={entry ? `Edit ${entry.entryNumber}` : "Edit journal entry"}
          subtitle="Only draft entries can be changed."
          actions={
            <Button asChild variant="outline" size="sm">
              <Link href={`/finance/journal/${id}`}>
                <ArrowLeft className="size-3.5" /> Back to entry
              </Link>
            </Button>
          }
        />

        {(isLoading || (!!entry && !meta)) && (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="size-4 animate-spin" /> Loading entry…
          </div>
        )}
        {isError && (
          <p className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
            {(error as Error)?.message || "Could not load this entry."}
          </p>
        )}
        {entry && !editable && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            {entry.status !== "draft"
              ? "This entry has been posted and can no longer be edited — reverse it and enter a corrected one."
              : "System-generated entries cannot be edited."}
          </p>
        )}
        {entry && meta && editable && <JournalForm key={entry.id} initial={entry} />}
      </div>
    </Can>
  );
}
