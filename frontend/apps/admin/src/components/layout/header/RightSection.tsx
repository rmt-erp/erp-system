"use client";

import { memo } from "react";
import { Separator } from "@/components/ui/separator";
import { HeaderNotifications } from "./HeaderNotificationMenu";
import { HeaderUserMenu } from "./HeaderUserMenu";

/**
 * Right section of the header.
 * Composes: Search | Notifications | Separator | UserMenu
 */
export const RightSection = memo(function RightSection() {
  return (
    <div className="flex items-center gap-1.5">
      <Separator
        orientation="vertical"
        className="hidden h-6 bg-border/80 md:block"
      />
      <HeaderUserMenu />
      <HeaderNotifications />
    </div>
  );
});
