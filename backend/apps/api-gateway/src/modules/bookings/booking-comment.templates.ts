// Email body for booking discussion-thread comments. Mirrors the baseLayout
// shell in itinerary/itinerary-verification.templates.ts (which itself
// mirrors crm/scheduler/crm-email.templates.ts) so every notification email
// in this app reads as the same "automated system email" family.

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function baseLayout(title: string, body: string): string {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <style>
    body { font-family: Arial, sans-serif; background: #f5f5f5; margin: 0; padding: 0; }
    .wrapper { max-width: 600px; margin: 32px auto; background: #ffffff; border-radius: 8px;
               overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,.08); }
    .header  { background: #1a56db; padding: 28px 32px; }
    .header h1 { color: #ffffff; margin: 0; font-size: 20px; font-weight: 700; }
    .body    { padding: 32px; color: #374151; line-height: 1.6; }
    .body h2 { margin-top: 0; font-size: 18px; color: #111827; }
    .highlight { background: #fef3c7; border-left: 4px solid #f59e0b;
                 padding: 12px 16px; border-radius: 4px; margin: 20px 0; }
    .cta { display: inline-block; margin-top: 20px; background: #1a56db; color: #ffffff !important;
           text-decoration: none; padding: 10px 20px; border-radius: 6px; font-weight: 700; font-size: 14px; }
    .footer  { background: #f9fafb; padding: 20px 32px; font-size: 12px; color: #9ca3af;
                border-top: 1px solid #e5e7eb; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header"><h1>Travel ERP — Booking Notification</h1></div>
    <div class="body">${body}</div>
    <div class="footer">
      This is an automated message from Travel ERP. Please do not reply to this email.
    </div>
  </div>
</body>
</html>
  `.trim();
}

export interface BookingCommentEmailParams {
  recipientName: string;
  actorName: string;
  bookingLabel: string; // e.g. "BK-1042 — Jane Doe"
  commentText: string;
  bookingUrl: string;
  /** True for a user resolved via "@handle" in the comment text — see BookingCommentService#resolveMentionedUsers. Swaps the heading/verb only. */
  isMention?: boolean;
}

export function bookingCommentHtml(params: BookingCommentEmailParams): string {
  const title = params.isMention ? 'You Were Mentioned' : 'New Comment';
  const verb = params.isMention ? 'mentioned you in a comment on' : 'commented on';
  const body = `
    <h2>${params.isMention ? '📣' : '💬'} ${title}</h2>
    <p>Hi ${params.recipientName},</p>
    <p><strong>${params.actorName}</strong> ${verb} booking <strong>${escapeHtml(params.bookingLabel)}</strong>.</p>
    <div class="highlight">"${escapeHtml(params.commentText)}"</div>
    <a class="cta" href="${params.bookingUrl}">View Booking</a>
  `;
  return baseLayout(title, body);
}

export function bookingCommentText(params: BookingCommentEmailParams): string {
  const verb = params.isMention ? 'mentioned you in a comment on' : 'commented on';
  return `Hi ${params.recipientName}, ${params.actorName} ${verb} booking ${params.bookingLabel}: "${params.commentText}". View it here: ${params.bookingUrl}`;
}