"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/can";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";
import { JournalForm } from "../../_components/journal-form";
import { PAGE_WRAP, PageHeader } from "../../_components/finance-shared";

export default function NewJournalEntryPage() {
  return (
    <Can
      permission="finance.journal.create"
      fallback={
        <div className={PAGE_WRAP}>
          <AccessDeniedFallback mode="inline" action="create journal entries" />
        </div>
      }
    >
      <div className={PAGE_WRAP}>
        <PageHeader
          title="New journal entry"
          subtitle="Saved as a draft first — nothing reaches the ledger until the entry is posted."
          actions={
            <Button asChild variant="outline" size="sm">
              <Link href="/finance/journal">
                <ArrowLeft className="size-3.5" /> All entries
              </Link>
            </Button>
          }
        />
        <JournalForm />
      </div>
    </Can>
  );
}
