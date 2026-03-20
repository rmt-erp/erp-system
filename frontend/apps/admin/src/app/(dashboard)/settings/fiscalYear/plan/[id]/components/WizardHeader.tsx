"use client";

import { ChevronLeft, ChevronRight, Check, X, Loader2, FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface WizardHeaderProps {
  fiscalYear: string;
  step: number;
  totalSteps: number;
  isPending: boolean;
  isFirstStep: boolean;
  isLastStep: boolean;
  editingPlannedFy: boolean;
  canGoNext: boolean;
  onNext: () => void;
  onBack: () => void;
  onCancel: () => void;
}

export function WizardHeader({
  fiscalYear,
  step,
  totalSteps,
  isPending,
  isFirstStep,
  isLastStep,
  editingPlannedFy,
  canGoNext,
  onNext,
  onBack,
  onCancel,
}: WizardHeaderProps) {
  const nextButtonLabel = (() => {
    if (step < totalSteps) return "Next";
    if (editingPlannedFy) return "Keep in Planning";
    return `Create ${fiscalYear || "FY"}`;
  })();

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="max-w-5xl px-6 py-4 mx-auto">
        <div className="flex items-center justify-between gap-4">
          <div className="flex flex-col">
            <h1 className="text-lg font-bold tracking-tight text-foreground md:text-xl">
              {step === 4 ? "Review & Finish" : `Plan ${fiscalYear || "New Fiscal Year"}`}
            </h1>
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/60">
              Step {step} of {totalSteps}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={onCancel}
              className="px-3 h-9 text-muted-foreground hover:text-foreground"
            >
              <X className="w-4 h-4 mr-2" />
              Cancel
            </Button>
            
            <div className="w-px h-4 mx-1 bg-border" />

            {!isFirstStep && (
              <Button
                variant="outline"
                size="sm"
                onClick={onBack}
                disabled={isPending}
                className="px-3 h-9"
              >
                <ChevronLeft className="w-4 h-4 mr-1.5" />
                Back
              </Button>
            )}

            <Button
              size="sm"
              onClick={onNext}
              disabled={isPending || !canGoNext}
              className={cn(
                "h-9 px-5 font-bold transition-all shadow-sm",
                step === totalSteps && !editingPlannedFy
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white" 
                  : "bg-primary"
              )}
            >
              {isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : step === totalSteps && !editingPlannedFy ? (
                <Check className="w-4 h-4 mr-2" />
              ) : null}
              {nextButtonLabel}
              {step < totalSteps && !isPending && (
                <ChevronRight className="w-4 h-4 ml-2" />
              )}
            </Button>
          </div>
        </div>
      </div>
      
    </header>
  );
}
