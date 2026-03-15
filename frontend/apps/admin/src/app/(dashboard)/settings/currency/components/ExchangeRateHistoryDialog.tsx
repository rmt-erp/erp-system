"use client";

import { Badge } from "@/components/ui/badge";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";

export type RateHistoryItem = {
    id: string;
    previousRate: number;
    newRate: number;
    reason: string;
    changedByName?: string;
    changedAt: string;
    type?: "fy_set" | "mid_year";
};

interface ExchangeRateHistoryDialogProps {
    open: boolean;
    currencyCode: string;
    history: RateHistoryItem[];
    isLoading: boolean;
    onClose: () => void;
}

function formatDateTime(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "-";

    return date.toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
    });
}

function formatRate(value: unknown): string {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return "-";
    return parsed.toFixed(4);
}

export function ExchangeRateHistoryDialog({
    open,
    currencyCode,
    history,
    isLoading,
    onClose,
}: ExchangeRateHistoryDialogProps) {
    return (
        <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
            <DialogContent className="sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Rate History - {currencyCode || "Currency"}</DialogTitle>
                    <DialogDescription>
                        Newest first. All overrides are stored in the audit log.
                    </DialogDescription>
                </DialogHeader>

                <div className="max-h-[60vh] space-y-3 overflow-y-auto pr-1">
                    {isLoading ? <p className="text-sm text-muted-foreground">Loading history...</p> : null}

                    {!isLoading && history.length === 0 ? (
                        <p className="text-sm text-muted-foreground">No rate history found for this fiscal year.</p>
                    ) : null}

                    {history.map((entry) => {
                        const mode = entry.type === "fy_set" ? "FY Set" : "Override";

                        return (
                            <article key={entry.id} className="rounded-lg border border-border/70 bg-muted/30 p-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-sm font-semibold text-foreground">
                                        {formatRate(entry.newRate)} NPR per {currencyCode}
                                    </p>
                                    <Badge variant="outline">{mode}</Badge>
                                </div>
                                <p className="mt-1 text-xs text-muted-foreground">
                                    {formatDateTime(entry.changedAt)} - {entry.changedByName || "Super Admin"}
                                </p>
                                {entry.reason ? (
                                    <p className="mt-2 text-sm text-muted-foreground">"{entry.reason}"</p>
                                ) : null}
                            </article>
                        );
                    })}
                </div>
            </DialogContent>
        </Dialog>
    );
}
