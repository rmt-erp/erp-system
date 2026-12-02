/**
 * Helpers for rich (pasted-from-email) HTML that is stored and shown as-is: the booking Memo tab and the
 * vendor-email compose dialog. The goal is that what the user pastes from an email — fonts, colours, tables,
 * blank lines, links — comes out looking the same everywhere, so the HTML is kept intact (inline styles and all).
 * The only thing removed is what could run code in the app: scripts, event handlers, javascript: links, etc.
 */

/** Elements that are never kept (they can run code, load other pages or submit data). */
const BLOCKED_TAGS = new Set([
  'script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'link', 'meta', 'base',
  'form', 'input', 'button', 'textarea', 'select', 'option', 'noscript', 'template', 'svg', 'math', 'audio', 'video',
]);

const URL_ATTRS = ['href', 'src', 'xlink:href', 'action', 'formaction', 'poster', 'background'];

const compactUrl = (v: string) => v.replace(/[\u0000-\u0020\u007f-\u009f]+/g, '').toLowerCase();

function safeUrl(attr: string, value: string): boolean {
  const v = compactUrl(value);
  if (v.startsWith('javascript:') || v.startsWith('vbscript:')) return false;
  if (v.startsWith('data:')) return attr === 'src' && /^data:image\/(png|jpe?g|gif|webp|bmp);/.test(v);
  return true;
}

/** Drops the declarations of an inline style that can be abused (script-like values, fixed / absolute positioning). */
function cleanStyle(style: string): string {
  return style
    .split(';')
    .map((d) => d.trim())
    .filter((d) => {
      if (!d) return false;
      const low = d.toLowerCase();
      if (/expression\s*\(|javascript:|vbscript:|behavior\s*:|-moz-binding/.test(low)) return false;
      if (/^position\s*:\s*(fixed|absolute|sticky)/.test(low)) return false;
      return true;
    })
    .join('; ');
}

/** True when the text looks like HTML rather than a plain-text memo written before memos became rich text. */
export const looksLikeHtml = (s: string): boolean => /<\/?[a-z][a-z0-9-]*(\s[^>]*)?\/?>/i.test(s ?? '');

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Plain text -> HTML that keeps its line breaks and blank lines (used for memos saved before rich text). */
export function plainTextToHtml(text: string): string {
  const paragraphs = (text ?? '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
  return paragraphs
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

/** Sanitises rich HTML for display / storage in the browser. Keeps all formatting, removes anything executable. */
export function sanitizeRichHtml(html: string): string {
  const src = html ?? '';
  if (!src) return '';
  if (typeof DOMParser === 'undefined') return escapeHtml(src); // server render: never emit raw markup
  const doc = new DOMParser().parseFromString(src, 'text/html');
  const all = Array.from(doc.body.querySelectorAll('*'));
  for (const el of all) {
    const tag = el.tagName.toLowerCase();
    if (BLOCKED_TAGS.has(tag) || tag.includes(':')) {
      el.remove();
      continue;
    }
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
      } else if (URL_ATTRS.includes(name)) {
        if (!safeUrl(name, attr.value)) el.removeAttribute(attr.name);
      } else if (name === 'style') {
        const cleaned = cleanStyle(attr.value);
        if (cleaned) el.setAttribute('style', cleaned);
        else el.removeAttribute('style');
      }
    }
    if (tag === 'a' && el.getAttribute('href')) {
      el.setAttribute('target', '_blank');
      el.setAttribute('rel', 'noopener noreferrer');
    }
  }
  return doc.body.innerHTML;
}

/** The visible text of an HTML string (used for "is there anything to save?" and the clipboard's plain-text flavour). */
export function htmlToPlainText(html: string): string {
  if (!html) return '';
  if (typeof DOMParser === 'undefined') return html.replace(/<[^>]*>/g, ' ');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return (doc.body.innerText || doc.body.textContent || '').replace(/\u00a0/g, ' ');
}

/** Is there anything worth saving — text, or at least a picture / table / rule? */
export function hasRichContent(html: string): boolean {
  if (!html) return false;
  return htmlToPlainText(html).trim().length > 0 || /<(img|table|hr)\b/i.test(html);
}

/** What the memo editor should be loaded with: a memo saved as plain text is turned into HTML first. */
export const memoToHtml = (text: string): string => (looksLikeHtml(text) ? text : plainTextToHtml(text));

/**
 * Puts HTML on the clipboard as real "text/html" (plus a plain-text flavour), so pasting it into the e-mail
 * compose box — or into Gmail / Outlook — keeps every font, colour, table and gap. Falls back to selecting the
 * rendered element and using the browser's own copy when the async clipboard API is not available.
 */
export async function copyRichHtml(html: string, fallbackEl?: HTMLElement | null): Promise<boolean> {
  const plain = htmlToPlainText(html);
  try {
    const CI = (window as any).ClipboardItem;
    if (CI && navigator.clipboard?.write) {
      await navigator.clipboard.write([
        new CI({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' }),
        }),
      ]);
      return true;
    }
  } catch {
    // fall through to the selection-based copy
  }
  if (!fallbackEl) return false;
  const sel = window.getSelection();
  if (!sel) return false;
  const range = document.createRange();
  range.selectNodeContents(fallbackEl);
  sel.removeAllRanges();
  sel.addRange(range);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  sel.removeAllRanges();
  return ok;
}
