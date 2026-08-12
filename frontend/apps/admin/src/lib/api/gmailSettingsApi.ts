// lib/api/gmailSettingsApi.ts
import { apiClient } from './client';

export interface GmailSenderSettings {
  configured: boolean;
  /** The connected Gmail address — null until configured. Never includes the app password. */
  gmailAddress: string | null;
  updatedAt: string | null;
}

export interface SaveGmailSenderPayload {
  gmailAddress: string;
  /** A Gmail App Password (not the normal Gmail login password) — see the Profile page card for details. */
  appPassword: string;
}

export const gmailSettingsApi = {
  get: () => apiClient.get<GmailSenderSettings>('/mail-settings/gmail').then((r) => r.data),

  save: (payload: SaveGmailSenderPayload) =>
    apiClient.put<GmailSenderSettings>('/mail-settings/gmail', payload).then((r) => r.data),

  disconnect: () => apiClient.delete<GmailSenderSettings>('/mail-settings/gmail').then((r) => r.data),
};
