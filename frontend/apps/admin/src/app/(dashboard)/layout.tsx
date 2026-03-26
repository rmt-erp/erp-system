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
    // ✅ AuthProvider wraps everything — hydrates store before Header renders nav
    <AuthProvider>
      <div className="min-h-screen bg-background">
        <Header />
        <main className="w-full max-w-full">
          <Suspense
            fallback={
              <div className="p-4 text-sm text-muted-foreground">Loading...</div>
            }
          >
            {children}
          </Suspense>
          <Toaster richColors position="bottom-right" duration={2000} closeButton />
        </main>
      </div>
    </AuthProvider>
  );
}
