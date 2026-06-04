import { Skeleton } from "@/components/ui/skeleton";

export default function PlanFiscalYearLoading() {
  return (
    <div className="min-h-screen bg-background/50">
      <div className="sticky top-0 z-20 w-full border-b border-border bg-background/95 backdrop-blur">
        <div className="container max-w-5xl px-4 py-4 mx-auto">
          <div className="flex items-center justify-between gap-4">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-24" />
            </div>
            <div className="flex items-center gap-3">
              <Skeleton className="h-9 w-20" />
              <Skeleton className="h-9 w-24" />
              <Skeleton className="h-9 w-28" />
            </div>
          </div>
          <div className="flex items-center justify-center gap-8 py-8 mt-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center gap-2">
                <Skeleton className="h-8 w-8 rounded-full" />
                <div className="hidden md:flex flex-col gap-1">
                  <Skeleton className="h-3 w-16" />
                  <Skeleton className="h-2 w-10" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <main className="container max-w-5xl px-4 py-8 mx-auto space-y-6">
        <Skeleton className="h-12 w-full rounded-lg" />
        <div className="p-6 border rounded-xl bg-card">
          <div className="flex items-center gap-2 pb-4 mb-6 border-b border-border">
            <Skeleton className="h-5 w-5 rounded-full" />
            <Skeleton className="h-5 w-32" />
          </div>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="space-y-2">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-10 w-full" />
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
