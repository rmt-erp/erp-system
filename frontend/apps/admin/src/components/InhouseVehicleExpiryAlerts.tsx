"use client";

import React, { useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, Truck } from "lucide-react";
import { cn } from "@/lib/utils";
import { useInhouseVehicleExpiryAlerts, type InhouseVehicleExpiryAlert } from "@/lib/api/inventory";

const COLLAPSED_COUNT = 5;

function fmtDate(d: string): string {
  const t = new Date(`${d.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(t.getTime())
    ? d
    : t.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

/** "Expired 3 days ago" / "Expires today" / "Expires in 5 days" */
export function expiryLabel(daysLeft: number): string {
  if (daysLeft < 0) {
    const n = Math.abs(daysLeft);
    return `Expired ${n} day${n === 1 ? "" : "s"} ago`;
  }
  if (daysLeft === 0) return "Expires today";
  return `Expires in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`;
}

/** Tailwind classes for an expiry chip: red = expired, orange = within a week, amber = within the window. */
export function expiryChipCls(daysLeft: number): string {
  if (daysLeft < 0) return "bg-rose-50 text-rose-600 border-rose-200";
  if (daysLeft <= 7) return "bg-orange-50 text-orange-600 border-orange-200";
  return "bg-amber-50 text-amber-600 border-amber-200";
}

/**
 * Panel listing in-house vehicle documents (Blue Book, Insurance, …) that are
 * expired or about to expire. Renders nothing while loading, on error (e.g. the
 * viewer lacks permission) or when everything is in date — so it is safe to
 * drop onto any page.
 */
export function InhouseVehicleExpiryAlerts({ days = 30, className }: { days?: number; className?: string }) {
  const { data: alerts = [], isError } = useInhouseVehicleExpiryAlerts(days);
  const [showAll, setShowAll] = useState(false);

  if (isError || alerts.length === 0) return null;

  const expired = alerts.filter((a) => a.status === "expired").length;
  const expiring = alerts.length - expired;
  const visible: InhouseVehicleExpiryAlert[] = showAll ? alerts : alerts.slice(0, COLLAPSED_COUNT);
  const severe = expired > 0;

  return (
    <div
      className={cn(
        "rounded-xl border px-4 py-3.5",
        severe ? "bg-rose-50/60 border-rose-200" : "bg-amber-50/60 border-amber-200",
        className,
      )}
      role="alert"
    >
      <div className="flex items-center gap-2 flex-wrap">
        <AlertTriangle className={cn("w-4 h-4 shrink-0", severe ? "text-rose-500" : "text-amber-500")} />
        <p className="text-sm font-semibold text-slate-800">In-house vehicle documents need attention</p>
        {expired > 0 && (
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-rose-50 text-rose-600 border-rose-200">
            {expired} expired
          </span>
        )}
        {expiring > 0 && (
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-amber-50 text-amber-600 border-amber-200">
            {expiring} expiring within {days} days
          </span>
        )}
      </div>

      <ul className="mt-2.5 divide-y divide-slate-200/70">
        {visible.map((a) => (
          <li key={`${a.vehicleId}:${a.documentKey}`} className="flex items-center gap-3 py-2 flex-wrap">
            <Truck className="w-3.5 h-3.5 text-slate-400 shrink-0" strokeWidth={1.75} />
            <span className="text-sm font-medium text-slate-800">{a.vehicleNumber}</span>
            {a.vehicleName && <span className="text-xs text-slate-400">{a.vehicleName}</span>}
            <span className="text-xs text-slate-600 font-medium">· {a.documentLabel}</span>
            <span className="text-xs text-slate-400">{fmtDate(a.expiryDate)}</span>
            <span className={cn("ml-auto text-[10px] font-semibold px-2 py-0.5 rounded-full border", expiryChipCls(a.daysLeft))}>
              {expiryLabel(a.daysLeft)}
            </span>
          </li>
        ))}
      </ul>

      {alerts.length > COLLAPSED_COUNT && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800"
        >
          {showAll ? <>Show less <ChevronUp className="w-3 h-3" /></> : <>Show all {alerts.length} <ChevronDown className="w-3 h-3" /></>}
        </button>
      )}

      <p className="mt-2 text-[11px] text-slate-400">
        Renew the document, then update its date in Settings → Inventory Setup → In-house Vehicles.
      </p>
    </div>
  );
}