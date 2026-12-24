'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { FileText, FileStack, Eye, Pencil, Lock, Loader2, FileEdit } from 'lucide-react';
import type { Booking } from '@/lib/api/bookingApi';
import { itineraryApi } from '@/lib/api/itineraryApi';
import { apiClient } from '@/lib/api/client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { usePermission } from '@/hooks/use-permission';
import { isBookingLocked } from '@/lib/booking-lock';

type DetailLevel = 'full' | 'short';

const LEVELS: { level: DetailLevel; label: string; hint: string; icon: React.ReactNode }[] = [
  { level: 'full', label: 'Descriptive Itinerary', hint: 'Complete narrative document', icon: <FileText className="w-4 h-4" /> },
  { level: 'short', label: 'Client Itinerary', hint: 'Bare-facts quotation format', icon: <FileStack className="w-4 h-4" /> },
];

/** One itinerary (costing package) this booking was made from. */
interface PdfSource {
  itineraryId: string;
  title: string;
  destination?: string | null;
}

function sourcesFor(booking: Booking): PdfSource[] {
  const pkgs = booking.packages ?? [];
  if (pkgs.length > 0) {
    return pkgs.map((p) => ({ itineraryId: p.itineraryId, title: p.title, destination: p.destination }));
  }
  // Single-itinerary booking saved before `packages` existed. Service-only
  // bookings have no itinerary (and so no itinerary PDF) at all.
  if (booking.itineraryId) {
    return [{ itineraryId: booking.itineraryId, title: booking.itineraryTitle, destination: booking.destination }];
  }
  return [];
}

/**
 * Renders the itinerary as a PDF at the chosen detail level WITHOUT saving
 * anything: builds a fresh Descriptive / Client Itinerary body from the itinerary (the same
 * call "Regenerate from Itinerary" makes in the editor) and renders it through
 * the live-PDF endpoint, returning a temporary blob URL for an <iframe>.
 */
async function renderPdfPreviewUrl(itineraryId: string, level: DetailLevel | 'saved'): Promise<string> {
  // 'saved' is the PDF as last saved; the other levels are built on the fly and nothing is saved (view permission is enough).
  if (level === 'saved') return itineraryApi.getPdfBlobUrl(itineraryId);
  const doc = await itineraryApi.getWysiwygDocument(itineraryId);
  // The last saved version of this type; only built from the itinerary when none was saved.
  const bodyHtml =
    doc.savedVersions?.[level] ??
    (level === 'full' && !doc.currentVersion && doc.itinerary.pdfBodyHtml
      ? doc.itinerary.pdfBodyHtml
      : await itineraryApi.regenerateDefaultBody(itineraryId, level));
  const response = await apiClient.post(
    `/itineraries/${itineraryId}/pdf/live`,
    { coverTitle: doc.coverTitle, coverSubtitle: doc.coverSubtitle, pdfBodyHtml: bodyHtml },
    { responseType: 'blob', timeout: itineraryApi.PDF_RENDER_TIMEOUT_MS },
  );
  return window.URL.createObjectURL(new Blob([response.data], { type: 'application/pdf' }));
}

/**
 * "Itinerary PDF" block on the booking's Itinerary tab. Mirrors how you reach
 * the PDF from the itinerary plan page (Plan → PDF → /itinerary/plan/:id/edit-pdf),
 * with both versions one click away:
 *   • View  — preview the Descriptive / Client Itinerary PDF (read-only, saves nothing)
 *   • Edit  — open that itinerary's Edit PDF page with the version pre-built
 *             (unsaved until Save is clicked there); "Back" returns to this booking
 * Once the booking is confirmed (locked), View still works but every Edit action is locked.
 * Everyone who sees this block can View both versions; only users with itinerary.edit get the Edit actions.
 */
