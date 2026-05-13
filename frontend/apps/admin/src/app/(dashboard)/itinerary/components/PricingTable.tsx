"use client";

import { Hotel, Bus, Plane, UserCheck, FileText, Activity } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PricingBreakdown } from "./types";
import { fmtCurrency } from "./PricingUtils";

interface PricingTableProps {
  pricing: PricingBreakdown;
  groupSize: number;
  hasGitFit: boolean;
  hasAgent: boolean;
}

function SectionHeader({
  icon: Icon,
  title,
  count,
  color,
}: {
  icon: React.ElementType;
  title: string;
  count: number;
  color: string;
}) {
  return (
    <div className={cn("flex items-center gap-2 px-4 py-2.5 rounded-xl mb-3", color)}>
      <Icon className="w-4 h-4" />
      <span className="text-[13px] font-bold">{title}</span>
      <span className="ml-auto text-[11px] font-bold opacity-70">{count} items</span>
    </div>
  );
}

function TableRow({
  cells,
  highlight,
}: {
  cells: React.ReactNode[];
  highlight?: boolean;
}) {
  return (
    <tr className={cn(highlight ? "bg-blue-50" : "hover:bg-slate-50 transition-colors")}>
      {cells.map((cell, i) => (
        <td
          key={i}
          className="px-3 py-2 text-[12px] text-slate-700 border-b border-slate-100"
        >
          {cell}
        </td>
      ))}
    </tr>
  );
}

function TableHead({ headers }: { headers: string[] }) {
  return (
    <thead>
      <tr className="bg-slate-50">
        {headers.map((h) => (
          <th
            key={h}
            className="px-3 py-2 text-[11px] font-bold text-slate-500 uppercase tracking-wide text-left border-b border-slate-200"
          >
            {h}
          </th>
        ))}
      </tr>
    </thead>
  );
}

