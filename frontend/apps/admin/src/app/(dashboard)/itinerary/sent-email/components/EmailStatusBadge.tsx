// components/sent-emails/EmailStatusBadge.tsx
import { CheckCircle2, XCircle } from "lucide-react";
import { EmailLogStatus } from "@/app/types/email";
import { cn } from "@/lib/utils";

const CONFIG: Record<EmailLogStatus, { label: string; classes: string; icon: React.ElementType }> = {
  [EmailLogStatus.SENT]: {
    label: "Sent",
    classes: "bg-emerald-500/10 text-emerald-600 ring-emerald-600/20 dark:bg-emerald-500/10 dark:text-emerald-400",
    icon: CheckCircle2,
  },
  [EmailLogStatus.FAILED]: {
    label: "Failed",
    classes: "bg-red-500/10 text-red-600 ring-red-600/20 dark:bg-red-500/10 dark:text-red-400",
    icon: XCircle,
  },
};

export function EmailStatusBadge({ status }: { status: EmailLogStatus }) {
  const cfg = CONFIG[status];
  const Icon = cfg.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset",
        cfg.classes,
      )}
    >
      <Icon className="h-3 w-3" />
      {cfg.label}
    </span>
  );
}