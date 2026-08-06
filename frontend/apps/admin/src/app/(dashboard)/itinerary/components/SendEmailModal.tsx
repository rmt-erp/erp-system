"use client";

// SendEmailModal — the "Send Email" button on the itinerary Plan page opens
// this instead of firing the email immediately. It lets the office review
// and edit everything (recipients, subject, body) and switch between saved
// templates before anything actually goes out, mirroring a normal email
// client's "compose" screen. The itinerary's Short Detail PDF is always
// attached server-side — this modal just shows that it will be.

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { X, Send, Loader2, FileText, ChevronDown, Check, AlertCircle, Sparkles } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
    <div style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "10px 0", borderBottom: "1px solid #F1F5F9" }}>
      <label style={{ fontSize: 12, fontWeight: 700, color: "#64748B", width: 78, flexShrink: 0, paddingTop: 6 }}>{label}</label>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
          {values.map((v) => (
            <span
              key={v}
              style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 8px", borderRadius: 20, background: "#EEF2FF", color: "#4338CA", fontSize: 12, fontWeight: 500 }}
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

  // Tone ChatGPT writes the AI-generated template copy in — picked from the
  // dropdown next to Template, and re-applied to whichever template is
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
      const generated = await itineraryApi.aiRephraseBody(itineraryId, fallbackBody, 'full', tone);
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
      style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(15,23,42,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{ width: "100%", maxWidth: 720, maxHeight: "90vh", background: "#fff", borderRadius: 16, boxShadow: "0 20px 60px rgba(0,0,0,0.25)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", background: "#0F172A", color: "#fff" }}>
          <span style={{ fontSize: 14, fontWeight: 700 }}>New Email</span>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              onClick={handleSend}
              disabled={!canSend}
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 14px", borderRadius: 8, border: "none", background: canSend ? "#4F46E5" : "rgba(255,255,255,0.15)", color: canSend ? "#fff" : "rgba(255,255,255,0.4)", fontSize: 12, fontWeight: 700, cursor: canSend ? "pointer" : "not-allowed" }}
            >
              {sending ? <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} /> : <Send size={13} />}
              Send Email
            </button>
            <button onClick={onClose} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.7)", cursor: "pointer", display: "flex" }}>
              <X size={18} />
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
            <div style={{ padding: "0 20px" }}>
              {/* Template */}
              <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: "1px solid #F1F5F9" }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#64748B", width: 78, flexShrink: 0 }}>Template</label>
                <Select value={templateId ?? undefined} onValueChange={applyTemplate}>
                  <SelectTrigger className="h-8 flex-1 text-xs">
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
                <Select value={aiTone} onValueChange={(value) => handleToneChange(value as AiTone)}>
                  <SelectTrigger
                    className="h-8 w-[128px] text-xs border-violet-200 bg-violet-50/60 text-violet-700"
                    title="Tone ChatGPT writes the template content in"
                  >
                    <Sparkles className="w-3 h-3 shrink-0" />
                    <SelectValue placeholder="Tone" />
                  </SelectTrigger>
                  <SelectContent className="z-[300] max-h-72">
                    {AI_TONE_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value} className="text-xs">
                        <div style={{ display: "flex", flexDirection: "column" }}>
                          <span style={{ fontWeight: 600 }}>{option.label}</span>
                          <span style={{ fontSize: 10, color: "#94A3B8" }}>{option.description}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {selectedTemplate && (
                <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 0 10px 90px", fontSize: 11, color: "#94A3B8" }}>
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
                <div style={{ padding: "6px 0", borderBottom: "1px solid #F1F5F9" }}>
                  <button onClick={() => setShowCc(true)} style={{ marginLeft: 90, background: "none", border: "none", color: "#4F46E5", fontSize: 12, fontWeight: 600, cursor: "pointer", padding: 0 }}>
                    + Add CC
                  </button>
                </div>
              )}

              {/* Reply To */}
              <EmailChipsInput label="Reply To" values={replyTo} onChange={setReplyTo} placeholder="Optional — defaults to sender" singleValue />

              {/* Subject */}
              <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: "1px solid #F1F5F9" }}>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#64748B", width: 78, flexShrink: 0 }}>Subject</label>
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Email subject"
                  style={{ flex: 1, border: "none", outline: "none", fontSize: 13, fontWeight: 600, color: "#0F172A" }}
                />
              </div>
            </div>

            {/* AI generation status — only shown while ChatGPT is writing the
               selected template's content, or if that call failed (the
               template's default wording stays in the editor either way). */}
            {aiGenerating && (
              <div style={{ margin: "14px 20px 0", display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", borderRadius: 10, background: "#F5F3FF", border: "1px solid #DDD6FE", color: "#5B21B6", fontSize: 12, fontWeight: 600 }}>
                <Sparkles size={13} />
                Generating fresh content in {AI_TONE_OPTIONS.find((o) => o.value === aiTone)?.label ?? aiTone} tone…
                <Loader2 size={13} style={{ marginLeft: "auto", animation: "spin 1s linear infinite" }} />
              </div>
            )}
            {aiError && !aiGenerating && (
              <div style={{ margin: "14px 20px 0", display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", borderRadius: 10, background: "#FFFBEB", border: "1px solid #FDE68A", color: "#92400E", fontSize: 12, fontWeight: 500 }}>
                <AlertCircle size={13} />
                {aiError}
              </div>
            )}

            {/* Body */}
            <div style={{ padding: "14px 20px 0" }}>
              <RichTextEditor value={bodyHtml} onChange={setBodyHtml} placeholder="Write your message…" minHeight={220} compact />
            </div>

            {/* Attachment (always the itinerary's Short Detail PDF) */}
            <div style={{ margin: "14px 20px 20px", display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 10, background: "#F0FDF4", border: "1px solid #BBF7D0" }}>
              <div style={{ width: 18, height: 18, borderRadius: 5, background: "#22C55E", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Check size={12} color="#fff" />
              </div>
              <FileText size={14} color="#16A34A" />
              <span style={{ fontSize: 12, fontWeight: 600, color: "#166534" }}>Attach {attachmentFilename}</span>
              <span style={{ fontSize: 11, color: "#4ADE80", marginLeft: "auto" }}>Always attached</span>
            </div>

            {sendError && (
              <div style={{ margin: "0 20px 16px", display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", borderRadius: 10, background: "#FEF2F2", border: "1px solid #FECACA", color: "#991B1B", fontSize: 12, fontWeight: 500 }}>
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