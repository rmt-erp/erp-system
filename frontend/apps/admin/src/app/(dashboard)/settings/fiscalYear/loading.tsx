export default function FiscalYearLoading() {
  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-8">
      <div className="space-y-2">
        <div className="h-8 w-64 animate-pulse rounded-md bg-muted/70" />
        <div className="h-4 w-80 animate-pulse rounded-md bg-muted/70" />
      </div>
      <div className="h-64 w-full animate-pulse rounded-xl bg-muted/70" />
      <div className="h-56 w-full animate-pulse rounded-xl bg-muted/70" />
      <div className="h-72 w-full animate-pulse rounded-xl bg-muted/70" />
    </div>
  );
}
