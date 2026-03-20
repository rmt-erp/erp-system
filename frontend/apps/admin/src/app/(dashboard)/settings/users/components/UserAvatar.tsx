"use client";

import { cn } from "@/lib/utils";

interface UserAvatarProps {
  firstName: string;
  lastName: string;
  avatarUrl?: string | null;
  isActive: boolean;
}

function initials(first: string, last: string) {
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

export function UserAvatar({
  firstName,
  lastName,
  avatarUrl,
  isActive,
}: UserAvatarProps) {
  return (
    <span
      className={cn(
        "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tracking-wide text-white",
        isActive ? "bg-foreground" : "bg-muted-foreground/40",
      )}
    >
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt={`${firstName} ${lastName}`}
          className="h-full w-full rounded-full object-cover"
        />
      ) : (
        initials(firstName, lastName)
      )}
    </span>
  );
}
