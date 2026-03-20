import { Suspense } from "react";
import { Header } from "@/components/layout/header/header";
import { Toaster } from "sonner";
import { AuthProvider } from "@/components/providers/auth-provider";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="w-full max-w-full">
        <Suspense
          fallback={
            <div className="p-4 text-sm text-muted-foreground">Loading...</div>
          }
        >
          <AuthProvider>{children}</AuthProvider>
        </Suspense>
        <Toaster richColors position="top-right" />
      </main>
    </div>
  );
}
