// components/audit-log/AuditLogTable.tsx
"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Eye, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AuditActionBadge } from "./AuditActionBadge";
import { AuditLogDiffDrawer } from "./AuditLogDiffDrawer";
import { buildDetailLine, humanizeKey } from "../lib/humanize";
import type {
  AuditLog,
  AuditLogFilters,
  PaginatedAuditLogs,
} from "@/app/types/audit-log";
import { cn } from "@/lib/utils";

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
          <Skeleton className="h-4 w-28 bg-muted/50" />
          <Skeleton className="w-20 h-4 ml-auto bg-muted/50" />
          <Skeleton className="w-16 h-4 bg-muted/50" />
          <Skeleton className="rounded-lg h-7 w-7 bg-muted/50" />
        </div>
      ))}
    </div>
  );
}

interface Props {
  data: PaginatedAuditLogs | undefined;
  isLoading: boolean;
  filters: AuditLogFilters;
  onPageChange: (page: number) => void;
}

export function AuditLogTable({
  data,
  isLoading,
  filters,
  onPageChange,
}: Props) {
  const [selected, setSelected] = useState<AuditLog | null>(null);

  const page = filters.page ?? 1;
  const totalPages = data?.totalPages ?? 1;

  return (
    <>
      <div className="overflow-hidden surface-panel card-shadow">
        {/* Table header */}
        <div className="hidden sm:grid grid-cols-[120px_1fr_140px_120px_40px] items-center gap-3 border-b border-border/60 bg-muted/30 px-4 py-2.5">
          {["Action", "What Happened", "User", "Time", ""].map((h) => (
            <span
              key={h}
              className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground"
            >
              {h}
            </span>
          ))}
        </div>

        {/* Rows */}
        {isLoading ? (
          <TableSkeleton />
        ) : !data?.data.length ? (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="flex items-center justify-center w-12 h-12 mb-3 rounded-full bg-muted">
              <Eye className="w-5 h-5 text-muted-foreground" />
            </div>
            <p className="text-sm font-medium text-foreground">
              No audit logs found
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Try adjusting your filters
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {data.data.map((log) => (
              <div
                key={log.id}
                className={cn(
                  "group grid grid-cols-1 sm:grid-cols-[120px_1fr_140px_120px_40px]",
                  "items-center gap-2 sm:gap-3 px-4 py-3 transition-all duration-200",
                  "hover:bg-muted/50 cursor-pointer",
                )}
                onClick={() => setSelected(log)}
              >
                <div>
                  <AuditActionBadge action={log.actionType} />
                </div>

                <div className="min-w-0">
                  <p className="text-sm font-medium truncate text-foreground">
                    {humanizeKey(log.entityType)}
                    {log.entityId && (
                      <span className="ml-1.5 font-mono text-[11px] font-normal text-muted-foreground">
                        #{log.entityId.slice(0, 8)}
                      </span>
                    )}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {buildDetailLine(log)}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="flex items-center justify-center w-5 h-5 rounded-full shrink-0 bg-muted">
                    <User className="w-3 h-3 text-muted-foreground" />
                  </div>
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <span className="text-xs truncate text-muted-foreground leading-none">
                      {log.userName ?? (log.userId ? log.userId.slice(0, 8) + "…" : "Unknown")}
                    </span>

                    {log.role && (
                      <span className="self-start text-[10px] font-medium leading-none px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border">
                        {log.role}
                      </span>
                    )}
                  </div>
                </div>

                <div
                  className="text-xs text-muted-foreground"
                  title={new Date(log.createdAt).toLocaleString()}
                >
                  {relative(log.createdAt)}
                </div>

                <Button
                  variant="ghost"
                  size="icon"
                  className="transition-opacity opacity-0 h-7 w-7 group-hover:opacity-100"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelected(log);
                  }}
                >
                  <Eye className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* Pagination footer */}
        {data && data.totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-border">
            <p className="text-xs text-muted-foreground">
              {((page - 1) * (filters.limit ?? 20) + 1).toLocaleString()}–
              {Math.min(
                page * (filters.limit ?? 20),
                data.total,
              ).toLocaleString()}{" "}
              of {data.total.toLocaleString()}
            </p>
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon"
                className="h-7 w-7"
                disabled={page <= 1}
                onClick={() => onPageChange(page - 1)}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <span className="px-2 text-xs tabular-nums text-muted-foreground">
                {page} / {totalPages}
              </span>
              <Button
                variant="outline"
                size="icon"
                className="h-7 w-7"
                disabled={page >= totalPages}
                onClick={() => onPageChange(page + 1)}
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>

      <AuditLogDiffDrawer
        log={selected}
        open={!!selected}
        onClose={() => setSelected(null)}
      />
    </>
  );
}