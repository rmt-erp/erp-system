// lib/api/aiAssistApi.ts
//
// Backs the grammar checker (red underline + suggestions) and inline "Tab
// to accept" autocomplete built into RichTextEditor.tsx. Reuses the same
// ChatGPT key configured under Settings → AI Integration.
import { apiClient } from './client';

export type GrammarIssueType = 'grammar' | 'spelling' | 'punctuation' | 'style';

export interface GrammarIssue {
  /** Exact substring (as it appears in the plain text sent for checking) that has a mistake. */
  original: string;
  /** Suggested replacement for `original`. */
  suggestion: string;
  type: GrammarIssueType;
  /** Short human-readable reason, e.g. "Subject-verb agreement". */
  explanation: string;
}

export const aiAssistApi = {
  /** `text` must be plain text (no HTML tags) — see extractPlainTextIndex() in RichTextEditor.tsx. */
  checkGrammar: (text: string, signal?: AbortSignal) =>
    apiClient
      .post<{ issues: GrammarIssue[] }>('/ai-assist/grammar-check', { text }, { signal })
      .then((r) => r.data.issues),

  /** `textBeforeCursor` is trailing plain-text context only — trimmed client-side before sending. */
  autocomplete: (textBeforeCursor: string, signal?: AbortSignal) =>
    apiClient
      .post<{ suggestion: string }>('/ai-assist/autocomplete', { textBeforeCursor }, { signal })
      .then((r) => r.data.suggestion),
};