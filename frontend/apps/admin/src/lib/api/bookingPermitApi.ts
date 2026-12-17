import { apiClient } from './client';

/**
 * Permit documents — several files per permit line of a booking's Itinerary table.
 * Mirrors backend/.../bookings/services/booking-permit-files.service.ts.
 *
 * A permit line is "<dayNumber>:<index within that day's permitSelections>" (same convention as the Ticketing lines).
 */

/** One uploaded permit file. */
export interface PermitFile {
  id: string;
  name: string;
  mime: string;
  /** Bytes. */
  size: number | null;
  /** ISO date-time. */
  uploadedAt: string | null;
  uploadedByName: string | null;
}

export interface PermitFilesLine {
  lineKey: string;
  dayNumber: number;
  files: PermitFile[];
}

export interface PermitFilesListResponse {
  /** May the caller upload / remove? (Permit department, Admin, or an open Permit task on this booking.) */
  canEdit: boolean;
  lines: PermitFilesLine[];
}

/** PDF or image, up to 10 MB each. Mirrors the server's rule. */
export const PERMIT_FILE_ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp';
export const PERMIT_FILE_MAX_BYTES = 10 * 1024 * 1024;
/** Most files accepted in one upload / held by one permit (mirrors the server). */
export const PERMIT_MAX_FILES_PER_UPLOAD = 10;
export const PERMIT_MAX_FILES_PER_LINE = 20;
export const PERMIT_FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

const base = (bookingId: string) => `/bookings/${bookingId}/permit-files`;

export const bookingPermitApi = {
  list: (bookingId: string) => apiClient.get<PermitFilesListResponse>(base(bookingId)).then((r) => r.data),

  /** Permit department / Admin — upload one or more files to one permit line (added to those already there). */
  upload: (bookingId: string, lineKey: string, files: File[]) => {
    const form = new FormData();
    files.forEach((f) => form.append('files', f));
    return apiClient
      .post<PermitFilesLine>(`${base(bookingId)}/${encodeURIComponent(lineKey)}`, form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 120_000,
      })
      .then((r) => r.data);
  },

  /** Permit department / Admin — remove ONE uploaded file of one permit line. */
  remove: (bookingId: string, lineKey: string, fileId: string) =>
    apiClient.delete<PermitFilesLine>(`${base(bookingId)}/${encodeURIComponent(lineKey)}/${fileId}`).then((r) => r.data),

  /**
   * Anyone who can open the booking — fetch ONE permit file as a Blob.
   * Fetched through apiClient (not a bare <a href>) so the Bearer token is attached.
   */
  fetchBlob: async (bookingId: string, lineKey: string, fileId: string): Promise<Blob> => {
    try {
      const response = await apiClient.get(`${base(bookingId)}/${encodeURIComponent(lineKey)}/${fileId}`, {
        responseType: 'blob',
        timeout: 120_000,
      });
      return response.data as Blob;
    } catch (e: any) {
      if (/\b404\b/.test(String(e?.message ?? ''))) {
        throw new Error('The permit file is not available. Ask the Permit team to upload it again.');
      }
      throw e;
    }
  },

  /** Save ONE permit file to the user's computer. */
  download: async (bookingId: string, lineKey: string, fileId: string, filename?: string): Promise<void> => {
    const blob = await bookingPermitApi.fetchBlob(bookingId, lineKey, fileId);
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename || 'permit';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(blobUrl);
  },
};