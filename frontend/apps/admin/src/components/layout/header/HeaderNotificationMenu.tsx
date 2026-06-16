"use client";

import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useEffect, useState } from "react";

const MOCK_NOTIFICATIONS = [
  {
    id: "1",
    title: "Booking confirmed",
    time: "2m ago",
    dot: "bg-emerald-500",
  },
  { id: "2", title: "Invoice #1042 due", time: "1h ago", dot: "bg-amber-500" },
  { id: "3", title: "New lead assigned", time: "3h ago", dot: "bg-blue-500" },
];

export function HeaderNotifications() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted)
    return (
      <div className="h-8 w-8 rounded-md bg-sidebar-accent/30 animate-pulse" />
    );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-8 w-8 text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/60"
        >
          <Bell className="h-4 w-4" />
          <Badge className="absolute -top-0.5 -right-0.5 h-4 w-4 p-0 flex items-center justify-center text-[9px] bg-primary border-0">
            {MOCK_NOTIFICATIONS.length}
          </Badge>
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="text-xs font-semibold">
          Notifications
        </DropdownMenuLabel>
        <DropdownMenuSeparator />

        {MOCK_NOTIFICATIONS.map((n) => (
          <DropdownMenuItem
            key={n.id}
            className="flex items-start gap-2.5 py-2.5 cursor-pointer"
          >
            <span
              className={cn("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", n.dot)}
            />
            <div>
              <p className="text-xs font-medium">{n.title}</p>
              <p className="text-[11px] text-muted-foreground">{n.time}</p>
            </div>
          </DropdownMenuItem>
        ))}

        <DropdownMenuSeparator />
        <DropdownMenuItem className="justify-center text-xs text-primary cursor-pointer">
          View all notifications
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
