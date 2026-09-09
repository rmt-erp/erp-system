// Email body for the "Request Verify & Lock" workflow (Sales/Travel
// Consultant has no itinerary.unlock permission, so instead of locking the
// itinerary themselves they ping every Super Admin to review it). Mirrors
// the baseLayout shell in crm/scheduler/crm-email.templates.ts so this
// reads as the same "automated system email" family.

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
    <div class="header"><h1>Travel ERP — Itinerary Verification</h1></div>
    <div class="body">${body}</div>
    <div class="footer">
      This is an automated message from Travel ERP. Please do not reply to this email.
    </div>
  </div>
</body>
</html>
  `.trim();
}

export interface LockRequestEmailParams {
  recipientName: string;
  requestedByName: string;
  itineraryTitle: string;
  destination?: string | null;
  groupSize: number;
  numberOfDays: number;
  openIssueCount: number;
  itineraryUrl: string;
}

export function lockRequestHtml(params: LockRequestEmailParams): string {
  const issuesNote = params.openIssueCount > 0
    ? `<div class="highlight">⚠️ ${params.openIssueCount} unresolved comment${params.openIssueCount === 1 ? '' : 's'} on this itinerary — it cannot be verified & locked until every issue is marked resolved.</div>`
    : '';
  const body = `
    <h2>🔒 Verify &amp; Lock Requested</h2>
    <p>Hi ${params.recipientName},</p>
    <p><strong>${params.requestedByName}</strong> has requested that <strong>${params.itineraryTitle}</strong>${params.destination ? ` (${params.destination})` : ''} be reviewed, verified and locked as the final version.</p>
    <p>${params.numberOfDays} day${params.numberOfDays === 1 ? '' : 's'} · ${params.groupSize} PAX</p>
    ${issuesNote}
    <a class="cta" href="${params.itineraryUrl}">Review Itinerary</a>
  `;
  return baseLayout('Verify & Lock Requested', body);
}

export function lockRequestText(params: LockRequestEmailParams): string {
  const issuesNote = params.openIssueCount > 0
    ? ` Note: ${params.openIssueCount} unresolved comment(s) must be resolved before it can be locked.`
    : '';
  return `Hi ${params.recipientName}, ${params.requestedByName} has requested that "${params.itineraryTitle}" be reviewed, verified and locked as the final version.${issuesNote} Review here: ${params.itineraryUrl}`;
}