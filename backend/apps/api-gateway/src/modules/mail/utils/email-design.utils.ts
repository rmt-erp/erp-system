/**
 * Each EmailTemplate has a `design` key (see EmailTemplate entity) that
 * picks one of these palettes. The office only ever edits the CONTENT
 * (subject + body) in the compose modal's RichTextEditor — the design is a
 * fixed visual shell (header banner, card, footer) wrapped around that
 * content at send time by renderDesignedEmailHtml() below, the same way a
 * real email template system (Mailchimp, etc.) separates "content" from
 * "theme". This keeps the WYSIWYG editor simple (no risk of the office
 * breaking layout HTML) while still giving each template a genuinely
 * different look in the recipient's inbox.
 */
export interface EmailDesign {
  key: string;
  label: string;
  /** Page background behind the card. */
  pageBg: string;
  /** Header banner gradient. */
  headerFrom: string;
  headerTo: string;
  headerText: string;
  /** Accent used for the top border accent under the header and links. */
  accent: string;
  /** Card background (should stay light for body-text readability). */
  cardBg: string;
  /** Swatch color shown in the UI's template dropdown — usually = accent. */
  swatch: string;
}

export const EMAIL_DESIGNS: Record<string, EmailDesign> = {
  classic: {
    key: 'classic',
    label: 'Classic Navy',
    pageBg: '#EEF2F7',
    headerFrom: '#0F172A',
    headerTo: '#1E293B',
    headerText: '#FFFFFF',
    accent: '#2563EB',
    cardBg: '#FFFFFF',
    swatch: '#0F172A',
  },
  ocean: {
    key: 'ocean',
    label: 'Ocean Teal',
    pageBg: '#ECFEFF',
    headerFrom: '#0E7490',
    headerTo: '#155E75',
    headerText: '#FFFFFF',
    accent: '#0891B2',
    cardBg: '#FFFFFF',
    swatch: '#0E7490',
  },
  sunset: {
    key: 'sunset',
    label: 'Sunset Coral',
    pageBg: '#FFF7ED',
    headerFrom: '#EA580C',
    headerTo: '#C2410C',
    headerText: '#FFFFFF',
    accent: '#F97316',
    cardBg: '#FFFFFF',
    swatch: '#EA580C',
  },
  forest: {
    key: 'forest',
    label: 'Forest Green',
    pageBg: '#F0FDF4',
    headerFrom: '#15803D',
    headerTo: '#166534',
    headerText: '#FFFFFF',
    accent: '#16A34A',
    cardBg: '#FFFFFF',
    swatch: '#15803D',
  },
  slate: {
    key: 'slate',
    label: 'Minimal Slate',
    pageBg: '#F8FAFC',
    headerFrom: '#F8FAFC',
    headerTo: '#F1F5F9',
    headerText: '#0F172A',
    accent: '#475569',
    cardBg: '#FFFFFF',
    swatch: '#64748B',
  },
};

export const DEFAULT_EMAIL_DESIGN_KEY = 'classic';

export function getEmailDesign(key?: string | null): EmailDesign {
  return EMAIL_DESIGNS[key ?? ''] ?? EMAIL_DESIGNS[DEFAULT_EMAIL_DESIGN_KEY];
}

/**
 * Wraps the office's edited bodyHtml in a full HTML email — table-based
 * layout for compatibility with Outlook/older clients, which don't
 * reliably support flexbox/grid in HTML email.
 */
export function renderDesignedEmailHtml(params: {
  design?: string | null;
  companyName?: string;
  subjectLine: string;
  bodyHtml: string;
}): string {
  const d = getEmailDesign(params.design);
  const companyName = params.companyName ?? process.env.MAIL_FROM_NAME ?? 'Travel Desk';
  const year = new Date().getFullYear();

  return `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(params.subjectLine)}</title>
  </head>
  <body style="margin:0; padding:0; background:${d.pageBg}; font-family: Calibri, Arial, Helvetica, sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${d.pageBg}; padding: 32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px; width:100%; background:${d.cardBg}; border-radius:12px; overflow:hidden; box-shadow: 0 1px 4px rgba(15,23,42,0.08);">
            <!-- Header -->
            <tr>
              <td style="background: linear-gradient(135deg, ${d.headerFrom}, ${d.headerTo}); padding: 28px 32px;">
                <span style="font-size:16px; font-weight:700; color:${d.headerText}; letter-spacing:0.01em;">${escapeHtml(companyName)}</span>
              </td>
            </tr>
            <!-- Accent divider -->
            <tr>
              <td style="height:4px; background:${d.accent}; line-height:0; font-size:0;">&nbsp;</td>
            </tr>
            <!-- Body -->
            <tr>
              <td style="padding: 32px; color:#1E293B; font-size:14px; line-height:1.6;">
                ${wrapLinksWithAccent(params.bodyHtml, d.accent)}
              </td>
            </tr>
            <!-- Footer -->
            <tr>
              <td style="padding: 20px 32px; background:#F8FAFC; border-top:1px solid #E2E8F0;">
                <span style="font-size:11px; color:#94A3B8;">© ${year} ${escapeHtml(companyName)}. This email was sent regarding your itinerary.</span>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Give plain <a> tags in the office's body the design's accent color, since CKEditor doesn't set one itself.
 * A link that already has a style of its own (pasted from another e-mail) is left exactly as it is — adding a second
 * style attribute would make the browser ignore the pasted one.
 */
function wrapLinksWithAccent(html: string, accent: string): string {
  return html.replace(/<a\s([^>]*)>/gi, (m: string, attrs: string) =>
    /(^|\s)style\s*=/i.test(attrs) ? m : `<a style="color:${accent};" ${attrs}>`,
  );
}