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
  ChevronDown, Mail, Paperclip, Eye, Save, Wand2, Info,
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
import { EmailSignatureOption, useEmailSignatureChoice } from "@/components/email-signature-option";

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
const DRAFT_STORAGE_PREFIX = "itinerary-send-email-draft:";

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

// ─────────────────────────────────────────────────────────────────────────
// Plain-text diffing used to carry the office's own typed sentences across
// a tone change — see the big comment on `computeUserAdditions` below for
// why this exists and exactly what it does (and doesn't) recover.
// ─────────────────────────────────────────────────────────────────────────

function stripHtml(html: string): string {
  return html
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Diffs the editor's current plain text against `base` — the exact HTML the
 * AI/template last wrote into the editor — to recover anything the office
 * typed on top of it. Previously, changing tone re-ran generation and
 * clobbered `bodyHtml` outright, so anything the office had added (an extra
 * line, a P.S., a tweaked greeting) simply vanished the moment a new tone
 * came back. This only reliably recovers the common cases — text added
 * *before* or *after* the generated block, which covers the vast majority
 * of real edits (greetings, sign-offs, an extra ask). If the office edited
 * inside the generated paragraphs themselves, the inserted text can't be
 * cleanly isolated from a plain diff, so we intentionally return nothing
 * rather than guess and risk duplicating text.
 */
function computeUserAdditions(currentHtml: string, baseHtml: string): { before: string; after: string } {
  const current = stripHtml(currentHtml);
  const base = stripHtml(baseHtml);
  if (!base) return { before: "", after: current };
  if (current === base) return { before: "", after: "" };
  if (current.startsWith(base)) return { before: "", after: current.slice(base.length).trim() };
  if (current.endsWith(base)) return { before: current.slice(0, current.length - base.length).trim(), after: "" };
  return { before: "", after: "" };
}

function mergeAdditions(html: string, additions: { before: string; after: string }): string {
  let result = html;
  if (additions.before) result = `<p>${escapeHtml(additions.before)}</p>` + result;
  if (additions.after) result = result + `<p>${escapeHtml(additions.after)}</p>`;
  return result;
}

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
          title="Tone the AI writes the message content in"
          className="h-9 shrink-0 inline-flex items-center gap-1.5 rounded-full border border-violet-200 bg-gradient-to-b from-violet-50 to-violet-100/60 pl-3 pr-2.5 text-[12.5px] font-semibold text-violet-700 shadow-sm transition hover:border-violet-300 hover:from-violet-100 hover:to-violet-100 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span className="max-w-[110px] truncate">{selected?.label ?? "Tone"}</span>
          <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-60" />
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

// ── Chip input for To / CC / BCC / Reply-To — type an address, hit
// Enter/comma/Tab or blur to add it as a chip. Invalid addresses are
// rejected inline rather than silently dropped, so a typo doesn't just
// vanish. Rendered as a compact single row (label left, field right) so it
// can sit inline with the "+ Add CC" / "+ Add BCC" toggles on the To row. ──
function EmailChipsInput({
  label, values, onChange, placeholder, singleValue, trailing,
}: {
  label: string;
  values: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
  /** Reply-To only ever needs one address — Enter replaces instead of appending. */
  singleValue?: boolean;
  /** Extra controls rendered at the end of the row (e.g. "+ Add CC" toggles, a remove-field "x"). */
  trailing?: React.ReactNode;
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
      {trailing && <div style={{ flexShrink: 0, paddingTop: 6 }}>{trailing}</div>}
    </div>
  );
}

interface DraftPayload {
  to: string[];
  cc: string[];
  bcc: string[];
  replyTo: string[];
  subject: string;
  bodyHtml: string;
  templateId: string | null;
  aiTone: AiTone;
  pdfDetailLevel: "full" | "short";
  savedAt: string;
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
  const signature = useEmailSignatureChoice();
  const [sendError, setSendError] = useState<string | null>(null);

  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [to, setTo] = useState<string[]>([]);
  const [cc, setCc] = useState<string[]>([]);
  const [bcc, setBcc] = useState<string[]>([]);
  const [replyTo, setReplyTo] = useState<string[]>([]);
  const [subject, setSubject] = useState("");
  const [bodyHtml, setBodyHtml] = useState("");
  const [attachmentFilename, setAttachmentFilename] = useState<string>(`${itineraryTitle}-itinerary.pdf`);
  const [showCc, setShowCc] = useState(false);
  const [showBcc, setShowBcc] = useState(false);

  const draftKey = `${DRAFT_STORAGE_PREFIX}${itineraryId}`;
  const [draftBanner, setDraftBanner] = useState<DraftPayload | null>(null);
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const serverPreviewRef = useRef<ItineraryEmailPreview | null>(null);

  // Which detail level of the itinerary PDF gets attached — the office can
  // switch this in the "Attachment" section below (see the toggle next to
  // the file chip). Client Itinerary is selected by default (the bare-facts
  // quotation format this modal always sent before this control existed);
  // Descriptive Itinerary renders the same narrative document as "Regenerate from
  // Itinerary → Descriptive Itinerary" on the Edit PDF page. Whichever is selected at
  // send time is rendered fresh from the live itinerary server-side — see
  // ItineraryService#sendPlanEmail.
  const [pdfDetailLevel, setPdfDetailLevel] = useState<"full" | "short">("short");

  // Tone the AI writes the message copy in — picked from the popover next
  // to Template, and re-applied any time it changes (see handleToneChange).
  const [aiTone, setAiTone] = useState<AiTone>(DEFAULT_AI_TONE);
  // True while the AI is (re)writing the body — covers template switches,
  // tone changes, and the "Auto-write with AI" action below, so Send stays
  // disabled for all three the same way.
  const [aiGenerating, setAiGenerating] = useState(false);
  // Set only if the AI call itself failed — a sensible default wording is
  // left in place as a fallback, so this is just a heads-up, never a blocker.
  const [aiError, setAiError] = useState<string | null>(null);

  // The exact HTML the AI/template last wrote into the editor — the
  // baseline `computeUserAdditions` diffs the live editor content against
  // to figure out what the office has typed on top of it. Updated every
  // time generation completes (fallback write AND the AI response).
  const aiBaseHtmlRef = useRef<string>("");
  // What produced the content currently in the editor — a template, or the
  // "Auto-write with AI" button — so a later tone change knows what to
  // regenerate from. Null means the office is just typing their own text
  // from scratch, in which case a tone change has nothing to do.
  const lastGenerationSourceRef = useRef<
    { type: "template"; template: EmailTemplate } | { type: "auto" } | null
  >(null);
  // Guards against applying a stale request after it resolves (e.g. the
  // office clicked two templates, or changed tone twice, in quick succession).
  const lastAppliedRequestRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    itineraryApi.getEmailPreview(itineraryId)
      .then((preview: ItineraryEmailPreview) => {
        if (cancelled) return;
        serverPreviewRef.current = preview;
        setTemplates(preview.templates);

        // A previously-saved draft (see handleSaveDraft) takes priority over
        // the server's freshly-resolved defaults — same reasoning as any
        // email client restoring an unsent draft. The banner lets the
        // office discard it and fall back to the server defaults instead.
        let draft: DraftPayload | null = null;
        try {
          const raw = window.localStorage.getItem(draftKey);
          if (raw) draft = JSON.parse(raw) as DraftPayload;
        } catch {
          draft = null;
        }

        if (draft) {
          setTo(draft.to);
          setCc(draft.cc);
          setBcc(draft.bcc);
          setShowCc(draft.cc.length > 0);
          setShowBcc(draft.bcc.length > 0);
          setReplyTo(draft.replyTo);
          setSubject(draft.subject);
          setBodyHtml(draft.bodyHtml);
          setTemplateId(draft.templateId);
          setAiTone(draft.aiTone);
          setPdfDetailLevel(draft.pdfDetailLevel);
          aiBaseHtmlRef.current = draft.bodyHtml;
          setDraftBanner(draft);
        } else {
          setTo(preview.to);
          setSubject(preview.subject);
          setBodyHtml(preview.bodyHtml);
          setReplyTo(preview.replyTo ? [preview.replyTo] : []);
          setTemplateId(preview.templateId);
          aiBaseHtmlRef.current = preview.bodyHtml;
        }
        setAttachmentFilename(preview.attachmentFilename);
      })
      .catch((e: any) => { if (!cancelled) setLoadError(e?.response?.data?.message ?? e?.message ?? "Failed to load email preview"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itineraryId]);

  const discardDraft = () => {
    window.localStorage.removeItem(draftKey);
    const preview = serverPreviewRef.current;
    setDraftBanner(null);
    if (!preview) return;
    setTo(preview.to);
    setCc([]);
    setBcc([]);
    setShowCc(false);
    setShowBcc(false);
    setSubject(preview.subject);
    setBodyHtml(preview.bodyHtml);
    setReplyTo(preview.replyTo ? [preview.replyTo] : []);
    setTemplateId(preview.templateId);
    aiBaseHtmlRef.current = preview.bodyHtml;
    lastGenerationSourceRef.current = null;
  };

  const selectedTemplate = useMemo(() => templates.find((t) => t.id === templateId) ?? null, [templates, templateId]);

  // Merge fields are already resolved server-side for the *default*
  // template (see getSendEmailPreview); switching client-side to another
  // template just substitutes the itinerary title, which covers the vast
  // majority of templates without another round trip.
  const withItineraryTitle = (text: string) => text.replace(/\{\{\s*itineraryTitle\s*\}\}/g, itineraryTitle);

  // Plain fallback wording used both when a template's own AI rewrite fails
  // and as the starting point for "Auto-write with AI" — a complete,
  // presentable email even before/without any AI call succeeding.
  const defaultFallbackBody = () =>
    `<p>Hi,</p><p>Please find attached the detailed itinerary for <strong>${itineraryTitle}</strong>. Let us know if you have any questions.</p><p>Best regards</p>`;

  /**
   * Runs the given source (a template, or the generic "auto-write" seed)
   * through the same "Generate with AI" ChatGPT rewrite used on the
   * itinerary PDF editor, in the given tone, so the email content is fresh
   * and professionally worded every time instead of static template text.
   * A sensible fallback is applied immediately — so the modal is never left
   * blank — and kept in place silently if the AI call fails.
   *
   * `additions` (see computeUserAdditions above) is re-appended/prepended
   * around whatever comes back, so switching tone never erases anything the
   * office had typed on top of the previous version.
   */
  const runGeneration = async (
    source: { type: "template"; template: EmailTemplate } | { type: "auto" },
    tone: AiTone,
    requestId: number,
    additions: { before: string; after: string },
  ) => {
    const fallbackBody = source.type === "template" ? withItineraryTitle(source.template.bodyHtml) : defaultFallbackBody();
    const fallbackSubject = source.type === "template" ? withItineraryTitle(source.template.subject) : `Your itinerary for ${itineraryTitle}`;

    if (requestId !== lastAppliedRequestRef.current) return;
    aiBaseHtmlRef.current = fallbackBody;
    setSubject(fallbackSubject);
    setBodyHtml(mergeAdditions(fallbackBody, additions));
    setAiError(null);
    setAiGenerating(true);

    try {
      const generated = await itineraryApi.aiRephraseBody(itineraryId, fallbackBody, "full", tone, "compose");
      if (requestId === lastAppliedRequestRef.current) {
        aiBaseHtmlRef.current = generated;
        setBodyHtml(mergeAdditions(generated, additions));
      }
    } catch (e: any) {
      if (requestId === lastAppliedRequestRef.current) {
        setAiError(
          e?.response?.data?.message ?? e?.message ??
            "Couldn't generate AI content — using default wording instead.",
        );
      }
    } finally {
      if (requestId === lastAppliedRequestRef.current) setAiGenerating(false);
    }
  };

  const applyTemplate = (id: string) => {
    const tpl = templates.find((t) => t.id === id);
    if (!tpl) return;
    setTemplateId(id);
    lastGenerationSourceRef.current = { type: "template", template: tpl };
    const requestId = ++lastAppliedRequestRef.current;
    runGeneration({ type: "template", template: tpl }, aiTone, requestId, { before: "", after: "" });
  };

  // Changing tone re-generates whatever produced the current content (the
  // selected template, or an auto-written draft) in the new tone — there's
  // no separate "regenerate" button, picking a tone is enough (mirrors the
  // itinerary PDF editor's tone dropdown). Anything the office typed on top
  // of that content is diffed out first and carried over into the result
  // (see computeUserAdditions) — that's the fix for content silently
  // vanishing on a tone switch.
  const handleToneChange = (tone: AiTone) => {
    setAiTone(tone);
    const source = lastGenerationSourceRef.current;
    if (!source) return; // nothing generated yet — the office's own free-typed text is left untouched
    const additions = computeUserAdditions(bodyHtml, aiBaseHtmlRef.current);
    const requestId = ++lastAppliedRequestRef.current;
    runGeneration(source, tone, requestId, additions);
  };

  // "Auto-write with AI" — for when starting from a blank editor feels
  // tedious. Writes a complete, ready-to-send email from scratch in the
  // current tone, the same way switching to a template does, so it can
  // still be re-toned afterwards. Confirms first if there's already
  // substantial content, since this replaces the body outright.
  const handleAutoWrite = () => {
    if (aiGenerating) return;
    const hasContent = stripHtml(bodyHtml).length > 20;
    if (hasContent && typeof window !== "undefined" && !window.confirm("Replace the current message with a fresh AI draft?")) {
      return;
    }
    setTemplateId(null);
    lastGenerationSourceRef.current = { type: "auto" };
    const requestId = ++lastAppliedRequestRef.current;
    runGeneration({ type: "auto" }, aiTone, requestId, { before: "", after: "" });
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
        bcc: bcc.length ? bcc : undefined,
        replyTo: replyTo[0],
        subject: subject.trim(),
        bodyHtml,
        templateId: templateId ?? undefined,
        pdfDetailLevel,
        includeSignature: signature.include,
      });
      window.localStorage.removeItem(draftKey);
      onSent(res.sentTo);
    } catch (e: any) {
      setSendError(e?.response?.data?.message ?? e?.message ?? "Failed to send email");
    } finally {
      setSending(false);
    }
  };

  const handleSaveDraft = () => {
    const payload: DraftPayload = {
      to, cc, bcc, replyTo, subject, bodyHtml, templateId, aiTone, pdfDetailLevel,
      savedAt: new Date().toISOString(),
    };
    try {
      window.localStorage.setItem(draftKey, JSON.stringify(payload));
      setDraftSavedAt(Date.now());
    } catch {
      setSendError("Couldn't save draft — your browser's local storage may be full or disabled.");
    }
  };

  // "Draft saved ✓" fades back out on its own a couple seconds after each save.
  useEffect(() => {
    if (draftSavedAt === null) return;
    const timer = window.setTimeout(() => setDraftSavedAt(null), 2500);
    return () => window.clearTimeout(timer);
  }, [draftSavedAt]);

  const generatingLabel = lastGenerationSourceRef.current?.type === "auto"
    ? "Auto-writing your email…"
    : `Generating fresh content in ${AI_TONE_OPTIONS.find((o) => o.value === aiTone)?.label ?? aiTone} tone…`;

  return (
    <div
      style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(15,23,42,0.55)", backdropFilter: "blur(2px)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div style={{ width: "100%", maxWidth: 760, maxHeight: "90vh", background: "#fff", borderRadius: 20, boxShadow: "0 24px 70px rgba(2,6,23,0.35)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
        {/* Header — light card header (icon badge + title/subtitle), the
            primary "Send" action now lives in the footer alongside Preview
            and Save Draft, matching a normal compose window's affordance
            order instead of stranding it up in the title bar. */}
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", padding: "22px 24px 18px", borderBottom: "1px solid #F1F5F9" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, minWidth: 0 }}>
            <div style={{ width: 46, height: 46, borderRadius: 12, background: "linear-gradient(135deg, #EEF2FF 0%, #E0E7FF 100%)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <Mail size={21} color="#4F46E5" />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.25, color: "#0F172A" }}>Send Itinerary Email</div>
              <div style={{ fontSize: 12.5, fontWeight: 500, color: "#94A3B8", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>Share the detailed itinerary with your client</div>
            </div>
          </div>
          <button onClick={onClose} style={{ width: 30, height: 30, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 9, background: "#F8FAFC", border: "1px solid #F1F5F9", color: "#64748B", cursor: "pointer", flexShrink: 0 }}>
            <X size={16} />
          </button>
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
            {draftBanner && (
              <div style={{ margin: "16px 24px 0", display: "flex", alignItems: "center", gap: 8, padding: "9px 13px", borderRadius: 10, background: "#EFF6FF", border: "1px solid #BFDBFE", color: "#1D4ED8", fontSize: 12, fontWeight: 500 }}>
                <Info size={14} style={{ flexShrink: 0 }} />
                <span style={{ flex: 1 }}>Restored your saved draft from {new Date(draftBanner.savedAt).toLocaleString()}.</span>
                <button onClick={discardDraft} style={{ background: "none", border: "none", color: "#1D4ED8", fontWeight: 700, fontSize: 12, cursor: "pointer", textDecoration: "underline", flexShrink: 0 }}>
                  Discard
                </button>
              </div>
            )}

            <div style={{ padding: "4px 24px 0" }}>
              {/* Template + Tone — same row, two distinct control shapes
                  (a bordered dropdown, a violet pill) so this row doesn't
                  read as two of the same widget. */}
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 0", borderBottom: "1px solid #F1F5F9" }}>
                <label style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.3, textTransform: "uppercase", color: "#94A3B8", width: 76, flexShrink: 0 }}>Template</label>
                <Select value={templateId ?? undefined} onValueChange={applyTemplate}>
                  <SelectTrigger className="h-9 flex-1 text-xs rounded-lg border-slate-200 shadow-none">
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

                {/* AI tone — the message body is generated fresh through
                    ChatGPT (see "Generate with AI" on the itinerary PDF
                    editor) in this tone every time a template, tone, or
                    auto-write is picked, rather than pasting in static
                    template text. */}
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

              {/* To — with "+ Add CC" / "+ Add BCC" toggles inline on the
                  same row (text-link pattern, distinct from the dropdown
                  and pill above it) rather than each getting its own row. */}
              <EmailChipsInput
                label="To"
                values={to}
                onChange={setTo}
                placeholder="Recipient email addresses…"
                trailing={
                  (!showCc || !showBcc) ? (
                    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      {!showCc && (
                        <button onClick={() => setShowCc(true)} style={{ background: "none", border: "none", color: "#4F46E5", fontSize: 12, fontWeight: 600, cursor: "pointer", padding: 0, whiteSpace: "nowrap" }}>
                          + Add CC
                        </button>
                      )}
                      {!showBcc && (
                        <button onClick={() => setShowBcc(true)} style={{ background: "none", border: "none", color: "#4F46E5", fontSize: 12, fontWeight: 600, cursor: "pointer", padding: 0, whiteSpace: "nowrap" }}>
                          + Add BCC
                        </button>
                      )}
                    </div>
                  ) : undefined
                }
              />

              {/* CC / BCC fields — shown once toggled on, each removable via
                  the small "x" so an empty field doesn't linger. */}
              {showCc && (
                <EmailChipsInput
                  label="CC"
                  values={cc}
                  onChange={setCc}
                  placeholder="Add CC…"
                  trailing={
                    <button onClick={() => { setShowCc(false); setCc([]); }} title="Remove CC" style={{ background: "none", border: "none", color: "#94A3B8", cursor: "pointer", display: "flex", padding: 0 }}>
                      <X size={14} />
                    </button>
                  }
                />
              )}
              {showBcc && (
                <EmailChipsInput
                  label="BCC"
                  values={bcc}
                  onChange={setBcc}
                  placeholder="Add BCC…"
                  trailing={
                    <button onClick={() => { setShowBcc(false); setBcc([]); }} title="Remove BCC" style={{ background: "none", border: "none", color: "#94A3B8", cursor: "pointer", display: "flex", padding: 0 }}>
                      <X size={14} />
                    </button>
                  }
                />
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

              {/* Message label + Auto-write — a plain text-link-with-icon
                  button (a third, deliberately different pattern from the
                  bordered Select and the violet pill above it) for when
                  starting from a blank editor feels like too much work. */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 0 6px" }}>
                <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.3, textTransform: "uppercase", color: "#94A3B8" }}>Message</span>
                <button
                  type="button"
                  onClick={handleAutoWrite}
                  disabled={aiGenerating}
                  title="Have AI write a complete, ready-to-send email for you"
                  style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", padding: "4px 2px", cursor: aiGenerating ? "not-allowed" : "pointer", opacity: aiGenerating ? 0.5 : 1 }}
                >
                  <Wand2 size={13} color="#4F46E5" />
                  <span style={{ fontSize: 12.5, fontWeight: 700, background: "linear-gradient(90deg,#4F46E5,#9333EA)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>
                    Auto-write with AI
                  </span>
                </button>
              </div>
            </div>

            {/* AI generation status — only shown while ChatGPT is writing
               body content (template switch, tone change, or auto-write),
               or if that call failed (a sensible default stays in the
               editor either way). */}
            {aiGenerating && (
              <div style={{ margin: "6px 24px 0", display: "flex", alignItems: "center", gap: 8, padding: "9px 13px", borderRadius: 10, background: "#F5F3FF", border: "1px solid #DDD6FE", color: "#5B21B6", fontSize: 12, fontWeight: 600 }}>
                <Sparkles size={13} />
                {generatingLabel}
                <Loader2 size={13} style={{ marginLeft: "auto", animation: "spin 1s linear infinite" }} />
              </div>
            )}
            {aiError && !aiGenerating && (
              <div style={{ margin: "6px 24px 0", display: "flex", alignItems: "center", gap: 8, padding: "9px 13px", borderRadius: 10, background: "#FFFBEB", border: "1px solid #FDE68A", color: "#92400E", fontSize: 12, fontWeight: 500 }}>
                <AlertCircle size={13} />
                {aiError}
              </div>
            )}

            {/* Body — RichTextEditor's own "Grammar & AI Assist" toolbar
               (grammar check + "Check now") renders at the top of this. */}
            <div style={{ padding: "12px 24px 0" }}>
              <RichTextEditor value={bodyHtml} onChange={setBodyHtml} placeholder="Write your message…" minHeight={220} compact />
            </div>

            <div style={{ padding: "12px 24px 0" }}>
              <EmailSignatureOption signature={signature} disabled={sending} />
            </div>

            {/* Attachment — the office picks which detail level of the
               itinerary PDF goes out; Client Itinerary is selected by default.
               Whichever is active is rendered fresh from the live itinerary
               at send time (see ItineraryService#sendPlanEmail), same as
               the "Regenerate from Itinerary" dropdown on the Edit PDF
               page — nothing here is pulled from whatever's currently open
               in that editor. */}
            <div style={{ margin: "16px 24px 22px", display: "flex", flexDirection: "column", gap: 10, padding: "13px 14px", borderRadius: 12, background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 32, height: 32, borderRadius: 8, background: "#FEE2E2", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <FileText size={15} color="#DC2626" />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{attachmentFilename}</div>
                  <div style={{ fontSize: 11, color: "#94A3B8" }}>Rendered fresh at send time</div>
                </div>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 3, marginLeft: "auto", fontSize: 10.5, fontWeight: 700, color: "#15803D", background: "#DCFCE7", padding: "3px 8px", borderRadius: 20, flexShrink: 0 }}>
                  <Check size={10} /> Attached
                </span>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 8, paddingLeft: 42 }}>
                <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: 0.3, textTransform: "uppercase", color: "#64748B" }}>PDF version</span>
                <div style={{ display: "inline-flex", borderRadius: 8, background: "#E2E8F0", padding: 2, gap: 2 }}>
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
                          background: isActive ? "#4F46E5" : "transparent",
                          color: isActive ? "#fff" : "#475569",
                          transition: "background 0.15s, color 0.15s",
                        }}
                      >
                        {level === "short" ? "Client Itinerary" : "Descriptive Itinerary"}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {sendError && (
              <div style={{ margin: "0 24px 18px", display: "flex", alignItems: "center", gap: 8, padding: "10px 13px", borderRadius: 10, background: "#FEF2F2", border: "1px solid #FECACA", color: "#991B1B", fontSize: 12, fontWeight: 500 }}>
                <AlertCircle size={14} />
                {sendError}
              </div>
            )}
          </div>
        )}

        {/* Footer — three visually distinct actions (ghost text-link,
            outlined button, solid button) instead of three lookalike
            buttons in a row. */}
        {!loading && !loadError && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "16px 24px", borderTop: "1px solid #F1F5F9", background: "#FAFAFA" }}>
            <button
              onClick={() => setShowPreview(true)}
              style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", color: "#475569", fontSize: 12.5, fontWeight: 600, cursor: "pointer", padding: "8px 4px" }}
            >
              <Eye size={15} /> Preview Email
            </button>

            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {draftSavedAt !== null && (
                <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 11.5, fontWeight: 600, color: "#16A34A" }}>
                  <Check size={12} /> Draft saved
                </span>
              )}
              <button
                onClick={handleSaveDraft}
                style={{ display: "flex", alignItems: "center", gap: 6, padding: "9px 16px", borderRadius: 9, border: "1px solid #E2E8F0", background: "#fff", color: "#334155", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}
              >
                <Save size={14} /> Save Draft
              </button>
              <button
                onClick={handleSend}
                disabled={!canSend}
                style={{ display: "flex", alignItems: "center", gap: 6, padding: "9px 18px", borderRadius: 9, border: "none", background: canSend ? "#4F46E5" : "#E2E8F0", color: canSend ? "#fff" : "#94A3B8", fontSize: 12.5, fontWeight: 700, cursor: canSend ? "pointer" : "not-allowed", boxShadow: canSend ? "0 4px 14px rgba(79,70,229,0.35)" : "none", transition: "background 0.15s" }}
              >
                {sending ? <Loader2 size={13} style={{ animation: "spin 1s linear infinite" }} /> : <Send size={13} />}
                Send Email
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Preview overlay — a read-only rendering of subject + body, framed
          like a received email, layered above the compose card (z-index
          higher than this modal's own 200). */}
      {showPreview && (
        <div
          style={{ position: "fixed", inset: 0, zIndex: 400, background: "rgba(15,23,42,0.65)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) setShowPreview(false); }}
        >
          <div style={{ width: "100%", maxWidth: 620, maxHeight: "85vh", background: "#fff", borderRadius: 16, boxShadow: "0 24px 70px rgba(2,6,23,0.4)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 18px", borderBottom: "1px solid #F1F5F9" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>
                <Eye size={14} color="#4F46E5" /> Email preview
              </div>
              <button onClick={() => setShowPreview(false)} style={{ background: "none", border: "none", cursor: "pointer", color: "#64748B", display: "flex" }}>
                <X size={16} />
              </button>
            </div>
            <div style={{ padding: "16px 20px", borderBottom: "1px solid #F1F5F9", display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ fontSize: 11, color: "#94A3B8" }}>To: <span style={{ color: "#334155", fontWeight: 600 }}>{to.join(", ") || "—"}</span></div>
              {cc.length > 0 && <div style={{ fontSize: 11, color: "#94A3B8" }}>Cc: <span style={{ color: "#334155", fontWeight: 600 }}>{cc.join(", ")}</span></div>}
              <div style={{ fontSize: 14.5, fontWeight: 800, color: "#0F172A", marginTop: 4 }}>{subject || "(no subject)"}</div>
            </div>
            <div
              style={{ padding: "20px", overflowY: "auto", fontSize: 13.5, color: "#1E293B", lineHeight: 1.6 }}
              dangerouslySetInnerHTML={{ __html: bodyHtml || "<p style='color:#94A3B8'>(empty message)</p>" }}
            />
            <div style={{ padding: "10px 20px", borderTop: "1px solid #F1F5F9", display: "flex", alignItems: "center", gap: 8, fontSize: 11.5, color: "#64748B" }}>
              <Paperclip size={12} /> {attachmentFilename}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}