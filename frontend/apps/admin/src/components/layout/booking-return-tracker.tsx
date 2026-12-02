"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { isBookingOwnPage, rememberBookingReturn } from "@/lib/booking-return";

/**
 * Renders nothing. On every page change it remembers where the user is — unless it is one of the booking's own
 * pages — so the booking detail page's Back button can return to that page (with its ?view=…&itinerary=… and so on).
 */
export function BookingReturnTracker() {
  const pathname = usePathname();
  const search = useSearchParams();
  const query = search?.toString() ?? "";
  useEffect(() => {
    if (!pathname || isBookingOwnPage(pathname)) return;
    rememberBookingReturn(query ? `${pathname}?${query}` : pathname);
  }, [pathname, query]);
  return null;
}