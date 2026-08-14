"use client";

// SendEmailModal — the "Send Email" button on the itinerary Plan page opens
// this instead of firing the email immediately. It lets the office review
// and edit everything (recipients, subject, body) and switch between saved
// templates before anything actually goes out, mirroring a normal email
// client's "compose" screen. The attached PDF is rendered server-side at
// send time from the live itinerary — this modal just lets the office pick
// which detail level (Short/Full) gets attached, defaulting to Short.

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  X, Send, Loader2, FileText, Check, AlertCircle, Sparkles,
  ChevronDown, Mail, Paperclip,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { itineraryApi, AI_TONE_OPTIONS, DEFAULT_AI_TONE, type AiTone } from "@/lib/api/itineraryApi";
import type { EmailTemplate, ItineraryEmailPreview } from "@/app/types/email";

// CKEditor touches `window` on mount — must be client-only, no SSR.
const RichTextEditor = dynamic(
  () => import("@/app/(dashboard)/bookings/components/RichTextEditor").then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div style={{ minHeight: 220, display: "flex", alignItems: "center", justifyContent: "center", color: "#94A3B8", fontSize: 12 }}>
        Loading editor…
      </div>
    ),
  },
);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Keep in sync with EMAIL_DESIGNS in the backend's mail/utils/email-design.util.ts —
// used only to render the little color dot in the template dropdown so the
// office can see at a glance which look a template will apply.
const DESIGN_SWATCHES: Record<string, { color: string; label: string }> = {
  classic: { color: "#0F172A", label: "Classic Navy" },
  ocean: { color: "#0E7490", label: "Ocean Teal" },
  sunset: { color: "#EA580C", label: "Sunset Coral" },
  forest: { color: "#15803D", label: "Forest Green" },
  slate: { color: "#64748B", label: "Minimal Slate" },
};

// ── Tone groups — purely a presentation grouping for the tone popover below,
// so 17 options read as a handful of scannable clusters instead of one long
// list. Any AI_TONE_OPTIONS value not named here still renders, under
// "Other" (see buildToneGroups) — adding a tone in itineraryApi.ts never
// breaks this UI, it just goes ungrouped until this map is updated. ────────
const TONE_GROUP_ORDER: { label: string; values: AiTone[] }[] = [
  { label: "Professional", values: ["formal", "semi-formal", "professional", "confident", "respectful"] as AiTone[] },
  { label: "Warm", values: ["friendly", "polite", "empathetic", "customer-service", "humble", "enthusiastic", "encouraging"] as AiTone[] },
  { label: "Direct & tactful", values: ["neutral", "diplomatic", "persuasive"] as AiTone[] },
  { label: "Indirect", values: ["passive", "passive-aggressive"] as AiTone[] },
];

function buildToneGroups() {
  const byValue = new Map(AI_TONE_OPTIONS.map((o) => [o.value, o]));
  const used = new Set<string>();
  const groups = TONE_GROUP_ORDER.map((g) => ({
    label: g.label,
    options: g.values.map((v) => byValue.get(v)).filter((o): o is (typeof AI_TONE_OPTIONS)[number] => {
      if (!o) return false;
      used.add(o.value);
      return true;
    }),
  })).filter((g) => g.options.length > 0);
  const rest = AI_TONE_OPTIONS.filter((o) => !used.has(o.value));
  if (rest.length) groups.push({ label: "Other", options: rest });
  return groups;
}
const TONE_GROUPS = buildToneGroups();

