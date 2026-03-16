"use client";

import { memo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronUp } from "lucide-react";

export type CurrencyTableRow = {
    id: string;
    name: string;
    code: string;
    isActive: boolean;
    isBase: boolean;
    exchangeRateId?: string;
    currentRate?: number;
    previousRate?: number;
};

interface CurrencyRowProps {
    row: CurrencyTableRow;
    canManage: boolean;
    fiscalYearMode: "closed" | "active" | "planning";
    canEditRates: boolean;
    canToggleStatus: boolean;
    historyRows: Array<{
        id: string;
        previousRate: number;
        newRate: number;
        reason: string;
        changedByName?: string;
        changedAt: string;
        type?: "fy_set" | "mid_year";
    }>;
    onEditRate: (row: CurrencyTableRow) => void;
    onToggleStatus: (row: CurrencyTableRow) => void;
}

function getCurrencyFlag(code: string): string {
    const map: Record<string, string> = {
        GBP: "GB",
        USD: "US",
        EUR: "EU",
        AUD: "AU",
        INR: "IN",
        NPR: "NP",
        CNY: "CN",
    };

    return map[code] ?? code;
}

function formatChange(currentRate?: number, previousRate?: number): {
    label: string;
    tone: "positive" | "negative" | "neutral";
} {
    if (
        !currentRate ||
        !previousRate ||
        !Number.isFinite(currentRate) ||
        !Number.isFinite(previousRate) ||
        previousRate <= 0
    ) {
        return { label: "No previous FY", tone: "neutral" };
    }

    const pct = ((currentRate - previousRate) / previousRate) * 100;
    const absPct = Math.abs(pct).toFixed(1);

    if (pct > 0) return { label: `+${absPct}% ▲`, tone: "positive" };
    if (pct < 0) return { label: `-${absPct}% ▼`, tone: "negative" };
    return { label: "0.0%", tone: "neutral" };
}

function formatRate(value: unknown): string {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return "-";
    return parsed.toFixed(4);
}

