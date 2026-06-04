"use client";

interface UserRoleBadgeProps {
  displayName: string;
}

export function UserRoleBadge({ displayName }: UserRoleBadgeProps) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-0.5 text-xs font-medium text-foreground">
      <span className="h-1.5 w-1.5 rounded-full bg-foreground/40" />
      {displayName}
    </span>
  );
}
