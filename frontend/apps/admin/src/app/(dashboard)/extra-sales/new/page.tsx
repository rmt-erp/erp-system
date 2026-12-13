"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery, type UseQueryResult } from "@tanstack/react-query";
import { ArrowLeft, Ban, Check, Loader2, Lock, PencilLine, ShieldCheck } from "lucide-react";
import { useAuthStore } from "@/store/auth.store";
import { useCanCreateExtraSale } from "@/hooks/use-can-create-extra-sale";
import { useIsSuperAdmin } from "@/hooks/use-is-super-admin";
import { extraSaleAmendmentsApi, type ExtraSaleAmendment } from "@/lib/api/extraSaleAmendmentsApi";
import { approvalStatusOf, extraSalesApi, type ExtraSale, type ExtraSaleFormLookups } from "@/lib/api/extraSalesApi";
import { StepOneForm } from "../components/StepOneForm";
import { StepThreeReview } from "../components/StepThreeReview";
import { StepTwoPax } from "../components/StepTwoPax";
import {
  emptyFormState,
  formFromExtraSale,
  prepareStepTwo,
  fmtDate,
  type ExtraSaleFormState,
} from "../components/form-types";

// ─────────────────────────────────────────────────────────────────────────────
// Create Extra Sale — 3 steps:
//   1. Details   2. Pax   3. Review → "Generate extra sales and verify"
// Only the Sales department and the Super Admin may open it.
//
// The same page is the VERIFICATION form: /extra-sales/new?verifyBooking=<id> (the "Proceed to verify" button of the
// verification task, and the notification link) loads the saved extra sale into the three steps, read-only, and step 3 ends
// with two buttons, "Decline" and "Approve". Only the Super Admin may decide.
//
// And it is the AMEND form: /extra-sales/new?amendId=<id> (the "Amend extra sales" button, once the Super Admin confirmed the
// amendment request) loads the saved extra sale into the same three steps, everything editable except the year and the QT
// booking, and step 3 ends with "Send for verification" — the extra sale only changes when the Super Admin approves.
// ─────────────────────────────────────────────────────────────────────────────

const STEPS = ["Details", "Pax", "Review"] as const;
const VERIFY_STEPS = ["Details", "Pax", "Approve"] as const;

function Stepper({ current, labels }: { current: number; labels: readonly string[] }) {
  return (
    <ol className="mb-5 flex items-center gap-2 text-xs">
      {labels.map((label, i) => {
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
            {i < labels.length - 1 && <span className="mx-1 h-px w-8 bg-slate-200" />}
          </li>
        );
      })}
    </ol>
  );
}

const BackLink = () => (
  <Link
    href="/extra-sales"
    className="mb-4 inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800"
  >
    <ArrowLeft className="h-4 w-4" /> Back to Extra Sales
  </Link>
);

