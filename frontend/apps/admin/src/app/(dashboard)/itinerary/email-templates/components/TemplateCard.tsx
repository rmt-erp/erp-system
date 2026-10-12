"use client";

import { Pencil, Trash2, Star, MoreHorizontal } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { getDesignMeta } from "./DesignPicker";
import type { EmailTemplate } from "@/app/types/email";

function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function relativeTime(date: string): string {
  const diff = Date.now() - new Date(date).getTime();
  const m = Math.floor(diff / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

const CATEGORY_DOT: Record<string, string> = {
  general: "bg-slate-400",
  itinerary: "bg-indigo-500",
  booking: "bg-emerald-500",
  vendor_preliminary: "bg-sky-500",
  vendor_amendment: "bg-amber-500",
  vendor_final: "bg-teal-500",
};

interface TemplateCardProps {
  template: EmailTemplate;
  onEdit: () => void;
  onDelete: () => void;
  /** Whether the current user can edit/delete templates — hides the kebab
   * menu entirely when false rather than showing actions that would 403. */
  canManage?: boolean;
}

export function TemplateCard({ template, onEdit, onDelete, canManage = true }: TemplateCardProps) {
  const design = getDesignMeta(template.design);
  const preview = stripHtml(template.bodyHtml);
  const dot = CATEGORY_DOT[template.category] ?? CATEGORY_DOT.general;
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="relative flex flex-col overflow-hidden transition-all duration-300 border shadow-sm group rounded-2xl border-border/70 bg-card hover:shadow-xl hover:-translate-y-1">
      {/* ── Live thumbnail — a scaled-down mock of the actual rendered email
          (see renderDesignedEmailHtml on the backend), so the office can
          tell a template's look apart at a glance instead of reading a
          color name off a swatch dot. ─────────────────────────────────── */}
      <div className="p-3 pb-0 bg-muted/40">
        <div
          className="overflow-hidden border shadow-sm rounded-xl border-black/5"
          style={{ background: design.pageBg }}
        >
          {/* mock header banner */}
          <div
            className="flex items-center gap-1.5 px-3 py-2.5"
            style={{ background: `linear-gradient(135deg, ${design.headerFrom}, ${design.headerTo})` }}
          >
            <span className="flex gap-[3px]">
              <span className="w-[5px] h-[5px] rounded-full opacity-40" style={{ background: design.headerText }} />
              <span className="w-[5px] h-[5px] rounded-full opacity-40" style={{ background: design.headerText }} />
              <span className="w-[5px] h-[5px] rounded-full opacity-40" style={{ background: design.headerText }} />
            </span>
            <span
              className="text-[9px] font-bold tracking-wide truncate ml-0.5"
              style={{ color: design.headerText }}
            >
              {template.subject || "Untitled subject"}
            </span>
          </div>
          {/* accent divider */}
          <div className="h-[3px]" style={{ background: design.accent }} />
          {/* mock body — actual preview text, scaled small, so it still reads
              as "this template's content" and not just a placeholder skeleton */}
          <div className="px-3 py-2.5 space-y-1 bg-white">
            <p className="text-[8.5px] leading-[1.5] text-slate-500 line-clamp-3">
              {preview || "No content yet — click edit to write this template's body."}
            </p>
          </div>
        </div>

        {template.isDefault && (
          <span
            className="absolute inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50/95 px-2 py-0.5 text-[9.5px] font-bold text-amber-700 shadow-sm backdrop-blur-sm top-5 right-5"
            title="Default template for this category"
          >
            <Star size={9} className="fill-amber-500 text-amber-500" />
            Default
          </span>
        )}
      </div>

      {/* ── Details ──────────────────────────────────────────────────── */}
      <div className="flex flex-col flex-1 gap-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-[13px] font-bold leading-snug truncate text-foreground" title={template.name}>
              {template.name}
            </h3>
            <div className="flex items-center gap-1.5 mt-1">
              <span className={cn("h-1.5 w-1.5 rounded-full", dot)} aria-hidden />
              <span className="text-[10.5px] font-semibold capitalize text-muted-foreground">
                {template.category}
              </span>
              {template.placeholders?.length > 0 && (
                <>
                  <span className="text-muted-foreground/30">·</span>
                  <span className="text-[10.5px] text-muted-foreground">
                    {template.placeholders.length} placeholder{template.placeholders.length === 1 ? "" : "s"}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Kebab menu — keeps the card visually calm until the office
              actually wants to act on it, rather than two icon buttons
              always sitting in the corner. Hidden entirely for users who
              can't edit/delete templates — there's nothing for them to do. */}
          {canManage && (
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              onBlur={() => setTimeout(() => setMenuOpen(false), 120)}
              title="Template actions"
              className="flex items-center justify-center transition rounded-lg h-7 w-7 text-muted-foreground hover:bg-muted"
            >
              <MoreHorizontal size={15} />
            </button>
            {menuOpen && (
              <div className="absolute right-0 z-10 py-1 mt-1 bg-white border shadow-lg top-full w-36 rounded-xl border-border/70">
                <button
                  type="button"
                  onMouseDown={(e) => { e.preventDefault(); onEdit(); setMenuOpen(false); }}
                  className="flex items-center w-full gap-2 px-3 py-1.5 text-[12px] font-medium text-foreground hover:bg-muted/70"
                >
                  <Pencil size={12} /> Edit
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => { e.preventDefault(); onDelete(); setMenuOpen(false); }}
                  className="flex items-center w-full gap-2 px-3 py-1.5 text-[12px] font-medium text-destructive hover:bg-destructive/10"
                >
                  <Trash2 size={12} /> Delete
                </button>
              </div>
            )}
          </div>
          )}
        </div>

        <div className="flex items-center justify-between pt-2 mt-auto border-t border-border/60">
          <span className="text-[10px] font-medium text-muted-foreground/80">
            Updated {relativeTime(template.updatedAt ?? template.createdAt)}
          </span>
          <span className="text-[10px] font-medium text-muted-foreground/80">{design.label}</span>
        </div>
      </div>
    </div>
  );
}