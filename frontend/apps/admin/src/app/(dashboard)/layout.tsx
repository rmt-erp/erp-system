import { Suspense } from "react";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { AuthProvider } from "@/components/providers/auth-provider";
import { DashboardErrorBoundary } from "@/components/error/DashboardErrorBoundary";
import { BookingReturnTracker } from "@/components/layout/booking-return-tracker";

function DashboardSkeleton() {
  return (
    <div className="min-h-screen bg-background animate-pulse">
      {/* Header skeleton */}
      <div className="h-14 bg-muted/40 border-b" />
      {/* Content skeleton */}
      <div className="p-6 space-y-4 max-w-7xl mx-auto">
        <div className="h-8 w-64 bg-muted/40 rounded" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 bg-muted/40 rounded-lg" />
          ))}
        </div>
        <div className="h-64 bg-muted/40 rounded-lg" />
      </div>
    </div>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthProvider>
      <DashboardErrorBoundary>
        <DashboardShell>
          <Suspense fallback={null}>
            <BookingReturnTracker />
          </Suspense>
          <Suspense fallback={<DashboardSkeleton />}>{children}</Suspense>
        </DashboardShell>
      </DashboardErrorBoundary>
    </AuthProvider>
  );
}