// ── Tone popover — replaces a cramped 128px native <select> stuffed with 17
// long label+description pairs. A pill trigger opens a grouped grid; the
// description for whichever tone is focused/hovered surfaces in one fixed
// line at the bottom rather than repeating under every option. ────────────
function ToneSelector({
  value, onChange, disabled,
}: {
  value: AiTone;
  onChange: (tone: AiTone) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [previewTone, setPreviewTone] = useState<AiTone | null>(null);
  const selected = AI_TONE_OPTIONS.find((o) => o.value === value);
  const shown = AI_TONE_OPTIONS.find((o) => o.value === (previewTone ?? value));

  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setPreviewTone(null); }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          title="Tone the AI writes the template content in"
          className="h-8 shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-violet-200 bg-gradient-to-b from-violet-50 to-violet-100/60 pl-2.5 pr-2 text-xs font-semibold text-violet-700 shadow-sm transition hover:border-violet-300 hover:from-violet-100 hover:to-violet-100 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Sparkles className="w-3 h-3 shrink-0" />
          <span className="max-w-[92px] truncate">{selected?.label ?? "Tone"}</span>
          <ChevronDown className="w-3 h-3 shrink-0 opacity-60" />
        </button>
      </PopoverTrigger>
      {/* z-[300]: same reasoning as SelectContent above — this modal is a
          fixed-position overlay at zIndex 200, and Radix's Popover portals
          to document.body with only the default z-50, rendering *behind*
          it (mounted but invisible/unclickable). This is why the tone
          picker looked "stuck" — it was opening, just underneath the modal. */}
      <PopoverContent className="z-[300] w-[360px] p-0" align="end">
        <div className="flex items-center gap-1.5 px-3.5 pt-3 pb-2.5 border-b border-slate-100">
          <Sparkles className="w-3.5 h-3.5 text-violet-500" />
          <span className="text-[12.5px] font-bold text-slate-800">AI writing tone</span>
          <span className="ml-auto text-[10px] font-medium text-slate-400">{AI_TONE_OPTIONS.length} styles</span>
        </div>

        <div className="max-h-[300px] overflow-y-auto px-3.5 py-3 flex flex-col gap-3">
          {TONE_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                {group.label}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {group.options.map((option) => {
                  const isActive = option.value === value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onMouseEnter={() => setPreviewTone(option.value)}
                      onMouseLeave={() => setPreviewTone(null)}
                      onFocus={() => setPreviewTone(option.value)}
                      onBlur={() => setPreviewTone(null)}
                      onClick={() => { onChange(option.value); setOpen(false); }}
                      className={
                        isActive
                          ? "px-2.5 py-1 rounded-full text-[11.5px] font-semibold bg-[#4F46E5] text-white shadow-sm transition"
                          : "px-2.5 py-1 rounded-full text-[11.5px] font-medium bg-slate-50 text-slate-600 border border-slate-200 transition hover:border-violet-300 hover:bg-violet-50 hover:text-violet-700"
                      }
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="px-3.5 py-2.5 border-t border-slate-100 bg-slate-50/70 rounded-b-xl">
          <div className="flex items-baseline gap-1.5">
            <span className="text-[11px] font-bold text-slate-700">{shown?.label}</span>
            <span className="text-[11px] text-slate-500">{shown?.description}</span>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ── Chip input for To / Reply-To — type an address, hit Enter/comma/Tab or
// blur to add it as a chip. Invalid addresses are rejected inline rather
// than silently dropped, so a typo doesn't just vanish. ──────────────────
function EmailChipsInput({
  label, values, onChange, placeholder, singleValue,
}: {
  label: string;
  values: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
  /** Reply-To only ever needs one address — Enter replaces instead of appending. */
  singleValue?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);

  const commit = () => {
    const val = draft.trim().replace(/,$/, "");
    if (!val) return;
    if (!EMAIL_RE.test(val)) {
      setError(`"${val}" doesn't look like a valid email`);
      return;
    }
    setError(null);
    if (singleValue) {
      onChange([val]);
    } else if (!values.some((v) => v.toLowerCase() === val.toLowerCase())) {
      onChange([...values, val]);
    }
    setDraft("");
  };

  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 14, padding: "11px 0", borderBottom: "1px solid #F1F5F9" }}>
      <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.3, textTransform: "uppercase", color: "#94A3B8", width: 76, flexShrink: 0, paddingTop: 6 }}>{label}</label>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          {values.map((v) => (
            <span
              key={v}
              style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 9px", borderRadius: 20, background: "#EEF2FF", color: "#4338CA", fontSize: 12, fontWeight: 600, border: "1px solid #E0E7FF" }}
            >
              {v}
              <button
                onClick={() => onChange(values.filter((x) => x !== v))}
                style={{ background: "none", border: "none", cursor: "pointer", color: "#818CF8", display: "flex", padding: 0, lineHeight: 1 }}
              >
                <X size={11} />
              </button>
            </span>
          ))}
          <input
            value={draft}
            onChange={(e) => { setDraft(e.target.value); if (error) setError(null); }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === "," || e.key === "Tab") {
                if (draft.trim()) { e.preventDefault(); commit(); }
              } else if (e.key === "Backspace" && !draft && values.length) {
                onChange(values.slice(0, -1));
              }
            }}
            onBlur={() => { if (draft.trim()) commit(); }}
            placeholder={values.length ? "" : placeholder}
            style={{ flex: 1, minWidth: 140, border: "none", outline: "none", fontSize: 13, color: "#0F172A", padding: "4px 2px", background: "none" }}
          />
        </div>
        {error && (
          <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 4, fontSize: 11, color: "#DC2626" }}>
            <AlertCircle size={11} /> {error}
          </div>
        )}
      </div>
    </div>
  );
}

