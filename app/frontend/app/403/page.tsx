import { ShieldX } from "lucide-react";
import Link from "next/link";

export default function ForbiddenPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10">
        <ShieldX className="h-7 w-7 text-destructive" />
      </div>
      <h1 className="text-2xl font-medium">Access denied</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        You don&apos;t have permission to view this page. Contact your
        administrator if you think this is a mistake.
      </p>
      <Link
        href="/dashboard"
        className="inline-flex h-9 items-center rounded-lg border border-border px-4 text-sm font-medium hover:bg-muted"
      >
        Go to dashboard
      </Link>
    </div>
  );
}
