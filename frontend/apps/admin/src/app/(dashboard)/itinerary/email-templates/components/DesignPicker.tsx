"use client";

// Keep in sync with EMAIL_DESIGNS in the backend's mail/utils/email-design.utils.ts.
// This only lets the office pick which fixed visual shell (header banner,
// accent color, footer) wraps their template's content at send time — the
// content itself (subject/body) is authored separately in the rich text
// editor. Same list used for the little swatch dot in SendEmailModal.
export const EMAIL_DESIGNS = [
  {
    key: "classic", label: "Classic Navy", swatch: "#0F172A", accent: "#2563EB",
    pageBg: "#EEF2F7", headerFrom: "#0F172A", headerTo: "#1E293B", headerText: "#FFFFFF",
  },
  {
    key: "ocean", label: "Ocean Teal", swatch: "#0E7490", accent: "#0891B2",
    pageBg: "#ECFEFF", headerFrom: "#0E7490", headerTo: "#155E75", headerText: "#FFFFFF",
  },
  {
    key: "sunset", label: "Sunset Coral", swatch: "#EA580C", accent: "#F97316",
    pageBg: "#FFF7ED", headerFrom: "#EA580C", headerTo: "#C2410C", headerText: "#FFFFFF",
  },
  {
    key: "forest", label: "Forest Green", swatch: "#15803D", accent: "#16A34A",
    pageBg: "#F0FDF4", headerFrom: "#15803D", headerTo: "#166534", headerText: "#FFFFFF",
  },
  {
    key: "slate", label: "Minimal Slate", swatch: "#64748B", accent: "#475569",
    pageBg: "#F8FAFC", headerFrom: "#F8FAFC", headerTo: "#F1F5F9", headerText: "#0F172A",
  },
] as const;

export function getDesignMeta(key?: string | null) {
  return EMAIL_DESIGNS.find((d) => d.key === key) ?? EMAIL_DESIGNS[0];
}

interface DesignPickerProps {
  value: string;
  onChange: (key: string) => void;
}

export function DesignPicker({ value, onChange }: DesignPickerProps) {
  return (
    <div className="grid grid-cols-5 gap-2">
      {EMAIL_DESIGNS.map((d) => {
        const active = d.key === value;
        return (
          <button
            key={d.key}
            type="button"
            onClick={() => onChange(d.key)}
            title={d.label}
            className={`flex flex-col items-center gap-1.5 rounded-lg border p-2 transition ${
              active
                ? "border-primary ring-2 ring-primary/25 bg-primary/5"
                : "border-border/60 hover:border-ring/40 hover:bg-muted/40"
            }`}
          >
            <span
              aria-hidden
              className="w-full h-6 rounded-md"
              style={{ background: `linear-gradient(135deg, ${d.swatch}, ${d.accent})` }}
            />
            <span className="text-[10px] font-medium leading-tight text-center text-muted-foreground">
              {d.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}