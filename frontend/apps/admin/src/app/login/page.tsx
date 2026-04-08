import { Suspense } from "react";
import { BrandPanel } from "./components/BrandPannel";
import { LoginForm } from "./components/LoginForm";

function LoginFallback() {
  return (
    <div className="flex-1 flex items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-[420px] space-y-4 animate-pulse">
        <div className="h-8 bg-muted rounded w-48 mx-auto" />
        <div className="h-4 bg-muted/60 rounded w-64 mx-auto" />
        <div className="h-10 bg-muted rounded" />
        <div className="h-10 bg-muted rounded" />
        <div className="h-10 bg-primary/30 rounded" />
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="flex min-h-screen">
      <BrandPanel />
      <Suspense fallback={<LoginFallback />}>
        <LoginForm />
      </Suspense>
    </div>
  );
}