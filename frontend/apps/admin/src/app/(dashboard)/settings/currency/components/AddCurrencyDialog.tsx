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

    const codeError = useMemo(() => {
        if (!normalizedCode) return null;
        if (!/^[A-Z]{3}$/.test(normalizedCode)) return "Must be exactly 3 letters (e.g. GBP).";
        if (existingCodes.includes(normalizedCode)) return "Code already exists.";
        return null;
    }, [existingCodes, normalizedCode]);

    const initialRateError = useMemo(() => {
        if (!form.initialRateToNpr.trim()) return null;
        if (!Number.isFinite(parsedInitialRate) || parsedInitialRate <= 0) return "Must be greater than 0.";
        return null;
    }, [form.initialRateToNpr, parsedInitialRate]);

    const canSubmit =
        Boolean(form.name.trim()) &&
        /^[A-Z]{3}$/.test(normalizedCode) &&
        !existingCodes.includes(normalizedCode) &&
        Number.isFinite(parsedInitialRate) &&
        parsedInitialRate > 0;

    return (
        <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
            <DialogContent className="sm:max-w-sm">
                <DialogHeader>
                    <DialogTitle>Add Currency</DialogTitle>
                    <DialogDescription className="text-xs">
                        NPR is the fixed base (1:1). Enter how many NPR equal 1 unit of the new currency.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-3 py-1">
                    <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                            <Label htmlFor="ac-name" className="text-xs text-muted-foreground">Name</Label>
                            <Input
                                id="ac-name"
                                placeholder="British Pound"
                                value={form.name}
                                onChange={(e) => onChange({ ...form, name: e.target.value })}
                                autoFocus
                            />
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="ac-code" className="text-xs text-muted-foreground">Code</Label>
                            <Input
                                id="ac-code"
                                placeholder="GBP"
                                value={form.code}
                                onChange={(e) => onChange({ ...form, code: e.target.value.toUpperCase() })}
                                maxLength={3}
                                className="font-mono uppercase"
                            />
                            {codeError && <p className="text-[10px] text-destructive">{codeError}</p>}
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="ac-rate" className="text-xs text-muted-foreground">
                            Initial Rate to NPR
                        </Label>
                        <Input
                            id="ac-rate"
                            type="number"
                            min="0.0001"
                            step="0.0001"
                            placeholder="172.0000"
                            value={form.initialRateToNpr}
                            onChange={(e) => onChange({ ...form, initialRateToNpr: e.target.value })}
                            className="font-mono"
                        />
                        {initialRateError ? (
                            <p className="text-[10px] text-destructive">{initialRateError}</p>
                        ) : normalizedCode && form.initialRateToNpr ? (
                            <p className="text-[10px] text-muted-foreground">
                                1 {normalizedCode} = {form.initialRateToNpr} NPR
                            </p>
                        ) : null}
                    </div>
                </div>

                <DialogFooter>
                    <Button variant="outline" size="sm" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button size="sm" onClick={onSubmit} disabled={!canSubmit || isSubmitting}>
                        {isSubmitting ? "Adding..." : "Add Currency"}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
