// components/audit-log/AuditLogDiffDrawer.tsx
"use client";

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { AuditActionBadge } from "./AuditActionBadge";
import type { AuditLog } from "@/app/types/audit-log";
import { cn } from "@/lib/utils";

// Compute flat diff between two objects
function diffObjects(
  before: Record<string, any> | null,
  after: Record<string, any> | null,
): Array<{ key: string; before: any; after: any; changed: boolean }> {
  const keys = new Set([
    ...Object.keys(before ?? {}),
    ...Object.keys(after ?? {}),
  ]);

  return Array.from(keys).map((key) => ({
    key,
    before: before?.[key] ?? undefined,
    after: after?.[key] ?? undefined,
    changed: JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key]),
  }));
}

function JsonValue({ value }: { value: any }) {
  if (value === undefined)
    return <span className="italic text-muted-foreground/50">—</span>;
  if (value === null)
    return <span className="italic text-muted-foreground">null</span>;

  const str =
    typeof value === "object" ? JSON.stringify(value, null, 2) : String(value);

  return (
    <pre className="font-mono text-[11px] break-all whitespace-pre-wrap min-w-0 leading-relaxed">
      {str}
    </pre>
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
  const diff = diffObjects(log.beforeState, log.afterState);
  const changed = diff.filter((d) => d.changed);
  const same = diff.filter((d) => !d.changed);

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader className="mb-6">
          <SheetTitle className="flex items-center gap-2 text-sm font-semibold">
            <AuditActionBadge action={log.actionType} />
            <span className="font-mono text-xs text-muted-foreground">
              {log.entityType}
              {log.entityId ? ` · ${log.entityId}` : ""}
            </span>
          </SheetTitle>
        </SheetHeader>

        {/* Meta */}
        <div className="p-4 mb-6 space-y-2 border rounded-xl border-border bg-muted/40">
          {[
            ["Log ID", log.id],
            ["User", log.userName ?? log.userId],
            ["Timestamp", new Date(log.createdAt).toLocaleString()],
            log.metadata?.ip && ["IP", log.metadata.ip],
            log.metadata?.userAgent && ["User Agent", log.metadata.userAgent],
          ]
            .filter(Boolean)
            .map(([label, value]) => (
              <div key={label as string} className="flex gap-3 text-xs">
                <span className="w-24 shrink-0 text-muted-foreground">
                  {label}
                </span>
                <span className="font-mono break-all text-foreground">
                  {value as string}
                </span>
              </div>
            ))}
        </div>

        {hasDiff ? (
          <div className="space-y-4">
            {/* Changed fields */}
            {changed.length > 0 && (
              <div>
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                  Changed ({changed.length})
                </p>
                <div className="overflow-hidden border divide-y divide-border rounded-xl border-border">
                  {changed.map((d) => (
                    <div key={d.key} className="bg-card">
                      <div className="px-3 py-1.5 bg-muted/50">
                        <span className="text-[11px] font-semibold text-foreground">
                          {d.key}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 divide-x divide-border">
                        <div
                          className={cn(
                            "px-3 py-2 text-xs min-w-0 overflow-hidden",
                            d.before !== undefined &&
                              "bg-red-50/50 dark:bg-red-900/10",
                          )}
                        >
                          <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-red-500">
                            Before
                          </p>
                          <JsonValue value={d.before} />
                        </div>
                        <div
                          className={cn(
                            "px-3 py-2 text-xs min-w-0 overflow-hidden",
                            d.after !== undefined &&
                              "bg-emerald-50/50 dark:bg-emerald-900/10",
                          )}
                        >
                          <p className="mb-1 text-[9px] font-bold uppercase tracking-wider text-emerald-600">
                            After
                          </p>
                          <JsonValue value={d.after} />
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
                  Unchanged ({same.length})
                </summary>
                <div className="mt-2 overflow-hidden border divide-y divide-border rounded-xl border-border">
                  {same.map((d) => (
                    <div
                      key={d.key}
                      className="grid grid-cols-[7rem_1fr] gap-3 bg-card px-3 py-2 text-xs min-w-0"
                    >
                      <span className="shrink-0 text-muted-foreground font-mono pt-0.5 truncate">
                        {d.key}
                      </span>
                      <div className="min-w-0 overflow-hidden">
                        <JsonValue value={d.after ?? d.before} />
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
