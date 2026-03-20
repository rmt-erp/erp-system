"use client";
import { useCallback, useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/can";
import { Download } from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  ExchangeRateChangeLogDto,
  CurrencyDto,
} from "@/lib/api/currencyApi";
import type { CurrencyTableRow } from "./CurrencyRow";
import {
  formatRate,
  formatLogDateTime,
  getLogType,
  formatOldRateForLog,
} from "./useCurrencyData";

type RealDisplayRow = {
  _kind: "real";
  entry: ExchangeRateChangeLogDto;
};

type SyntheticDisplayRow = {
  _kind: "synthetic";
  id: string;
  currencyId: string;
  currencyCode: string;
  newRate: number;
};

type DisplayRow = RealDisplayRow | SyntheticDisplayRow;


// ── Props ──────────────────────────────────────────────────────────────────────

interface RateChangeLogProps {
  visible: boolean;
  fiscalYearLabel: string;
  allLogRows: ExchangeRateChangeLogDto[];
  currencyById: Map<string, CurrencyDto>;
  effectiveFiscalYearId: string;
  /** Passed so we can synthesize FY SET rows when allLogRows is empty */
  rows: CurrencyTableRow[];
}

// ── Component ──────────────────────────────────────────────────────────────────

export function RateChangeLog({
  visible,
  fiscalYearLabel,
  allLogRows,
  currencyById,
  effectiveFiscalYearId,
  rows,
}: RateChangeLogProps) {
  // Use real rows when available; fall back to synthetics for Planning FY
  const displayRows = useMemo<DisplayRow[]>(() => {
    if (allLogRows.length > 0) {
      return allLogRows.map((entry) => ({ _kind: "real", entry }));
    }

    return [];
  }, [allLogRows, rows]);

  // CSV export always uses real API rows only — synthetics are UI-only
  const downloadLogCsv = useCallback(() => {
    const header = [
      "Date",
      "Currency",
      "Old Rate",
      "New Rate",
      "Reason",
      "Changed By",
    ];
    const body = allLogRows.map((entry) => {
      const when = new Date(entry.changedAt).toISOString();
      const currency =
        currencyById.get(entry.currencyId)?.code ?? entry.currencyCode ?? "-";
      return [
        when,
        currency,
        formatOldRateForLog(entry),
        formatRate(entry.newRate),
        (entry.reason ?? "").replace(/"/g, '""'),
        (entry.changedByName ?? "Super Admin").replace(/"/g, '""'),
      ];
    });

    const csv = [header, ...body]
      .map((line) => line.map((v) => `"${v}"`).join(","))
      .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.setAttribute(
      "download",
      `exchange-rate-log-${effectiveFiscalYearId || "fy"}.csv`,
    );
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, [allLogRows, currencyById, effectiveFiscalYearId]);

  if (!visible) return null;

  const isSyntheticMode = allLogRows.length === 0 && displayRows.length > 0;

  return (
    <Can permissions={["settings.manage", "currency.manage"]}>
      <section className="p-0 overflow-hidden surface-panel">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border/70 bg-muted/30">
          <div>
            <p className="text-sm font-semibold text-foreground">
              Full Rate Change Log — {fiscalYearLabel}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Immutable audit trail · all entries are permanent and cannot be
              deleted.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="text-xs h-7"
            onClick={downloadLogCsv}
          >
            <Download className="mr-1 h-3.5 w-3.5" /> Export CSV
          </Button>
        </div>

        {/* Table */}
        <div className="max-h-[420px] overflow-y-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="text-left border-b border-border/70 bg-muted/20">
                {[
                  "Date & Time",
                  "Currency",
                  "Old Rate",
                  "New Rate",
                  "Reason",
                  "Type",
                ].map((col) => (
                  <th
                    key={col}
                    className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {displayRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-3 py-6 text-xs text-center text-muted-foreground"
                  >
                    No rate changes have been logged for this fiscal year yet.
                  </td>
                </tr>
              ) : (
                displayRows.map((row) => {
                  if (row._kind === "real") {
                    const { entry } = row;
                    const currency = currencyById.get(entry.currencyId);
                    const logType = getLogType(entry);
                    return (
                      <tr key={entry.id} className="border-b border-border/70">
                        <td className="px-3 py-2 text-xs whitespace-nowrap text-muted-foreground">
                          {formatLogDateTime(entry.changedAt)}
                        </td>
                        <td className="px-3 py-2 text-xs font-semibold text-foreground">
                          {currency?.code ?? entry.currencyCode ?? "-"}
                        </td>
                        <td className="px-3 py-2 font-mono text-xs text-muted-foreground">
                          {formatOldRateForLog(entry)}
                        </td>
                        <td className="px-3 py-2 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                          {formatRate(entry.newRate)}
                        </td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">
                          {entry.reason || "-"}
                        </td>
                        <td className="px-3 py-2 text-xs">
                          <Badge
                            variant="secondary"
                            className={cn(
                              "h-5 border px-2 text-[10px] tracking-wide",
                              logType === "FY SET"
                                ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : "border-amber-500/35 bg-amber-500/20 text-amber-700 dark:text-amber-300",
                            )}
                          >
                            {logType}
                          </Badge>
                        </td>
                      </tr>
                    );
                  }

                  // Synthetic row
                  const currency = currencyById.get(row.currencyId);
                  const code = currency?.code ?? row.currencyCode;
                  return (
                    <tr key={row.id} className="border-b border-border/70">
                      <td className="px-3 py-2 text-xs whitespace-nowrap text-muted-foreground italic opacity-60">
                        Date not available
                      </td>
                      <td className="px-3 py-2 text-xs font-semibold text-foreground">
                        {code}
                      </td>
                      <td className="px-3 py-2 font-mono text-xs text-muted-foreground">
                        -
                      </td>
                      <td className="px-3 py-2 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatRate(row.newRate)}
                      </td>
                      <td className="px-3 py-2 text-xs text-muted-foreground italic opacity-60">
                        Initial FY rate
                      </td>
                      <td className="px-3 py-2 text-xs">
                        <Badge
                          variant="secondary"
                          className="h-5 border px-2 text-[10px] tracking-wide border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        >
                          FY SET
                        </Badge>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Notice shown only in synthetic mode */}
        {isSyntheticMode && (
          <p className="px-4 py-2 text-[10px] text-muted-foreground border-t border-border/70 bg-muted/10">
            Showing initial FY SET rates. Detailed change-log entries appear
            here once mid-year overrides are recorded.
          </p>
        )}
      </section>
    </Can>
  );
}
