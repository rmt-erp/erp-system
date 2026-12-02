/**
 * Server-side safety net for rich HTML that is stored as-is (the Memo tab). The memo keeps the formatting of an
 * e-mail pasted into it — inline styles, tables, links — so nothing is rewritten here; only what can run code in
 * somebody else's browser is removed: script / style / frame / object / form-type elements, on* event handlers and
 * javascript: / vbscript: / non-image data: URLs. The front end sanitises again (DOM based) before showing it.
 */
const DROP_WITH_CONTENT = /<(script|style|iframe|frame|frameset|object|embed|applet|noscript|template|svg|math)\b[\s\S]*?<\/\1\s*>/gi;
const DROP_TAG = /<\/?(script|style|iframe|frame|frameset|object|embed|applet|link|meta|base|form|input|button|textarea|select|option|noscript|template|svg|math)\b[^>]*>/gi;
const EVENT_HANDLER_ATTR = /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const DANGEROUS_URL_ATTR = /\s+(href|src|xlink:href|action|formaction|poster|background)\s*=\s*(?:"\s*(?:javascript|vbscript|data(?!:image\/(?:png|jpe?g|gif|webp|bmp);))[^"]*"|'\s*(?:javascript|vbscript|data(?!:image\/(?:png|jpe?g|gif|webp|bmp);))[^']*')/gi;
const DANGEROUS_STYLE = /expression\s*\(|javascript:|vbscript:|behavior\s*:|-moz-binding/gi;

export function sanitizeRichHtml(html: string): string {
  let out = String(html ?? '');
  // Run to a fixed point so a nested / split construct (<scr<script>ipt>) cannot survive one pass.
  for (let i = 0; i < 4; i++) {
    const before = out;
    out = out
      .replace(DROP_WITH_CONTENT, '')
      .replace(DROP_TAG, '')
      .replace(EVENT_HANDLER_ATTR, '')
      .replace(DANGEROUS_URL_ATTR, '')
      .replace(DANGEROUS_STYLE, '');
    if (out === before) break;
  }
  return out;
}
