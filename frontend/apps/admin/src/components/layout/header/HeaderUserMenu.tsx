"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/hooks/use-auth";
import { clearAuthCookies } from "@/lib/auth";
import { useFiscalYear } from "@/hooks/use-fiscal-year";
import { FiscalYearSelector } from "@/components/FiscalYearSelector";

function NavFiscalYearSelector() {
  const { years, selectedFyId, setSelectedFyId, loading } = useFiscalYear();
  return (
    <FiscalYearSelector
      years={years}
      selectedFyId={selectedFyId}
      onChange={setSelectedFyId}
      loading={loading}
    />
  );
}

export function HeaderUserMenu() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const router = useRouter();
  const { user } = useAuth();

  const userInitials = user
    ? `${user.firstName?.[0] ?? ""}${user.lastName?.[0] ?? ""}`.toUpperCase()
    : "?";
  const userFullName = user ? `${user.firstName} ${user.lastName}` : "Guest";
  const userRole = user?.roles?.[0]?.replace(/_/g, " ") ?? "";

  const handleLogout = useCallback(() => {
    clearAuthCookies();
    router.push("/login");
  }, [router]);

  if (!mounted)
    return (
      <div className="hidden md:flex h-8 w-32 rounded-md bg-sidebar-accent/30 animate-pulse" />
    );

  return (
    <div className="hidden md:flex items-center gap-2">
      {/* Live fiscal year switcher */}
      <div className="hidden lg:flex items-center">
        <NavFiscalYearSelector />
      </div>

      <Separator orientation="vertical" className="h-6 bg-border/80" />

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            className="h-8 items-center gap-2 rounded-lg px-2 text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
          >
            <Avatar className="h-6 w-6">
              <AvatarFallback className="bg-primary text-primary-foreground text-[10px] font-bold">
                {userInitials}
              </AvatarFallback>
            </Avatar>
            <div className="flex flex-col items-start">
              <span className="text-[12px] font-medium leading-none">
                {userFullName}
              </span>
              <span className="text-[10px] capitalize text-sidebar-foreground/50 leading-none mt-0.5">
                {userRole}
              </span>
            </div>
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuLabel className="pb-1">
            <p className="text-sm font-medium">{userFullName}</p>
            <p className="text-[11px] text-muted-foreground font-normal capitalize">
              {userRole}
            </p>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="cursor-pointer text-xs"
            onClick={() => router.push("/profile")}
          >
            Profile
          </DropdownMenuItem>
          <DropdownMenuItem
            className="cursor-pointer text-xs"
            onClick={() => router.push("/profile/settings")}
          >
            Profile Settings
          </DropdownMenuItem>
          <DropdownMenuItem
            className="cursor-pointer text-xs"
            onClick={() => router.push("/email-logs")}
          >
            Email Logs
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="cursor-pointer text-xs text-destructive focus:text-destructive"
            onClick={handleLogout}
          >
            Log out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}