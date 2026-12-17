import { bookingApi, type BookingPdfImage } from '@/lib/api/bookingApi';
import type { ItineraryPdfImage } from '@/lib/api/itineraryApi';
import type { PdfEditorApi } from '@/app/(dashboard)/itinerary/plan/[id]/components/ItineraryPdfEditor';

/**
 * The booking's endpoints for the shared PDF editor (ItineraryPdfEditor) — the booking PDF page passes this as
 * the editor's `api`. The editor is typed on the itinerary's image shape, which differs from a booking image
 * only in the owner column name (`bookingId` vs `itineraryId`), so images are mapped on the way in.
 */
const toImage = (i: BookingPdfImage): ItineraryPdfImage => ({ ...i, itineraryId: i.bookingId });

export const bookingPdfEditorApi: PdfEditorApi = {
  // The booking PDF page also offers the internal "Office Itinerary" (the itinerary PDF page does not).
  supportsOfficeItinerary: true,
  documentQueryKey: (id) => ['booking-pdf-document', id],
  // The booking page's own query — refreshed after Save so the page reflects the new PDF state.
  savedQueryKey: (id) => ['booking', id],

  getDocument: async (id) => {
    const d = await bookingApi.getWysiwygDocument(id);
    return {
      itinerary: d.itinerary,
      images: d.images.map(toImage),
      bodyHtml: d.bodyHtml,
      coverTitle: d.coverTitle,
      coverSubtitle: d.coverSubtitle,
      coverDateLine: d.coverDateLine,
      proposalFor: d.proposalFor,
      proposalValidity: d.proposalValidity,
      proposalDate: d.proposalDate,
      groupSize: d.groupSize,
    };
  },

  uploadImage: async (id, file, dayNumber, caption, slotIndex) => {
    const r = await bookingApi.uploadImage(id, file, dayNumber, caption, slotIndex);
    return { image: toImage(r.image), images: r.images.map(toImage) };
  },

  removeImage: (id, imageId) => bookingApi.removeImage(id, imageId),
  updatePdfContent: (id, payload) => bookingApi.updatePdfContent(id, payload),
  regenerateDefaultBody: (id, level) => bookingApi.regenerateDefaultBody(id, level),
  aiRephraseBodyStream: (id, bodyHtml, level, tone, onChunk) =>
    bookingApi.aiRephraseBodyStream(id, bodyHtml, level, tone, onChunk),
  aiFillDayGaps: (id, request) => bookingApi.aiFillDayGaps(id, request),
  getRouteMapPrompt: (id) => bookingApi.getRouteMapPrompt(id),
  generateRouteMap: (id, prompt) => bookingApi.generateRouteMap(id, prompt),
  downloadPdf: (id, live, filename) => bookingApi.downloadLivePdf(id, live, filename),
};