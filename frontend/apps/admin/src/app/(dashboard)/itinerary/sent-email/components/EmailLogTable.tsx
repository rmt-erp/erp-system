// components/sent-emails/EmailLogTable.tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Mail, Building2, User, UserCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmailStatusBadge } from "./EmailStatusBadge";
import { EmailLogDetailDrawer } from "./EmailLogDetailDrawer";
import { AttachmentChips } from "./EmailLogAttachments";
import { RECIPIENT_TYPE_META, emailDepartmentMeta } from "@/app/types/email";
import type { EmailLog, EmailLogAttachment, EmailLogFilters, PaginatedEmailLogs } from "@/app/types/email";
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

function CardsSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="space-y-2 p-4 surface-panel card-shadow">
          <div className="flex items-center gap-2">
            <Skeleton className="w-16 h-5 rounded-md bg-muted/50" />
            <Skeleton className="w-24 h-5 rounded-full bg-muted/50" />
            <Skeleton className="w-16 h-4 ml-auto bg-muted/50" />
          </div>
          <Skeleton className="w-2/3 h-4 bg-muted/50" />
          <Skeleton className="w-1/2 h-3 bg-muted/50" />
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
  /** Super Admin sees everyone's emails, so each card also shows who sent it. */
  showSender?: boolean;
}

export function EmailLogTable({ data, isLoading, filters, onPageChange, showSender }: Props) {
  // The opened email. Kept as a copy so deleting one of its attachments updates the open drawer straight away.
  const [selected, setSelected] = useState<EmailLog | null>(null);
  // Attachment changes made in the drawer, applied on top of the list until the refetch lands.
  const [overrides, setOverrides] = useState<Record<string, { attachments: EmailLogAttachment[]; attachmentFilename: string | null }>>({});

  const withOverride = (log: EmailLog): EmailLog => (overrides[log.id] ? { ...log, ...overrides[log.id] } : log);
  const open = selected ? withOverride(selected) : null;

  const page = filters.page ?? 1;
  const totalPages = data?.totalPages ?? 1;

  return (
    <>
      {isLoading ? (
        <CardsSkeleton />
      ) : !data?.data.length ? (
        <div className="flex flex-col items-center justify-center py-16 text-center surface-panel card-shadow">
          <div className="flex items-center justify-center w-12 h-12 mb-3 rounded-full bg-muted">
            <Mail className="w-5 h-5 text-muted-foreground" />
          </div>
          <p className="text-sm font-medium text-foreground">No email logs found</p>
          <p className="mt-1 text-xs text-muted-foreground">Try adjusting your filters</p>
        </div>
      ) : (
        <div className="space-y-3">
          {data.data.map((raw) => {
            const log = withOverride(raw);
            const dept = emailDepartmentMeta(log.department);
            return (
              <div
                key={log.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelected(raw)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setSelected(raw);
                  }
                }}
                className={cn(
                  "group cursor-pointer space-y-2.5 p-4 surface-panel card-shadow",
                  "transition-all duration-200 hover:bg-muted/40 hover:border-primary/30",
                  "focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                )}
              >
                {/* Top line: status · department · time */}
                <div className="flex flex-wrap items-center gap-2">
                  <EmailStatusBadge status={log.status} />
                  <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-medium", dept.chip)}>
                    {dept.label}
                  </span>
                  {showSender && log.sentByName && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                      <UserCircle2 className="h-3 w-3" /> {log.sentByName}
                    </span>
                  )}
                  <span
                    className="ml-auto text-xs text-muted-foreground"
                    title={new Date(log.createdAt).toLocaleString()}
                  >
                    {relative(log.createdAt)}
                  </span>
                </div>

                {/* Subject + sent to whom */}
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate text-foreground">{log.subject}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    <span className="font-medium text-foreground/70">To:</span> {log.to.join(", ") || "—"}
                    {log.cc.length > 0 && <span className="ml-2">· Cc: {log.cc.join(", ")}</span>}
                  </p>
                </div>

                {/* What was attached */}
                <AttachmentChips log={log} />

                {/* Footer: related record · recipient */}
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pt-0.5">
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
                  <RecipientCell log={log} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {data && data.totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-3 mt-3 surface-panel card-shadow">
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

      <EmailLogDetailDrawer
        log={open}
        open={!!selected}
        onClose={() => setSelected(null)}
        showSender={showSender}
        onAttachmentsChanged={(remaining, attachmentFilename) => {
          if (!selected) return;
          setOverrides((o) => ({ ...o, [selected.id]: { attachments: remaining, attachmentFilename } }));
        }}
      />
    </>
  );
}
