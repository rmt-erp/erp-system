export default function BrandsLoading() {
  return (
    <div className="mx-auto max-w-5xl space-y-4 pb-8">
      <div className="h-8 w-56 animate-pulse rounded-md bg-muted/70" />
      <div className="h-4 w-72 animate-pulse rounded-md bg-muted/70" />
      <div className="h-24 w-full animate-pulse rounded-xl bg-muted/70" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="h-36 w-full animate-pulse rounded-xl bg-muted/70" />
        <div className="h-36 w-full animate-pulse rounded-xl bg-muted/70" />
        <div className="h-36 w-full animate-pulse rounded-xl bg-muted/70" />
      </div>
      <div className="h-[460px] w-full animate-pulse rounded-xl bg-muted/70" />
    </div>
  );
}
