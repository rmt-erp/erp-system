// components/sent-emails/EmailLogAttachments.tsx
"use client";

import { useState } from "react";
import { Download, FileText, Loader2, Paperclip, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/confirm-model";
import { emailLogApi } from "@/lib/api/emailApi";
import { useDeleteEmailLogAttachment } from "@/hooks/use-email-logs";
import type { EmailLog, EmailLogAttachment } from "@/app/types/email";
import { useAuthStore } from "@/store/auth.store";
import { useIsSuperAdmin } from "@/hooks/use-is-super-admin";

export function formatBytes(bytes: number): string {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Downloads one stored attachment (the request carries the login token, so a plain <a href> would not work). */
export async function downloadEmailLogAttachment(logId: string, file: EmailLogAttachment) {
  try {
    const blob = await emailLogApi.downloadAttachment(logId, file.id);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  } catch (e: any) {
    toast.error(e?.response?.status === 404 ? "This file is no longer stored." : "Could not download the file");
  }
}

/** Compact, read-only file chips for the front of a log card. */
export function AttachmentChips({ log, max = 3 }: { log: EmailLog; max?: number }) {
  const files = log.attachments ?? [];
  // Older logs (before files were stored) only have a filename string — still show what was attached.
  if (!files.length) {
    if (!log.attachmentFilename) return null;
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex max-w-full items-center gap-1 rounded-md border border-border/60 bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground">
          <Paperclip className="h-3 w-3 shrink-0" />
          <span className="truncate">{log.attachmentFilename}</span>
        </span>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {files.slice(0, max).map((f) => (
        <span
          key={f.id}
          title={`${f.filename} · ${formatBytes(f.sizeBytes)}`}
          className="inline-flex max-w-[220px] items-center gap-1 rounded-md border border-border/60 bg-muted/40 px-2 py-0.5 text-[11px] text-foreground/80"
        >
          <FileText className="h-3 w-3 shrink-0 text-muted-foreground" />
          <span className="truncate">{f.filename}</span>
        </span>
      ))}
      {files.length > max && (
        <span className="text-[11px] font-medium text-muted-foreground">+{files.length - max} more</span>
      )}
    </div>
  );
}

interface ManagerProps {
  log: EmailLog;
  /** Called with the log's remaining attachments after one is deleted. */
  onChanged: (remaining: EmailLogAttachment[], attachmentFilename: string | null) => void;
}

/** Full attachment list for the opened email: download and delete each file. */
export function AttachmentManager({ log, onChanged }: ManagerProps) {
  const del = useDeleteEmailLogAttachment();
  // Everyone may view and download; only the sender of the email (or a Super Admin) may delete its files.
  const myId = useAuthStore((s) => s.user?.id);
  const isSuperAdmin = useIsSuperAdmin();
  const canDelete = isSuperAdmin || (!!myId && log.sentByUserId === myId);
  const [target, setTarget] = useState<EmailLogAttachment | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const files = log.attachments ?? [];

  if (!files.length) {
    return (
      <div className="mb-6 flex items-center gap-2 rounded-xl border border-dashed border-border/60 p-3 text-xs text-muted-foreground">
        <Paperclip className="h-3.5 w-3.5" />
        {log.attachmentFilename
          ? `Attached when sent: ${log.attachmentFilename} (no stored copy — it was sent before files were kept, or it has been deleted).`
          : "No attachments."}
      </div>
    );
  }

  const confirmDelete = () => {
    if (!target) return;
    const file = target;
    del.mutate(
      { logId: log.id, attachmentId: file.id },
      {
        onSuccess: (updated) => {
          onChanged(updated.attachments ?? [], updated.attachmentFilename ?? null);
          setTarget(null);
        },
        onError: () => setTarget(null),
      },
    );
  };

  return (
    <div className="mb-6">
      <p className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/70">
        <Paperclip className="h-3 w-3" /> Attachments ({files.length})
      </p>
      <div className="space-y-2">
        {files.map((f) => (
          <div key={f.id} className="flex items-center gap-3 rounded-xl border border-border/60 bg-card p-3 text-xs">
            <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium text-foreground/90" title={f.filename}>{f.filename}</p>
              <p className="text-[11px] text-muted-foreground">{formatBytes(f.sizeBytes)}</p>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              title="Download"
              disabled={busyId === f.id}
              onClick={async () => {
                setBusyId(f.id);
                await downloadEmailLogAttachment(log.id, f);
                setBusyId(null);
              }}
            >
              {busyId === f.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            </Button>
            {canDelete && (
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-destructive hover:text-destructive"
                title="Delete from log"
                onClick={() => setTarget(f)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        ))}
      </div>

      <ConfirmDialog
        open={!!target}
        variant="danger"
        title="Delete this attachment?"
        description={`"${target?.filename ?? ""}" will be removed from the email log. The email that was already sent is not affected. This cannot be undone.`}
        confirmLabel="Delete"
        isLoading={del.isPending}
        onConfirm={confirmDelete}
        onCancel={() => setTarget(null)}
      />
    </div>
  );
}