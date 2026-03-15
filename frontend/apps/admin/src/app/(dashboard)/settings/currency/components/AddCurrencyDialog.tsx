"use client";

import { useMemo } from "react";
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
import { Switch } from "@/components/ui/switch";

export interface AddCurrencyForm {
    name: string;
    code: string;
    isBase: boolean;
    initialRateToNpr: string;
}

interface AddCurrencyDialogProps {
    open: boolean;
    existingCodes: string[];
    form: AddCurrencyForm;
    isSubmitting: boolean;
    onClose: () => void;
    onChange: (next: AddCurrencyForm) => void;
    onSubmit: () => void;
}

export function AddCurrencyDialog({
    open,
    existingCodes,
    form,
    isSubmitting,
    onClose,
    onChange,
    onSubmit,
}: AddCurrencyDialogProps) {
    const normalizedCode = form.code.trim().toUpperCase();
    const parsedInitialRate = Number(form.initialRateToNpr);
    const isBaseCurrency = form.isBase || normalizedCode === "NPR";

    const codeError = useMemo(() => {
        if (!normalizedCode) return "Currency code is required.";
        if (!/^[A-Z]{3}$/.test(normalizedCode)) return "Use exactly 3 letters, e.g. GBP.";
        if (existingCodes.includes(normalizedCode)) return "Code must be unique.";
        return null;
    }, [existingCodes, normalizedCode]);

    const initialRateError = useMemo(() => {
        if (isBaseCurrency) return null;
        if (!form.initialRateToNpr.trim()) return "Initial exchange rate is required.";
        if (!Number.isFinite(parsedInitialRate) || parsedInitialRate <= 0) {
            return "Initial rate must be greater than 0.";
        }
        return null;
    }, [form.initialRateToNpr, isBaseCurrency, parsedInitialRate]);

    const canSubmit =
        Boolean(form.name.trim()) && !codeError && !initialRateError;

    return (
        <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Add Currency</DialogTitle>
                    <DialogDescription>
                        Add a new currency to the system. Exchange rate can be set right after creation.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="currency-name">Currency Name</Label>
                        <Input
                            id="currency-name"
                            placeholder="British Pound"
                            value={form.name}
                            onChange={(e) => onChange({ ...form, name: e.target.value })}
                        />
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="currency-code">Currency Code</Label>
                        <Input
                            id="currency-code"
                            placeholder="GBP"
                            value={form.code}
                            onChange={(e) => onChange({ ...form, code: e.target.value.toUpperCase() })}
                            maxLength={3}
                        />
                        {codeError ? <p className="text-xs text-destructive">{codeError}</p> : null}
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="currency-initial-rate">Initial Rate to NPR</Label>
                        <Input
                            id="currency-initial-rate"
                            type="number"
                            min="0.0001"
                            step="0.0001"
                            placeholder="172.00"
                            value={isBaseCurrency ? "1" : form.initialRateToNpr}
                            disabled={isBaseCurrency}
                            onChange={(e) => onChange({ ...form, initialRateToNpr: e.target.value })}
                        />
                        {initialRateError ? (
                            <p className="text-xs text-destructive">{initialRateError}</p>
                        ) : (
                            <p className="text-xs text-muted-foreground">
                                This value is saved as the initial exchange-rate entry and logged.
                            </p>
                        )}
                    </div>

                    <div className="flex items-center justify-between rounded-lg border border-border/70 p-3">
                        <div>
                            <p className="text-sm font-medium text-foreground">Set as Base Currency</p>
                            <p className="text-xs text-muted-foreground">Base currency is usually NPR.</p>
                        </div>
                        <Switch
                            checked={form.isBase}
                            onCheckedChange={(checked) => onChange({ ...form, isBase: checked })}
                        />
                    </div>
                </div>

                <DialogFooter>
                    <Button variant="outline" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button onClick={onSubmit} disabled={!canSubmit || isSubmitting}>
                        {isSubmitting ? "Saving..." : "Create Currency"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
