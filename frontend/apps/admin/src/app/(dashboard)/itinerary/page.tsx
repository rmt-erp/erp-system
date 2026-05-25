"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useFiscalYear } from "@/hooks/use-fiscal-year";
import {
  MapPin, Hash, Users, UserCheck,
  Loader2, ChevronRight, AlertCircle, Check,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { itineraryApi, CreateItineraryPayload } from "@/lib/api/itineraryApi";

// ── Types ─────────────────────────────────────────────────────────────────────

interface FormValues {
  title: string;
  destination: string;
  numberOfDays: string;
  groupSize: string;
  hasAgentPricing: "yes" | "no" | "";
}

interface FormErrors {
  title?: string;
  numberOfDays?: string;
  groupSize?: string;
  hasAgentPricing?: string;
}

// GIT = group size > 6, FIT = group size <= 6
function deriveGitFit(groupSize: string): "GIT" | "FIT" | null {
  const pax = parseInt(groupSize, 10);
  if (isNaN(pax) || pax < 1) return null;
  return pax > 6 ? "GIT" : "FIT";
}

// ── Validation ────────────────────────────────────────────────────────────────

function validate(values: FormValues): FormErrors {
  const errors: FormErrors = {};

  if (!values.title.trim()) {
    errors.title = "Title is required";
  } else if (values.title.trim().length < 3) {
    errors.title = "Title must be at least 3 characters";
  }

  const days = parseInt(values.numberOfDays, 10);
  if (!values.numberOfDays || isNaN(days)) {
    errors.numberOfDays = "Number of days is required";
  } else if (days < 1) {
    errors.numberOfDays = "Minimum 1 day required";
  } else if (days > 365) {
    errors.numberOfDays = "Maximum 365 days";
  }

  const pax = parseInt(values.groupSize, 10);
  if (!values.groupSize || isNaN(pax)) {
    errors.groupSize = "Group size is required";
  } else if (pax < 1) {
    errors.groupSize = "Minimum 1 person required";
  } else if (pax > 999) {
    errors.groupSize = "Maximum 999 persons";
  }

  if (!values.hasAgentPricing) {
    errors.hasAgentPricing = "Please select an option";
  }

  return errors;
}

// ── Select Option Component ───────────────────────────────────────────────────

function SelectOption({
  selected,
  label,
  description,
  onClick,
  colorActive = "blue",
}: {
  selected: boolean;
  label: string;
  description?: string;
  onClick: () => void;
  colorActive?: "blue" | "green" | "amber";
}) {
  const colorMap = {
    blue:  { border: "border-blue-500",  bg: "bg-blue-50",  dot: "border-blue-500 bg-blue-500",   text: "text-blue-700"  },
    green: { border: "border-green-500", bg: "bg-green-50", dot: "border-green-500 bg-green-500", text: "text-green-700" },
    amber: { border: "border-amber-500", bg: "bg-amber-50", dot: "border-amber-500 bg-amber-500", text: "text-amber-700" },
  };
  const c = colorMap[colorActive];

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "relative flex items-center gap-3 w-full px-4 py-3 rounded-xl border-2 text-left transition-all duration-150",
        selected
          ? `${c.border} ${c.bg}`
          : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
      )}
    >
      <div
        className={cn(
          "w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-all",
          selected ? c.dot : "border-slate-300"
        )}
      >
        {selected && <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />}
      </div>
      <div>
        <p className={cn("text-[13px] font-semibold", selected ? c.text : "text-slate-700")}>
          {label}
        </p>
        {description && (
          <p className="text-[11px] text-slate-400 mt-0.5">{description}</p>
        )}
      </div>
    </button>
  );
}

// ── Field Wrapper ─────────────────────────────────────────────────────────────

function Field({
  label,
  required,
  icon: Icon,
  error,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  icon?: React.ElementType;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-600 uppercase tracking-wide">
        {Icon && <Icon className="w-3.5 h-3.5 text-slate-400" />}
        {label}
        {required && <span className="text-red-400 ml-0.5">*</span>}
      </label>
      {children}
      {hint && !error && (
        <p className="text-[11px] text-slate-400">{hint}</p>
      )}
      {error && (
        <div className="flex items-center gap-1.5 text-[12px] text-red-500">
          <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
          {error}
        </div>
      )}
    </div>
  );
}

// ── GIT/FIT Display Badge ─────────────────────────────────────────────────────

