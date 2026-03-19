// components/audit-log/AuditActionBadge.tsx
import { AuditActionType } from "@/app/types/audit-log";
import { cn } from "@/lib/utils";

const CONFIG: Record<AuditActionType, { label: string; classes: string }> = {
  [AuditActionType.CREATE]: {
    label: "Create",
    classes:
      "bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-900/20 dark:text-emerald-400",
  },
  [AuditActionType.UPDATE]: {
    label: "Update",
    classes:
      "bg-blue-50 text-blue-700 ring-blue-600/20 dark:bg-blue-900/20 dark:text-blue-400",
  },
  [AuditActionType.DELETE]: {
    label: "Delete",
    classes:
      "bg-red-50 text-red-700 ring-red-600/20 dark:bg-red-900/20 dark:text-red-400",
  },

  [AuditActionType.EXPORT]: {
    label: "Export",
    classes:
      "bg-amber-50 text-amber-700 ring-amber-600/20 dark:bg-amber-900/20 dark:text-amber-400",
  },
  [AuditActionType.APPROVE]: {
    label: "Approve",
    classes:
      "bg-teal-50 text-teal-700 ring-teal-600/20 dark:bg-teal-900/20 dark:text-teal-400",
  },
  [AuditActionType.REJECT]: {
    label: "Reject",
    classes:
      "bg-orange-50 text-orange-700 ring-orange-600/20 dark:bg-orange-900/20 dark:text-orange-400",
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
