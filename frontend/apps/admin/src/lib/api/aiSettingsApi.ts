// lib/api/aiSettingsApi.ts
import { apiClient } from './client';

export interface AiIntegrationSettings {
  provider: string;
  model: string;
  hasApiKey: boolean;
  /** e.g. "sk-••••••••••••ab12" — for display only, never the real key. */
  maskedApiKey: string | null;
  updatedAt: string | null;
}

export interface UpdateAiIntegrationPayload {
  /** Omit to leave the stored key unchanged (e.g. when only switching model). */
  apiKey?: string;
  model?: string;
}

export const aiSettingsApi = {
  get: () =>
    apiClient.get<AiIntegrationSettings>('/settings/ai-integration').then((r) => r.data),

  update: (payload: UpdateAiIntegrationPayload) =>
    apiClient.patch<AiIntegrationSettings>('/settings/ai-integration', payload).then((r) => r.data),

  clearApiKey: () =>
    apiClient.delete<AiIntegrationSettings>('/settings/ai-integration/api-key').then((r) => r.data),
};
