'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { itineraryApi } from '@/lib/api/itineraryApi';
import { useToast } from '@/hooks/use-toast';
import { CoverPageEditor } from '@/app/(dashboard)/bookings/components/CoverPageEditor';
import { CoverPagePreview } from '@/app/(dashboard)/bookings/components/CoverPagePreview';
import { PagedPdfPreview } from '@/app/(dashboard)/bookings/components/PagedPdfPreview';
import { Download, Loader2, RotateCcw, Save } from 'lucide-react';

// CKEditor touches `window` on mount — must be client-only, no SSR.
const RichTextEditor = dynamic(
  () => import('@/app/(dashboard)/bookings/components/RichTextEditor').then((m) => m.RichTextEditor),
  { ssr: false, loading: () => <EditorSkeleton /> },
);

/**
 * Same authoring experience as the booking "Edit PDF" page (cover editor +
 * rich-text body + live paginated preview), but wired to the itinerary
 * directly so the office can build out the document before a booking exists.
 * Embedded inline as a tab (no back-link/top-bar chrome), matching how
 * BookingPdfEditor is embedded in the booking detail page.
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

  // Seed local editor state once, when the document first loads.
  useEffect(() => {
    if (!data) return;
    setCoverTitle(data.coverTitle);
    setCoverSubtitle(data.coverSubtitle);
    setBodyHtml(data.bodyHtml);
  }, [data?.itinerary.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const coverImage = data?.images.find((i) => i.dayNumber === null) ?? null;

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
    const images = await itineraryApi.uploadImage(itineraryId, file, null);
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
    mutationFn: () => itineraryApi.regenerateDefaultBody(itineraryId),
    onSuccess: (html) => {
      setBodyHtml(html);
      setDirty(true);
      toast({ title: 'Body regenerated from itinerary' });
    },
    onError: () => toast({ title: 'Regenerate failed', variant: 'destructive' }),
  });

  const downloadMutation = useMutation({
    mutationFn: () => itineraryApi.downloadPdf(itineraryId, `${data?.itinerary.title ?? itineraryId}-itinerary.pdf`),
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

      {/* Body */}
      <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr_1fr] gap-6">
        {/* Cover */}
        <div className="space-y-4">
          <CoverPageEditor
            coverImageUrl={coverImage?.imageUrl}
            coverTitle={coverTitle}
            coverSubtitle={coverSubtitle}
            onChangeCoverTitle={(v) => { setCoverTitle(v); setDirty(true); }}
            onChangeCoverSubtitle={(v) => { setCoverSubtitle(v); setDirty(true); }}
            onUploadCoverImage={(file) => uploadCoverMutation.mutate(file)}
            onRemoveCoverImage={() => coverImage && removeCoverMutation.mutate(coverImage.id)}
            isUploading={uploadCoverMutation.isPending}
          />
          <p className="text-[11px] text-slate-400 px-1 leading-relaxed">
            This is page 1 of the PDF — a full-bleed cover photo, matching the source template.
            Every page after it repeats the Royal Mountain Travel and Travelife logos in the
            header and the destination-photo strip in the footer automatically.
          </p>
        </div>

        {/* CKEditor — the source you actually edit */}
        <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-white flex flex-col">
          <div className="px-4 py-3 border-b border-slate-100">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Document Content</span>
          </div>
          <div className="flex-1">
            <RichTextEditor
              value={bodyHtml}
              onChange={(html) => { setBodyHtml(html); setDirty(true); }}
              onUploadImage={bodyImageUpload}
            />
          </div>
        </div>

        {/* Live paginated preview */}
        <div className="rounded-2xl overflow-hidden border border-slate-200 shadow-sm bg-slate-100 flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 bg-white">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Live Page Preview</span>
          </div>
          <div className="flex-1 overflow-auto max-h-[calc(100vh-260px)]">
            <PagedPdfPreview
              html={bodyHtml}
              coverPage={
                <CoverPagePreview
                  imageUrl={coverImage?.imageUrl}
                  title={coverTitle}
                  subtitle={coverSubtitle}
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