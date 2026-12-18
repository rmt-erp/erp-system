'use client';

// CKEditor 5 wrapper used by the "Edit PDF" WYSIWYG page, the itinerary
// "Send Email" compose modal, and the email template editor — all three
// import this one component, so the grammar checker + AI autocomplete
// added below (see "AI ASSIST" section) light up in all three places at
// once instead of needing to be wired up three separate times.
//
// Requires these packages in the frontend (the old fragmented
// `@ckeditor/ckeditor5-build-classic` + `@ckeditor/ckeditor5-page-break`
// packages are DEPRECATED as of CKEditor 5 v42+ and no longer expose the
// `/src/...` deep-import paths — that's what was causing the
// "Module not found" build error):
//
//   npm uninstall @ckeditor/ckeditor5-build-classic @ckeditor/ckeditor5-page-break
//   npm install ckeditor5 @ckeditor/ckeditor5-react
//
// This uses CKEditor 5's new unified `ckeditor5` npm package. It is still
// fully free / open source under the GPL — no paid license key is needed,
// you just set `licenseKey: 'GPL'` below (this shows a small
// "Powered by CKEditor" badge in the editor footer, that's the only visible
// effect of the free tier).
//
// This component must only ever be mounted on the client (CKEditor touches
// `window`/`document` at editor-creation time) — the page that uses it
// imports it via `next/dynamic` with `{ ssr: false }`.

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CKEditor } from '@ckeditor/ckeditor5-react';
import {
  ClassicEditor,
  Essentials,
  Paragraph,
  Heading,
  Bold,
  Italic,
  List,
  Link,
  Table,
  TableToolbar,
  BlockQuote,
  Image,
  ImageToolbar,
  ImageStyle,
  ImageResize,
  ImageUpload,
  ImageInsert,
  ImageInsertViaUrl,
  ImageCaption,
  ImageTextAlternative,
  LinkImage,
  AutoImage,
  FileRepository,
  MediaEmbed,
  PageBreak,
  GeneralHtmlSupport,
  // "Keep formatting" mode (see `preserveFormatting`): what an e-mail pasted from Gmail / Outlook is made of.
  Underline,
  Strikethrough,
  Subscript,
  Superscript,
  Alignment,
  Font,
  Indent,
  IndentBlock,
  HorizontalLine,
  RemoveFormat,
  TableProperties,
  TableCellProperties,
  TableColumnResize,
} from 'ckeditor5';

import 'ckeditor5/ckeditor5.css';

import { AlertTriangle, CheckCircle2, Loader2, Sparkles, Wand2, X } from 'lucide-react';
import { aiAssistApi, type GrammarIssue } from '@/lib/api/aiAssistApi';
import { RichHtmlStyles } from './RichHtmlStyles';

interface RichTextEditorProps {
  /** Current HTML content. */
  value: string;
  /** Called with the new HTML on every edit. */
  onChange: (html: string) => void;
  /** Uploads a pasted/dropped image and resolves to its public URL. */
  onUploadImage?: (file: File) => Promise<string>;
  placeholder?: string;
  /**
   * Editable area min-height in px. Defaults to 640 (the full-page "Edit
   * PDF" document editor). Smaller compose surfaces — e.g. the itinerary
   * Send Email modal's message body — pass something shorter like 220.
   */
  minHeight?: number;
  /**
   * Trimmed toolbar for compact compose surfaces (bold/italic, alignment,
   * lists, link, image, table — no headings/page-break/media-embed, which
   * don't make sense in an email body). Defaults to the full toolbar.
   */
  compact?: boolean;
  /**
   * Grammar checker (red underline on mistakes + click-to-fix suggestions)
   * and inline "Tab to accept" AI autocomplete, both powered by the same
   * ChatGPT key configured under Settings → AI Integration as "Generate
   * with AI". Defaults to true — pass `false` to hide the assist bar and
   * disable both features for a given editor instance.
   */
  enableAiAssist?: boolean;
  /**
   * Disables inserting/uploading/repositioning images from the CKEditor
   * toolbar entirely — no "Insert image" button, no upload-adapter wiring,
   * no image alignment/resize toolbar. Used by the itinerary "Edit PDF"
   * page (ItineraryPdfEditor.tsx), which auto-places exactly one
   * fixed-position photo per day (see buildDayImageFigure in
   * itinerary-pdf.service.ts) and lets the office change WHICH photo shows
   * only through a dedicated control outside this editor — never by
   * dragging/resizing/re-inserting inside it. Defaults to false so the
   * other two consumers of this shared component (SendEmailModal,
   * TemplateFormDialog) keep their existing free-form image support.
   */
  disableImageInsert?: boolean;
  /**
   * "Keep formatting" mode, for surfaces where people paste a finished e-mail and expect it to stay exactly as it was
   * (the booking Memo tab and the vendor-email compose dialog). Pasted fonts, sizes, colours, alignment, table borders /
   * widths / cell colours, spacing and links are all kept (inline styles included) instead of being flattened to the
   * editor's own few styles, and the toolbar gets the matching controls. Scripts, event handlers and javascript: links
   * are still refused. Off by default, so the PDF editor and the other editors behave exactly as before.
   */
  preserveFormatting?: boolean;
}

/** Everything the "keep formatting" mode adds on top of the normal editor. */
const PRESERVE_PLUGINS = [
  Underline,
  Strikethrough,
  Subscript,
  Superscript,
  Alignment,
  Font,
  Indent,
  IndentBlock,
  HorizontalLine,
  RemoveFormat,
  TableProperties,
  TableCellProperties,
  TableColumnResize,
  GeneralHtmlSupport,
];

const PRESERVE_TOOLBAR = {
  items: [
    'heading', 'fontFamily', 'fontSize', 'fontColor', 'fontBackgroundColor', '|',
    'bold', 'italic', 'underline', 'strikethrough', 'removeFormat', '|',
    'alignment', '|',
    'bulletedList', 'numberedList', 'outdent', 'indent', '|',
    'link', 'insertTable', 'blockQuote', 'horizontalLine', 'insertImage', '|',
    'undo', 'redo',
  ],
  shouldNotGroupWhenFull: true,
};

/**
 * Keep every element, class, attribute and inline style a pasted e-mail carries (that is what makes the result look
 * the same), but never anything that can run code or leave the page: scripts, styles blocks, frames, forms,
 * Office-namespace tags (<o:p>, <v:shape> …) and on* event handlers.
 */
const PRESERVE_HTML_SUPPORT = {
  allow: [{ name: /.*/, attributes: true, classes: true, styles: true }],
  disallow: [
    { name: /^(script|style|iframe|frame|frameset|object|embed|applet|link|meta|base|form|input|button|textarea|select|noscript|template|svg|math)$/i },
    { name: /^[a-z]+:[a-z]+$/i },
    { name: /.*/, attributes: [{ key: /^on/i, value: true }] },
  ],
};

const PRESERVE_FONT_FAMILY = {
  supportAllValues: true,
  options: [
    'default',
    'Calibri, Carlito, sans-serif',
    'Arial, Helvetica, sans-serif',
    'Verdana, Geneva, sans-serif',
    'Tahoma, Geneva, sans-serif',
    'Times New Roman, Times, serif',
    'Georgia, serif',
    'Courier New, Courier, monospace',
  ],
};

// supportAllValues: a pasted 11pt / 10.5pt / small stays exactly that instead of snapping to the nearest listed size.
const PRESERVE_FONT_SIZE = { options: [9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32], supportAllValues: true };

/** Minimal CKEditor upload adapter that proxies to the booking's image endpoint. */
class BookingImageUploadAdapter {
  private loader: any;
  private uploadFn: (file: File) => Promise<string>;

  constructor(loader: any, uploadFn: (file: File) => Promise<string>) {
    this.loader = loader;
    this.uploadFn = uploadFn;
  }

  async upload() {
    const file = await this.loader.file;
    const url = await this.uploadFn(file);
    return { default: url };
  }

  abort() {
    // No-op: uploads are small and fire-and-forget.
  }
}

