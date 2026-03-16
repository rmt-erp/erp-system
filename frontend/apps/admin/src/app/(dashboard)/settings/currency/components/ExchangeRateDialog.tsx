"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertTriangle } from "lucide-react";

interface ExchangeRateDialogProps {
    open: boolean;
    currencyName: string;
    currencyCode: string;
    fiscalYearLabel: string;
    hasExistingRate: boolean;
    requiresReason: boolean;
    /** The actual current locked rate — used for delta preview in override mode. */
    initialRate?: number;
    rateToNpr: string;
    reason: string;
    isSubmitting: boolean;
    onRateChange: (value: string) => void;
    onReasonChange: (value: string) => void;
    onClose: () => void;
    onSubmit: () => void;
}

export function ExchangeRateDialog({
    open,
    currencyName,
    currencyCode,
    fiscalYearLabel,
    hasExistingRate,
    requiresReason,
    initialRate,
    rateToNpr,
    reason,
    isSubmitting,
    onRateChange,
    onReasonChange,
    onClose,
    onSubmit,
}: ExchangeRateDialogProps) {
    const [step, setStep] = useState<"edit" | "confirm">("edit");

    useEffect(() => {
        if (open) setStep("edit");
    }, [open]);

    const parsedRate = Number(rateToNpr);
    const rateIsValid = Number.isFinite(parsedRate) && parsedRate > 0;
    const reasonRequired = hasExistingRate && requiresReason;
    const reasonMinLength = 15;
    const reasonIsValid = !reasonRequired || reason.trim().length >= reasonMinLength;
    const canProceed = rateIsValid && reasonIsValid;

    const delta = useMemo(() => {
        if (!initialRate || !rateIsValid || initialRate <= 0) return null;
        const d = parsedRate - initialRate;
        const pct = (d / initialRate) * 100;
        return { d, pct };
    }, [parsedRate, rateIsValid, initialRate]);

    /* ── SET mode: no existing rate, simple 1-step ── */
    if (!hasExistingRate) {
        return (
            <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
                <DialogContent className="sm:max-w-sm">
                    <DialogHeader>
                        <DialogTitle>Set Rate &middot; {currencyCode}</DialogTitle>
                        <DialogDescription className="text-xs">
                            {currencyName} &middot; {fiscalYearLabel}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-3 py-1">
                        <div className="space-y-1.5">
                            <Label htmlFor="er-rate" className="text-xs text-muted-foreground">
                                NPR per 1 {currencyCode}
                            </Label>
                            <Input
                                id="er-rate"
                                type="number"
                                step="0.0001"
                                min="0.0001"
                                value={rateToNpr}
                                onChange={(e) => onRateChange(e.target.value)}
                                placeholder="172.0000"
                                className="font-mono"
                                autoFocus
                            />
                            {rateIsValid && (
                                <p className="text-[10px] text-muted-foreground">
                                    1 {currencyCode} = {parsedRate.toFixed(4)} NPR
                                </p>
                            )}
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="er-note" className="text-xs text-muted-foreground">
                                Note <span className="text-muted-foreground/50">(optional)</span>
                            </Label>
                            <textarea
                                id="er-note"
                                value={reason}
                                onChange={(e) => onReasonChange(e.target.value)}
                                placeholder="Source or reference..."
                                rows={2}
                                className="w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
                            />
                        </div>
                    </div>

                    <DialogFooter>
                        <Button variant="outline" size="sm" onClick={onClose}>
                            Cancel
                        </Button>
                        <Button size="sm" onClick={onSubmit} disabled={!rateIsValid || isSubmitting}>
                            {isSubmitting ? "Saving..." : "Set Rate"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        );
    }

    /* ── EDIT / OVERRIDE mode: has existing rate, 2-step ── */
    return (
        <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
            <DialogContent className="sm:max-w-md">
                <DialogHeader>
                    <DialogTitle className="text-base">
                        {step === "edit"
                            ? requiresReason
                                ? `Override Rate \u00b7 ${currencyCode}`
                                : `Edit Rate \u00b7 ${currencyCode}`
                            : "Confirm Change"}
                    </DialogTitle>
                    <DialogDescription className="text-xs">
                        {step === "edit"
                            ? `${currencyName} \u00b7 ${fiscalYearLabel}`
                            : "This entry will be permanently logged and cannot be removed."}
                    </DialogDescription>
                </DialogHeader>

                {step === "edit" ? (
                    <div className="space-y-4">
                        {requiresReason && (
                            <div className="flex items-start gap-2 rounded-md border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                <span>
                                    Mid-year overrides are <strong>permanently logged</strong>. Finance Manager will be notified.
                                </span>
                            </div>
                        )}

                        <div className="grid grid-cols-2 gap-3">
                            <div className="rounded-md border bg-muted/40 px-3 py-2.5 space-y-0.5">
                                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Current</p>
                                <p className="font-mono text-xl font-semibold text-foreground">
                                    {initialRate != null ? initialRate.toFixed(4) : "-"}
                                </p>
                                <p className="text-[10px] text-muted-foreground">NPR / {currencyCode}</p>
                            </div>

                            <div className="space-y-1">
                                <Label htmlFor="er-rate" className="text-[10px] uppercase tracking-wide text-muted-foreground">
                                    New Rate
                                </Label>
                                <Input
                                    id="er-rate"
                                    type="number"
                                    step="0.0001"
                                    min="0.0001"
                                    value={rateToNpr}
                                    onChange={(e) => onRateChange(e.target.value)}
                                    placeholder="172.0000"
                                    className="font-mono"
                                    autoFocus
                                />
                                {delta ? (
                                    <p className={`text-[10px] font-medium ${delta.d >= 0 ? "text-emerald-600" : "text-rose-500"}`}>
                                        {delta.d >= 0 ? "+" : ""}{delta.d.toFixed(4)}{" "}
                                        ({delta.pct >= 0 ? "+" : ""}{delta.pct.toFixed(2)}%)
                                    </p>
                                ) : (
                                    <p className="text-[10px] text-muted-foreground">Enter new rate to preview</p>
                                )}
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="er-reason" className="text-xs text-muted-foreground">
                                {reasonRequired ? (
                                    <>Reason <span className="text-destructive">*</span>{" "}
                                        <span className="text-muted-foreground/60">(min {reasonMinLength} chars)</span></>
                                ) : (
                                    <>Note <span className="text-muted-foreground/50">(optional)</span></>
                                )}
                            </Label>
                            <textarea
                                id="er-reason"
                                value={reason}
                                onChange={(e) => onReasonChange(e.target.value)}
                                placeholder={
                                    reasonRequired
                                        ? "e.g. NRB mid-rate adjustment effective 01 Mar 2025..."
                                        : "Optional note..."
                                }
                                rows={2}
                                className="w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
                            />
                            {reasonRequired && (
                                <p className="text-right text-[10px] text-muted-foreground">
                                    {reason.trim().length} / {reasonMinLength}
                                </p>
                            )}
                        </div>
                    </div>
                ) : (
                    <div className="rounded-md border bg-muted/30 p-3">
                        <div className="grid grid-cols-2 gap-y-2">
                            <span className="text-xs text-muted-foreground">Previous Rate</span>
                            <span className="text-right font-mono text-xs">
                                {initialRate != null ? initialRate.toFixed(4) : "-"} NPR
                            </span>
                            <span className="text-xs text-muted-foreground">New Rate</span>
                            <span className="text-right font-mono text-xs font-semibold text-emerald-700">
                                {parsedRate.toFixed(4)} NPR
                            </span>
                            {delta && (
                                <>
                                    <span className="text-xs text-muted-foreground">Change</span>
                                    <span className={`text-right text-xs font-medium ${delta.d >= 0 ? "text-emerald-600" : "text-rose-500"}`}>
                                        {delta.d >= 0 ? "+" : ""}{delta.d.toFixed(4)} ({delta.pct >= 0 ? "+" : ""}{delta.pct.toFixed(2)}%)
                                    </span>
                                </>
                            )}
                            {reason.trim() && (
                                <>
                                    <span className="text-xs text-muted-foreground">Reason</span>
                                    <span className="text-right text-xs break-all">{reason.trim()}</span>
                                </>
                            )}
                        </div>
                    </div>
                )}

                <DialogFooter>
                    {step === "confirm" ? (
                        <Button variant="outline" size="sm" onClick={() => setStep("edit")}>
                            Back
                        </Button>
                    ) : (
                        <Button variant="outline" size="sm" onClick={onClose}>
                            Cancel
                        </Button>
                    )}
                    <Button
                        size="sm"
                        onClick={
                            step === "edit"
                                ? () => { if (canProceed) setStep("confirm"); }
                                : onSubmit
                        }
                        disabled={!canProceed || isSubmitting}
                    >
                        {isSubmitting
                            ? "Saving..."
                            : step === "edit"
                                ? "Review \u2192"
                                : requiresReason
                                    ? "Confirm Override"
                                    : "Save Rate"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
