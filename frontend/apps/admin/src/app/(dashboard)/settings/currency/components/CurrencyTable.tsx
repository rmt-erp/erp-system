"use client";

import { memo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Lock } from "lucide-react";
import { CurrencyRow, type CurrencyTableRow } from "./CurrencyRow";
import type { ExchangeRateChangeLogDto } from "@/lib/api/currencyApi";

interface CurrencyTableProps {
  rows: CurrencyTableRow[];
  canManage: boolean;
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
  canManage,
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
      <div className="flex items-center justify-between border-b border-border/70 bg-muted/30 px-5 py-3.5">
        <div>
          <div className="flex items-center gap-2">
            <p className="text-sm font-semibold text-foreground">
              Exchange Rates - {fiscalYearLabel}
            </p>
            {fiscalYearMode === "closed" && (
              <Badge variant="outline" className="text-[10px]">
                <Lock className="mr-1 h-2.5 w-2.5" /> Locked
              </Badge>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Base: {baseCurrencyCode} - 1 foreign unit = X {baseCurrencyCode} -
            Rates are read-only - hover a row to override
          </p>
        </div>
        <Button variant="outline" size="sm" className="text-xs h-7">
          Base: {baseCurrencyCode}
        </Button>
      </div>

      <div>
        {rows.map((row) => (
          <CurrencyRow
            key={row.id}
            row={row}
            canManage={canManage}
            fiscalYearMode={fiscalYearMode}
            canEditRates={canEditRates}
            canToggleStatus={canToggleStatus}
            historyRows={logsByCurrencyId.get(row.id) ?? []}
            onEditRate={onEditRate}
            onToggleStatus={onToggleStatus}
          />
        ))}
      </div>
    </section>
  );
});
