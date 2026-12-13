// components/sent-emails/EmailLogDetailDrawer.tsx
"use client";

import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AlertTriangle } from "lucide-react";
import { EmailStatusBadge } from "./EmailStatusBadge";
import { AttachmentManager } from "./EmailLogAttachments";
import { EmailLogStatus, emailDepartmentMeta, type EmailLog, type EmailLogAttachment } from "@/app/types/email";
import { cn } from "@/lib/utils";

interface Props {
  log: EmailLog | null;
  open: boolean;
  onClose: () => void;
  /** Shows the "Sent by" row — only useful to a Super Admin, who sees everyone's emails. */
  showSender?: boolean;
  /** Tells the list the attachments changed (a file was deleted) so the card behind the drawer updates too. */
  onAttachmentsChanged?: (remaining: EmailLogAttachment[], attachmentFilename: string | null) => void;
}

export function EmailLogDetailDrawer({ log, open, onClose, showSender, onAttachmentsChanged }: Props) {
  if (!log) return null;
  const dept = emailDepartmentMeta(log.department);

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader className="mb-4">
          <SheetTitle className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            <EmailStatusBadge status={log.status} />
            <span className={cn("rounded-full border px-2 py-0.5 text-[10px] font-medium", dept.chip)}>{dept.label}</span>
            <span className="text-xs font-normal text-muted-foreground">
              {new Date(log.createdAt).toLocaleString()}
            </span>
          </SheetTitle>
        </SheetHeader>

        {log.status === EmailLogStatus.FAILED && log.errorMessage && (
          <div className="flex items-start gap-2 p-3 mb-6 text-xs leading-relaxed border rounded-xl border-red-500/20 bg-red-500/5 text-red-700 dark:text-red-400">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span>{log.errorMessage}</span>
          </div>
        )}

        {/* Meta */}
        <div className="p-4 mb-6 space-y-3 surface-panel bg-muted/30">
          {(
            [
              ["Subject", log.subject],
              ["To", log.to.join(", ") || "—"],
              ...(log.cc.length ? [["Cc", log.cc.join(", ")] as [string, string]] : []),
              ...(log.replyTo ? [["Reply-To", log.replyTo] as [string, string]] : []),
              ["Department", dept.label],
              ["Related to", log.sourceTitle ?? "—"],
              ...(log.templateName ? [["Template used", log.templateName] as [string, string]] : []),
              ...(showSender && log.sentByName ? [["Sent by", log.sentByName] as [string, string]] : []),
            ] as [string, string][]
          ).map(([label, value]) => (
            <div key={label} className="flex gap-4 text-xs">
              <span className="w-24 shrink-0 text-muted-foreground/80 font-medium">{label}</span>
              <span className="break-all text-foreground/90">{value}</span>
            </div>
          ))}
        </div>

        <AttachmentManager
          log={log}
          onChanged={(remaining, name) => onAttachmentsChanged?.(remaining, name)}
        />

        {/* Body content */}
        <div>
          <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/70">
            Message
          </p>
          <div
            className="p-4 overflow-hidden text-sm leading-relaxed border rounded-xl border-border/60 bg-white text-foreground/90 prose prose-sm max-w-none"
            dangerouslySetInnerHTML={{ __html: log.bodyHtml }}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
