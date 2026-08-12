import { BadRequestException, Injectable } from '@nestjs/common';
import { AiSettingsService } from './ai-settings.service';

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

/**
 * Powers the grammar checker (red underline + suggestion popover) and the
 * inline "Tab to accept" autocomplete built into RichTextEditor.tsx — which
 * means this single service backs all three of its embeddings: the
 * itinerary PDF editor ("Edit PDF"), the Send Email compose modal, and the
 * email template editor. Reuses the same office-provided ChatGPT key as
 * ItineraryAiService's "Generate with AI" (Settings → AI Integration)
 * rather than asking for a second, separate credential.
 */
@Injectable()
export class AiAssistService {
  constructor(private readonly aiSettings: AiSettingsService) {}

  /**
   * Returns a list of mistakes found in `text`. `original` on each issue is
   * guaranteed (by prompt + filtering) to be a non-empty string, but is NOT
   * guaranteed to still be findable verbatim in the source text — the
   * caller (RichTextEditor's grammar-mark logic) is responsible for
   * locating it and silently skipping anything it can't find, since a
   * model can occasionally paraphrase instead of quoting exactly.
   */
  async checkGrammar(text: string): Promise<GrammarIssue[]> {
    const credentials = await this.requireCredentials();
    const trimmed = (text || '').trim();
    if (!trimmed) return [];
    // Guard against pathological input (e.g. someone pastes an entire
    // multi-page document) — keeps the request fast/cheap; the editor
    // re-checks incrementally as the office keeps typing anyway.
    const clipped = trimmed.slice(0, 8000);

    const systemPrompt = [
      'You are a meticulous English grammar, spelling, punctuation, and style checker for professional ' +
        'travel-agency documents and emails.',
      'You will receive a block of plain text (line breaks separate paragraphs/list items).',
      'Find genuine mistakes only — do not flag correct stylistic choices, do not flag merge-field ' +
        'placeholders like "{{guestName}}", and do not flag currency codes, dates, or numbers that are ' +
        'already correctly formatted.',
      'Respond with ONLY a JSON array (no markdown code fences, no commentary before or after). Each ' +
        'element must be an object shaped exactly like:',
      '{"original": string, "suggestion": string, "type": "grammar" | "spelling" | "punctuation" | "style", "explanation": string}',
      '"original" MUST be an exact, verbatim, case-sensitive substring copied from the given text — a ' +
        'short phrase or single sentence, never the whole paragraph — since it is used to locate the ' +
        'mistake on screen, so it must match character-for-character.',
      '"suggestion" is the corrected replacement text for that exact substring, written in the same ' +
        'language and register as the original.',
      '"explanation" is under 12 words, written for a non-expert office user.',
      'Return at most 40 issues, ordered by where they appear in the text. If there are no mistakes, return [].',
    ].join(' ');

    const raw = await this.callChatGptRaw(credentials, systemPrompt, clipped, 0.2, 2000);
    return this.parseIssues(raw);
  }

  /**
   * Returns a short "ghost text" continuation for whatever comes right
   * after `textBeforeCursor`, or '' if nothing sensible applies (e.g. the
   * text already ends on a natural stopping point).
   */
  async autocomplete(textBeforeCursor: string): Promise<string> {
    const credentials = await this.requireCredentials();
    // Only the tail matters as context — keeps the prompt small and the
    // round trip fast enough to feel like "autocomplete" rather than a lag.
    const context = (textBeforeCursor || '').slice(-1200);
    if (!context.trim()) return '';

    const systemPrompt = [
      'You are an inline autocomplete assistant for a professional travel-agency document/email editor.',
      'Given the text written so far, suggest ONLY the next short continuation — a few words, at most ' +
        'one short sentence (max 12 words) — that naturally continues directly on from where the text ' +
        'stops, with no gap or repeated words.',
      'Do not repeat any of the given text back. Do not add quotes, labels, bullet points, or ' +
        'explanation — output the continuation text only.',
      'If the text already ends on a complete, natural stopping point where nothing obvious should ' +
        'follow, respond with an empty string.',
      'Match the tone, language, and formality already used in the text.',
    ].join(' ');

    const raw = await this.callChatGptRaw(credentials, systemPrompt, context, 0.4, 40);
    // Strip wrapping quotes the model sometimes adds despite instructions.
    return raw.trim().replace(/^["'“‘]+|["'”’]+$/g, '');
  }

  // ── internals ──────────────────────────────────────────────────────────

  private async requireCredentials() {
    const credentials = await this.aiSettings.getCredentials();
    if (!credentials) {
      throw new BadRequestException(
        'No ChatGPT API key is configured yet. Add one under Settings → AI Integration, then try again.',
      );
    }
    return credentials;
  }

  private parseIssues(raw: string): GrammarIssue[] {
    // Strips a leading fence whether or not it carries a "json" language
    // tag (```json ... ``` or a bare ``` ... ```) — the old regex only
    // matched the "```json" form, so a bare fence silently broke
    // JSON.parse below and fell through to the empty-issues fail-soft path.
    const jsonText = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    try {
      const parsed = JSON.parse(jsonText);
      if (!Array.isArray(parsed)) return [];
      const validTypes: GrammarIssueType[] = ['grammar', 'spelling', 'punctuation', 'style'];
      return parsed
        .filter(
          (it: any) =>
            it && typeof it.original === 'string' && typeof it.suggestion === 'string' && it.original.trim(),
        )
        .slice(0, 40)
        .map(
          (it: any): GrammarIssue => ({
            original: String(it.original),
            suggestion: String(it.suggestion),
            type: validTypes.includes(it.type) ? it.type : 'grammar',
            explanation: typeof it.explanation === 'string' ? it.explanation : '',
          }),
        );
    } catch {
      // Model returned something that isn't valid JSON (rare, given the
      // prompt) — fail soft with no issues rather than surfacing an error
      // for what's meant to be a non-intrusive background check.
      return [];
    }
  }

  // Typed `any` rather than the DOM `Response` type — this file only needs
  // Node's built-in global `fetch` (Node 18+), same as ItineraryAiService.
  private async callChatGptRaw(
    credentials: { apiKey: string; model: string },
    systemPrompt: string,
    userText: string,
    temperature: number,
    maxTokens: number,
  ): Promise<string> {
    let response: any;
    try {
      response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${credentials.apiKey}`,
        },
        body: JSON.stringify({
          model: credentials.model || 'gpt-4o-mini',
          temperature,
          max_tokens: maxTokens,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userText },
          ],
        }),
      });
    } catch (err: any) {
      throw new BadRequestException(`Could not reach ChatGPT: ${err?.message || 'network error'}`);
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      let message = errText;
      try {
        message = JSON.parse(errText)?.error?.message || errText;
      } catch {
        /* keep raw text */
      }
      throw new BadRequestException(`ChatGPT request failed (${response.status}): ${message || response.statusText}`);
    }

    const data: any = await response.json();
    const content = data?.choices?.[0]?.message?.content ?? '';
    return String(content);
  }
}