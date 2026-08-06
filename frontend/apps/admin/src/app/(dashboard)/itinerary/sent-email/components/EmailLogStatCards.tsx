// components/sent-emails/EmailLogStatCards.tsx
import { Mail, CheckCircle2, XCircle, Percent } from "lucide-react";
import { useEmailLogStats } from "@/hooks/use-email-logs";
import { cn } from "@/lib/utils";

function StatCard({
  label, value, icon: Icon, sub, loading, tone,
}: {
  label: string; value: string | number; icon: React.ElementType; sub?: string; loading?: boolean;
  tone?: "default" | "success" | "danger";
}) {
  return (
    <div className="px-5 py-4 surface-panel card-shadow">
      <div className="flex items-start justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{label}</p>
        <div
          className={cn(
            "flex items-center justify-center rounded-lg h-7 w-7 border",
            tone === "success" && "bg-emerald-500/10 border-emerald-500/20",
            tone === "danger" && "bg-red-500/10 border-red-500/20",
            (!tone || tone === "default") && "bg-muted/50 border-border/50",
          )}
        >
          <Icon
            className={cn(
              "h-3.5 w-3.5",
              tone === "success" && "text-emerald-600",
              tone === "danger" && "text-red-600",
              (!tone || tone === "default") && "text-muted-foreground",
            )}
          />
        </div>
      </div>
      <p className={cn("mt-2 text-xl font-bold tabular-nums text-foreground transition-opacity tracking-tight", loading && "opacity-40")}>
        {loading ? "—" : typeof value === "number" ? value.toLocaleString() : value}
      </p>
      {sub && <p className="mt-1 text-[11px] text-muted-foreground/80">{sub}</p>}
    </div>
  );
}

export function EmailLogStatCards() {
  const { data, isLoading } = useEmailLogStats();
  const deliveryRate = data && data.total > 0 ? Math.round((data.sent / data.total) * 100) : null;

  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <StatCard label="Total Sent" value={data?.total ?? 0} icon={Mail} loading={isLoading} />
      <StatCard label="Delivered" value={data?.sent ?? 0} icon={CheckCircle2} tone="success" loading={isLoading} />
      <StatCard label="Failed" value={data?.failed ?? 0} icon={XCircle} tone="danger" loading={isLoading} />
      <StatCard
        label="Delivery Rate"
        value={deliveryRate !== null ? `${deliveryRate}%` : "—"}
        icon={Percent}
        loading={isLoading}
      />
    </div>
  );
}