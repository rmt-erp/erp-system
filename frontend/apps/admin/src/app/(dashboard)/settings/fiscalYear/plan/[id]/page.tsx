"use client";

import { Suspense } from "react";
import { useParams, useRouter } from "next/navigation";
import { Can } from "@/components/can";
import { usePlanWizard } from "./hooks/use-plan-wizard";
import { WizardHeader } from "./components/WizardHeader";
import { StepIndicator } from "./components/StepIndicator";
import { StepYearDates } from "./components/steps/StepYearDates";
import { StepExchangeRates } from "./components/steps/StepExchangeRates";
import { StepFinancePolicy } from "./components/steps/StepFinancePolicy";
import { StepReview } from "./components/steps/StepReview";
import PlanFiscalYearLoading from "./components/loading";
import { AccessDeniedFallback } from "@/components/access-denied-dialog";

function LoadingSpinner() {
  return (
    <div className="flex items-center justify-center min-h-[60vh]">
      <div className="w-8 h-8 rounded-full border-4 border-primary border-t-transparent animate-spin" />
    </div>
  );
}

export default function PlanFiscalYearPage() {
  const { id } = useParams<{ id: string }>();

  return (
    <Can
      permissions={["fiscalYear.manage", "settings.manage"]}
      fallback={
        <div className="flex items-center justify-center min-h-[60vh]">
          <AccessDeniedFallback mode="inline" action="plan fiscal year" />
        </div>
      }
    >
      {/* Suspense boundary required for useSearchParams() in Next.js 14 */}
      <Suspense fallback={<LoadingSpinner />}>
        <PlanWizard id={id} />
      </Suspense>
    </Can>
  );
}

function PlanWizard({ id }: { id: string }) {
  const router = useRouter();
  const wizard = usePlanWizard(id);

  if (!wizard.hydrated || wizard.isLoadingInitial) {
    return <PlanFiscalYearLoading />;
  }

  return (
    <div className="min-h-screen bg-background">
      <WizardHeader
        fiscalYear={wizard.yearData.fiscalYear}
        step={wizard.step}
        totalSteps={4}
        isPending={wizard.isPending}
        isFirstStep={wizard.isFirstStep}
        isLastStep={wizard.isLastStep}
        editingPlannedFy={wizard.editingPlannedFy}
        canGoNext={wizard.canGoNext}
        onNext={wizard.handleNext}
        onBack={wizard.handleBack}
        onCancel={() => router.push("/settings/fiscalYear")}
      />

      <div className="max-w-5xl px-6 pb-4 mx-auto">
        <StepIndicator
          currentStep={wizard.step}
          onStepClick={(s) => s < wizard.step && wizard.setStep(s)}
        />
      </div>

      <main className="max-w-5xl px-6 py-8 mx-auto space-y-4">
        {wizard.step === 1 && (
          <StepYearDates data={wizard.yearData} onChange={wizard.setYearData} isActiveFy={wizard.isActiveFy} />
        )}
        {wizard.step === 2 && (
          <StepExchangeRates
            id={id}
            rates={wizard.rates}
            onChange={wizard.setRates}
            onSync={wizard.syncFromActiveFy}
            onReload={wizard.resetToSaved}
            isFetching={wizard.isFetchingRates}
            lastFetched={wizard.lastFetched}
          />
        )}
        {wizard.step === 3 && (
          <StepFinancePolicy data={wizard.policy} onChange={wizard.setPolicy} />
        )}
        {wizard.step === 4 && (
          <StepReview
            yearData={wizard.yearData}
            rates={wizard.rates}
            policy={wizard.policy}
            editingPlannedFy={wizard.editingPlannedFy}
            isPending={wizard.isPending}
            onSubmit={wizard.handleNext}
          />
        )}
      </main>
    </div>
  );
}