// ─────────────────────────────────────────────────────────────────────────
// AI ASSIST — grammar checker + inline autocomplete
//
// Both features work purely against the CKEditor *model* (never the raw
// HTML), so they place highlights/insert text at exact positions instead of
// doing brittle string surgery on bodyHtml:
//
//  - extractPlainTextIndex() walks the whole document once, building a flat
//    plain-text string PLUS, for every character in it, the exact model
//    Position range that produced it. Block-level elements (paragraphs,
//    list items, table cells, headings, images...) get a '\n' separator
//    inserted between them so sentences from different blocks never run
//    together — detected generically via `schema.isInline()` rather than a
//    hardcoded element-name list, so it keeps working if plugins are added.
//
//  - Grammar issues come back from the backend as {original, suggestion,
//    type, explanation} — `original` is asked-for as an exact substring of
//    what was sent, so placeGrammarMarkers() just searches the plain-text
//    index for it and converts the match's [start, end) character range
//    into a real model Range using the position table above.
//
//  - That Range becomes a CKEditor "marker" (grammarError:<n>), converted
//    to a `<span class="grammar-error-mark">` purely in the *editing* view
//    (registered once in onReady, editingDowncast only — never dataDowncast)
//    — so the red-underline highlight is 100% cosmetic and never leaks into
//    bodyHtml/onChange's output. Markers are also *live*: CKEditor keeps
//    their range correct automatically as the office keeps typing elsewhere
//    in the document, no manual re-indexing needed until the next re-check.
//
//  - Autocomplete works the same way, minus markers: on a typing pause with
//    the caret collapsed, the plain text up to the caret is sent as
//    context; the short suggestion that comes back is shown as a floating
//    chip next to the caret (positioned via the browser's native
//    Selection/Range APIs, since CKEditor's editable is a real
//    contentEditable element) and inserted at the caret on Tab.
//
//  - The native DOM listeners (click/keyup/keydown/blur) are attached once,
//    inside CKEditor's `onReady` callback, which only ever fires once per
//    mount. To avoid those listeners forever seeing the *initial* render's
//    props/state (a classic stale-closure bug), anything they need that can
//    change later is read through a ref (`*Ref.current`) that a plain
//    render-time effect keeps pointed at the latest value/function — the
//    ref object itself never changes, so even a listener created on mount
//    always reads current data through it.
// ─────────────────────────────────────────────────────────────────────────

const GRAMMAR_MARKER_GROUP = 'grammarError';
const AUTOCOMPLETE_DEBOUNCE_MS = 800;
// Grammar checking auto-runs this long after the office stops typing — long
// enough that a normal typing pause (thinking, reading back a sentence)
// doesn't fire a request, short enough that mistakes get flagged without
// ever having to click "Check now". Every keystroke resets the timer, so a
// continuously-typing office only ever pays for one request per 3s pause,
// not one per keystroke.
const GRAMMAR_CHECK_DEBOUNCE_MS = 3000;
const MIN_CHARS_FOR_GRAMMAR_CHECK = 8;
const MIN_CHARS_FOR_AUTOCOMPLETE = 6;

/** Walks up from `el` looking for the nearest ancestor that actually
 *  scrolls (used by withScrollLock below to also cover a scrollable
 *  wrapper around the editor + a side-by-side preview, not just the
 *  window). */
function findScrollableAncestor(el: HTMLElement | null): HTMLElement | null {
  let node = el?.parentElement ?? null;
  while (node && node !== document.body && node !== document.documentElement) {
    const style = window.getComputedStyle(node);
    const scrollsY = /(auto|scroll|overlay)/.test(style.overflowY);
    if (scrollsY && node.scrollHeight > node.clientHeight) return node;
    node = node.parentElement;
  }
  return null;
}

/** Runs `mutate` (a synchronous CKEditor model.change) and restores
 *  whatever the page/nearest scrollable container's scroll position was
 *  right before it, across a couple of animation frames.
 *
 *  Why this exists: CKEditor's own "keep the selection visible" logic
 *  (plus, on some layouts, the browser's native focus-follow-selection
 *  behavior) can nudge the whole page down a little after a
 *  programmatic insert like "Tab to accept autocomplete" or "Apply
 *  suggestion" — even though the caret was already fully on-screen
 *  before the insert. The nudge happens on the *next* render/layout
 *  pass, not synchronously with the edit, so a single restore right
 *  after `mutate()` isn't enough — it has to happen after that pass,
 *  hence the double requestAnimationFrame. */
function withScrollLock(anchorEl: HTMLElement | null, mutate: () => void) {
  const windowX = window.scrollX;
  const windowY = window.scrollY;
  const scrollable = findScrollableAncestor(anchorEl);
  const containerTop = scrollable?.scrollTop;

  mutate();

  const restore = () => {
    window.scrollTo(windowX, windowY);
    if (scrollable && containerTop != null) scrollable.scrollTop = containerTop;
  };
  requestAnimationFrame(() => {
    restore();
    requestAnimationFrame(restore);
  });
}

interface CharSpan {
  start: any; // CKEditor model Position
  end: any; // CKEditor model Position
}


/** Walks the whole model document once, returning its plain text plus a
 *  per-character map back to model positions (see doc comment above). */
function extractPlainTextIndex(editor: any): { text: string; spans: (CharSpan | null)[] } {
  const model = editor.model;
  const root = model.document.getRoot();
  const range = model.createRangeIn(root);

  let text = '';
  const spans: (CharSpan | null)[] = [];

  for (const value of range.getWalker({ ignoreElementEnd: true })) {
    if (value.type === 'elementStart') {
      const isInline = model.schema.isInline(value.item);
      if (!isInline && text.length && !text.endsWith('\n')) {
        text += '\n';
        spans.push(null);
      }
    } else if (value.type === 'text') {
      const data: string = value.item.data;
      const startPos = value.previousPosition;
      for (let i = 0; i < data.length; i++) {
        spans.push({ start: startPos.getShiftedBy(i), end: startPos.getShiftedBy(i + 1) });
      }
      text += data;
    }
  }

  return { text, spans };
}

/** Plain text of the document from its very start up to the current caret —
 *  used as the autocomplete prompt's context. Returns null if the selection
 *  isn't a plain collapsed caret (e.g. a range is selected). */
function extractTextBeforeCaret(editor: any): string | null {
  const model = editor.model;
  const selection = model.document.selection;
  if (!selection.isCollapsed) return null;
  const caret = selection.getFirstPosition();
  if (!caret) return null;
  const root = model.document.getRoot();
  const range = model.createRange(model.createPositionAt(root, 0), caret);

  let text = '';
  for (const value of range.getWalker({ ignoreElementEnd: true })) {
    if (value.type === 'elementStart') {
      const isInline = model.schema.isInline(value.item);
      if (!isInline && text.length && !text.endsWith('\n')) text += '\n';
    } else if (value.type === 'text') {
      text += value.item.data;
    }
  }
  return text;
}

function clearGrammarMarkers(editor: any) {
  const names: string[] = [];
  for (const marker of editor.model.markers) {
    if (marker.name.startsWith(`${GRAMMAR_MARKER_GROUP}:`)) names.push(marker.name);
  }
  if (!names.length) return;
  editor.model.change((writer: any) => {
    names.forEach((n) => writer.removeMarker(n));
  });
}

interface PlacedIssue {
  id: string;
  markerName: string;
  issue: GrammarIssue;
}

/** Finds each issue's `original` text in the document and turns it into a
 *  highlighted marker. Issues whose text can't be safely located (already
 *  edited away, or spans a block boundary) are silently skipped rather than
 *  guessed at. Returns only the issues that were actually placed. */
function placeGrammarMarkers(editor: any, issues: GrammarIssue[]): PlacedIssue[] {
  const { text, spans } = extractPlainTextIndex(editor);
  const claimed = new Array(text.length).fill(false);
  const placed: PlacedIssue[] = [];

  editor.model.change((writer: any) => {
    issues.forEach((issue, idx) => {
      const needle = issue.original;
      if (!needle || !needle.trim()) return;

      let searchFrom = 0;
      let foundStart = -1;
      while (true) {
        const at = text.indexOf(needle, searchFrom);
        if (at === -1) break;
        const slice = spans.slice(at, at + needle.length);
        const overlapsClaimed = claimed.slice(at, at + needle.length).some(Boolean);
        const crossesBlockBoundary = slice.some((s) => s === null);
        if (!overlapsClaimed && !crossesBlockBoundary) {
          foundStart = at;
          break;
        }
        searchFrom = at + 1;
      }
      if (foundStart === -1) return;

      for (let i = foundStart; i < foundStart + needle.length; i++) claimed[i] = true;
      const startSpan = spans[foundStart] as CharSpan;
      const endSpan = spans[foundStart + needle.length - 1] as CharSpan;
      const range = editor.model.createRange(startSpan.start, endSpan.end);
      const id = String(idx);
      const markerName = `${GRAMMAR_MARKER_GROUP}:${id}`;
      writer.addMarker(markerName, { range, usingOperation: false, affectsData: false });
      placed.push({ id, markerName, issue });
    });
  });

  return placed;
}

/** True if the accepted autocomplete text needs a leading space inserted —
 *  i.e. `context` doesn't already end with whitespace and `suggestion`
 *  doesn't already start with punctuation/whitespace of its own. */