interface SendEmailModalProps {
  itineraryId: string;
  itineraryTitle: string;
  onClose: () => void;
  onSent: (sentTo: string[]) => void;
}

export function SendEmailModal({ itineraryId, itineraryTitle, onClose, onSent }: SendEmailModalProps) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [to, setTo] = useState<string[]>([]);
  const [cc, setCc] = useState<string[]>([]);
  const [replyTo, setReplyTo] = useState<string[]>([]);
  const [subject, setSubject] = useState("");
  const [bodyHtml, setBodyHtml] = useState("");
  const [attachmentFilename, setAttachmentFilename] = useState<string>(`${itineraryTitle}-itinerary.pdf`);
  const [showCc, setShowCc] = useState(false);

  // Which detail level of the itinerary PDF gets attached — the office can
  // switch this in the "Attachment" section below (see the toggle next to
  // the file chip). Short Detail is selected by default (the bare-facts
  // quotation format this modal always sent before this control existed);
  // Full Detail renders the same narrative document as "Regenerate from
  // Itinerary → Full Detail" on the Edit PDF page. Whichever is selected at
  // send time is rendered fresh from the live itinerary server-side — see
  // ItineraryService#sendPlanEmail.
  const [pdfDetailLevel, setPdfDetailLevel] = useState<"full" | "short">("short");

  // Tone ChatGPT writes the AI-generated template copy in — picked from the
  // popover next to Template, and re-applied to whichever template is
  // currently selected any time it changes (see handleToneChange below).
  const [aiTone, setAiTone] = useState<AiTone>(DEFAULT_AI_TONE);
  // True while ChatGPT is generating fresh copy for the selected template.
  const [aiGenerating, setAiGenerating] = useState(false);
  // Set only if the AI call itself failed — the template's own static
  // copy is left in place as a fallback, so this is just a heads-up.
  const [aiError, setAiError] = useState<string | null>(null);

  // Guards against applying a stale template/tone switch after the request
  // resolves (e.g. the user clicked two templates, or changed tone twice,
  // in quick succession).
  const lastAppliedTemplateRequest = useRef(0);

  useEffect(() => {
    let cancelled = false;
    itineraryApi.getEmailPreview(itineraryId)
      .then((preview: ItineraryEmailPreview) => {
        if (cancelled) return;
        setTo(preview.to);
        setSubject(preview.subject);
        setBodyHtml(preview.bodyHtml);
        setReplyTo(preview.replyTo ? [preview.replyTo] : []);
        setAttachmentFilename(preview.attachmentFilename);
        setTemplates(preview.templates);
        setTemplateId(preview.templateId);
      })
      .catch((e: any) => { if (!cancelled) setLoadError(e?.response?.data?.message ?? e?.message ?? "Failed to load email preview"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [itineraryId]);

  const selectedTemplate = useMemo(() => templates.find((t) => t.id === templateId) ?? null, [templates, templateId]);

  // Merge fields are already resolved server-side for the *default*
  // template (see getSendEmailPreview); switching client-side to another
  // template just substitutes the itinerary title, which covers the vast
  // majority of templates without another round trip.
  const withItineraryTitle = (text: string) => text.replace(/\{\{\s*itineraryTitle\s*\}\}/g, itineraryTitle);

  /**
   * Runs the template's body through the same "Generate with AI" ChatGPT
   * rephrase used on the itinerary PDF editor (Settings → AI Integration
   * for the API key), in the given tone, so the email content is fresh and
   * professionally worded every time instead of the same static template
   * text. The template's own copy is applied immediately as a fallback —
   * so the modal is never left blank — and is silently kept in place if
   * the AI call fails.
   */
  const generateFromTemplate = async (tpl: EmailTemplate, tone: AiTone, requestId: number) => {
    const fallbackSubject = withItineraryTitle(tpl.subject);
    const fallbackBody = withItineraryTitle(tpl.bodyHtml);

    if (requestId !== lastAppliedTemplateRequest.current) return;
    setSubject(fallbackSubject);
    setBodyHtml(fallbackBody);
    setAiError(null);
    setAiGenerating(true);

    try {
      const generated = await itineraryApi.aiRephraseBody(itineraryId, fallbackBody, 'full', tone, 'compose');
      if (requestId === lastAppliedTemplateRequest.current) setBodyHtml(generated);
    } catch (e: any) {
      if (requestId === lastAppliedTemplateRequest.current) {
        setAiError(
          e?.response?.data?.message ?? e?.message ??
            "Couldn't generate AI content for this template — using its default wording instead.",
        );
      }
    } finally {
      if (requestId === lastAppliedTemplateRequest.current) setAiGenerating(false);
    }
  };

  const applyTemplate = (id: string) => {
    const tpl = templates.find((t) => t.id === id);
    if (!tpl) return;
    const requestId = ++lastAppliedTemplateRequest.current;
    setTemplateId(id);
    generateFromTemplate(tpl, aiTone, requestId);
  };

  // Changing tone re-generates the *currently selected* template's content
  // in the new tone — there's no separate "regenerate" button, picking a
  // tone is enough (mirrors the itinerary PDF editor's tone dropdown).
  const handleToneChange = (tone: AiTone) => {
    setAiTone(tone);
    if (!selectedTemplate) return;
    const requestId = ++lastAppliedTemplateRequest.current;
    generateFromTemplate(selectedTemplate, tone, requestId);
  };

  const canSend = to.length > 0 && subject.trim().length > 0 && !sending && !aiGenerating;

  const handleSend = async () => {
    if (!canSend) return;
    setSending(true);
    setSendError(null);
    try {
      const res = await itineraryApi.sendPlanEmail(itineraryId, {
        to,
        cc: cc.length ? cc : undefined,
        replyTo: replyTo[0],
        subject: subject.trim(),
        bodyHtml,
        templateId: templateId ?? undefined,
        pdfDetailLevel,
      });
      onSent(res.sentTo);
    } catch (e: any) {
      setSendError(e?.response?.data?.message ?? e?.message ?? "Failed to send email");
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(15,23,42,0.55)", backdropFilter: "blur(2px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{ width: "100%", maxWidth: 740, maxHeight: "90vh", background: "#fff", borderRadius: 18, boxShadow: "0 24px 70px rgba(2,6,23,0.35)", display: "flex", flexDirection: "column", overflow: "hidden", border: "1px solid rgba(255,255,255,0.08)" }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 22px", background: "linear-gradient(135deg, #0F172A 0%, #1E293B 100%)", color: "#fff" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <div style={{ width: 30, height: 30, borderRadius: 9, background: "rgba(255,255,255,0.1)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <Mail size={15} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, lineHeight: 1.2 }}>Send itinerary email</div>
              <div style={{ fontSize: 11, fontWeight: 500, color: "rgba(255,255,255,0.55)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{itineraryTitle}</div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            <button
              onClick={handleSend}
              disabled={!canSend}
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 15px", borderRadius: 9, border: "none", background: canSend ? "#4F46E5" : "rgba(255,255,255,0.12)", color: canSend ? "#fff" : "rgba(255,255,255,0.4)", fontSize: 12.5, fontWeight: 700, cursor: canSend ? "pointer" : "not-allowed", boxShadow: canSend ? "0 4px 14px rgba(79,70,229,0.45)" : "none", transition: "background 0.15s" }}
            >
              {sending ? <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} /> : <Send size={13} />}
              Send email
            </button>
            <button onClick={onClose} style={{ width: 28, height: 28, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 8, background: "rgba(255,255,255,0.08)", border: "none", color: "rgba(255,255,255,0.75)", cursor: "pointer" }}>
              <X size={16} />
            </button>
          </div>
        </div>

        {loading ? (
          <div style={{ padding: 60, display: "flex", flexDirection: "column", alignItems: "center", gap: 10, color: "#94A3B8" }}>
            <Loader2 size={22} style={{ animation: "spin 1s linear infinite" }} />
            <span style={{ fontSize: 13 }}>Preparing email…</span>
          </div>
        ) : loadError ? (
          <div style={{ padding: 40, display: "flex", flexDirection: "column", alignItems: "center", gap: 8, color: "#DC2626", textAlign: "center" }}>
            <AlertCircle size={22} />
            <span style={{ fontSize: 13, fontWeight: 600 }}>{loadError}</span>
          </div>
        ) : (
          <div style={{ overflowY: "auto", flex: 1 }}>
            <div style={{ padding: "4px 22px 0" }}>
              {/* Template */}
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 0", borderBottom: "1px solid #F1F5F9" }}>
                <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.3, textTransform: "uppercase", color: "#94A3B8", width: 76, flexShrink: 0 }}>Template</label>
                <Select value={templateId ?? undefined} onValueChange={applyTemplate}>
                  <SelectTrigger className="h-8 flex-1 text-xs rounded-lg border-slate-200 shadow-none">
                    <SelectValue placeholder="Choose a template…" />
                  </SelectTrigger>
                  {/* z-[300]: this modal itself is a fixed-position overlay at
                      zIndex 200 (see the wrapping div below). Radix's
                      SelectContent portals to document.body with only the
                      default z-50, which renders *behind* that overlay — the
                      dropdown was mounting but invisible/unclickable underneath
                      the modal card. Bumping it above 200 fixes that. */}
                  <SelectContent className="z-[300]">
                    {templates.map((t) => (
                      <SelectItem key={t.id} value={t.id} className="text-xs">
                        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span
                            aria-hidden
                            style={{ width: 8, height: 8, borderRadius: "50%", background: DESIGN_SWATCHES[t.design]?.color ?? "#94A3B8", flexShrink: 0 }}
                          />
                          {t.name}
                          {t.isDefault && <span style={{ fontSize: 10, color: "#94A3B8" }}>(default)</span>}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {/* AI tone — the template's body is generated fresh through
                    ChatGPT (see "Generate with AI" on the itinerary PDF
                    editor) in this tone every time a template or tone is
                    picked, rather than pasting in static template text. */}
                <ToneSelector value={aiTone} onChange={handleToneChange} />
              </div>

              {selectedTemplate && (
                <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "7px 0 11px 86px", fontSize: 11, color: "#94A3B8" }}>
                  <span
                    aria-hidden
                    style={{ width: 8, height: 8, borderRadius: "50%", background: DESIGN_SWATCHES[selectedTemplate.design]?.color ?? "#94A3B8", flexShrink: 0 }}
                  />
                  Email design: <span style={{ fontWeight: 600, color: "#64748B" }}>{DESIGN_SWATCHES[selectedTemplate.design]?.label ?? "Classic Navy"}</span>
                </div>
              )}

              {/* To */}
              <EmailChipsInput label="To" values={to} onChange={setTo} placeholder="Recipient email addresses…" />

              {/* CC toggle / field */}
              {showCc ? (
                <EmailChipsInput label="CC" values={cc} onChange={setCc} placeholder="Add CC…" />
              ) : (
                <div style={{ padding: "7px 0", borderBottom: "1px solid #F1F5F9" }}>
                  <button onClick={() => setShowCc(true)} style={{ marginLeft: 90, background: "none", border: "none", color: "#4F46E5", fontSize: 12, fontWeight: 600, cursor: "pointer", padding: 0 }}>
                    + Add CC
                  </button>
                </div>
              )}

              {/* Reply To */}
              <EmailChipsInput label="Reply to" values={replyTo} onChange={setReplyTo} placeholder="Optional — defaults to sender" singleValue />

              {/* Subject */}
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 0", borderBottom: "1px solid #F1F5F9" }}>
                <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.3, textTransform: "uppercase", color: "#94A3B8", width: 76, flexShrink: 0 }}>Subject</label>
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Email subject"
                  style={{ flex: 1, border: "none", outline: "none", fontSize: 13.5, fontWeight: 600, color: "#0F172A", background: "none" }}
                />
              </div>
            </div>

            {/* AI generation status — only shown while ChatGPT is writing the
               selected template's content, or if that call failed (the
               template's default wording stays in the editor either way). */}
            {aiGenerating && (
              <div style={{ margin: "14px 22px 0", display: "flex", alignItems: "center", gap: 8, padding: "9px 13px", borderRadius: 10, background: "#F5F3FF", border: "1px solid #DDD6FE", color: "#5B21B6", fontSize: 12, fontWeight: 600 }}>
                <Sparkles size={13} />
                Generating fresh content in {AI_TONE_OPTIONS.find((o) => o.value === aiTone)?.label ?? aiTone} tone…
                <Loader2 size={13} style={{ marginLeft: "auto", animation: "spin 1s linear infinite" }} />
              </div>
            )}
            {aiError && !aiGenerating && (
              <div style={{ margin: "14px 22px 0", display: "flex", alignItems: "center", gap: 8, padding: "9px 13px", borderRadius: 10, background: "#FFFBEB", border: "1px solid #FDE68A", color: "#92400E", fontSize: 12, fontWeight: 500 }}>
                <AlertCircle size={13} />
                {aiError}
              </div>
            )}

            {/* Body */}
            <div style={{ padding: "16px 22px 0" }}>
              <RichTextEditor value={bodyHtml} onChange={setBodyHtml} placeholder="Write your message…" minHeight={220} compact />
            </div>

            {/* Attachment — the office picks which detail level of the
               itinerary PDF goes out; Short Detail is selected by default.
               Whichever is active is rendered fresh from the live itinerary
               at send time (see ItineraryService#sendPlanEmail), same as
               the "Regenerate from Itinerary" dropdown on the Edit PDF
               page — nothing here is pulled from whatever's currently open
               in that editor. */}
            <div style={{ margin: "16px 22px 22px", display: "flex", flexDirection: "column", gap: 9, padding: "11px 13px", borderRadius: 11, background: "#F0FDF4", border: "1px solid #BBF7D0" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 22, height: 22, borderRadius: 6, background: "#22C55E", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <Paperclip size={12} color="#fff" />
                </div>
                <FileText size={14} color="#16A34A" />
                <span style={{ fontSize: 12, fontWeight: 600, color: "#166534" }}>{attachmentFilename}</span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 3, marginLeft: "auto", fontSize: 10.5, fontWeight: 700, color: "#15803D", background: "#DCFCE7", padding: "3px 8px", borderRadius: 20 }}>
                  <Check size={10} /> Attached
                </span>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 8, paddingLeft: 32 }}>
                <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: 0.3, textTransform: "uppercase", color: "#4D7C0F" }}>PDF version</span>
                <div style={{ display: "inline-flex", borderRadius: 8, background: "#DCFCE7", padding: 2, gap: 2 }}>
                  {(["short", "full"] as const).map((level) => {
                    const isActive = pdfDetailLevel === level;
                    return (
                      <button
                        key={level}
                        type="button"
                        onClick={() => setPdfDetailLevel(level)}
                        title={level === "short" ? "Bare-facts quotation format" : "Full narrative document"}
                        style={{
                          padding: "4px 11px",
                          borderRadius: 6,
                          border: "none",
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: "pointer",
                          background: isActive ? "#16A34A" : "transparent",
                          color: isActive ? "#fff" : "#166534",
                          transition: "background 0.15s, color 0.15s",
                        }}
                      >
                        {level === "short" ? "Short Detail" : "Full Detail"}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {sendError && (
              <div style={{ margin: "0 22px 18px", display: "flex", alignItems: "center", gap: 8, padding: "10px 13px", borderRadius: 10, background: "#FEF2F2", border: "1px solid #FECACA", color: "#991B1B", fontSize: 12, fontWeight: 500 }}>
                <AlertCircle size={14} />
                {sendError}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}