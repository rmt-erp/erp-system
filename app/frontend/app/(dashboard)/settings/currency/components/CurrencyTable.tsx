"use client";

import { memo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Can } from "@/components/can";
import { Lock, Plus } from "lucide-react";
import { CurrencyRow, type CurrencyTableRow } from "./CurrencyRow";
import type { ExchangeRateChangeLogDto } from "@/lib/api/currencyApi";

interface CurrencyTableProps {
  rows: CurrencyTableRow[];
  fiscalYearMode: "closed" | "active" | "planning";
  canEditRates: boolean;
  canToggleStatus: boolean;
  fiscalYearLabel: string;
  baseCurrencyCode: string;
  logsByCurrencyId: Map<string, ExchangeRateChangeLogDto[]>;
  onEditRate: (row: CurrencyTableRow) => void;
  onToggleStatus: (row: CurrencyTableRow) => void;
}

export const CurrencyTable = memo(function CurrencyTable({
  rows,
  fiscalYearMode,
  canEditRates,
  canToggleStatus,
  fiscalYearLabel,
  baseCurrencyCode,
  logsByCurrencyId,
  onEditRate,
  onToggleStatus,
}: CurrencyTableProps) {
  return (
    <section className="p-0 overflow-hidden surface-panel">
      {/* Table header */}
      <div className="flex items-center justify-between border-b border-border/70 bg-muted/30 px-5 py-3.5">
        <div>
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-foreground">
              Exchange Rates — {fiscalYearLabel}
            </p>
            {fiscalYearMode === "closed" && (
              <Badge variant="outline" className="text-[10px]">
                <Lock className="mr-1 h-2.5 w-2.5" /> Locked
              </Badge>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Base: {baseCurrencyCode} · 1 foreign unit = X {baseCurrencyCode} ·
            Hover a row to edit
          </p>
        </div>
        <Button variant="outline" size="sm" className="text-xs h-7" disabled>
          Base: {baseCurrencyCode}
        </Button>
      </div>

      {/* Rows */}
      <div>
        {rows.length === 0 ? (
          <div className="px-5 py-8 text-center text-sm text-muted-foreground">
            No currencies configured for this fiscal year.
          </div>
        ) : (
          rows.map((row) => (
            <CurrencyRow
              key={row.id}
              row={row}
              fiscalYearMode={fiscalYearMode}
              canEditRates={canEditRates}
              canToggleStatus={canToggleStatus}
              historyRows={logsByCurrencyId.get(row.id) ?? []}
              onEditRate={onEditRate}
              onToggleStatus={onToggleStatus}
            />
          ))
        )}
      </div>
    </section>
  );
});
