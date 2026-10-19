// lib/api/emailSignatureApi.ts
import { apiClient } from './client';

/**
 * The current user's email signature image (Profile → Email Signature). One image per user; the
 * server keeps the file and only ever reports these details — never a file path.
 */
export interface EmailSignatureSettings {
  configured: boolean;
  fileName: string | null;
  /** Bytes. */
  fileSize: number | null;
  /** Pixel size of the image, when it could be read. */
  width: number | null;
  height: number | null;
  updatedAt: string | null;
}

/** A signature rides along on every email it is added to, so it is kept small. Mirrors the server's rule. */
export const SIGNATURE_MAX_BYTES = 2 * 1024 * 1024;
export const SIGNATURE_TYPES = ['image/png', 'image/jpeg'];
export const SIGNATURE_ACCEPT = '.png,.jpg,.jpeg,image/png,image/jpeg';

export const emailSignatureApi = {
  get: () => apiClient.get<EmailSignatureSettings>('/mail-settings/signature').then((r) => r.data),

  upload: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return apiClient
      .post<EmailSignatureSettings>('/mail-settings/signature', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 60_000,
      })
      .then((r) => r.data);
  },

  remove: () => apiClient.delete<EmailSignatureSettings>('/mail-settings/signature').then((r) => r.data),

  /**
   * The signature image itself, as a blob. A bare <img src="/mail-settings/signature/image"> would reach
   * the server without the Bearer token (and get a 401), so it is fetched through apiClient instead —
   * the caller turns it into an object URL and must revoke that URL when done.
   */
  getImageBlob: () =>
    apiClient.get('/mail-settings/signature/image', { responseType: 'blob' }).then((r) => r.data as Blob),
};