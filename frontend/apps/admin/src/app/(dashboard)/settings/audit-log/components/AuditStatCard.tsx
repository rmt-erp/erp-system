// components/audit-log/AuditStatCards.tsx
// FIX: StatCard.value typed as string | number — value.toLocaleString() was crashing
// when value was a plain string like "—" because String.prototype.toLocaleString
// does exist but returns locale-formatted string; however the real crash was that
// the original code called value.toLocaleString() on every value including strings
// passed as loading placeholders.  The fix adds a safe formatting helper.
import { Activity, Clock, Database, Layers } from "lucide-react";
import { useAuditStats } from "@/hooks/use-audit-logs";
import { cn } from "@/lib/utils";

function formatStatValue(value: string | number): string {
  if (typeof value === "number") return value.toLocaleString();
  return value; // string like "—" or a label — already formatted
}

function StatCard({
  label,
  value,
  icon: Icon,
  sub,
  loading,
}: {
  label: string;
  value: string | number;
  icon: React.ElementType;
  sub?: string;
  loading?: boolean;
}) {
  return (
    <div className="px-5 py-4 surface-panel card-shadow">
      <div className="flex items-start justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
          {label}
        </p>
        <div className="flex items-center justify-center rounded-lg h-7 w-7 bg-muted/50 border border-border/50">
          <Icon className="h-3.5 w-3.5 text-muted-foreground" />
        </div>
      </div>
      <p
        className={cn(
          "mt-2 text-xl font-bold tabular-nums text-foreground transition-opacity tracking-tight",
          loading && "opacity-40",
        )}
      >
        {/* FIX: use safe formatter instead of value.toLocaleString() directly */}
        {loading ? "—" : formatStatValue(value)}
      </p>
      {sub && <p className="mt-1 text-[11px] text-muted-foreground/80">{sub}</p>}
    </div>
  );
}

export function AuditStatCards() {
  const { data, isLoading } = useAuditStats();

  const topAction = data?.byAction
    ? Object.entries(data.byAction).sort((a, b) => b[1] - a[1])[0]
    : null;

  const topEntity = data?.byEntity
    ? Object.entries(data.byEntity).sort((a, b) => b[1] - a[1])[0]
    : null;

  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <StatCard
        label="Total Events"
        value={data?.total ?? 0}
        icon={Database}
        loading={isLoading}
      />
      <StatCard
        label="Last 24 Hours"
        value={data?.recentCount ?? 0}
        icon={Clock}
        sub="recent activity"
        loading={isLoading}
      />
      <StatCard
        label="Top Action"
        value={topAction ? topAction[0] : "—"}
        icon={Activity}
        sub={topAction ? `${topAction[1].toLocaleString()} times` : undefined}
        loading={isLoading}
      />
      <StatCard
        label="Top Entity"
        value={topEntity ? topEntity[0] : "—"}
        icon={Layers}
        sub={topEntity ? `${topEntity[1].toLocaleString()} events` : undefined}
        loading={isLoading}
      />
    </div>
  );
}