function needsLeadingSpace(context: string, suggestion: string): boolean {
  if (!context.length) return false;
  if (/\s$/.test(context)) return false;
  if (/^[,.!?;:)'"’”\s]/.test(suggestion)) return false;
  return true;
}

interface GrammarPopoverState {
  placedId: string;
  x: number;
  y: number;
}

// The popover/autocomplete chip below are `position: fixed` and anchored
// using viewport-relative coordinates from getBoundingClientRect(). That
// only works correctly if they're positioned relative to the *viewport*.
// But when this editor is used inside a Radix Dialog (e.g. the "New email
// template" modal), the dialog's content panel is centered with a CSS
// `transform` (translate-x/-y) — and per spec, a transformed ancestor
// becomes the containing block for any `position: fixed` descendant. So
// without a portal, these elements end up positioned relative to the
// *modal panel* instead of the viewport, which pushes them outside the
// modal's bounds (and off-screen/clipped) instead of anchoring under the
// clicked word. Rendering them into a portal on `document.body` escapes
// the modal's DOM subtree entirely and restores normal viewport-relative
// `position: fixed` behavior. We additionally clamp the coordinates so
// the popover never renders partly off-screen even in a narrow viewport.
const POPOVER_WIDTH = 280;
const POPOVER_EST_HEIGHT = 190;
function clampToViewport(x: number, y: number, width: number, estHeight: number) {
  if (typeof window === 'undefined') return { left: x, top: y };
  const margin = 12;
  const maxLeft = Math.max(margin, window.innerWidth - width - margin);
  const maxTop = Math.max(margin, window.innerHeight - estHeight - margin);
  return {
    left: Math.min(Math.max(x, margin), maxLeft),
    top: Math.min(Math.max(y, margin), maxTop),
  };
}

interface AutocompleteState {
  suggestion: string;
  x: number;
  y: number;
  /** The context text the suggestion was generated for — used to detect a
   *  stale suggestion if the caret moved before the reply arrived. */
  contextAtRequest: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// TRIP HIGHLIGHTS — "Enter" starts a new highlight
//
// A Trip Highlights entry is <div class="chn-highlight"><h3 class="chn-highlight-title">…</h3></div>; the
// orange bullet is drawn by the *div* (see pdf-body-print.css), not by the h3. CKEditor's normal Enter would only
// start another <h3>/<p> INSIDE the same div — no new bullet, wrong style. So, when the caret is in a highlight
// title, Enter instead starts a whole new highlight (a clone of the same div + h3, so it gets exactly the same
// bullet, font, colour and spacing in the editor, the live preview and the PDF):
//   • caret at the end of the title   → a new empty highlight right after it, caret in it
//   • caret in the middle of a title  → the title is split in two highlights (formatting such as bold is kept)
//   • caret at the start of a title   → an empty highlight is added above, the caret stays with the text
//   • Enter on an EMPTY highlight     → nothing (no stacking of empty bullets); Backspace removes an empty one
// Anything that is not a caret/selection inside one highlight title falls through to CKEditor's normal Enter.
// Returns true when it handled the keypress.
// ─────────────────────────────────────────────────────────────────────────────
function splitTripHighlightAtCaret(editor: any): boolean {
  const model = editor.model;
  const mapper = editor.editing.mapper;
  const selection = model.document.selection;
  const first = selection.getFirstPosition();
  const last = selection.getLastPosition();
  if (!first || !last) return false;

  // The highlight (div + title) that a model position sits in, found through the editing view so it does not depend
  // on how General HTML Support names its model elements. null = not inside a highlight title.
  const findHighlight = (modelPos: any): { title: any; box: any } | null => {
    const viewPos = mapper.toViewPosition(modelPos);
    const chain: any[] = viewPos.parent.getAncestors({ includeSelf: true });
    const viewTitle = chain.find((n) => n.is('element', 'h3') && n.hasClass('chn-highlight-title'));
    const viewBox = chain.find((n) => n.is('element', 'div') && n.hasClass('chn-highlight'));
    if (!viewTitle || !viewBox) return null;
    const title = mapper.toModelElement(viewTitle);
    const box = mapper.toModelElement(viewBox);
    if (!title || !box || title.parent !== box || !box.parent) return null;
    return { title, box };
  };

  const hit = findHighlight(first);
  if (!hit) return false;
  // A selection that runs outside this one title keeps CKEditor's normal Enter.
  if (!selection.isCollapsed && last.parent !== first.parent) return false;
  const { title, box } = hit;

  // Enter over selected text replaces it, like everywhere else.
  if (!selection.isCollapsed) model.deleteContent(selection);

  const caret = model.document.selection.getFirstPosition();
  if (!caret || caret.parent !== title) return false;
  if (title.isEmpty) return true; // empty highlight: swallow the Enter

  model.change((writer: any) => {
    const makeEmptyHighlight = () => {
      const newBox = writer.createElement(box.name, box.getAttributes());
      const newTitle = writer.createElement(title.name, title.getAttributes());
      writer.append(newTitle, newBox);
      return { newBox, newTitle };
    };
    if (caret.isAtEnd) {
      const { newBox, newTitle } = makeEmptyHighlight();
      writer.insert(newBox, box, 'after');
      writer.setSelection(newTitle, 'in');
    } else if (caret.isAtStart) {
      const { newBox } = makeEmptyHighlight();
      writer.insert(newBox, box, 'before');
    } else {
      writer.split(caret, box.parent);
      const newBox = box.nextSibling;
      const newTitle = newBox && newBox.is('element') ? newBox.getChild(0) : null;
      if (newTitle && newTitle.is('element')) writer.setSelection(newTitle, 0);
    }
  });
  return true;
}

export function RichTextEditor({
  value,
  onChange,
  onUploadImage,
  placeholder,
  minHeight = 640,
  compact = false,
  enableAiAssist = true,
  disableImageInsert = false,
  preserveFormatting = false,
}: RichTextEditorProps) {
  // CKEditor's `data` prop only seeds the editor's INITIAL content — once
  // mounted, it's an uncontrolled component, and changing `value` again
  // (e.g. after "Regenerate from Itinerary") is silently ignored by
  // CKEditor itself. This ref holds the live editor instance so we can
  // push external value changes in imperatively via editor.setData().
  const editorInstanceRef = useRef<any>(null);
  // Tracks the last HTML *this component itself* emitted via onChange, so
  // the sync effect below can tell "value changed because the user typed"
  // (skip — already reflected in the editor, and re-applying would reset
  // the cursor/selection on every keystroke) apart from "value changed
  // because something external replaced it" (apply via setData).
  const lastEmittedValueRef = useRef(value);

  // ── AI assist state ───────────────────────────────────────────────────
  const [checking, setChecking] = useState(false);
  const [issueCount, setIssueCount] = useState(0);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [showIssuesList, setShowIssuesList] = useState(false);
  const [popover, setPopover] = useState<GrammarPopoverState | null>(null);
  const [autocomplete, setAutocomplete] = useState<AutocompleteState | null>(null);
  const [assistEnabled, setAssistEnabled] = useState(enableAiAssist);
  const [lastChecked, setLastChecked] = useState<number | null>(null);

  const placedIssuesRef = useRef<Map<string, PlacedIssue>>(new Map());
  const grammarAbortRef = useRef<AbortController | null>(null);
  const grammarDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autocompleteDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autocompleteAbortRef = useRef<AbortController | null>(null);
  // Suppresses the parent `onChange` for edits CKEditor reports purely as a
  // side effect of adding/removing our cosmetic grammar markers (belt and
  // braces alongside affectsData: false above — see the marker doc comment).
  const suppressDirtyRef = useRef(false);

  // Refs that always mirror the latest state/props — read by the native DOM
  // listeners registered once inside onReady (see the big doc comment
  // above) so they never act on stale data from the render they were
  // created in.
  const autocompleteRef = useRef<AutocompleteState | null>(null);
  useEffect(() => { autocompleteRef.current = autocomplete; }, [autocomplete]);

  useEffect(() => {
    const editor = editorInstanceRef.current;
    if (!editor) return;
    if (value === lastEmittedValueRef.current) return; // our own edit echoing back — no-op
    if (value === editor.getData()) return; // already in sync
    editor.setData(value ?? '');
    lastEmittedValueRef.current = value;
    // Content was replaced wholesale (template switch, AI rewrite,
    // "Regenerate from Itinerary"...) — any grammar highlights/ghost
    // suggestion now point at stale positions, and any debounced check
    // queued for the OLD content should not fire on top of the fresh
    // immediate check below.
    if (grammarDebounceRef.current) {
      clearTimeout(grammarDebounceRef.current);
      grammarDebounceRef.current = null;
    }
    clearGrammarMarkers(editor);
    placedIssuesRef.current = new Map();
    setIssueCount(0);
    setPopover(null);
    setAutocomplete(null);
    // The old highlights are gone but the new content hasn't been checked
    // yet — without this, the assist bar just sits there silently "clean"
    // until the office types another character.
    if (assistEnabled) runGrammarCheck(editor);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // Grammar checking runs automatically, debounced GRAMMAR_CHECK_DEBOUNCE_MS
  // after the office stops typing (see scheduleGrammarCheck below) — no
  // button click required. It also runs immediately (no debounce) on mount
  // if there's existing content, when AI assist is toggled back on, after a
  // wholesale content replace (template switch, "Regenerate from
  // Itinerary"), and via the "Check now" button for anyone who wants an
  // instant re-check instead of waiting out the debounce.
  const runGrammarCheck = (editor: any) => {
    if (!assistEnabled) return;

    const fire = async () => {
      const { text } = extractPlainTextIndex(editor);
      if (text.trim().length < MIN_CHARS_FOR_GRAMMAR_CHECK) {
        clearGrammarMarkers(editor);
        placedIssuesRef.current = new Map();
        setIssueCount(0);
        return;
      }
      grammarAbortRef.current?.abort();
      const controller = new AbortController();
      grammarAbortRef.current = controller;
      setChecking(true);
      setCheckError(null);
      try {
        const issues = await aiAssistApi.checkGrammar(text, controller.signal);
        if (controller.signal.aborted) return;
        suppressDirtyRef.current = true;
        clearGrammarMarkers(editor);
        const placed = placeGrammarMarkers(editor, issues);
        suppressDirtyRef.current = false;
        placedIssuesRef.current = new Map(placed.map((p) => [p.id, p]));
        setIssueCount(placed.length);
        setLastChecked(Date.now());
      } catch (err: any) {
        if (controller.signal.aborted) return;
        setCheckError(err?.response?.data?.message ?? err?.message ?? 'Grammar check failed');
      } finally {
        if (!controller.signal.aborted) setChecking(false);
      }
    };

    fire();
  };

  /** Debounced wrapper around runGrammarCheck — called on every edit.
   *  Every keystroke pushes the timer back out, so it only actually fires
   *  once the office has paused for GRAMMAR_CHECK_DEBOUNCE_MS. */
  const scheduleGrammarCheck = (editor: any) => {
    if (!assistEnabled) return;
    if (grammarDebounceRef.current) clearTimeout(grammarDebounceRef.current);
    grammarDebounceRef.current = setTimeout(() => {
      grammarDebounceRef.current = null;
      runGrammarCheck(editor);
    }, GRAMMAR_CHECK_DEBOUNCE_MS);
  };

  const applyIssue = (editor: any, placedId: string) => {
    const placed = placedIssuesRef.current.get(placedId);
    if (!placed) return;
    const marker = editor.model.markers.get(placed.markerName);
    if (!marker) return;
    suppressDirtyRef.current = true;
    withScrollLock(editor.ui.getEditableElement() ?? null, () => {
      editor.model.change((writer: any) => {
        const range = marker.getRange();
        writer.remove(range);
        writer.insertText(placed.issue.suggestion, range.start);
        writer.removeMarker(placed.markerName);
      });
    });
    suppressDirtyRef.current = false;
    // The replacement text change above is a real edit — surface it to the
    // parent like any other keystroke would be.
    const html = editor.getData();
    onChange(html);
    lastEmittedValueRef.current = html;
    placedIssuesRef.current.delete(placedId);
    setIssueCount((n) => Math.max(0, n - 1));
    setPopover(null);
  };

  const dismissIssue = (editor: any, placedId: string) => {
    const placed = placedIssuesRef.current.get(placedId);
    if (!placed) return;
    suppressDirtyRef.current = true;
    editor.model.change((writer: any) => {
      if (editor.model.markers.get(placed.markerName)) writer.removeMarker(placed.markerName);
    });
    suppressDirtyRef.current = false;
    placedIssuesRef.current.delete(placedId);
    setIssueCount((n) => Math.max(0, n - 1));
    setPopover(null);
  };

  const applyAllIssues = (editor: any) => {
    const all = Array.from(placedIssuesRef.current.values());
    // Apply from the end of the document backwards so replacing one issue's
    // text can't shift another not-yet-applied issue out from under it
    // (markers are live and self-adjust, but this keeps it simple/robust).
    //
    // NOTE: Position#compareWith() returns the STRING 'before' | 'same' |
    // 'after' | 'different' — not a number — so it can't be handed straight
    // to Array#sort's comparator (every comparison coerces to NaN, which
    // sort treats as "equal", so nothing actually got reordered and issues
    // were being applied in plain document order instead of end-to-start).
    all
      .map((p) => ({ p, pos: editor.model.markers.get(p.markerName)?.getStart() }))
      .filter((x): x is { p: PlacedIssue; pos: any } => !!x.pos)
      .sort((a, b) => {
        const cmp = a.pos.compareWith(b.pos);
        if (cmp === 'after') return -1; // a is later in the doc — process it first
        if (cmp === 'before') return 1;
        return 0;
      })
      .forEach(({ p }) => applyIssue(editor, p.id));
    setShowIssuesList(false);
  };

  // ── Autocomplete ──────────────────────────────────────────────────────
  const getCaretClientRect = (editableEl: HTMLElement): DOMRect | null => {
    try {
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return null;
      const domRange = sel.getRangeAt(0).cloneRange();
      if (!editableEl.isConnected || !editableEl.contains(domRange.startContainer)) return null;
      domRange.collapse(true);
      const rects = domRange.getClientRects();
      const rect = rects[0] ?? domRange.getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0 && rect.top === 0 && rect.left === 0)) return null;
      return rect;
    } catch {
      // The selection/range can point at a node the editor has already
      // torn down by the time this runs (e.g. a debounced call landing
      // right after content was replaced) — treat that as "no caret to
      // anchor to" rather than letting a DOM API throw crash the editor.
      return null;
    }
  };

  const scheduleAutocomplete = (editor: any, editableEl: HTMLElement) => {
    if (!assistEnabled) return;
    if (autocompleteDebounceRef.current) clearTimeout(autocompleteDebounceRef.current);
    setAutocomplete(null);

    autocompleteDebounceRef.current = setTimeout(async () => {
      const context = extractTextBeforeCaret(editor);
      if (!context || context.trim().length < MIN_CHARS_FOR_AUTOCOMPLETE) return;
      if (!/\s$/.test(context) && !/[.,!?;:]\s*$/.test(context)) {
        // Mid-word — wait until the office finishes the word (next pause)
        // rather than suggesting a completion for a half-typed token.
        return;
      }
      const rect = getCaretClientRect(editableEl);
      if (!rect) return;

      autocompleteAbortRef.current?.abort();
      const controller = new AbortController();
      autocompleteAbortRef.current = controller;
      try {
        const suggestion = await aiAssistApi.autocomplete(context, controller.signal);
        if (controller.signal.aborted || !suggestion.trim()) return;
        // Bail if the caret moved on while we were waiting for a reply.
        const stillCurrent = extractTextBeforeCaret(editor);
        if (stillCurrent !== context) return;
        setAutocomplete({ suggestion: suggestion.trim(), x: rect.left, y: rect.bottom, contextAtRequest: context });
      } catch {
        // Silent — autocomplete is a non-critical convenience feature.
      }
    }, AUTOCOMPLETE_DEBOUNCE_MS);
  };

  const acceptAutocomplete = (editor: any) => {
    const ghost = autocompleteRef.current;
    if (!ghost) return;
    const current = extractTextBeforeCaret(editor);
    if (current !== ghost.contextAtRequest) {
      setAutocomplete(null);
      return;
    }
    const insertText = (needsLeadingSpace(current ?? '', ghost.suggestion) ? ' ' : '') + ghost.suggestion;
    // Without this, accepting a suggestion visibly nudges the page down a
    // little — CKEditor's own "keep the selection in view" logic (and,
    // depending on the surrounding layout, the browser's native
    // focus-follows-selection scrolling) fires on the render pass right
    // after this insert, even though the caret was already fully visible.
    // Locking scroll here keeps the editor (and whatever preview sits
    // next to it) exactly where the office was typing.
    withScrollLock(editor.ui.getEditableElement() ?? null, () => {
      editor.model.change((writer: any) => {
        const pos = editor.model.document.selection.getFirstPosition();
        writer.insertText(insertText, pos);
        writer.setSelection(pos.getShiftedBy(insertText.length));
      });
    });
    const html = editor.getData();
    onChange(html);
    lastEmittedValueRef.current = html;
    setAutocomplete(null);
  };

  // Refs mirroring the latest versions of the two functions above, plus
  // `assistEnabled` — read by the native listeners set up once in onReady.
  const scheduleAutocompleteRef = useRef(scheduleAutocomplete);
  useEffect(() => { scheduleAutocompleteRef.current = scheduleAutocomplete; });
  const acceptAutocompleteRef = useRef(acceptAutocomplete);
  useEffect(() => { acceptAutocompleteRef.current = acceptAutocomplete; });

  // Cleanup pending timers/requests on unmount.
  useEffect(() => {
    return () => {
      if (autocompleteDebounceRef.current) clearTimeout(autocompleteDebounceRef.current);
      if (grammarDebounceRef.current) clearTimeout(grammarDebounceRef.current);
      grammarAbortRef.current?.abort();
      autocompleteAbortRef.current?.abort();
    };
  }, []);

  // Re-run (or clear) grammar highlighting when the office toggles AI assist off/on.
  useEffect(() => {
    const editor = editorInstanceRef.current;
    if (!editor) return;
    if (!assistEnabled) {
      if (autocompleteDebounceRef.current) clearTimeout(autocompleteDebounceRef.current);
      if (grammarDebounceRef.current) clearTimeout(grammarDebounceRef.current);
      grammarAbortRef.current?.abort();
      autocompleteAbortRef.current?.abort();
      clearGrammarMarkers(editor);
      placedIssuesRef.current = new Map();
      setIssueCount(0);
      setChecking(false);
      setPopover(null);
      setAutocomplete(null);
    } else {
      runGrammarCheck(editor);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assistEnabled]);

  const activePopoverIssue = useMemo(() => {
    if (!popover) return null;
    return placedIssuesRef.current.get(popover.placedId)?.issue ?? null;
  }, [popover, issueCount]);

  return (
    <div
      className={`rte-shell${preserveFormatting ? ' rte-preserve' : ''}`}
      style={{ ['--rte-min-height' as any]: `${minHeight}px`, position: 'relative' }}
    >
      {preserveFormatting && <RichHtmlStyles />}
      {enableAiAssist && (
        <div className="rte-assist-bar">
          <div className="rte-assist-bar-left">
            <Sparkles size={12} className="rte-assist-icon" />
            <span className="rte-assist-label">Grammar &amp; AI Assist</span>
          </div>
          <div className="rte-assist-bar-right">
            {checkError && (
              <span className="rte-assist-error" title={checkError}>
                <AlertTriangle size={11} /> Check failed
              </span>
            )}
            {!checking && issueCount === 0 && lastChecked && assistEnabled && (
              <span className="rte-assist-clean">
                <CheckCircle2 size={12} /> No issues found
              </span>
            )}
            {issueCount > 0 && (
              <button
                type="button"
                className="rte-assist-badge"
                onClick={() => setShowIssuesList((v) => !v)}
                title="Show grammar issues"
              >
                <AlertTriangle size={11} />
                {issueCount} issue{issueCount === 1 ? '' : 's'}
              </button>
            )}
            <button
              type="button"
              className="rte-assist-check-btn"
              disabled={checking || !assistEnabled}
              title="Grammar auto-checks ~3s after you stop typing — click for an instant check instead of waiting"
              onClick={() => {
                const editor = editorInstanceRef.current;
                if (!editor) return;
                if (grammarDebounceRef.current) {
                  clearTimeout(grammarDebounceRef.current);
                  grammarDebounceRef.current = null;
                }
                runGrammarCheck(editor);
              }}
            >
              {checking ? <Loader2 size={11} className="rte-spin" /> : <Sparkles size={11} />}
              Check now
            </button>
            <button
              type="button"
              className="rte-assist-toggle"
              onClick={() => setAssistEnabled((v) => !v)}
              title={assistEnabled ? 'Turn off grammar check & autocomplete' : 'Turn on grammar check & autocomplete'}
            >
              {assistEnabled ? 'On' : 'Off'}
            </button>
          </div>

          {showIssuesList && issueCount > 0 && (
            <div className="rte-issues-panel">
              <div className="rte-issues-panel-header">
                <span>{issueCount} issue{issueCount === 1 ? '' : 's'} found</span>
                <button
                  type="button"
                  className="rte-fix-all-btn"
                  onClick={() => editorInstanceRef.current && applyAllIssues(editorInstanceRef.current)}
                >
                  <Wand2 size={11} /> Fix all
                </button>
              </div>
              <div className="rte-issues-panel-list">
                {Array.from(placedIssuesRef.current.values()).map((p) => (
                  <div key={p.id} className="rte-issue-row">
                    <div className="rte-issue-row-text">
                      <span className={`rte-issue-type rte-issue-type-${p.issue.type}`}>{p.issue.type}</span>
                      <span className="rte-issue-original">“{p.issue.original}”</span>
                      <span className="rte-issue-arrow">→</span>
                      <span className="rte-issue-suggestion">“{p.issue.suggestion}”</span>
                    </div>
                    <div className="rte-issue-row-actions">
                      <button type="button" onClick={() => editorInstanceRef.current && applyIssue(editorInstanceRef.current, p.id)}>
                        Apply
                      </button>
                      <button type="button" onClick={() => editorInstanceRef.current && dismissIssue(editorInstanceRef.current, p.id)}>
                        Ignore
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <CKEditor
        editor={ClassicEditor}
        data={value}
        config={{
          // Free/open-source (GPL) usage — no paid license key required.
          licenseKey: 'GPL',
          plugins: disableImageInsert
            ? [
                Essentials,
                Paragraph,
                Heading,
                Bold,
                Italic,
                List,
                Link,
                Table,
                TableToolbar,
                BlockQuote,
                // Image (data-schema recognition only) + caption/alt-text so
                // already-existing `<figure class="image">` content (e.g.
                // the auto-appended weather graphic) still loads/renders —
                // but NOT ImageUpload/ImageInsert/ImageInsertViaUrl/
                // FileRepository/ImageStyle/ImageResize, which is what
                // actually lets the office insert a NEW image or
                // drag/resize/realign an existing one. GeneralHtmlSupport
                // lets the system-managed `<figure class="day-photo-row …">`
                // auto-inserted per day (see buildDayImageFigure in
                // itinerary-pdf.service.ts) load as inert, non-editable raw
                // HTML instead of being stripped as unrecognized content —
                // it's deliberately a different class than "image" so
                // CKEditor's own Image plugin never claims it as a widget.
                Image,
                ImageCaption,
                ImageTextAlternative,
                LinkImage,
                AutoImage,
                GeneralHtmlSupport,
                MediaEmbed,
                PageBreak,
              ]
            : [
                Essentials,
                Paragraph,
                Heading,
                Bold,
                Italic,
                List,
                Link,
                Table,
                TableToolbar,
                BlockQuote,
                Image,
                ImageToolbar,
                ImageStyle,
                ImageResize,
                ImageUpload,
                ImageInsert,
                ImageInsertViaUrl,
                ImageCaption,
                ImageTextAlternative,
                LinkImage,
                AutoImage,
                FileRepository,
                MediaEmbed,
                PageBreak,
                ...(preserveFormatting ? PRESERVE_PLUGINS : []),
              ],
          placeholder: placeholder ?? 'Start writing the itinerary document…',
          toolbar: preserveFormatting && !disableImageInsert
            ? PRESERVE_TOOLBAR
            : disableImageInsert
            ? [
                'heading', '|',
                'bold', 'italic', '|',
                'bulletedList', 'numberedList', '|',
                'link', 'insertTable', 'blockQuote', '|',
                // No 'insertImage' here — see the plugins list above. A
                // per-day photo (when one exists) is placed automatically as
                // a full-width banner and is never editable from this
                // toolbar; gallery photos are managed from the "Images"
                // panel outside this editor instead.
                'mediaEmbed', '|',
                'pageBreak', '|',
                'undo', 'redo',
              ]
            : compact
            ? [
                'bold', 'italic', '|',
                'bulletedList', 'numberedList', '|',
                'link', 'insertTable', 'blockQuote', '|',
                'insertImage', '|',
                'undo', 'redo',
              ]
            : [
            'heading', '|',
            'bold', 'italic', '|',
            'bulletedList', 'numberedList', '|',
            'link', 'insertTable', 'blockQuote', '|',
            // Unified "Insert image" dropdown (upload from computer, or
            // paste a URL) — the WordPress "Add Media" button equivalent.
            // Once an image is in the document, clicking it opens the
            // WordPress-style floating toolbar configured under `image.
            // toolbar` below (alignment, caption, alt text, link, size).
            'insertImage', 'mediaEmbed', '|',
            'pageBreak', '|',
            'undo', 'redo',
          ],
          table: preserveFormatting
            ? {
                contentToolbar: ['tableColumn', 'tableRow', 'mergeTableCells', 'tableProperties', 'tableCellProperties'],
              }
            : {
                contentToolbar: ['tableColumn', 'tableRow', 'mergeTableCells'],
              },
          // The hyperlinks the backend auto-generates for hotel/airline/
          // transport/guide/permit/activity-supplier/itinerary names (see
          // linkedName() in itinerary-pdf.service.ts) are absolute
          // http(s)://… URLs pointing back at this app's own master-data
          // pages, carrying `target="_blank" rel="noopener noreferrer"` so
          // clicking one from the PDF-body preview opens that record in a
          // new tab instead of navigating away from the editor. CKEditor's
          // Link plugin only ever preserves `href` as its own model
          // attribute by default — every other attribute on an `<a>`,
          // target/rel included, is silently dropped the moment the HTML
          // round-trips through the editor's data pipeline (on load AND on
          // every save), the exact same "attribute quietly stripped by the
          // editor" failure already documented for `pdf-bleed-*` above.
          // `addTargetToExternalLinks` is CKEditor's own built-in decorator
          // for exactly this — it matches any `http(s)://`-prefixed href
          // (which every linkedName() URL is) and re-adds
          // target="_blank" rel="noopener noreferrer" on both load and
          // save, so the links keep working after the office edits and
          // re-saves the document, not just on first load.
          link: {
            addTargetToExternalLinks: true,
          },
          // When image insertion is disabled there's no `image.toolbar`/
          // `image.styles`/`insert` config at all — those all belong to the
          // ImageStyle/ImageResize/insertImage-dropdown plugins, which
          // aren't loaded above, so configuring them here would be dead
          // config for a floating toolbar that can never appear (no
          // ImageToolbar plugin either).
          ...(disableImageInsert
            ? {
                htmlSupport: {
                  // Least-privilege allow-list: only the exact day-photo
                  // figure/img shape buildDayImageFigure() emits, so this
                  // can't become a back door for inserting arbitrary HTML.
                  allow: [
                    {
                      // The `--(left|center|right)` variants are legacy —
                      // still allow-listed so any not-yet-cleaned-up saved
                      // document (see stripDayPhotoPlaceholderFigures in
                      // ItineraryPdfEditor.tsx) still loads without being
                      // stripped as unrecognized content; new figures are
                      // always plain `day-photo-row` now (full-width, see
                      // buildDayImageFigure in itinerary-pdf.service.ts).
                      // `pdf-bleed-(top|bottom|center)` is the shared bleed
                      // modifier buildDayImageFigure() always pairs this
                      // with (see that function's doc comment) — without
                      // allow-listing it here too, GeneralHtmlSupport
                      // silently strips it every time this content round-
                      // trips through the editor (on load AND on every
                      // save), which is why the bleed CSS in
                      // pdf-body-print.css/bodyStyles() never actually took
                      // effect: the class those rules key off of never
                      // survived past the editor. Every day/gallery photo
                      // rendering as a plain contained banner with no
                      // full-bleed edge and no logo coverage, no matter how
                      // correct the CSS itself was, is exactly what a
                      // stripped modifier class looks like.
                      name: 'figure',
                      classes: ['day-photo-row', /^day-photo-row--(left|center|right)$/, /^pdf-bleed-(top|bottom|center)$/],
                      attributes: { 'data-day-photo': true, contenteditable: 'false' },
                    },
                    {
                      name: 'img',
                      classes: ['day-photo-img'],
                      attributes: { src: true, alt: true },
                    },
                    // Gallery images (the "Images" panel's 0-10 scattered
                    // photos) — same least-privilege reasoning as the
                    // day-photo entries above, matching exactly the shape
                    // buildGalleryImageFigureHtml() emits in
                    // ItineraryPdfEditor.tsx. Same `pdf-bleed-*` allow-list
                    // gap as day-photo-row above — this class is what
                    // pdf-bleed-top/bottom/center's page-break + negative-
                    // margin rules key off of, so without it here the
                    // gallery photo silently loses its bleed the same way.
                    {
                      name: 'figure',
                      classes: [
                        'gallery-photo-row',
                        /^gallery-photo-row--(left|center|right|lg|md|sm|xs)$/,
                        // Page-aware extra-image layouts (left / bottom / top
                        // / right + the bottom layout's `lift-N` steps) —
                        // emitted by galleryPagePlanner.ts. Must be listed
                        // here or CKEditor strips them on load/save and the
                        // photo falls back to a plain unstyled image.
                        /^gallery-photo-row--layout(-(left|right|top|bottom))?$/,
                        /^gallery-photo-row--lift-([1-9]|1[0-2])$/,
                        /^pdf-bleed-(top|bottom|center)$/,
                      ],
                      attributes: { 'data-gallery-photo': true, contenteditable: 'false' },
                    },
                    {
                      name: 'img',
                      classes: ['gallery-photo-img'],
                      attributes: { src: true, alt: true },
                    },
                    // Optional title-card caption overlay on a top/bottom
                    // full-page gallery photo — see the `caption` param on
                    // buildGalleryImageFigureHtml() in ItineraryPdfEditor.tsx
                    // and the `.pdf-photo-caption` rule in pdf-body-print.css.
                    // Without this entry GeneralHtmlSupport strips the
                    // element (and its class, and its text) the same way it
                    // used to strip `pdf-bleed-*` before that was allow-
                    // listed above.
                    {
                      name: 'figcaption',
                      classes: ['pdf-photo-caption'],
                    },
                    // "Namaste from Nepal" intro page (buildChnIntroHtml in
                    // itinerary-pdf.service.ts) — two-column layout, drop
                    // cap, group photo and trip sign-off. Same least-
                    // privilege approach as the entries above: only the
                    // exact class names that function emits, so GHS keeps
                    // them across load/save instead of flattening the
                    // layout to plain paragraphs.
                    {
                      name: 'div',
                      classes: ['chn-namaste', 'chn-namaste-cols', 'chn-namaste-col', 'chn-namaste-present', 'chn-summary', 'chn-summary-fit-a', 'chn-summary-fit-b', 'chn-summary-fit-c', 'chn-summary-fit-d', 'chn-summary-fit-e', 'chn-summary-top', 'chn-summary-text', 'chn-summary-side', 'chn-ov-gap', 'chn-summary-days', 'chn-summary-days-grid', 'chn-summary-day', 'chn-highlights', 'chn-highlights-photos', 'chn-highlights-grid', 'chn-highlight', 'chn-itin', 'chn-itin-title', 'chn-itin-day', 'chn-itin-daylabel', 'chn-itin-body', 'chn-itin-head', 'chn-itin-row', 'chn-itin-lbl', 'chn-itin-val', 'chn-overview', 'chn-ov-head', 'chn-ov-row', 'chn-ov-day', 'chn-ov-date', 'chn-ov-act', 'chn-ov-acc', 'chn-dd', 'chn-dd-head', 'chn-dd-cols', 'chn-dd-col', 'chn-dd-body', 'chn-why', 'chn-why-row', 'chn-why-text', 'chn-addinfo', 'chn-partners', 'chn-partners-grid', 'chn-partner'],
                    },
                    { name: 'h2', classes: ['chn-excluded-title', 'chn-quotes-title', 'chn-namaste-title', 'chn-summary-title', 'chn-highlights-title', 'chn-ov-title', 'chn-why-title', 'chn-addinfo-title'] },
                    { name: 'h3', classes: ['chn-summary-days-title', 'chn-highlight-title', 'chn-why-heading', 'chn-addinfo-heading'] },
                    { name: 'p', classes: ['chn-present-title', 'chn-present-sub', 'chn-summary-day-title', 'chn-summary-day-text', 'chn-ov-range', 'chn-dd-title', 'chn-dd-date', 'chn-dd-label', 'chn-dd-val', 'chn-dd-fill', 'chn-partner-name', 'chn-partner-text', 'chn-partner-site'] },
                    { name: 'span', classes: ['chn-dropcap', 'chn-link', 'chn-summary-day-label', 'chn-dd-num'] },
                    { name: 'table', classes: ['chn-table', 'chn-table-summary'] },
                    { name: 'figure', classes: ['chn-namaste-photo', 'chn-summary-photo-tall', 'chn-summary-photo-wide', 'chn-highlights-photo', 'chn-highlights-photo-left', 'chn-highlights-photo-right', 'chn-ov-gap-photo', 'chn-ov-gap-photo-left', 'chn-ov-gap-photo-right', 'chn-why-photo', 'chn-partner-logo', 'chn-photo-off', 'chn-photo-hidden'] },
                    { name: 'img', classes: ['chn-namaste-img', 'chn-summary-img', 'chn-highlights-img', 'chn-ov-gap-img', 'chn-why-img', 'chn-partner-img'], attributes: { src: true, alt: true } },
                  ],
                },
              }
            : {
          image: {
            // WordPress-style alignment set: left/right float the image and
            // wrap body text around it, center/side are block-level, "block"
            // is the plain, unstyled default (spans the content width).
            // NOTE: CKEditor5 renamed this default preset from "full" to
            // "block" in v25+ (ckeditor/ckeditor5#9545) — using the old name
            // here throws image-style-configuration-definition-invalid /
            // toolbarview-item-unavailable on every load, since "full" is no
            // longer a recognized built-in style.
            styles: {
              options: ['alignLeft', 'alignCenter', 'alignRight', 'side', 'block'],
            },
            // Percentage-based sizing, closer to WordPress's discrete
            // Thumbnail/Medium/Large/Full presets than raw pixel dragging —
            // the resize handles on the image itself still work too for
            // free-form sizing in between these.
            resizeUnit: '%',
            resizeOptions: [
              { name: 'resizeImage:original', value: null, label: 'Original' },
              { name: 'resizeImage:25', value: '25', label: '25%' },
              { name: 'resizeImage:50', value: '50', label: '50%' },
              { name: 'resizeImage:75', value: '75', label: '75%' },
            ],
            // Insert-image dropdown offers both "Upload" (wired to
            // BookingImageUploadAdapter below) and "Insert via URL" tabs —
            // the two ways WordPress's media modal lets you add an image.
            insert: {
              integrations: ['upload', 'url'],
            },
            toolbar: [
              'imageStyle:alignLeft', 'imageStyle:alignCenter', 'imageStyle:alignRight', '|',
              'imageStyle:side', 'imageStyle:block', '|',
              'toggleImageCaption', 'linkImage', 'imageTextAlternative', '|',
              'resizeImage',
            ],
          },
            }),
          ...(preserveFormatting && !disableImageInsert
            ? {
                fontFamily: PRESERVE_FONT_FAMILY,
                fontSize: PRESERVE_FONT_SIZE,
                htmlSupport: PRESERVE_HTML_SUPPORT,
              }
            : {}),
        } as any}
        onReady={(editor) => {
          editorInstanceRef.current = editor;
          if (onUploadImage && !disableImageInsert) {
            (editor.plugins.get('FileRepository') as any).createUploadAdapter = (loader: any) =>
              new BookingImageUploadAdapter(loader, onUploadImage);
          }

          // Trip Highlights: Enter in a highlight starts a new highlight (same bullet + style) — see
          // splitTripHighlightAtCaret. Hooked onto the Enter command itself (high priority, stops the default only when
          // it handled the key), so every other Enter in every document behaves exactly as before.
          const enterCommand = editor.commands.get('enter');
          if (enterCommand) {
            enterCommand.on(
              'execute',
              (evt: any) => {
                if (editor.isReadOnly) return;
                try {
                  if (splitTripHighlightAtCaret(editor)) evt.stop();
                } catch (err) {
                  console.error('[RichTextEditor] Trip Highlights Enter handler failed — using the default Enter.', err);
                }
              },
              { priority: 'high' },
            );
          }

          // Register the (cosmetic-only) grammar-highlight converter once.
          // editingDowncast ONLY — never registered for dataDowncast, so
          // these highlights can never leak into editor.getData()/bodyHtml.
          (editor as any).conversion.for('editingDowncast').markerToHighlight({
            model: GRAMMAR_MARKER_GROUP,
            view: ({ markerName }: { markerName: string }) => {
              const id = markerName.split(':')[1];
              return {
                classes: ['grammar-error-mark'],
                attributes: { 'data-grammar-issue-id': id },
                priority: 1,
              };
            },
          });

          const editableEl = editor.ui.getEditableElement();
          if (!editableEl) {
            // Shouldn't happen in onReady for ClassicEditor, but the type
            // is HTMLElement | undefined — bail rather than crash on the
            // addEventListener calls below if it ever does.
            console.error('[RichTextEditor] CKEditor ready without an editable element — AI assist disabled for this instance.');
            return;
          }

          // Click on a highlighted mistake → open the suggestion popover.
          const onClick = (e: MouseEvent) => {
            const target = (e.target as HTMLElement).closest('.grammar-error-mark') as HTMLElement | null;
            if (!target) {
              setPopover(null);
              return;
            }
            const id = target.getAttribute('data-grammar-issue-id');
            if (!id) return;
            if (!target.isConnected) return; // stale node from a marker refresh mid-click
            let rect: DOMRect;
            try {
              rect = target.getBoundingClientRect();
            } catch {
              return;
            }
            setPopover({ placedId: id, x: rect.left, y: rect.bottom });
          };
          editableEl.addEventListener('click', onClick);

          // Autocomplete: schedule on every keyup (debounced), accept on Tab.
          // See the ref-forwarding note in the big doc comment above — this
          // listener is attached once, so it must go through *Ref.current
          // for anything that can change after mount.
          const onKeyup = (e: KeyboardEvent) => {
            if (e.key === 'Tab' || e.key === 'Escape') return; // handled in keydown below
            scheduleAutocompleteRef.current(editor, editableEl);
          };
          const onKeydown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && autocompleteRef.current) {
              setAutocomplete(null);
              return;
            }
            if (e.key === 'Tab' && autocompleteRef.current) {
              e.preventDefault();
              acceptAutocompleteRef.current(editor);
              return;
            }
            // Any other keystroke invalidates whatever ghost is showing —
            // it was computed for a different caret context.
            if (autocompleteRef.current) setAutocomplete(null);
          };
          editableEl.addEventListener('keyup', onKeyup);
          editableEl.addEventListener('keydown', onKeydown, true);

          const onBlur = () => setAutocomplete(null);
          editableEl.addEventListener('blur', onBlur, true);

          // These native listeners live on `editableEl`, which only exists
          // once CKEditor is ready — so cleanup has to be registered here
          // too, rather than in the component's unmount effect. Previously
          // this cleanup function was defined but never actually invoked
          // anywhere, which leaked all four listeners (plus everything they
          // close over — the editor instance, editableEl, component refs)
          // on every unmount of the PDF editor / Send Email modal /
          // template editor. Wiring it to CKEditor's own 'destroy' event —
          // which the `<CKEditor>` React wrapper fires and awaits when the
          // component unmounts — makes sure it actually runs.
          const cleanupGrammarAssist = () => {
            editableEl.removeEventListener('click', onClick);
            editableEl.removeEventListener('keyup', onKeyup);
            editableEl.removeEventListener('keydown', onKeydown, true);
            editableEl.removeEventListener('blur', onBlur, true);
            if (editorInstanceRef.current === editor) editorInstanceRef.current = null;
          };
          editor.on('destroy', cleanupGrammarAssist);

          // Run an initial check on mount if there's already content
          // (e.g. opening the editor on an existing document/template).
          if (assistEnabled) runGrammarCheck(editor);
        }}
        onChange={(_event, editor) => {
          const html = editor.getData();
          lastEmittedValueRef.current = html;
          if (!suppressDirtyRef.current) {
            onChange(html);
            const editableEl = editor.ui.getEditableElement();
            if (editableEl) scheduleAutocomplete(editor, editableEl);
            // Debounced auto-check — see GRAMMAR_CHECK_DEBOUNCE_MS. Runs
            // ~3s after the office stops typing, so mistakes get flagged
            // without ever having to click "Check now".
            scheduleGrammarCheck(editor);
          }
        }}
      />

      {/* Grammar suggestion popover — anchored to the clicked highlighted span.
          Rendered in a portal on document.body (see the comment above
          clampToViewport) so it always positions relative to the viewport,
          even inside a transformed Dialog panel, and is clamped so it can
          never render partly outside the visible screen. */}
      {popover && activePopoverIssue && typeof document !== 'undefined' && createPortal(
        (() => {
          const { left, top } = clampToViewport(popover.x, popover.y + 6, POPOVER_WIDTH, POPOVER_EST_HEIGHT);
          return (
            <div
              className="rte-grammar-popover"
              style={{ top, left }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="rte-grammar-popover-header">
                <span className={`rte-issue-type rte-issue-type-${activePopoverIssue.type}`}>{activePopoverIssue.type}</span>
                <button type="button" className="rte-popover-close" onClick={() => setPopover(null)}>
                  <X size={12} />
                </button>
              </div>
              <div className="rte-grammar-popover-body">
                <div className="rte-grammar-popover-original">{activePopoverIssue.original}</div>
                <div className="rte-grammar-popover-suggestion">{activePopoverIssue.suggestion}</div>
                {activePopoverIssue.explanation && (
                  <div className="rte-grammar-popover-explanation">{activePopoverIssue.explanation}</div>
                )}
              </div>
              <div className="rte-grammar-popover-actions">
                <button
                  type="button"
                  className="rte-popover-apply"
                  onClick={() => editorInstanceRef.current && applyIssue(editorInstanceRef.current, popover.placedId)}
                >
                  <CheckCircle2 size={12} /> Apply suggestion
                </button>
                <button
                  type="button"
                  className="rte-popover-ignore"
                  onClick={() => editorInstanceRef.current && dismissIssue(editorInstanceRef.current, popover.placedId)}
                >
                  Ignore
                </button>
              </div>
            </div>
          );
        })(),
        document.body
      )}

      {/* Autocomplete ghost chip — "Tab to accept" near the caret. Same
          portal treatment as the popover above, for the same reason. */}
      {autocomplete && typeof document !== 'undefined' && createPortal(
        (() => {
          const { left, top } = clampToViewport(autocomplete.x, autocomplete.y + 4, 380, 40);
          return (
            <div className="rte-autocomplete-chip" style={{ top, left }}>
              <span className="rte-autocomplete-text">{autocomplete.suggestion}</span>
              <span className="rte-autocomplete-hint">Tab</span>
            </div>
          );
        })(),
        document.body
      )}

      <style jsx global>{`
        .rte-shell .ck-editor__editable {
          min-height: var(--rte-min-height, 640px);
          font-family: Calibri, 'Carlito', Arial, Helvetica, sans-serif;
          font-size: 11.5pt;
          line-height: 1.5;
          padding: 24px 28px;
        }
        .rte-shell .ck-editor__editable h2 {
          font-size: 15px;
          font-weight: 700;
          text-decoration: underline;
        }
        .rte-shell .ck-editor__editable h3 {
          font-size: 14px;
          font-weight: 700;
        }
        .rte-shell .ck-editor__editable table {
          border-collapse: collapse;
        }
        .rte-shell .ck-editor__editable table td,
        .rte-shell .ck-editor__editable table th {
          border: 1px solid #000;
          padding: 6px 10px;
        }
        .rte-shell .ck.ck-editor__top {
          position: sticky;
          top: 0;
          z-index: 5;
        }
        /* Manual page-break marker — shown as a clear divider while editing.
           In the exported HTML this is a <div class="page-break"> that
           pdf-body-print.css turns into a real page break in the live
           preview (and the final PDF, which uses the same stylesheet). */
        .rte-shell .ck-editor__editable .page-break {
          position: relative;
          margin: 16px 0;
          padding: 6px 0;
          text-align: center;
          border-top: 1px dashed #94a3b8;
        }
        .rte-shell .ck-editor__editable .page-break::after {
          content: 'Page break';
          position: absolute;
          top: -9px;
          left: 50%;
          transform: translateX(-50%);
          background: #fff;
          padding: 0 8px;
          font-size: 10px;
          color: #94a3b8;
          text-transform: uppercase;
          letter-spacing: 0.05em;
        }

        /* ── Grammar highlight — cosmetic only, editingDowncast only ───── */
        .rte-shell .ck-editor__editable .grammar-error-mark {
          text-decoration: underline wavy #dc2626;
          text-decoration-skip-ink: none;
          text-underline-offset: 3px;
          cursor: pointer;
          border-radius: 2px;
          transition: background-color 0.12s ease;
        }
        .rte-shell .ck-editor__editable .grammar-error-mark:hover {
          background-color: rgba(220, 38, 38, 0.08);
        }

        /* ── Assist bar ──────────────────────────────────────────────── */
        .rte-shell {
          display: flex;
          flex-direction: column;
        }
        .rte-assist-bar {
          position: relative;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 6px 10px;
          background: #fafafa;
          border-bottom: 1px solid #eef0f2;
          flex-wrap: wrap;
        }
        .rte-assist-bar-left {
          display: flex;
          align-items: center;
          gap: 5px;
        }
        .rte-assist-icon {
          color: #7c3aed;
        }
        .rte-assist-label {
          font-size: 11px;
          font-weight: 700;
          color: #64748b;
          text-transform: uppercase;
          letter-spacing: 0.03em;
        }
        .rte-assist-bar-right {
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .rte-assist-clean {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 11px;
          font-weight: 600;
          color: #16a34a;
        }
        .rte-assist-error {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 11px;
          font-weight: 600;
          color: #b45309;
        }
        .rte-assist-badge {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 3px 8px;
          border-radius: 999px;
          background: #fef2f2;
          border: 1px solid #fecaca;
          color: #b91c1c;
          font-size: 11px;
          font-weight: 700;
          cursor: pointer;
        }
        .rte-assist-check-btn {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 4px 9px;
          border-radius: 7px;
          border: 1px solid #ddd6fe;
          background: #f5f3ff;
          color: #5b21b6;
          font-size: 11px;
          font-weight: 700;
          cursor: pointer;
        }
        .rte-assist-check-btn:disabled {
          opacity: 0.55;
          cursor: not-allowed;
        }
        .rte-assist-toggle {
          padding: 4px 8px;
          border-radius: 7px;
          border: 1px solid #e2e8f0;
          background: #fff;
          color: #64748b;
          font-size: 10.5px;
          font-weight: 700;
          cursor: pointer;
        }
        .rte-spin {
          animation: rte-spin 1s linear infinite;
        }
        @keyframes rte-spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }

        /* ── Issues panel ────────────────────────────────────────────── */
        .rte-issues-panel {
          position: absolute;
          top: 100%;
          right: 8px;
          z-index: 40;
          width: 360px;
          max-width: calc(100vw - 32px);
          background: #fff;
          border: 1px solid #e2e8f0;
          border-radius: 10px;
          box-shadow: 0 12px 32px rgba(15, 23, 42, 0.16);
          overflow: hidden;
        }
        .rte-issues-panel-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 8px 12px;
          border-bottom: 1px solid #f1f5f9;
          font-size: 11.5px;
          font-weight: 700;
          color: #334155;
        }
        .rte-fix-all-btn {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 3px 8px;
          border-radius: 6px;
          border: none;
          background: #4f46e5;
          color: #fff;
          font-size: 10.5px;
          font-weight: 700;
          cursor: pointer;
        }
        .rte-issues-panel-list {
          max-height: 260px;
          overflow-y: auto;
        }
        .rte-issue-row {
          padding: 8px 12px;
          border-bottom: 1px solid #f8fafc;
          display: flex;
          flex-direction: column;
          gap: 5px;
        }
        .rte-issue-row-text {
          font-size: 11px;
          color: #334155;
          line-height: 1.5;
          display: flex;
          flex-wrap: wrap;
          gap: 4px;
          align-items: center;
        }
        .rte-issue-original {
          color: #b91c1c;
          text-decoration: line-through;
        }
        .rte-issue-arrow {
          color: #94a3b8;
        }
        .rte-issue-suggestion {
          color: #15803d;
          font-weight: 600;
        }
        .rte-issue-row-actions {
          display: flex;
          gap: 6px;
        }
        .rte-issue-row-actions button {
          font-size: 10.5px;
          font-weight: 700;
          padding: 3px 8px;
          border-radius: 6px;
          cursor: pointer;
        }
        .rte-issue-row-actions button:first-child {
          border: 1px solid #bbf7d0;
          background: #f0fdf4;
          color: #15803d;
        }
        .rte-issue-row-actions button:last-child {
          border: 1px solid #e2e8f0;
          background: #fff;
          color: #64748b;
        }
        .rte-issue-type {
          font-size: 9.5px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          padding: 1px 6px;
          border-radius: 999px;
          flex-shrink: 0;
        }
        .rte-issue-type-grammar { background: #fef2f2; color: #b91c1c; }
        .rte-issue-type-spelling { background: #fff7ed; color: #c2410c; }
        .rte-issue-type-punctuation { background: #eff6ff; color: #1d4ed8; }
        .rte-issue-type-style { background: #f5f3ff; color: #6d28d9; }

        /* ── Click-to-fix popover ────────────────────────────────────── */
        .rte-grammar-popover {
          position: fixed;
          z-index: 300;
          width: 280px;
          background: #fff;
          border: 1px solid #e2e8f0;
          border-radius: 10px;
          box-shadow: 0 16px 40px rgba(15, 23, 42, 0.2);
          overflow: hidden;
        }
        .rte-grammar-popover-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 7px 10px;
          border-bottom: 1px solid #f1f5f9;
        }
        .rte-popover-close {
          border: none;
          background: none;
          color: #94a3b8;
          cursor: pointer;
          display: flex;
        }
        .rte-grammar-popover-body {
          padding: 9px 12px;
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .rte-grammar-popover-original {
          font-size: 11.5px;
          color: #b91c1c;
          text-decoration: line-through;
        }
        .rte-grammar-popover-suggestion {
          font-size: 12.5px;
          color: #15803d;
          font-weight: 700;
        }
        .rte-grammar-popover-explanation {
          font-size: 10.5px;
          color: #94a3b8;
          margin-top: 2px;
        }
        .rte-grammar-popover-actions {
          display: flex;
          gap: 6px;
          padding: 8px 12px 10px;
        }
        .rte-popover-apply {
          flex: 1;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 5px;
          padding: 6px 8px;
          border-radius: 7px;
          border: none;
          background: #16a34a;
          color: #fff;
          font-size: 11px;
          font-weight: 700;
          cursor: pointer;
        }
        .rte-popover-ignore {
          padding: 6px 10px;
          border-radius: 7px;
          border: 1px solid #e2e8f0;
          background: #fff;
          color: #64748b;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
        }

        /* ── Autocomplete ghost chip ─────────────────────────────────── */
        .rte-autocomplete-chip {
          position: fixed;
          z-index: 300;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          max-width: 380px;
          padding: 4px 8px;
          border-radius: 7px;
          background: #0f172a;
          color: #e2e8f0;
          font-size: 11.5px;
          box-shadow: 0 8px 20px rgba(15, 23, 42, 0.3);
          pointer-events: none;
        }
        .rte-autocomplete-text {
          opacity: 0.85;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .rte-autocomplete-hint {
          flex-shrink: 0;
          padding: 1px 5px;
          border-radius: 4px;
          background: rgba(255, 255, 255, 0.12);
          font-size: 9.5px;
          font-weight: 700;
        }
      `}</style>
    </div>
  );
}