'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { itineraryApi } from '@/lib/api/itineraryApi';
import { ItineraryPdfEditor } from '../components/ItineraryPdfEditor';
import { ArrowLeft, FileEdit, Loader2 } from 'lucide-react';
import { Can } from '@/components/can';
import { AccessDeniedFallback } from '@/components/access-denied-dialog';
import { useAuthStore } from '@/store/auth.store';

/**
 * Full-page "Edit PDF" experience for an itinerary — its own route (not an
 * in-page tab) so the cover editor, rich-text document, and live preview
 * each get real width instead of being squeezed into the plan page's
 * sidebar + content layout. Mirrors /bookings/new/[id]/edit-pdf.
 *
 * Anyone who can view the itinerary can open it and look at / download every PDF version. Saving, regenerating
 * into the editor, AI and image changes need itinerary.edit, so without it the page is view / download only.
 */
export default function ItineraryEditPdfPage() {
  const { id } = useParams<{ id: string }>();

  // Optional deep-link params (used by the booking's Itinerary tab):
  //   ?detail=full|short  → open with a fresh Descriptive / Client Itinerary body
  //   ?returnTo=/bookings/<id> → "Back" goes there instead of the plan page
  // returnTo is only honoured for in-app /bookings/ paths (no open redirect).
  const searchParams = useSearchParams();
  const detailParam = searchParams?.get('detail');
  const initialDetailLevel: 'full' | 'short' | undefined =
    detailParam === 'full' || detailParam === 'short' ? detailParam : undefined;
  const returnToParam = searchParams?.get('returnTo') ?? '';
  const returnTo = /^\/bookings\/[A-Za-z0-9-]+(\?.*)?$/.test(returnToParam) ? returnToParam : null;

  const { data: itinerary, isLoading } = useQuery({
    queryKey: ['itinerary', id],
    queryFn: () => itineraryApi.get(id),
  });

  // Subscribing to `user` re-renders once permissions load (hasPermission alone never changes identity).
  const authUser = useAuthStore((s) => s.user);
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const canEditPdf = !!authUser && hasPermission('itinerary.edit');

  return (
    <Can
      permission="itinerary.view"
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-8">
          <AccessDeniedFallback mode="inline" action="view this itinerary's PDF" />
        </div>
      }
    >
    <div className="min-h-screen bg-slate-50">
      {/* Top bar */}
      <div className="sticky top-0 z-30 bg-white border-b border-slate-200 px-6 py-3">
        <div className="max-w-[1600px] mx-auto flex items-center gap-3">
          <Link href={returnTo ?? `/itinerary/plan/${id}`}>
            <button className="flex items-center gap-1.5 text-sm text-slate-400 hover:text-slate-700 transition-colors shrink-0">
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">{returnTo ? 'Back to Booking' : 'Back to Itinerary'}</span>
            </button>
          </Link>
          <div className="h-4 w-px bg-slate-200 shrink-0" />
          <FileEdit className="w-4 h-4 text-slate-400 shrink-0" />
          <span className="text-sm font-bold text-slate-800 truncate">
            {canEditPdf ? 'Edit PDF' : 'PDF'}{itinerary ? ` — ${itinerary.title}` : ''}
          </span>
          {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-300" />}
        </div>
      </div>

      {/* Editor */}
      <div className="max-w-[1600px] mx-auto px-6 py-6">
        {/* Read-only is decided before the editor mounts (it is only shown once the user is known). */}
        {authUser ? (
          <ItineraryPdfEditor itineraryId={id} initialDetailLevel={initialDetailLevel} readOnly={!canEditPdf} />
        ) : null}
      </div>
    </div>
    </Can>
  );
}