/** The three steps. `verifySale` set = the Super Admin's verification (read-only, ends with "Decline" / "Approve"). */
function Wizard({
  initialForm,
  verifySale,
  lookups,
  amendment = null,
}: {
  initialForm: ExtraSaleFormState;
  verifySale: ExtraSale | null;
  lookups: UseQueryResult<ExtraSaleFormLookups>;
  /** Amending an approved extra sale (see the header comment). */
  amendment?: ExtraSaleAmendment | null;
}) {
  const verifying = !!verifySale;
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<ExtraSaleFormState>(initialForm);

  return (
    <div className="mx-auto max-w-4xl p-4 md:p-6">
      <BackLink />
      <h1 className="mb-4 text-lg font-bold text-slate-900">
        {verifySale ? `Approve Extra Sale ${verifySale.exNumber}` : amendment ? `Amend Extra Sale ${amendment.exNumber}` : "Create Extra Sale"}
      </h1>

      {amendment && (
        <div className="mb-4 flex items-start gap-2 rounded-md border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-orange-900">
          <PencilLine className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Everything is filled in as saved and can be edited, except the year and the QT booking. When you are done, press{" "}
            <strong>Send for verification</strong> on the last step — the extra sale only changes once the Super Admin approves it. If you change the
            services, the itinerary of this extra sale is replaced by the new one when it is approved.
          </span>
        </div>
      )}

      {verifySale &&
        (approvalStatusOf(verifySale) === "approved" ? (
          <div className="mb-4 flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              This extra sale is already approved
              {verifySale.verifiedByName ? ` by ${verifySale.verifiedByName}` : ""}
              {verifySale.verifiedAt ? ` on ${fmtDate(verifySale.verifiedAt)}` : ""}.
            </span>
          </div>
        ) : approvalStatusOf(verifySale) === "declined" ? (
          <div className="mb-4 flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            <Ban className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              This extra sale was declined
              {verifySale.declinedByName ? ` by ${verifySale.declinedByName}` : ""}
              {verifySale.declinedAt ? ` on ${fmtDate(verifySale.declinedAt)}` : ""}.
              {verifySale.declineReason ? ` Reason: ${verifySale.declineReason}` : ""}
            </span>
          </div>
        ) : (
          <div className="mb-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            <Lock className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Waiting for your approval. Go through the details below (they are shown as saved), then press{" "}
              <strong>Approve</strong> or <strong>Decline</strong> on the last step.
            </span>
          </div>
        ))}

      <Stepper current={step} labels={verifying ? VERIFY_STEPS : STEPS} />

      {step === 0 && (
        <StepOneForm
          form={form}
          setForm={setForm}
          lookups={lookups.data}
          lookupsLoading={lookups.isLoading}
          lookupsError={lookups.isError}
          readOnly={verifying}
          lockYearAndQt={!!amendment}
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
          readOnly={verifying}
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
          verifySale={verifySale}
          amendment={amendment}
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

function NewExtraSaleInner() {
  const hasHydrated = useAuthStore((s) => s._hasHydrated);
  const canCreate = useCanCreateExtraSale();
  const isSuperAdmin = useIsSuperAdmin();
  const verifyBookingId = useSearchParams()?.get("verifyBooking") ?? null;
  const verifyMode = !!verifyBookingId;
  const amendId = useSearchParams()?.get("amendId") ?? null;
  const amendMode = !verifyMode && !!amendId;
  const userId = useAuthStore((s) => s.user?.id ?? null);

  const lookups = useQuery({
    queryKey: ["extra-sales", "form-lookups"],
    queryFn: extraSalesApi.formLookups,
    enabled: verifyMode ? isSuperAdmin : canCreate,
    staleTime: 5 * 60 * 1000,
  });

  // Verification: the extra sale whose own (companion) booking the task / notification points to, plus the QT booking it is linked to.
  const toVerify = useQuery({
    queryKey: ["verify-extra-sale", verifyBookingId],
    enabled: verifyMode && isSuperAdmin,
    refetchOnWindowFocus: false,
    staleTime: 0,
    queryFn: async () => {
      const sale = await extraSalesApi.byExtraBooking(verifyBookingId as string);
      if (!sale) return null;
      const booking = sale.bookingId ? await extraSalesApi.bookingDetail(sale.bookingId).catch(() => null) : null;
      return { sale, booking };
    },
  });

  // Amending: the amendment (must be confirmed by the Super Admin), the extra sale it is about, and its QT booking.
  const toAmend = useQuery({
    queryKey: ["amend-extra-sale", amendId],
    enabled: amendMode && canCreate,
    refetchOnWindowFocus: false,
    staleTime: 0,
    retry: false,
    queryFn: async () => {
      const amendment = await extraSaleAmendmentsApi.getOne(amendId as string);
      const sale = amendment.extraBookingId ? await extraSalesApi.byExtraBooking(amendment.extraBookingId) : null;
      if (!sale) return null;
      const booking = sale.bookingId ? await extraSalesApi.bookingDetail(sale.bookingId).catch(() => null) : null;
      return { amendment, sale, booking };
    },
  });

  // Wait for the signed-in user to load so a Sales user never sees a "not allowed" flash.
  if (!hasHydrated) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    );
  }

  if (verifyMode) {
    if (!isSuperAdmin) {
      return (
        <div className="p-4 md:p-6">
          <BackLink />
          <h1 className="text-lg font-bold text-slate-900">Verify Extra Sale</h1>
          <p className="mt-2 text-sm text-slate-500">Only the Super Admin can verify extra sales.</p>
        </div>
      );
    }
    if (toVerify.isLoading) {
      return (
        <div className="flex items-center gap-2 p-6 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading the extra sale…
        </div>
      );
    }
    if (toVerify.isError || !toVerify.data) {
      return (
        <div className="p-4 md:p-6">
          <BackLink />
          <h1 className="text-lg font-bold text-slate-900">Verify Extra Sale</h1>
          <p className="mt-2 text-sm text-rose-600">Could not find or load this extra sale. It may have been removed.</p>
        </div>
      );
    }
    const { sale, booking } = toVerify.data;
    return (
      <Wizard
        key={sale.id}
        initialForm={formFromExtraSale(sale, booking)}
        verifySale={sale}
        lookups={lookups}
      />
    );
  }

  if (amendMode) {
    const Shell = ({ children }: { children: React.ReactNode }) => (
      <div className="p-4 md:p-6">
        <BackLink />
        <h1 className="text-lg font-bold text-slate-900">Amend Extra Sale</h1>
        {children}
      </div>
    );
    if (!canCreate) {
      return (
        <Shell>
          <p className="mt-2 text-sm text-slate-500">Only the Sales department and the Super Admin can amend extra sales.</p>
        </Shell>
      );
    }
    if (toAmend.isLoading) {
      return (
        <div className="flex items-center gap-2 p-6 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading the extra sale…
        </div>
      );
    }
    if (toAmend.isError || !toAmend.data) {
      return (
        <Shell>
          <p className="mt-2 text-sm text-rose-600">Could not find or load this amendment. It may have been removed.</p>
        </Shell>
      );
    }
    const { amendment, sale, booking } = toAmend.data;
    if (amendment.requestedBy !== userId && !isSuperAdmin) {
      return (
        <Shell>
          <p className="mt-2 text-sm text-slate-500">Only the person who asked for this amendment can edit the extra sale.</p>
        </Shell>
      );
    }
    if (amendment.status !== "approved") {
      const why: Record<string, string> = {
        pending: "The Super Admin has not confirmed this amendment request yet.",
        submitted: "This amendment was already sent for verification.",
        completed: "This amendment was already approved and applied.",
        declined: "This amendment request was declined.",
        rejected: "The edit of this amendment was declined.",
        cancelled: "This amendment request was withdrawn.",
      };
      return (
        <Shell>
          <p className="mt-2 text-sm text-slate-600">{why[amendment.status] ?? "This amendment cannot be edited."}</p>
        </Shell>
      );
    }
    if (sale.bookingId && !booking) {
      return (
        <Shell>
          <p className="mt-2 text-sm text-rose-600">The QT booking of this extra sale could not be loaded. Refresh the page and try again.</p>
        </Shell>
      );
    }
    if (!lookups.data && lookups.isLoading) {
      return (
        <div className="flex items-center gap-2 p-6 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </div>
      );
    }
    return (
      <Wizard
        key={amendment.id}
        initialForm={formFromExtraSale(sale, booking)}
        verifySale={null}
        lookups={lookups}
        amendment={amendment}
      />
    );
  }

  if (!canCreate) {
    return (
      <div className="p-4 md:p-6">
        <BackLink />
        <h1 className="text-lg font-bold text-slate-900">Create Extra Sale</h1>
        <p className="mt-2 text-sm text-slate-500">
          Only the Sales department and the Super Admin can create extra sales.
        </p>
      </div>
    );
  }

  return <Wizard initialForm={emptyFormState()} verifySale={null} lookups={lookups} />;
}

export default function NewExtraSalePage() {
  // useSearchParams needs a Suspense boundary so the page can still be built statically.
  return (
    <Suspense
      fallback={
        <div className="flex items-center gap-2 p-6 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </div>
      }
    >
      <NewExtraSaleInner />
    </Suspense>
  );
}