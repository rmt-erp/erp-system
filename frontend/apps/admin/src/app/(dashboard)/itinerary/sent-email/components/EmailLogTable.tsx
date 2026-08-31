// components/sent-emails/EmailLogTable.tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Eye, Mail, FileText, Building2, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmailStatusBadge } from "./EmailStatusBadge";
import { EmailLogDetailDrawer } from "./EmailLogDetailDrawer";
import { RECIPIENT_TYPE_META } from "@/app/types/email";
import type { EmailLog, EmailLogFilters, PaginatedEmailLogs } from "@/app/types/email";
import { cn } from "@/lib/utils";

/** Where the recipient's own record lives, based on which party this email log is linked to. */
function recipientHref(log: EmailLog): string | null {
  if (log.recipientType === "b2b_agent" && log.agentId) return `/vendors/agents/${log.agentId}`;
  if (log.customerId) return `/crm/customers/${log.customerId}`;
  if (log.leadId) return `/crm/leads?openLead=${log.leadId}`;
  return null;
}

function RecipientCell({ log }: { log: EmailLog }) {
  const meta = RECIPIENT_TYPE_META[log.recipientType];
  const href = recipientHref(log);
  const Icon = log.recipientType === "b2b_agent" ? Building2 : User;

  const content = (
    <>
      <p className="flex items-center gap-1 truncate text-xs font-medium text-foreground">
        <Icon className="h-3 w-3 shrink-0 text-muted-foreground" />
        {log.recipientName ?? "—"}
      </p>
      <span
        className={cn(
          "mt-0.5 inline-block rounded-full border px-1.5 py-0.5 text-[10px] font-medium",
          meta.text,
          meta.bg,
          meta.border,
        )}
      >
        {meta.label}
      </span>
    </>
  );

  if (!href) return <div className="min-w-0">{content}</div>;
  return (
    <Link href={href} onClick={(e) => e.stopPropagation()} className="min-w-0 hover:underline">
      {content}
    </Link>
  );
}

function relative(date: string): string {
  const diff = Date.now() - new Date(date).getTime();
  const m = Math.floor(diff / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

function TableSkeleton() {
  return (
    <div className="divide-y divide-border/60">
      {Array.from({ length: 8 }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-3">
          <Skeleton className="w-16 h-5 rounded-md bg-muted/50" />
          <Skeleton className="h-4 w-40 bg-muted/50" />
          <Skeleton className="w-32 h-4 bg-muted/50" />
          <Skeleton className="w-16 h-4 ml-auto bg-muted/50" />
          <Skeleton className="rounded-lg h-7 w-7 bg-muted/50" />
        </div>
      ))}
    </div>
  );
}

interface Props {
  data: PaginatedEmailLogs | undefined;
  isLoading: boolean;
  filters: EmailLogFilters;
  onPageChange: (page: number) => void;
}

export function EmailLogTable({ data, isLoading, filters, onPageChange }: Props) {
  const [selected, setSelected] = useState<EmailLog | null>(null);

  const page = filters.page ?? 1;
  const totalPages = data?.totalPages ?? 1;

  return (
    <>
      <div className="overflow-hidden surface-panel card-shadow">
        <div className="hidden sm:grid grid-cols-[90px_1fr_140px_170px_110px_40px] items-center gap-3 border-b border-border/60 bg-muted/30 px-4 py-2.5">
          {["Status", "Subject / Recipients", "Recipient", "Itinerary", "Time", ""].map((h) => (
            <span key={h} className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
              {h}
            </span>
          ))}
        </div>

        {isLoading ? (
          <TableSkeleton />
        ) : !data?.data.length ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="flex items-center justify-center w-12 h-12 mb-3 rounded-full bg-muted">
              <Mail className="w-5 h-5 text-muted-foreground" />
            </div>
            <p className="text-sm font-medium text-foreground">No sent emails found</p>
            <p className="mt-1 text-xs text-muted-foreground">Try adjusting your filters</p>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {data.data.map((log) => (
              <div
                key={log.id}
                className={cn(
                  "group grid grid-cols-1 sm:grid-cols-[90px_1fr_140px_170px_110px_40px]",
                  "items-center gap-2 sm:gap-3 px-4 py-3 transition-all duration-200",
                  "hover:bg-muted/50 cursor-pointer",
                )}
                onClick={() => setSelected(log)}
              >
                <div>
                  <EmailStatusBadge status={log.status} />
                </div>

                <div className="min-w-0">
                  <p className="text-sm font-medium truncate text-foreground">{log.subject}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    To: {log.to.join(", ")}
                    {log.attachmentFilename && (
                      <span className="inline-flex items-center gap-1 ml-2 text-muted-foreground/70">
                        <FileText className="inline w-3 h-3" /> {log.attachmentFilename}
                      </span>
                    )}
                  </p>
                </div>

                <RecipientCell log={log} />

                <div className="min-w-0">
                  {log.itineraryId ? (
                    <Link
                      href={`/itinerary/plan/${log.itineraryId}`}
                      onClick={(e) => e.stopPropagation()}
                      className="text-xs truncate text-foreground hover:underline"
                    >
                      {log.sourceTitle ?? "—"}
                    </Link>
                  ) : (
                    <p className="text-xs truncate text-muted-foreground">{log.sourceTitle ?? "—"}</p>
                  )}
                  {log.templateName && (
                    <p className="text-[10px] truncate text-muted-foreground/60">via {log.templateName}</p>
                  )}
                </div>

                <div className="text-xs text-muted-foreground" title={new Date(log.createdAt).toLocaleString()}>
                  {relative(log.createdAt)}
                </div>

                <Button
                  variant="ghost"
                  size="icon"
                  className="transition-opacity opacity-0 h-7 w-7 group-hover:opacity-100"
                  onClick={(e) => { e.stopPropagation(); setSelected(log); }}
                >
                  <Eye className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>
        )}

        {data && data.totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-border">
            <p className="text-xs text-muted-foreground">
              {((page - 1) * (filters.limit ?? 20) + 1).toLocaleString()}–
              {Math.min(page * (filters.limit ?? 20), data.total).toLocaleString()} of {data.total.toLocaleString()}
            </p>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon" className="h-7 w-7" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <span className="px-2 text-xs tabular-nums text-muted-foreground">{page} / {totalPages}</span>
              <Button variant="outline" size="icon" className="h-7 w-7" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>

      <EmailLogDetailDrawer log={selected} open={!!selected} onClose={() => setSelected(null)} />
    </>
  );
}