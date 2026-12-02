'use client';

/**
 * Typography for pasted-from-email content — shared by the Memo tab (display) and the rich editor's
 * "keep formatting" mode (editing), so a memo looks the same when it is read, edited, copied and pasted
 * into the vendor-email dialog.
 *
 * Tailwind's reset removes the margins / bullets a browser (and an email client) normally gives paragraphs and
 * lists, which is what squashed pasted emails together. These rules put the normal email defaults back for
 * anything that does NOT carry its own inline style; inline styles from the pasted email always win.
 */
const SCOPES = ['.rich-html', '.rte-shell.rte-preserve .ck-editor__editable'];
// "a, b" is expanded to "scope a, scope b" for every scope, so no selector ever escapes its scope.
const rule = (sel: string, body: string) =>
  `${SCOPES.flatMap((s) => sel.split(',').map((one) => `${s} ${one.trim()}`)).join(',\n')} {${body}}`;

const CSS = [
  `.rich-html {font-family: Calibri, Carlito, Arial, Helvetica, sans-serif; font-size: 14px; line-height: 1.5; color: #1e293b; overflow-wrap: break-word; word-break: break-word;}`,
  `.rte-shell.rte-preserve .ck-editor__editable {font-family: Calibri, Carlito, Arial, Helvetica, sans-serif; font-size: 14px; line-height: 1.5; color: #1e293b; padding: 16px 20px;}`,
  rule('p', 'margin: 0 0 1em 0;'),
  rule('ul, ol', 'margin: 0 0 1em 0; padding-left: 2em;'),
  rule('ul', 'list-style: disc outside;'),
  rule('ol', 'list-style: decimal outside;'),
  rule('ul ul', 'list-style: circle outside; margin: 0;'),
  rule('ol ol', 'list-style: lower-alpha outside; margin: 0;'),
  rule('li', 'margin: 0;'),
  rule('h1', 'font-size: 1.6em; font-weight: 700; margin: 0 0 0.6em 0;'),
  rule('h2', 'font-size: 1.35em; font-weight: 700; margin: 0 0 0.6em 0; text-decoration: none;'),
  rule('h3', 'font-size: 1.15em; font-weight: 700; margin: 0 0 0.5em 0;'),
  rule('h4, h5, h6', 'font-size: 1em; font-weight: 700; margin: 0 0 0.5em 0;'),
  rule('blockquote', 'margin: 0 0 1em 0; padding-left: 1em; border-left: 4px solid #cbd5e1; color: #475569;'),
  rule('a', 'color: #1155cc; text-decoration: underline;'),
  rule('img', 'max-width: 100%; height: auto;'),
  rule('hr', 'border: 0; border-top: 1px solid #cbd5e1; margin: 1em 0;'),
  rule('figure.table', 'margin: 0 0 1em 0;'),
  rule('table:not([style]):not([cellspacing])', 'border-collapse: collapse;'),
  // A table the user inserted with the toolbar (no look of its own): a light grid, like the e-mail the vendor gets.
  rule('table:not([style]):not([border]):not([cellpadding]) td, table:not([style]):not([border]):not([cellpadding]) th', 'border: 1px solid #cbd5e1; padding: 6px 10px; vertical-align: top;'),
  // Legacy <table border="1">.
  rule('table[border]:not([border="0"]) td, table[border]:not([border="0"]) th', 'border: 1px solid #000;'),
  // Memo display only: wide pasted tables scroll sideways instead of breaking the page.
  `.rich-html figure.table {display: block; max-width: 100%; overflow-x: auto;}`,
  // Editor only: the editor's own default grid / padding must not show on tables that carry their own look.
  `.rte-shell.rte-preserve .ck-editor__editable table[style] td:not([style*="border"]), .rte-shell.rte-preserve .ck-editor__editable table[style] th:not([style*="border"]) {border: 0;}`,
].join('\n');

export function RichHtmlStyles() {
  return <style dangerouslySetInnerHTML={{ __html: CSS }} />;
}
