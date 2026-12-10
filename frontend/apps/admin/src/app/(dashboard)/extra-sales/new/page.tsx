"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, Loader2 } from "lucide-react";
import { useAuthStore } from "@/store/auth.store";
import { useCanCreateExtraSale } from "@/hooks/use-can-create-extra-sale";
import { extraSalesApi } from "@/lib/api/extraSalesApi";
import { StepOneForm } from "../components/StepOneForm";
import { StepThreeReview } from "../components/StepThreeReview";
import { StepTwoPax } from "../components/StepTwoPax";
import { emptyFormState, prepareStepTwo, type ExtraSaleFormState } from "../components/form-types";

// ─────────────────────────────────────────────────────────────────────────────
// Create Extra Sale — 3 steps:
//   1. Details   2. Pax (this phase)   3. Review & book (this phase)
// Only the Sales department and the Super Admin may open it.
// ─────────────────────────────────────────────────────────────────────────────

const STEPS = ["Details", "Pax", "Review"] as const;

function Stepper({ current }: { current: number }) {
  return (
    <ol className="mb-5 flex items-center gap-2 text-xs">
      {STEPS.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className="flex items-center gap-2">
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                done
                  ? "bg-emerald-500 text-white"
                  : active
                    ? "bg-orange-500 text-white"
                    : "bg-slate-100 text-slate-400"
              }`}
            >
              {done ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <span className={active ? "font-semibold text-slate-900" : "text-slate-500"}>{label}</span>
            {i < STEPS.length - 1 && <span className="mx-1 h-px w-8 bg-slate-200" />}
          </li>
        );
      })}
    </ol>
  );
}

export default function NewExtraSalePage() {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const canCreate = useCanCreateExtraSale();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<ExtraSaleFormState>(emptyFormState);

  const lookups = useQuery({
    queryKey: ["extra-sales", "form-lookups"],
    queryFn: extraSalesApi.formLookups,
    enabled: canCreate,
    staleTime: 5 * 60 * 1000,
  });

  const back = (
    <Link
      href="/extra-sales"
      className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800"
    >
      <ArrowLeft className="h-4 w-4" /> Back to Extra Sales
    </Link>
  );

  // Wait for the signed-in user to load so a Sales user never sees a "not allowed" flash.
  if (!hasHydrated) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    );
  }

  if (!canCreate) {
    return (
      <div className="p-4 md:p-6">
        {back}
        <h1 className="text-lg font-bold text-slate-900">Create Extra Sale</h1>
        <p className="mt-2 text-sm text-slate-500">
          Only the Sales department and the Super Admin can create extra sales.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl p-4 md:p-6">
      {back}
      <h1 className="mb-4 text-lg font-bold text-slate-900">Create Extra Sale</h1>
      <Stepper current={step} />

      {step === 0 && (
        <StepOneForm
          form={form}
          setForm={setForm}
          lookups={lookups.data}
          lookupsLoading={lookups.isLoading}
          lookupsError={lookups.isError}
          onProceed={() => {
            setForm((f) => prepareStepTwo(f));
            window.scrollTo({ top: 0 });
            setStep(1);
          }}
        />
      )}

      {step === 1 && (
        <StepTwoPax
          form={form}
          setForm={setForm}
          tourLeaders={lookups.data?.tourLeaders ?? []}
          tourLeadersLoading={lookups.isLoading}
          onBack={() => setStep(0)}
          onProceed={() => {
            window.scrollTo({ top: 0 });
            setStep(2);
          }}
        />
      )}

      {step === 2 && (
        <StepThreeReview
          form={form}
          brands={lookups.data?.brands ?? []}
          onEditStep={(n) => {
            window.scrollTo({ top: 0 });
            setStep(n);
          }}
          onBack={() => setStep(1)}
        />
      )}
    </div>
  );
}