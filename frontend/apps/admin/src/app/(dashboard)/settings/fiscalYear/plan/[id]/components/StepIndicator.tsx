"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

const STEPS = [
  { id: 1, label: "Year Dates" },
  { id: 2, label: "Exchange Rates" },
  { id: 3, label: "Finance Policy" },
  { id: 4, label: "Review" },
] as const;

interface StepIndicatorProps {
  currentStep: number;
  onStepClick: (step: number) => void;
}

export function StepIndicator({ currentStep, onStepClick }: StepIndicatorProps) {
  return (
    <div className="flex items-center justify-between w-full py-4 relative">
      <div className="absolute top-1/2 left-0 right-0 h-0.5 bg-muted -translate-y-1/2 z-0" />
      
      {STEPS.map((step) => {
        const isCompleted = currentStep > step.id;
        const isActive = currentStep === step.id;
        const isClickable = isCompleted;

        return (
          <div key={step.id} className="relative z-10 flex flex-col items-center gap-2 group">
            <button
              onClick={() => isClickable && onStepClick(step.id)}
              disabled={!isClickable}
              className={cn(
                "flex items-center justify-center w-8 h-8 rounded-full border-2 transition-all duration-300",
                isCompleted 
                  ? "bg-emerald-500 border-emerald-500 text-white" 
                  : isActive 
                  ? "bg-background border-primary text-primary ring-4 ring-primary/20 animate-pulse" 
                  : "bg-background border-muted text-muted-foreground cursor-not-allowed"
              )}
            >
              {isCompleted ? (
                <Check className="w-4 h-4 stroke-[3]" />
              ) : (
                <span className="text-xs font-bold">{step.id}</span>
              )}
            </button>
            <span className={cn(
              "text-[10px] font-bold uppercase tracking-wider transition-colors",
              isActive ? "text-primary" : "text-muted-foreground"
            )}>
              {step.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
