import { randomUUID } from 'crypto';
import type { MailAttachment } from '../services/mail.service';

/** Widest a signature is drawn in an email. The email card is 600px wide with 32px padding either side. */
export const SIGNATURE_MAX_DISPLAY_WIDTH = 360;

/**
 * A user's signature, ready to be added to ONE outgoing email.
 *
 *  - `attachment`  → pass in MailService.send()'s `attachments` (it is an inline, Content-ID image).
 *  - `appendTo()`  → add the signature to the end of the email body HTML.
 *  - `forLog()`    → the same finished email HTML, but with the image embedded as a data: URI, so the
 *                    "Sent Emails" page (which renders the stored HTML directly) can show the picture.
 *                    A `cid:` reference only works inside a real email message.
 */
export interface PreparedEmailSignature {
  attachment: MailAttachment;
  appendTo(bodyHtml: string): string;
  forLog(finishedHtml: string): string;
}

function displaySize(width: number | null, height: number | null): { w: number | null; h: number | null } {
  if (!width || !height) return { w: null, h: null };
  const w = Math.min(width, SIGNATURE_MAX_DISPLAY_WIDTH);
  return { w, h: Math.max(1, Math.round((height * w) / width)) };
}

/**
 * Builds the signature block + attachment from the stored image.
 * Outlook ignores CSS sizing on images, so the size is also written as width/height attributes.
 */
export function prepareEmailSignature(image: {
  content: Buffer;
  mime: string;
  ext: string;
  width: number | null;
  height: number | null;
}): PreparedEmailSignature {
  const cid = `signature-${randomUUID()}@mail`;
  const { w, h } = displaySize(image.width, image.height);
  const sizeAttrs = w && h ? ` width="${w}" height="${h}"` : '';
  const sizeStyle = w && h ? '' : `max-width:${SIGNATURE_MAX_DISPLAY_WIDTH}px;`;

  const block = (src: string) =>
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;">` +
    `<tr><td><img src="${src}" alt="Signature"${sizeAttrs} style="display:block;border:0;outline:none;${sizeStyle}" /></td></tr>` +
    `</table>`;

  return {
    attachment: {
      filename: `signature${image.ext}`,
      content: image.content,
      contentType: image.mime,
      cid,
    },
    appendTo: (bodyHtml) => `${bodyHtml ?? ''}${block(`cid:${cid}`)}`,
    forLog: (finishedHtml) =>
      finishedHtml.split(`cid:${cid}`).join(`data:${image.mime};base64,${image.content.toString('base64')}`),
  };
}