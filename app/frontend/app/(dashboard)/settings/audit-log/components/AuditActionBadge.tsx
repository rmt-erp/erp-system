// components/audit-log/AuditActionBadge.tsx
import { AuditActionType } from "@/app/types/audit-log";
import { cn } from "@/lib/utils";

const CONFIG: Record<AuditActionType, { label: string; classes: string }> = {
  [AuditActionType.CREATE]: {
    label: "Create",
    classes:
      "bg-emerald-500/10 text-emerald-600 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-400",
  },
  [AuditActionType.UPDATE]: {
    label: "Update",
    classes:
      "bg-blue-500/10 text-blue-600 ring-blue-600/20 dark:bg-blue-500/10 dark:text-blue-400",
  },
  [AuditActionType.DELETE]: {
    label: "Delete",
    classes:
      "bg-red-500/10 text-red-600 ring-red-600/20 dark:bg-red-500/10 dark:text-red-400",
  },

  [AuditActionType.EXPORT]: {
    label: "Export",
    classes:
      "bg-amber-500/10 text-amber-600 ring-amber-600/20 dark:bg-amber-500/10 dark:text-amber-400",
  },
  [AuditActionType.APPROVE]: {
    label: "Approve",
    classes:
      "bg-teal-500/10 text-teal-600 ring-teal-600/20 dark:bg-teal-500/10 dark:text-teal-400",
  },
  [AuditActionType.REJECT]: {
    label: "Reject",
    classes:
      "bg-orange-500/10 text-orange-600 ring-orange-600/20 dark:bg-orange-500/10 dark:text-orange-400",
  },
};

export function AuditActionBadge({ action }: { action: AuditActionType }) {
  const cfg = CONFIG[action] ?? {
    label: action,
    classes: "bg-muted text-muted-foreground ring-border",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset",
        cfg.classes,
      )}
    >
      {cfg.label}
    </span>
  );
}
