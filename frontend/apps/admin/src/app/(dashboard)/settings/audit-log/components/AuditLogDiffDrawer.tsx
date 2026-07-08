// components/audit-log/AuditLogDiffDrawer.tsx
"use client";

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { AuditActionBadge } from "./AuditActionBadge";
import {
  buildFullSentence,
  diffFields,
  formatValue,
  humanizeKey,
} from "../lib/humanize";
import type { AuditLog } from "@/app/types/audit-log";
import { cn } from "@/lib/utils";

function ReadableValue({ value }: { value: unknown }) {
  const text = formatValue(value);
  const isEmpty = text === "—" || text === "Empty" || text === "None";

  return (
    <p
      className={cn(
        "text-xs leading-relaxed break-words whitespace-pre-wrap min-w-0",
        isEmpty && "italic text-muted-foreground/60",
      )}
    >
      {text}
    </p>
  );
}

interface Props {
  log: AuditLog | null;
  open: boolean;
  onClose: () => void;
}

export function AuditLogDiffDrawer({ log, open, onClose }: Props) {
  if (!log) return null;

  const hasDiff = log.beforeState || log.afterState;
  const diff = diffFields(log.beforeState, log.afterState);
  const changed = diff.filter((d) => d.changed);
  const same = diff.filter((d) => !d.changed);

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader className="mb-4">
          <SheetTitle className="flex items-center gap-2 text-sm font-semibold">
            <AuditActionBadge action={log.actionType} />
            <span className="text-xs text-muted-foreground">
              {humanizeKey(log.entityType)}
              {log.entityId ? ` · #${log.entityId.slice(0, 8)}` : ""}
            </span>
          </SheetTitle>
        </SheetHeader>

        {/* Plain-English summary */}
        <p className="p-3 mb-6 text-sm leading-relaxed border rounded-xl bg-primary/5 border-primary/15 text-foreground/90">
          {buildFullSentence(log)}
        </p>

        {/* Meta */}
        <div className="p-4 mb-6 space-y-3 surface-panel bg-muted/30">
          {(
            [
              ["Performed by", log.userName ?? log.userId],
              ["Role", log.role || "user"],
              ["Date & time", new Date(log.createdAt).toLocaleString()],
              ["Record ID", log.id],
              ...(log.metadata?.ip ? [["IP address", log.metadata.ip] as [string, string]] : []),
              ...(log.metadata?.userAgent
                ? [["Device / browser", log.metadata.userAgent] as [string, string]]
                : []),
            ] as [string, string][]
          ).map(([label, value]) => (
              <div key={label} className="flex gap-4 text-xs">
                <span className="w-28 shrink-0 text-muted-foreground/80 font-medium">
                  {label}
                </span>
                <span className="break-all text-foreground/90">
                  {value}
                </span>
              </div>
            ))}
        </div>

        {hasDiff ? (
          <div className="space-y-6">
            {/* Changed fields */}
            {changed.length > 0 && (
              <div>
                <p className="mb-3 text-[10px] font-bold uppercase tracking-widest text-muted-foreground/70">
                  What Changed ({changed.length})
                </p>
                <div className="overflow-hidden border divide-y divide-border/60 rounded-xl border-border/60 shadow-sm">
                  {changed.map((d) => (
                    <div key={d.key} className="bg-card">
                      <div className="px-3 py-1.5 bg-muted/30 border-b border-border/40">
                        <span className="text-[11px] font-bold text-foreground/80 tracking-tight">
                          {d.label}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 divide-x divide-border/60">
                        <div
                          className={cn(
                            "px-3 py-2.5 min-w-0 overflow-hidden transition-colors",
                            d.before !== undefined &&
                              "bg-red-500/[0.03] dark:bg-red-500/[0.05]",
                          )}
                        >
                          <p className="mb-1.5 text-[9px] font-bold uppercase tracking-wider text-red-500/80">
                            Before
                          </p>
                          <ReadableValue value={d.before} />
                        </div>
                        <div
                          className={cn(
                            "px-3 py-2.5 min-w-0 overflow-hidden transition-colors",
                            d.after !== undefined &&
                              "bg-emerald-500/[0.03] dark:bg-emerald-500/[0.05]",
                          )}
                        >
                          <p className="mb-1.5 text-[9px] font-bold uppercase tracking-wider text-emerald-600/80">
                            After
                          </p>
                          <ReadableValue value={d.after} />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Unchanged fields (collapsed by default) */}
            {same.length > 0 && (
              <details className="group">
                <summary className="cursor-pointer text-[10px] font-semibold uppercase tracking-widest text-muted-foreground select-none list-none flex items-center gap-1">
                  <span className="group-open:hidden">▶</span>
                  <span className="hidden group-open:inline">▼</span>
                  Unchanged Fields ({same.length})
                </summary>
                <div className="mt-2 overflow-hidden border divide-y divide-border rounded-xl border-border">
                  {same.map((d) => (
                    <div
                      key={d.key}
                      className="grid grid-cols-[7rem_1fr] gap-3 bg-card px-3 py-2 min-w-0"
                    >
                      <span className="shrink-0 text-muted-foreground text-xs pt-0.5 truncate">
                        {d.label}
                      </span>
                      <div className="min-w-0 overflow-hidden">
                        <ReadableValue value={d.after ?? d.before} />
                      </div>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            No state data recorded for this event.
          </p>
        )}
      </SheetContent>
    </Sheet>
  );
}