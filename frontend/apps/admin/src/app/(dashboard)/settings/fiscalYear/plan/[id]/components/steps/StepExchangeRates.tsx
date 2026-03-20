"use client";

import { ArrowLeftRight, RotateCcw, ArrowUp, ArrowDown } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { ExchangeRate } from "@travel-erp/types";

interface StepExchangeRatesProps {
  id: string;
  rates: ExchangeRate[];
  onChange: (rates: ExchangeRate[]) => void;
  onSync: () => void;
  onReload: () => void;
  isFetching: boolean;
  lastFetched?: Date | null;
}

export function StepExchangeRates({
  id, rates, onChange, onSync, onReload, isFetching, lastFetched,
}: StepExchangeRatesProps) {

  const getPctChange = (r: ExchangeRate) => {
    if (!r.previousRate) return 0;
    return ((r.rate - r.previousRate) / r.previousRate) * 100;
  };

  const updateRate = (idx: number, val: number) => {
    const updated = [...rates];
    updated[idx] = { ...updated[idx], rate: val };
    onChange(updated);
  };

  const toggleActive = (idx: number) => {
    const updated = [...rates];
    updated[idx] = { ...updated[idx], isActive: !updated[idx].isActive };
    onChange(updated);
  };

  const undoRate = (idx: number) => {
    const updated = [...rates];
    updated[idx] = { ...updated[idx], rate: updated[idx].previousRate };
    onChange(updated);
  };

  if (isFetching && rates.length === 0) {
    return (
      <div className="p-6 surface-panel">
        <div className="flex items-center justify-center py-12">
          <div className="w-6 h-6 rounded-full border-3 border-primary border-t-transparent animate-spin" />
          <span className="ml-3 text-sm text-muted-foreground">Loading exchange rates from database...</span>
        </div>
      </div>
    );
  }

  if (rates.length === 0) {
    return (
      <div className="p-6 surface-panel">
        <div className="flex flex-col items-center justify-center py-12 gap-3">
          <ArrowLeftRight className="w-8 h-8 text-muted-foreground/40" />
          <p className="text-sm text-muted-foreground">No currencies found. Please add currencies first.</p>
        </div>
      </div>
    );
  }

  const activeCount = rates.filter((r) => r.isActive).length;

  return (
    <div className="p-6 surface-panel">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 mb-5 border-b border-border">
        <div className="flex items-center gap-3">
          <ArrowLeftRight className="w-5 h-5 text-primary" />
          <div>
            <h2 className="text-base font-semibold text-foreground">Exchange Rates</h2>
            <p className="text-xs text-muted-foreground">
              {activeCount} of {rates.length} currencies enabled for this FY
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={onSync}
            disabled={isFetching}
            className="h-8 gap-2 text-foreground/80"
          >
            Sync from Active FY
          </Button>
          {id !== "new" && (
            <Button
              variant="outline"
              size="sm"
              onClick={onReload}
              disabled={isFetching}
              className="h-8 gap-2 text-foreground/80"
            >
              Reload Saved
            </Button>
          )}
        </div>
      </div>

      <div className="overflow-hidden border rounded-lg">
        <table className="w-full text-sm text-left">
          <thead className="text-xs uppercase bg-muted/50 text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-semibold w-[60px] text-center">Active</th>
              <th className="px-4 py-3 font-semibold">Currency</th>
              <th className="px-4 py-3 font-semibold text-right">Previous (NPR)</th>
              <th className="px-4 py-3 font-semibold text-center">Change (%)</th>
              <th className="px-4 py-3 font-semibold text-right w-[180px]">Planned (NPR)</th>
              <th className="px-4 py-3 font-semibold text-center w-[60px]">Undo</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rates.map((r, idx) => {
              const pct = getPctChange(r);
              const isSignificant = Math.abs(pct) > 5;
              const isPositive = pct >= 0;

              return (
                <tr
                  key={r.currencyId || r.code}
                  className={cn(
                    "transition-colors hover:bg-muted/30 relative",
                    !r.isActive && "opacity-40",
                    isSignificant && r.isActive && "before:absolute before:left-0 before:top-0 before:bottom-0 before:w-1 before:bg-amber-500"
                  )}
                >
                  <td className="px-4 py-4 text-center">
                    <Switch
                      checked={r.isActive}
                      onCheckedChange={() => toggleActive(idx)}
                    />
                  </td>
                  <td className="px-4 py-4">
                    <div className="flex items-center gap-3">
                      <span className="text-xl">{r.flag}</span>
                      <div>
                        <p className="font-medium text-foreground">{r.currency}</p>
                        <p className="text-[11px] text-muted-foreground">{r.code}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-4 text-right font-mono text-muted-foreground">
                    {r.previousRate?.toFixed(2) || "0.00"}
                  </td>
                  <td className="px-4 py-4 text-center">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                        isPositive
                          ? "bg-emerald-500/10 text-emerald-600"
                          : "bg-red-500/10 text-red-600"
                      )}
                    >
                      {isPositive ? <ArrowUp className="w-2 h-2" /> : <ArrowDown className="w-2 h-2" />}
                      {Math.abs(pct).toFixed(2)}%
                    </span>
                  </td>
                  <td className="px-4 py-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <Input
                        type="number"
                        step="0.0001"
                        value={r.rate}
                        onChange={(e) => updateRate(idx, parseFloat(e.target.value) || 0)}
                        className="h-8 text-right w-28 font-mono text-foreground"
                        disabled={!r.isActive}
                      />
                      <span className="text-[10px] text-muted-foreground">NPR</span>
                    </div>
                  </td>
                  <td className="px-4 py-4 text-center">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="w-8 h-8 rounded-full"
                      onClick={() => undoRate(idx)}
                      disabled={r.rate === r.previousRate || !r.isActive}
                      title="Undo"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {lastFetched && (
        <p className="mt-4 text-[11px] text-right text-muted-foreground">
          Last fetched: {lastFetched.toLocaleString()}
        </p>
      )}
    </div>
  );
}
