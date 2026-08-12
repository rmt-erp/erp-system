// components/sent-emails/EmailLogDetailDrawer.tsx
"use client";

import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AlertTriangle, FileText, Paperclip } from "lucide-react";
import { EmailStatusBadge } from "./EmailStatusBadge";
import { EmailLogStatus, type EmailLog } from "@/app/types/email";

interface Props {
  log: EmailLog | null;
  open: boolean;
  onClose: () => void;
}

export function EmailLogDetailDrawer({ log, open, onClose }: Props) {
  if (!log) return null;

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader className="mb-4">
          <SheetTitle className="flex items-center gap-2 text-sm font-semibold">
            <EmailStatusBadge status={log.status} />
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
              ["Related to", log.sourceTitle ?? "—"],
              ...(log.templateName ? [["Template used", log.templateName] as [string, string]] : []),
              ...(log.sentByName ? [["Sent by", log.sentByName] as [string, string]] : []),
            ] as [string, string][]
          ).map(([label, value]) => (
            <div key={label} className="flex gap-4 text-xs">
              <span className="w-24 shrink-0 text-muted-foreground/80 font-medium">{label}</span>
              <span className="break-all text-foreground/90">{value}</span>
            </div>
          ))}
        </div>

        {log.attachmentFilename && (
          <div className="flex items-center gap-2 p-3 mb-6 text-xs border rounded-xl border-border/60 bg-card">
            <Paperclip className="h-3.5 w-3.5 text-muted-foreground" />
            <FileText className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="font-medium text-foreground/90">{log.attachmentFilename}</span>
          </div>
        )}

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