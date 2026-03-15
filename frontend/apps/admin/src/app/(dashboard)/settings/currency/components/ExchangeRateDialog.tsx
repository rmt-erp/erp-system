"use client";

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

interface ExchangeRateDialogProps {
    open: boolean;
    currencyName: string;
    currencyCode: string;
    fiscalYearLabel: string;
    hasExistingRate: boolean;
    requiresReason: boolean;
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
    rateToNpr,
    reason,
    isSubmitting,
    onRateChange,
    onReasonChange,
    onClose,
    onSubmit,
}: ExchangeRateDialogProps) {
    const parsedRate = Number(rateToNpr);
    const rateIsValid = Number.isFinite(parsedRate) && parsedRate > 0;
    const reasonRequired = hasExistingRate && requiresReason;
    const reasonIsValid = !reasonRequired || reason.trim().length > 0;
    const title = hasExistingRate
        ? reasonRequired
            ? "Override Exchange Rate"
            : "Update Exchange Rate"
        : "Set Exchange Rate";

    return (
        <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                    <DialogDescription>
                        {currencyName} ({currencyCode}) · {fiscalYearLabel}
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <div className="space-y-2">
                        <Label>Currency</Label>
                        <Input value={`${currencyName} (${currencyCode})`} readOnly />
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="exchange-rate">Rate to NPR</Label>
                        <Input
                            id="exchange-rate"
                            type="number"
                            step="0.0001"
                            min="0.0001"
                            value={rateToNpr}
                            onChange={(e) => onRateChange(e.target.value)}
                            placeholder="172"
                        />
                    </div>

                    <div className="space-y-2">
                        <Label>Fiscal Year</Label>
                        <Input value={fiscalYearLabel} readOnly />
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="override-reason">
                            Reason {reasonRequired ? "(required for override)" : "(optional)"}
                        </Label>
                        <Input
                            id="override-reason"
                            value={reason}
                            onChange={(e) => onReasonChange(e.target.value)}
                            placeholder="Market fluctuation adjustment"
                        />
                    </div>
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button
                        onClick={onSubmit}
                        disabled={!rateIsValid || !reasonIsValid || isSubmitting}
                    >
                        {isSubmitting ? "Saving..." : reasonRequired ? "Save Override" : "Save Rate"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
