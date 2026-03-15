export default function SettingsLoading() {
  return (
    <div className="max-w-7xl space-y-4 pb-8">
      <div className="h-9 w-64 animate-pulse rounded-md bg-muted/70" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[280px_1fr]">
        <div className="space-y-3 rounded-xl border border-border/70 bg-card p-4">
          <div className="h-5 w-28 animate-pulse rounded-md bg-muted/70" />
          <div className="h-8 w-full animate-pulse rounded-md bg-muted/70" />
          <div className="h-8 w-full animate-pulse rounded-md bg-muted/70" />
          <div className="h-8 w-full animate-pulse rounded-md bg-muted/70" />
          <div className="h-8 w-full animate-pulse rounded-md bg-muted/70" />
        </div>
        <div className="space-y-4">
          <div className="h-24 w-full animate-pulse rounded-xl bg-muted/70" />
          <div className="h-72 w-full animate-pulse rounded-xl bg-muted/70" />
          <div className="h-72 w-full animate-pulse rounded-xl bg-muted/70" />
        </div>
      </div>
    </div>
  );
}