export function BookingItineraryPdfSection({ booking, viewOnly = false }: { booking: Booking; viewOnly?: boolean }) {
  const { toast } = useToast();
  const frozen = isBookingLocked(booking);
  // Looking at the Descriptive / Client versions is open to everyone; opening the editor needs itinerary.edit.
  // `viewOnly` (Sales) removes every way of editing the PDF but keeps all the View buttons.
  const canEditPdf = usePermission('itinerary.edit') && !viewOnly;
  const sources = sourcesFor(booking);

  const [preview, setPreview] = useState<{ title: string; label: string } | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const urlRef = useRef<string | null>(null);

  // Revoke the blob URL whenever the dialog closes / the component unmounts.
  const clearUrl = () => {
    if (urlRef.current) window.URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setPreviewUrl(null);
  };
  useEffect(() => clearUrl, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openPreview = async (src: PdfSource, level: DetailLevel | 'saved', label: string) => {
    clearUrl();
    setPreview({ title: src.title, label });
    setLoading(true);
    try {
      const url = await renderPdfPreviewUrl(src.itineraryId, level);
      urlRef.current = url;
      setPreviewUrl(url);
    } catch (e: any) {
      setPreview(null);
      toast({
        title: 'Could not load PDF preview',
        description: e?.response?.data?.message ?? e?.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  const closePreview = () => {
    setPreview(null);
    clearUrl();
  };

  if (sources.length === 0) return null;

  const editHref = (src: PdfSource, level?: DetailLevel) => {
    const qs = new URLSearchParams({ returnTo: `/bookings/${booking.id}` });
    if (level) qs.set('detail', level);
    return `/itinerary/plan/${src.itineraryId}/edit-pdf?${qs.toString()}`;
  };

  const lockedBtn =
    'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-300 bg-slate-50 cursor-not-allowed';
  const editBtn =
    'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 transition-colors';
  const viewBtn =
    'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 transition-colors disabled:opacity-50';

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-100 text-slate-500">
        <div className="flex items-center gap-2">
          <FileEdit className="w-4 h-4" />
          <span className="text-xs font-semibold uppercase tracking-wide">Itinerary PDF</span>
        </div>
        {frozen && (
          <span className="inline-flex items-center gap-1 text-[11px] text-sky-700 bg-sky-50 border border-sky-200 rounded-full px-2 py-0.5">
            <Lock className="w-3 h-3" />
            Locked — view only
          </span>
        )}
      </div>

      <div className="p-5 space-y-5">
        {sources.map((src) => (
          <div key={src.itineraryId} className="space-y-3">
            {(sources.length > 1 || src.title) && (
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-800 truncate">{src.title}</p>
                {src.destination && <p className="text-[11px] text-slate-400 truncate">{src.destination}</p>}
              </div>
            )}

            <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {LEVELS.map(({ level, label, hint, icon }) => (
                <div key={level} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="flex items-center gap-2.5 mb-3">
                    <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 text-slate-500 flex items-center justify-center shrink-0">
                      {icon}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800">{label}</p>
                      <p className="text-[11px] text-slate-400">{hint}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      className={viewBtn}
                      disabled={loading}
                      onClick={() => openPreview(src, level, label)}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      View
                    </button>
                    {canEditPdf &&
                      (frozen ? (
                        <span className={lockedBtn} title="Booking is confirmed and locked — the PDF can no longer be edited">
                          <Lock className="w-3.5 h-3.5" />
                          Edit
                        </span>
                      ) : (
                        <Link href={editHref(src, level)} className={editBtn}>
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
                        </Link>
                      ))}
                  </div>
                </div>
              ))}
            </div>

            {canEditPdf ? (
              <p className="text-[11px] text-slate-400">
                Edit opens the last saved copy of that version, or builds it from the itinerary if none was saved yet.{' '}
                {frozen ? (
                  <span className="text-slate-300">Open the saved PDF as-is</span>
                ) : (
                  <Link href={editHref(src)} className="text-slate-600 underline underline-offset-2 hover:text-slate-900">
                    Open the saved PDF as-is
                  </Link>
                )}
              </p>
            ) : (
              <button
                type="button"
                className={viewBtn}
                disabled={loading}
                onClick={() => openPreview(src, 'saved', 'Itinerary')}
              >
                <Eye className="w-3.5 h-3.5" />
                View saved PDF
              </button>
            )}
            </>
          </div>
        ))}
      </div>

      <Dialog open={!!preview} onOpenChange={(o) => { if (!o) closePreview(); }}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>
              {preview?.label} PDF{preview?.title ? ` — ${preview.title}` : ''}
            </DialogTitle>
          </DialogHeader>
          <div className="rounded-xl border border-slate-200 bg-slate-50 h-[70vh] overflow-hidden">
            {loading || !previewUrl ? (
              <div className="h-full flex items-center justify-center">
                <div className="text-center space-y-2">
                  <Loader2 className="w-5 h-5 animate-spin text-slate-400 mx-auto" />
                  <p className="text-xs text-slate-400">Generating PDF preview…</p>
                </div>
              </div>
            ) : (
              <iframe src={previewUrl} title="Itinerary PDF preview" className="w-full h-full" />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}