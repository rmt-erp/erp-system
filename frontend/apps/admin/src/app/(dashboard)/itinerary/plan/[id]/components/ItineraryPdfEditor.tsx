'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { itineraryApi } from '@/lib/api/itineraryApi';
import { useToast } from '@/hooks/use-toast';
import {
  ItineraryCoverPreview,
  DEFAULT_COVER_TRANSFORM,
  type CoverImageTransform,
} from './ItineraryCoverPreview';
import { PagedPdfPreview } from '@/app/(dashboard)/bookings/components/PagedPdfPreview';
import { Download, Loader2, RotateCcw, Save } from 'lucide-react';

// CKEditor touches `window` on mount — must be client-only, no SSR.
const RichTextEditor = dynamic(
  () => import('@/app/(dashboard)/bookings/components/RichTextEditor').then((m) => m.RichTextEditor),
  { ssr: false, loading: () => <EditorSkeleton /> },
);

const WEATHER_IMAGE_SRC = '/pdf-assets/weather.png';

// Sentinel dayNumber for images inserted inline in the CKEditor body content
// (not the cover, not tied to any specific day). Real days are numbered
// starting at 1 (see planHelpers.ts), and the cover uses `null`, so `0` can
// never collide with either.
const CONTENT_IMAGE_DAY_NUMBER = 0;

/**
 * By default, every itinerary PDF body should end with the weather graphic.
 * Appends it (wrapped the way CKEditor's own Image feature would, so it's
 * fully editable/resizable/removable like any other image once it's in the
 * document) unless it's already present — safe to call on every load/
 * regenerate without ever duplicating it.
 */
function withDefaultWeatherImage(html: string): string {
  if (!html) {
    return `<figure class="image"><img src="${WEATHER_IMAGE_SRC}" alt="Weather"></figure>`;
  }
  if (html.includes(WEATHER_IMAGE_SRC)) return html;
  return `${html}<figure class="image"><img src="${WEATHER_IMAGE_SRC}" alt="Weather"></figure>`;
}

/**
 * Same authoring experience as the booking "Edit PDF" page (cover editor +
 * rich-text body + live paginated preview), but wired to the itinerary
 * directly so the office can build out the document before a booking exists.
 * Embedded inline as a tab (no back-link/top-bar chrome), matching how
 * BookingPdfEditor is embedded in the booking detail page.
 *
 * Layout: two equal-height columns — the CKEditor source on the left, the
 * live page preview (cover page merged right into it, editable in place) on
 * the right. Scrolling either panel scrolls the other in sync.
 */
