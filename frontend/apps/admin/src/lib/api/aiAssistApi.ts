// Thin client for the `ai-assist` backend module (ai-assist.controller.ts /
// ai-assist.service.ts) — powers the grammar checker (red underline +
// click-to-fix) and the inline "Tab to accept" autocomplete inside
// RichTextEditor.tsx. This file was missing entirely, which is why the
// editor's AI assist bar couldn't actually reach the backend — every
// `import { aiAssistApi } from '@/lib/api/aiAssistApi'` in RichTextEditor.tsx
// was pointing at a module that didn't exist.
//
// Follows the same fetch + cookie-token pattern already used elsewhere in
// the app (see src/app/profile/page.tsx) rather than introducing axios or a
// new HTTP client just for this.

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

export type GrammarIssueType = 'grammar' | 'spelling' | 'punctuation' | 'style';

export interface GrammarIssue {
  /** Exact, verbatim substring of the checked text that has a mistake. */
  original: string;
  /** Corrected replacement for `original`. */
  suggestion: string;
  type: GrammarIssueType;
  /** Short, human-readable reason (e.g. "Subject-verb agreement"). */
  explanation: string;
}

function authToken(): string | undefined {
  if (typeof document === 'undefined') return undefined; // SSR guard
  return document.cookie.match(/(?:^|; )token=([^;]*)/)?.[1];
}

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    credentials: 'include',
    signal,
    headers: {
      'Content-Type': 'application/json',
      ...(authToken() ? { Authorization: `Bearer ${authToken()}` } : {}),
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    // Mirror the shape callers already guard for
    // (`err?.response?.data?.message ?? err?.message`), so surfaced backend
    // messages like "No ChatGPT API key is configured yet…" still show up.
    let message = res.statusText;
    try {
      const errBody = await res.json();
      // GlobalExceptionFilter (see backend main.ts) wraps thrown errors the
      // same way ResponseInterceptor wraps successes — message can be at
      // the top level or nested under `data`/`error`, so check both.
      message = errBody?.message || errBody?.data?.message || errBody?.error?.message || message;
    } catch {
      // Non-JSON error body — keep statusText.
    }
    const err: any = new Error(message);
    err.response = { data: { message } };
    throw err;
  }

  const json = await res.json();
  // main.ts registers `app.useGlobalInterceptors(new ResponseInterceptor())`
  // for every controller in this app, which wraps every successful response
  // in an envelope — typically `{ success, statusCode, message, data }` —
  // rather than returning the controller's `return { issues }` /
  // `return { suggestion }` body as-is. Unwrap it generically: if there's a
  // nested `data` object, that's the real payload; otherwise assume the
  // body is already unwrapped (e.g. if that interceptor is ever removed).
  return (json?.data ?? json) as T;
}

export const aiAssistApi = {
  /** Returns the mistakes found in `text` (plain text, no HTML). */
  async checkGrammar(text: string, signal?: AbortSignal): Promise<GrammarIssue[]> {
    const data = await post<{ issues: GrammarIssue[] }>('/ai-assist/grammar-check', { text }, signal);
    return data.issues ?? [];
  },

  /** Returns a short "ghost text" continuation for `textBeforeCursor`, or ''. */
  async autocomplete(textBeforeCursor: string, signal?: AbortSignal): Promise<string> {
    const data = await post<{ suggestion: string }>(
      '/ai-assist/autocomplete',
      { textBeforeCursor },
      signal,
    );
    return data.suggestion ?? '';
  },
};