export const CurrencyRow = memo(function CurrencyRow({
    row,
    canManage,
    fiscalYearMode,
    canEditRates,
    canToggleStatus,
    historyRows,
    onEditRate,
    onToggleStatus,
}: CurrencyRowProps) {
    const [expanded, setExpanded] = useState(false);
    const currentRateValue = Number(row.currentRate);
    const previousRateValue = Number(row.previousRate);
    const hasValidCurrentRate =
        Number.isFinite(currentRateValue) && currentRateValue > 0;

    const change = formatChange(
        hasValidCurrentRate ? currentRateValue : undefined,
        Number.isFinite(previousRateValue) ? previousRateValue : undefined,
    );
    const entryCount = historyRows.length || (hasValidCurrentRate ? 1 : 0);

    const latest = historyRows[0];
    const hasMidYearOverride = Boolean(
        latest && Number(latest.previousRate) !== Number(latest.newRate),
    );
    const isViewOnlyRow = !row.isActive;
    const canEditRateForRow =
        canManage &&
        canEditRates &&
        !row.isBase &&
        !isViewOnlyRow;
    const canDeactivateForRow =
        canManage && canToggleStatus && !row.isBase && row.isActive;
    const canActivateForRow =
        canManage && canToggleStatus && !row.isBase && !row.isActive;
    const rateActionLabel = row.exchangeRateId ? "Edit Rate" : "Set Rate";

    const formatWhen = (value: string) => {
        const d = new Date(value);
        if (Number.isNaN(d.getTime())) return "-";
        return d.toLocaleString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
        });
    };

    return (
        <div
            className={cn(
                "border-b border-border/70 ",
                !row.isActive && "border-l-2 border-l-amber-500 bg-amber-500/10",
            )}
        >
            <div className="group flex items-center gap-4 px-4 py-3.5 hover:bg-muted/30">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-muted text-[11px] font-semibold text-muted-foreground">
                    {getCurrencyFlag(row.code)}
                </div>

                <div className="min-w-[210px] flex-1">
                    <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-foreground">{row.name}</p>
                        {hasMidYearOverride ? (
                            <Badge variant="outline" className="text-[10px] border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                                Mid-year override
                            </Badge>
                        ) : null}
                        {row.isBase ? (
                            <Badge variant="outline" className="text-[10px]">
                                Base
                            </Badge>
                        ) : null}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                        {row.code} · {hasValidCurrentRate ? `1 ${row.code} = ${currentRateValue.toFixed(2)} NPR` : "No rate set"}
                    </p>
                    {entryCount > 0 ? (
                        <button
                            onClick={() => setExpanded((v) => !v)}
                            className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                        >
                            {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            {entryCount} rate {entryCount > 1 ? "entries" : "entry"}
                        </button>
                    ) : null}
                </div>

                <div className="min-w-[140px]">
                    <div className="px-3 py-2 text-right border rounded-md border-border/70 bg-card">
                        <p className="font-mono text-lg font-semibold text-foreground">
                            {hasValidCurrentRate ? currentRateValue.toFixed(2) : "-"}
                        </p>
                    </div>
                    <p className="mt-1 text-right text-[11px] text-muted-foreground">NPR per {row.code}</p>
                </div>

                <div className="min-w-[90px] text-sm">
                    <span
                        className={cn(
                            change.tone === "positive" && "text-emerald-600 dark:text-emerald-400",
                            change.tone === "negative" && "text-destructive",
                            change.tone === "neutral" && "text-muted-foreground",
                        )}
                    >
                        {change.label}
                    </span>
                </div>

                <div className="min-w-[90px]">
                    <Badge variant={row.isActive ? "default" : "secondary"}>
                        {row.isActive ? "Active" : "Inactive"}
                    </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 opacity-0 transition-opacity group-hover:opacity-100">
                    <Button
                        size="sm"
                        variant="outline"
                        onClick={() => onEditRate(row)}
                        disabled={!canEditRateForRow}
                        className="h-7 px-2.5 text-xs"
                    >
                        {rateActionLabel}
                    </Button>
                    <Button
                        size="sm"
                        variant={row.isActive ? "destructive" : "secondary"}
                        onClick={() => onToggleStatus(row)}
                        disabled={row.isActive ? !canDeactivateForRow : !canActivateForRow}
                        className="px-2 text-xs h-7"
                    >
                        {row.isActive ? "Deactivate" : "Activate"}
                    </Button>
                </div>
            </div>

            {expanded && historyRows.length > 0 ? (
                <div className="px-4 py-3 border-t border-border/70 bg-muted/20">
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                        Rate History - {row.code} - {historyRows.length} {historyRows.length > 1 ? "entries" : "entry"}
                    </p>
                    <div className="space-y-2">
                        {historyRows.map((entry, idx) => {
                            const isFySet = Number(entry.previousRate) === Number(entry.newRate);

                            return (
                                <div key={entry.id} className="flex items-start justify-between gap-3 rounded-md border border-border/70 bg-card px-3 py-2.5">
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <p className="font-mono text-sm font-semibold text-foreground">
                                                {formatRate(entry.newRate)} NPR per {row.code}
                                            </p>
                                            <Badge
                                                variant="outline"
                                                className={cn(
                                                    "text-[10px]",
                                                    isFySet
                                                        ? "border-primary/30 bg-primary/10 text-primary"
                                                        : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
                                                )}
                                            >
                                                {isFySet ? "FY SET" : "MID-YEAR OVERRIDE"}
                                            </Badge>
                                        </div>
                                        <p className="text-[11px] text-muted-foreground">
                                            {formatWhen(entry.changedAt)} · {entry.changedByName || "Super Admin"}
                                        </p>
                                        {entry.reason ? (
                                            <p className="text-[11px] italic text-muted-foreground">"{entry.reason}"</p>
                                        ) : null}
                                    </div>

                                    {idx === 0 ? (
                                        <Badge variant="outline" className="text-[10px] border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                                            Current
                                        </Badge>
                                    ) : null}
                                </div>
                            );
                        })}
                    </div>
                </div>
            ) : null}
        </div>
    );
});