function GitFitBadge({ type }: { type: "GIT" | "FIT" | null }) {
  if (!type) {
    return (
      <div className="flex items-center gap-2 px-4 py-3 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50">
        <div className="w-4 h-4 rounded-full border-2 border-slate-300" />
        <span className="text-[13px] text-slate-400">Auto-assigned from group size</span>
      </div>
    );
  }

  const isGit = type === "GIT";
  return (
    <div className={cn(
      "flex items-center gap-3 px-4 py-3 rounded-xl border-2 transition-all",
      isGit ? "border-green-500 bg-green-50" : "border-amber-500 bg-amber-50"
    )}>
      <div className={cn(
        "w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0",
        isGit ? "border-green-500 bg-green-500" : "border-amber-500 bg-amber-500"
      )}>
        <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />
      </div>
      <div className="flex-1">
        <p className={cn("text-[13px] font-bold", isGit ? "text-green-700" : "text-amber-700")}>
          {type}
          <span className={cn("ml-2 text-[11px] font-normal", isGit ? "text-green-600" : "text-amber-600")}>
            {isGit ? "Group > 6 pax — Group Inclusive Tour" : "Group ≤ 6 pax — Fully Independent Tour"}
          </span>
        </p>
      </div>
      <span className={cn(
        "text-[10px] font-bold px-2 py-0.5 rounded-full",
        isGit ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"
      )}>
        AUTO
      </span>
    </div>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function ItineraryCreatePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");

  const { selectedFyId } = useFiscalYear();

  const [values, setValues] = useState<FormValues>({
    title: "",
    destination: "",
    numberOfDays: "",
    groupSize: "",
    hasAgentPricing: "",
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(!!editId);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Load existing itinerary for edit mode
  useEffect(() => {
    if (!editId) return;
    itineraryApi.get(editId)
      .then((it) => {
        setValues({
          title: it.title,
          destination: it.destination ?? "",
          numberOfDays: String(it.numberOfDays ?? it.totalDays ?? 1),
          groupSize: String(it.groupSize ?? 1),
          hasAgentPricing: it.hasAgentPricing ? "yes" : "no",
        });
      })
      .catch(() => setSubmitError("Failed to load itinerary"))
      .finally(() => setInitialLoading(false));
  }, [editId]);

  // Validate on change (only for touched fields)
  useEffect(() => {
    const errs = validate(values);
    const visibleErrs: FormErrors = {};
    Object.keys(touched).forEach((k) => {
      if (errs[k as keyof FormErrors]) {
        visibleErrs[k as keyof FormErrors] = errs[k as keyof FormErrors];
      }
    });
    setErrors(visibleErrs);
  }, [values, touched]);

  const set = (key: keyof FormValues) => (val: string) => {
    setValues((p) => ({ ...p, [key]: val }));
    setTouched((p) => ({ ...p, [key]: true }));
  };

  const handleInputChange = (key: keyof FormValues) => (
    e: React.ChangeEvent<HTMLInputElement>
  ) => set(key)(e.target.value);

  const handleSubmit = async () => {
    const allTouched = Object.keys(values).reduce(
      (a, k) => ({ ...a, [k]: true }),
      {} as Record<string, boolean>
    );
    setTouched(allTouched);

    const errs = validate(values);
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setLoading(true);
    setSubmitError(null);

    const gitFit = deriveGitFit(values.groupSize);

    const payload: CreateItineraryPayload = {
      title: values.title.trim(),
      destination: values.destination.trim() || undefined,
      numberOfDays: parseInt(values.numberOfDays, 10),
      groupSize: parseInt(values.groupSize, 10),
      hasGitFitPricing: true,
      gitFitType: gitFit?.toLowerCase() as "git" | "fit" | "nett",
      hasAgentPricing: values.hasAgentPricing === "yes",
      fiscalYearId: selectedFyId ?? undefined,
    };

    try {
      if (editId) {
        await itineraryApi.update(editId, payload);
        router.push(`/itinerary/plan/${editId}`);
      } else {
        const created = await itineraryApi.create(payload);
        router.push(`/itinerary/plan/${created.id}`);
      }
    } catch (err: any) {
      setSubmitError(err?.message ?? "Something went wrong. Please try again.");
      setLoading(false);
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  if (initialLoading) {
    return (
      <div className="min-h-screen bg-[#f7f8fc] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-blue-500" />
      </div>
    );
  }

  const isEdit = !!editId;
  const formIsValid = Object.keys(validate(values)).length === 0;
  const gitFit = deriveGitFit(values.groupSize);

  return (
    <div className="min-h-screen bg-[#f7f8fc]">
      {/* Header */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-2xl mx-auto px-6 py-5">
          <div className="flex items-center gap-2 text-[12px] text-slate-400 mb-1">
            <button
              onClick={() => router.push("/itinerary/all")}
              className="hover:text-slate-700 transition-colors"
            >
              Itineraries
            </button>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="text-slate-700 font-medium">
              {isEdit ? "Edit Itinerary" : "New Itinerary"}
            </span>
          </div>
          <h1 className="text-[22px] font-bold text-slate-900 tracking-tight">
            {isEdit ? "Edit Itinerary" : "Create New Itinerary"}
          </h1>
          <p className="text-[13px] text-slate-400 mt-0.5">
            {isEdit
              ? "Update the itinerary details below"
              : "Fill in the details to start planning your trip"}
          </p>
        </div>
      </div>

      {/* Form */}
      <div className="max-w-2xl mx-auto px-6 py-8">
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="p-8 space-y-8">

            {/* Title */}
            <Field label="Dossier" required icon={MapPin} error={errors.title}>
              <input
                type="text"
                value={values.title}
                onChange={handleInputChange("title")}
                onBlur={() => setTouched((p) => ({ ...p, title: true }))}
                placeholder="e.g. Annapurna Base Camp Trek, 12 Days"
                className={cn(
                  "w-full h-11 px-4 rounded-xl border text-[14px] text-slate-800 placeholder:text-slate-400 focus:outline-none transition-colors",
                  errors.title
                    ? "border-red-300 bg-red-50 focus:border-red-400"
                    : "border-slate-200 bg-slate-50 focus:border-blue-400 focus:bg-white"
                )}
              />
            </Field>

            {/* Destination */}
            <Field label="Destination" icon={MapPin}>
              <input
                type="text"
                value={values.destination}
                onChange={handleInputChange("destination")}
                placeholder="e.g. Kathmandu, Nepal (optional)"
                className="w-full h-11 px-4 rounded-xl border border-slate-200 bg-slate-50 text-[14px] text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-400 focus:bg-white transition-colors"
              />
            </Field>

            {/* Number of Days + Group Size */}
            <div className="grid grid-cols-2 gap-4">
              <Field label="Number of Days" required icon={Hash} error={errors.numberOfDays}>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={values.numberOfDays}
                  onChange={handleInputChange("numberOfDays")}
                  onBlur={() => setTouched((p) => ({ ...p, numberOfDays: true }))}
                  placeholder="e.g. 7"
                  className={cn(
                    "w-full h-11 px-4 rounded-xl border text-[14px] text-slate-800 placeholder:text-slate-400 focus:outline-none transition-colors",
                    errors.numberOfDays
                      ? "border-red-300 bg-red-50 focus:border-red-400"
                      : "border-slate-200 bg-slate-50 focus:border-blue-400 focus:bg-white"
                  )}
                />
              </Field>

              <Field label="Group Size (PAX)" required icon={Users} error={errors.groupSize}>
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={values.groupSize}
                  onChange={handleInputChange("groupSize")}
                  onBlur={() => setTouched((p) => ({ ...p, groupSize: true }))}
                  placeholder="e.g. 10"
                  className={cn(
                    "w-full h-11 px-4 rounded-xl border text-[14px] text-slate-800 placeholder:text-slate-400 focus:outline-none transition-colors",
                    errors.groupSize
                      ? "border-red-300 bg-red-50 focus:border-red-400"
                      : "border-slate-200 bg-slate-50 focus:border-blue-400 focus:bg-white"
                  )}
                />
              </Field>
            </div>

            {/* GIT / FIT — auto-assigned display */}
            <Field
              label="GIT / FIT Type"
              hint={
                !gitFit
                  ? "Enter a valid group size — GIT or FIT will be auto-assigned"
                  : `Auto-assigned: ${parseInt(values.groupSize, 10)} pax ${gitFit === "GIT" ? "> 6 → GIT" : "≤ 6 → FIT"}`
              }
            >
              <GitFitBadge type={gitFit} />
            </Field>

            {/* Agent Pricing */}
            <Field label="Has Agent" required icon={UserCheck} error={errors.hasAgentPricing}>
              <div className="grid grid-cols-2 gap-3">
                <SelectOption
                  selected={values.hasAgentPricing === "yes"}
                  label="Yes"
                  description="Include agent pricing"
                  onClick={() => set("hasAgentPricing")("yes")}
                  colorActive="blue"
                />
                <SelectOption
                  selected={values.hasAgentPricing === "no"}
                  label="No"
                  description="No agent-specific pricing"
                  onClick={() => set("hasAgentPricing")("no")}
                  colorActive="blue"
                />
              </div>
            </Field>

            {/* Submit error */}
            {submitError && (
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-200">
                <AlertCircle className="w-4 h-4 text-red-500 mt-0.5 flex-shrink-0" />
                <p className="text-[13px] text-red-700">{submitError}</p>
              </div>
            )}

            {/* Submit */}
            <div className="pt-2">
              <button
                onClick={handleSubmit}
                disabled={loading}
                className={cn(
                  "w-full h-12 rounded-xl text-[14px] font-bold transition-all flex items-center justify-center gap-2",
                  formIsValid
                    ? "bg-blue-600 hover:bg-blue-700 text-white shadow-sm hover:shadow-md"
                    : "bg-slate-200 text-slate-400 cursor-not-allowed"
                )}
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {isEdit ? "Saving…" : "Creating…"}
                  </>
                ) : (
                  <>
                    {isEdit ? "Save Changes" : "Create & Start Planning"}
                    <ChevronRight className="w-4 h-4" />
                  </>
                )}
              </button>

              {isEdit && (
                <button
                  onClick={() => router.push(`/itinerary/plan/${editId}`)}
                  className="w-full mt-3 h-10 rounded-xl text-[13px] font-semibold text-slate-500 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        </div>

        <p className="text-[12px] text-slate-400 text-center mt-4">
          You can edit these settings at any time from the plan page.
        </p>
      </div>
    </div>
  );
}