export function ItineraryPdfEditor({ itineraryId }: { itineraryId: string }) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ['itinerary-pdf-document', itineraryId],
    queryFn: () => itineraryApi.getWysiwygDocument(itineraryId),
  });

  const [coverTitle, setCoverTitle] = useState('');
  const [coverSubtitle, setCoverSubtitle] = useState('');
  const [bodyHtml, setBodyHtml] = useState('');
  const [dirty, setDirty] = useState(false);
  const [coverTransform, setCoverTransform] = useState<CoverImageTransform>(DEFAULT_COVER_TRANSFORM);
  // Which body variant "Regenerate from Itinerary" assembles — see the
  // dropdown next to that button below. Purely a regeneration-time choice
  // (there's nothing to persist): once generated, the result is just
  // ordinary editable body HTML like any other edit.
  const [detailLevel, setDetailLevel] = useState<'full' | 'short'>('full');

  // Seed local editor state once, when the document first loads. The
  // default weather graphic is always appended to the bottom of the body
  // if it isn't there already (e.g. a document authored before this was
  // added, or one that's been regenerated).
  useEffect(() => {
    if (!data) return;
    setCoverTitle(data.coverTitle);
    setCoverSubtitle(data.coverSubtitle);
    setBodyHtml(withDefaultWeatherImage(data.bodyHtml));
  }, [data?.itinerary.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const coverImage = data?.images.find((i) => i.dayNumber === null) ?? null;

  // Cover photo zoom/pan framing is a client-side preview aid (the real
  // cover is rendered server-side separately — see ItineraryCoverPreview's
  // doc comment), so it's kept per-image in localStorage rather than sent
  // to the API. Reset to a fresh frame whenever the underlying image changes.
  useEffect(() => {
    if (!coverImage) {
      setCoverTransform(DEFAULT_COVER_TRANSFORM);
      return;
    }
    const key = `itinerary-cover-transform:${coverImage.id}`;
    try {
      const saved = window.localStorage.getItem(key);
      setCoverTransform(saved ? JSON.parse(saved) : DEFAULT_COVER_TRANSFORM);
    } catch {
      setCoverTransform(DEFAULT_COVER_TRANSFORM);
    }
  }, [coverImage?.id]);

  const handleChangeCoverTransform = (t: CoverImageTransform) => {
    setCoverTransform(t);
    if (coverImage) {
      try {
        window.localStorage.setItem(`itinerary-cover-transform:${coverImage.id}`, JSON.stringify(t));
      } catch {
        // localStorage unavailable — framing just won't persist across reloads.
      }
    }
  };

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['itinerary-pdf-document', itineraryId] });

  const uploadCoverMutation = useMutation({
    mutationFn: (file: File) => itineraryApi.uploadImage(itineraryId, file, null),
    onSuccess: invalidate,
    onError: () => toast({ title: 'Upload failed', variant: 'destructive' }),
  });

  const removeCoverMutation = useMutation({
    mutationFn: (imageId: string) => itineraryApi.removeImage(itineraryId, imageId),
    onSuccess: invalidate,
    onError: () => toast({ title: 'Remove failed', variant: 'destructive' }),
  });

  const bodyImageUpload = async (file: File) => {
    // IMPORTANT: must NOT use dayNumber = null here — null is reserved for
    // the single cover/header image (see `coverImage` above, and
    // ItineraryPdfImage's doc comment: "null = cover/header image"). This
    // upload is for an image dropped in the middle of the CKEditor body
    // content, which isn't the cover and isn't tied to any specific day
    // either, so it needs its own sentinel that can never collide with a
    // real day (days are numbered starting at 1 — see planHelpers.ts). Using
    // null here was the bug: every inline content image was being stored as
    // *the* cover image, so adding a photo mid-document silently replaced
    // the cover photo instead of appearing where it was inserted.
    const images = await itineraryApi.uploadImage(itineraryId, file, CONTENT_IMAGE_DAY_NUMBER);
    invalidate();
    // Most recently added image is the one just uploaded.
    return images[images.length - 1]?.imageUrl ?? '';
  };


  const saveMutation = useMutation({
    mutationFn: () =>
      itineraryApi.updatePdfContent(itineraryId, { coverTitle, coverSubtitle, pdfBodyHtml: bodyHtml }),
    onSuccess: () => {
      setDirty(false);
      toast({ title: 'PDF saved' });
      queryClient.invalidateQueries({ queryKey: ['itinerary', itineraryId] });
    },
    onError: () => toast({ title: 'Save failed', variant: 'destructive' }),
  });

  const regenerateMutation = useMutation({
    mutationFn: () => itineraryApi.regenerateDefaultBody(itineraryId, detailLevel),
    onSuccess: (html) => {
      setBodyHtml(withDefaultWeatherImage(html));
      setDirty(true);
      toast({ title: `Body regenerated from itinerary (${detailLevel === 'short' ? 'Short Detail' : 'Full Detail'})` });
    },
    onError: () => toast({ title: 'Regenerate failed', variant: 'destructive' }),
  });

  const downloadMutation = useMutation({
    // Send the *current* React state — not whatever's persisted — so the
    // downloaded PDF always matches what's on screen in the live preview
    // to the right, save or no save. See itineraryApi.downloadPdf's doc
    // comment for why this used to drift.
    mutationFn: () =>
      itineraryApi.downloadPdf(
        itineraryId,
        { coverTitle, coverSubtitle, pdfBodyHtml: bodyHtml },
        `${data?.itinerary.title ?? itineraryId}-itinerary.pdf`,
      ),
    onError: () => toast({ title: 'Download failed', variant: 'destructive' }),
  });

  // Safety net: if the document comes back with no body content at all (e.g.
  // the editor has never been opened for this itinerary), pull it from the
  // live itinerary automatically instead of leaving the editor blank.
  useEffect(() => {
    if (data && !data.bodyHtml && !regenerateMutation.isPending) {
      regenerateMutation.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.itinerary.id, data?.bodyHtml]);

  // ── Synced scrolling between the CKEditor source panel and the live
  // preview panel. Mapped by scroll *ratio* (not raw pixels) since the two
  // panels have different content heights. A guard flag stops the two
  // scroll listeners from bouncing off each other.
  const editorScrollRef = useRef<HTMLDivElement>(null);
  const previewScrollRef = useRef<HTMLDivElement>(null);
  const syncingFrom = useRef<'editor' | 'preview' | null>(null);
  // Set while PagedPdfPreview is mid-rebuild (its debounced Paged.js re-run
  // after every edit). During that window it briefly clears and re-populates
  // its DOM, which collapses the preview panel's scrollHeight and makes the
  // browser force previewEl.scrollTop back to 0 — a purely mechanical side
  // effect, not the user scrolling. Without this guard, onPreviewScroll below
  // treated that as "the user scrolled the preview to the top" and mirrored
  // it onto the editor, which is exactly what was yanking the editor back to
  // the top every time typing paused long enough for the debounce to fire.
  const previewRepaginating = useRef(false);

  useEffect(() => {
    const editorEl = editorScrollRef.current;
    const previewEl = previewScrollRef.current;
    if (!editorEl || !previewEl) return;

    // The preview panel renders a cover page before the body pages; the
    // editor has no equivalent (CKEditor only ever holds body content). A
    // plain scrollTop-ratio mapping between the two panels therefore drifts
    // by however tall the cover page is — "50% scrolled" means a different
    // point in each panel. Measure the cover's actual on-screen height
    // (getBoundingClientRect reflects the preview's fit-to-width CSS scale,
    // so this is accurate regardless of zoom/fullscreen) and treat it as a
    // fixed offset: the editor's 0–100% range maps to the preview's
    // [coverHeight, scrollHeight] range — i.e. "start of body page 1" to
    // "end" — not the whole panel including the cover.
    const getCoverHeight = () => {
      const coverEl = previewEl.querySelector<HTMLElement>('.pagedjs-cover-page');
      return coverEl ? coverEl.getBoundingClientRect().height : 0;
    };

    const onEditorScroll = () => {
      if (syncingFrom.current === 'preview') return;
      syncingFrom.current = 'editor';
      const range = editorEl.scrollHeight - editorEl.clientHeight;
      const ratio = range > 0 ? editorEl.scrollTop / range : 0;
      const coverHeight = getCoverHeight();
      const previewRange = previewEl.scrollHeight - previewEl.clientHeight - coverHeight;
      previewEl.scrollTop = coverHeight + ratio * Math.max(previewRange, 0);
      requestAnimationFrame(() => { syncingFrom.current = null; });
    };

    const onPreviewScroll = () => {
      if (syncingFrom.current === 'editor') return;
      // Paged.js is mid-rebuild — any scrollTop change on the preview right
      // now is the DOM-clear side effect described above, not a real user
      // scroll. Don't forward it to the editor.
      if (previewRepaginating.current) return;
      syncingFrom.current = 'preview';
      const coverHeight = getCoverHeight();
      const previewRange = previewEl.scrollHeight - previewEl.clientHeight - coverHeight;
      // Scrolled up into the cover itself — there's no corresponding editor
      // position, so just pin the editor to the top rather than guessing.
      const effectiveScrollTop = Math.max(0, previewEl.scrollTop - coverHeight);
      const ratio = previewRange > 0 ? effectiveScrollTop / previewRange : 0;
      const editorRange = editorEl.scrollHeight - editorEl.clientHeight;
      editorEl.scrollTop = ratio * editorRange;
      requestAnimationFrame(() => { syncingFrom.current = null; });
    };

    editorEl.addEventListener('scroll', onEditorScroll, { passive: true });
    previewEl.addEventListener('scroll', onPreviewScroll, { passive: true });
    return () => {
      editorEl.removeEventListener('scroll', onEditorScroll);
      previewEl.removeEventListener('scroll', onPreviewScroll);
    };
  }, [isLoading]);

  // Called by PagedPdfPreview around each debounced Paged.js rebuild. While
  // active, onPreviewScroll above ignores the preview's scroll events. Once
  // the rebuild settles, the preview's scrollTop may be sitting wherever the
  // DOM-clear side effect left it (typically 0) rather than where it should
  // be for the editor's current position — re-derive it from the editor
  // (same math as onEditorScroll) so the two panels stay in sync instead of
  // the preview visibly snapping to the top after every pause.
  const handlePreviewRepaginatingChange = (active: boolean) => {
    previewRepaginating.current = active;
    if (active) return;
    const editorEl = editorScrollRef.current;
    const previewEl = previewScrollRef.current;
    if (!editorEl || !previewEl) return;
    const coverEl = previewEl.querySelector<HTMLElement>('.pagedjs-cover-page');
    const coverHeight = coverEl ? coverEl.getBoundingClientRect().height : 0;
    const editorRange = editorEl.scrollHeight - editorEl.clientHeight;
    const ratio = editorRange > 0 ? editorEl.scrollTop / editorRange : 0;
    const previewRange = previewEl.scrollHeight - previewEl.clientHeight - coverHeight;
    syncingFrom.current = 'editor';
    previewEl.scrollTop = coverHeight + ratio * Math.max(previewRange, 0);
    requestAnimationFrame(() => { syncingFrom.current = null; });
  };

  if (isLoading || !data) {
    return (
      <div className="min-h-[400px] flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-slate-200 border-t-slate-500 rounded-full animate-spin mx-auto" />
          <p className="text-xs text-slate-400">Loading PDF editor…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Action bar */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-slate-800">Edit PDF</span>
          {dirty && <span className="text-[10px] text-amber-600 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5">Unsaved</span>}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <select
            value={detailLevel}
            onChange={(e) => setDetailLevel(e.target.value as 'full' | 'short')}
            disabled={regenerateMutation.isPending}
            className="px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 bg-white hover:bg-slate-50 transition-colors disabled:opacity-50"
            title="Choose how much detail 'Regenerate from Itinerary' fills in"
          >
            <option value="full">Full Detail</option>
            <option value="short">Short Detail</option>
          </select>
          <button
            onClick={() => regenerateMutation.mutate()}
            disabled={regenerateMutation.isPending}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
            title="Rebuild the body content from the live itinerary (discards manual edits)"
          >
            {regenerateMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
            Regenerate from Itinerary
          </button>
          <button
            type="button"
            onClick={() => downloadMutation.mutate()}
            disabled={downloadMutation.isPending}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
          >
            {downloadMutation.isPending
              ? <Loader2 className="w-3.5 h-3.5 animate-spin" />
              : <Download className="w-3.5 h-3.5" />}
            Download PDF
          </button>
          <button
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
          >
            {saveMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Save
          </button>
        </div>
      </div>

      {/* Body — editor and preview as two equal-height, scroll-synced columns.
         NOTE: each panel gets an explicit height directly (h-[70vh] on
         mobile, h-[calc(100vh-220px)] from lg up) rather than relying on
         the grid parent to stretch an implicit `auto` row to a shared
         height — CSS Grid doesn't reliably do that, and when it didn't the
         panels could collapse to ~0px tall, which is why nothing in the
         editor was clickable. Giving each column its own height sidesteps
         that entirely. */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* CKEditor — the source you actually edit */}
        <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-white flex flex-col h-[70vh] lg:h-[calc(100vh-220px)]">
          <div className="px-4 py-3 border-b border-slate-100 shrink-0">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Document Content</span>
          </div>
          <div ref={editorScrollRef} className="flex-1 min-h-0 overflow-auto">
            <RichTextEditor
              value={bodyHtml}
              onChange={(html) => { setBodyHtml(html); setDirty(true); }}
              onUploadImage={bodyImageUpload}
            />
          </div>
        </div>

        {/* Live paginated preview — page 1 (cover, editable in place) + body */}
        <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-slate-100 flex flex-col h-[70vh] lg:h-[calc(100vh-220px)]">
          <div className="px-4 py-3 border-b border-slate-200 bg-white shrink-0">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Live Page Preview</span>
          </div>
          <div ref={previewScrollRef} className="flex-1 min-h-0 overflow-auto">
            <PagedPdfPreview
              html={bodyHtml}
              onRepaginatingChange={handlePreviewRepaginatingChange}
              coverPage={
                <ItineraryCoverPreview
                  imageUrl={coverImage?.imageUrl}
                  title={coverTitle}
                  subtitle={coverSubtitle}
                  onChangeTitle={(v) => { setCoverTitle(v); setDirty(true); }}
                  onChangeSubtitle={(v) => { setCoverSubtitle(v); setDirty(true); }}
                  onUploadImage={(file) => uploadCoverMutation.mutate(file)}
                  onRemoveImage={() => coverImage && removeCoverMutation.mutate(coverImage.id)}
                  isUploading={uploadCoverMutation.isPending}
                  transform={coverTransform}
                  onChangeTransform={handleChangeCoverTransform}
                />
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function EditorSkeleton() {
  return (
    <div className="h-[500px] flex items-center justify-center text-slate-300">
      <Loader2 className="w-5 h-5 animate-spin" />
    </div>
  );
}