'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { bookingApi } from '@/lib/api/bookingApi';
import { useToast } from '@/hooks/use-toast';
import { CoverPageEditor } from '../../../components/CoverPageEditor';
import { CoverPagePreview } from '../../../components/CoverPagePreview';
import { PagedPdfPreview } from '../../../components/PagedPdfPreview';
import {
  ArrowLeft, Download, Loader2, RotateCcw, Save, FileEdit,
} from 'lucide-react';

// CKEditor touches `window` on mount — must be client-only, no SSR.
const RichTextEditor = dynamic(
  () => import('../../../components/RichTextEditor').then((m) => m.RichTextEditor),
  { ssr: false, loading: () => <EditorSkeleton /> },
);

export default function EditPdfPage() {
  // This page lives at /bookings/new/[itineraryId]/edit-pdf — the dynamic
  // segment is named `itineraryId` (inherited from the parent route folder),
  // even though at this point in the flow it holds a booking id, not an
  // itinerary id. Reading `params.id` here was always undefined, which is
  // why every request below was hitting `/bookings/undefined/...` and failing.
  const { itineraryId: bookingId } = useParams<{ itineraryId: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ['pdf-document', bookingId],
    queryFn: () => bookingApi.getWysiwygDocument(bookingId),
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
  }, [data?.booking.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const coverImage = data?.images.find((i) => i.dayNumber === null) ?? null;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['pdf-document', bookingId] });

  const uploadCoverMutation = useMutation({
    mutationFn: (file: File) => bookingApi.uploadImage(bookingId, file, null),
    onSuccess: invalidate,
    onError: () => toast({ title: 'Upload failed', variant: 'destructive' }),
  });

  const removeCoverMutation = useMutation({
    mutationFn: (imageId: string) => bookingApi.removeImage(bookingId, imageId),
    onSuccess: invalidate,
    onError: () => toast({ title: 'Remove failed', variant: 'destructive' }),
  });

  const bodyImageUpload = async (file: File) => {
    const img = await bookingApi.uploadImage(bookingId, file, null);
    invalidate();
    return img.imageUrl;
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      bookingApi.updatePdfContent(bookingId, { coverTitle, coverSubtitle, pdfBodyHtml: bodyHtml }),
    onSuccess: () => {
      setDirty(false);
      toast({ title: 'PDF saved' });
      queryClient.invalidateQueries({ queryKey: ['booking', bookingId] });
    },
    onError: () => toast({ title: 'Save failed', variant: 'destructive' }),
  });

  const regenerateMutation = useMutation({
    mutationFn: () => bookingApi.regenerateDefaultBody(bookingId),
    onSuccess: (html) => {
      setBodyHtml(html);
      setDirty(true);
      toast({ title: 'Body regenerated from itinerary' });
    },
    onError: () => toast({ title: 'Regenerate failed', variant: 'destructive' }),
  });

  const downloadMutation = useMutation({
    mutationFn: () => bookingApi.downloadPdf(bookingId, `${data?.booking.bookingNumber ?? bookingId}-itinerary.pdf`),
    onError: () => toast({ title: 'Download failed', variant: 'destructive' }),
  });

  // Safety net: if the document comes back with no body content at all (e.g. a
  // booking created before this editor existed, or the itinerary snapshot was
  // empty at the time), pull it from the live itinerary automatically instead
  // of leaving the editor blank and making it look like nothing loaded.
  useEffect(() => {
    if (data && !data.bodyHtml && !regenerateMutation.isPending) {
      regenerateMutation.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.booking.id, data?.bodyHtml]);

  if (isLoading || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-slate-200 border-t-slate-500 rounded-full animate-spin mx-auto" />
          <p className="text-xs text-slate-400">Loading PDF editor…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top bar */}
      <div className="sticky top-0 z-30 bg-white border-b border-slate-200 px-6 py-3">
        <div className="max-w-[1600px] mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link href={`/bookings/${bookingId}`}>
              <button className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-700 transition-colors shrink-0">
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Back</span>
              </button>
            </Link>
            <div className="h-4 w-px bg-slate-200 shrink-0" />
            <FileEdit className="w-4 h-4 text-slate-400 shrink-0" />
            <span className="text-sm font-bold text-slate-800 truncate">
              Edit PDF — {data.booking.bookingNumber}
            </span>
            {dirty && <span className="text-[10px] text-amber-600 bg-amber-50 border border-amber-200 rounded-full px-2 py-0.5 shrink-0">Unsaved</span>}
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
      </div>

      {/* Body */}
      <div className="max-w-[1600px] mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-[340px_1fr_1fr] gap-6">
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
          <div className="flex-1 overflow-auto max-h-[calc(100vh-160px)]">
            <PagedPdfPreview
              html={bodyHtml}
              coverPage={
                /* Page 1 — rendered as its own separate Puppeteer PDF on the
                   backend (see renderWysiwygPdfBuffer) and merged in front of
                   the paginated body, so Paged.js never sees it as part of
                   `bodyHtml`. Rendered here as a static page, passed into
                   PagedPdfPreview itself (not as a sibling) so it's included
                   when the user clicks "View full page" / fullscreen. */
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
    <div className="h-[640px] flex items-center justify-center text-slate-300">
      <Loader2 className="w-5 h-5 animate-spin" />
    </div>
  );
}