export function PricingTable({ pricing, groupSize, hasGitFit, hasAgent }: PricingTableProps) {
  const { hotels, transports, airlines, guides, permits, activities } = pricing;
  const isEmpty =
    hotels.length === 0 &&
    transports.length === 0 &&
    airlines.length === 0 &&
    guides.length === 0 &&
    permits.length === 0 &&
    activities.length === 0;

  if (isEmpty) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <div className="w-14 h-14 rounded-2xl bg-slate-100 flex items-center justify-center mb-4">
          <FileText className="w-7 h-7 text-slate-300" />
        </div>
        <p className="text-[14px] font-semibold text-slate-500 mb-1">No pricing yet</p>
        <p className="text-[12px] text-slate-400">Add items to the itinerary days to see pricing</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Hotels */}
      {hotels.length > 0 && (
        <div>
          <SectionHeader
            icon={Hotel}
            title="Hotels"
            count={hotels.length}
            color="bg-blue-50 text-blue-700"
          />
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full">
              <TableHead
                headers={[
                  "Day", "Hotel", "Room Type", "Capacity",
                  "Room Price",
                  "Per Person",
                  hasGitFit ? "Tier" : "",
                ].filter(Boolean)}
              />
              <tbody>
                {hotels.map((row, i) => (
                  <TableRow
                    key={i}
                    cells={[
                      <span className="font-bold text-slate-900">Day {row.dayNumber}</span>,
                      row.vendorName,
                      row.roomTypeName,
                      `${row.capacity} pax`,
                      <span className="font-semibold">{fmtCurrency(row.totalRoomPrice, row.currency)}</span>,
                      <span className="font-bold text-blue-700">{fmtCurrency(row.perPersonPrice, row.currency)}</span>,
                      hasGitFit ? (
                        <span className={cn(
                          "text-[10px] font-bold px-1.5 py-0.5 rounded-md",
                          row.pricingType === "git" ? "bg-emerald-100 text-emerald-700" :
                          row.pricingType === "fit" ? "bg-amber-100 text-amber-700" :
                          row.pricingType === "agent" ? "bg-purple-100 text-purple-700" :
                          "bg-slate-100 text-slate-600"
                        )}>
                          {row.pricingType.toUpperCase()}
                        </span>
                      ) : null,
                    ].filter(c => c !== null)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Transport */}
      {transports.length > 0 && (
        <div>
          <SectionHeader
            icon={Bus}
            title="Transport"
            count={transports.length}
            color="bg-amber-50 text-amber-700"
          />
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full">
              <TableHead headers={["Day", "Service", "Vehicle Types & Pricing (USD)", "Selected Vehicle", "Total (USD)", "Reserved"]} />
              <tbody>
                {transports.map((row, i) => (
                  <TableRow
                    key={i}
                    cells={[
                      <span className="font-bold text-slate-900">Day {row.dayNumber}</span>,
                      row.vendorName,
                      // All vehicle types with pricing
                      row.allVehicleRates && row.allVehicleRates.length > 0 ? (
                        <div className="space-y-1 py-1">
                          {row.allVehicleRates.map((rate, ri) => {
                            const isSelected = rate.vehicleTypeId === row.selectedVehicleTypeId;
                            return (
                              <div
                                key={ri}
                                className={cn(
                                  "flex items-center justify-between px-2 py-1 rounded-lg text-[11px]",
                                  isSelected ? "bg-blue-50 border border-blue-200" : "bg-slate-50"
                                )}
                              >
                                <span className={cn("font-medium", isSelected ? "text-blue-700" : "text-slate-600")}>
                                  {isSelected && <span className="inline-block w-1.5 h-1.5 rounded-full bg-blue-500 mr-1.5 align-middle" />}
                                  {rate.vehicleTypeName}
                                  {rate.pricingType && (
                                    <span className="ml-1 text-[9px] px-1 py-0.5 rounded bg-amber-100 text-amber-600">{rate.pricingType}</span>
                                  )}
                                </span>
                                <span className={cn("font-bold ml-3", isSelected ? "text-blue-700" : "text-slate-500")}>
                                  ${rate.totalUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <span className="text-slate-400 text-[12px]">—</span>
                      ),
                      // Selected vehicle
                      <span className="font-semibold text-slate-800">{row.vehicleType}</span>,
                      <span className="font-semibold text-amber-700">{fmtCurrency(row.totalPrice, "USD")}</span>,
                      row.isReserved ? (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-700">YES</span>
                      ) : (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-500">NO</span>
                      ),
                    ]}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Airlines */}
      {airlines.length > 0 && (
        <div>
          <SectionHeader
            icon={Plane}
            title="Airlines"
            count={airlines.length}
            color="bg-sky-50 text-sky-700"
          />
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full">
              <TableHead headers={[
                "Day", "Airline", "Sector", "Selling Price",
                ...(hasAgent ? ["Agent Price"] : []),
              ]} />
              <tbody>
                {airlines.map((row, i) => (
                  <TableRow
                    key={i}
                    cells={[
                      <span className="font-bold text-slate-900">Day {row.dayNumber}</span>,
                      row.vendorName,
                      row.sectorName,
                      <span className="font-bold text-blue-700">{fmtCurrency(row.sellingPrice, row.currency)}</span>,
                      ...(hasAgent ? [
                        row.agentPrice != null
                          ? <span className="font-bold text-purple-700">{fmtCurrency(row.agentPrice, row.currency)}</span>
                          : <span className="text-slate-400">—</span>,
                      ] : []),
                    ]}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Guides */}
      {guides.length > 0 && (
        <div>
          <SectionHeader
            icon={UserCheck}
            title="Guides"
            count={guides.length}
            color="bg-green-50 text-green-700"
          />
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full">
              <TableHead headers={["Day", "Service", "Role", "Per Day", "Total", `Per Person (÷${groupSize})`]} />
              <tbody>
                {guides.map((row, i) => (
                  <TableRow
                    key={i}
                    cells={[
                      <span className="font-bold text-slate-900">Day {row.dayNumber}</span>,
                      row.serviceName,
                      row.roleName ?? "—",
                      fmtCurrency(row.paymentPerDay, row.currency),
                      <span className="font-semibold">{fmtCurrency(row.totalPrice, row.currency)}</span>,
                      <span className="font-bold text-blue-700">
                        {row.perPersonPrice != null ? fmtCurrency(row.perPersonPrice, row.currency) : "—"}
                      </span>,
                    ]}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Permits */}
      {permits.length > 0 && (
        <div>
          <SectionHeader
            icon={FileText}
            title="Permits"
            count={permits.length}
            color="bg-rose-50 text-rose-700"
          />
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full">
              <TableHead headers={["Day", "Service", "Permit", "Total (USD)"]} />
              <tbody>
                {permits.map((row, i) => (
                  <TableRow
                    key={i}
                    cells={[
                      <span className="font-bold text-slate-900">Day {row.dayNumber}</span>,
                      row.serviceName,
                      row.permitName ?? "—",
                      <span className="font-bold text-blue-700">{fmtCurrency(row.totalUsd, "USD")}</span>,
                    ]}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Activities */}
      {activities.length > 0 && (
        <div>
          <SectionHeader
            icon={Activity}
            title="Activities"
            count={activities.length}
            color="bg-violet-50 text-violet-700"
          />
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full">
              <TableHead headers={[
                "Day", "Activity", "Selling Price",
                ...(hasAgent ? ["Agent Price"] : []),
              ]} />
              <tbody>
                {activities.map((row, i) => (
                  <TableRow
                    key={i}
                    cells={[
                      <span className="font-bold text-slate-900">Day {row.dayNumber}</span>,
                      row.activityName,
                      row.sellingPrice != null
                        ? <span className="font-bold text-blue-700">{fmtCurrency(row.sellingPrice, row.currency)}</span>
                        : <span className="text-slate-400">—</span>,
                      ...(hasAgent ? [
                        row.agentPrice != null
                          ? <span className="font-bold text-purple-700">{fmtCurrency(row.agentPrice, row.currency)}</span>
                          : <span className="text-slate-400">—</span>,
                      ] : []),
                    ]}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}