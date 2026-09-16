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

// ── "Request approved" (itinerary was locked) ────────────────────────────────
// Sent back to whoever originally clicked "Request Verify & Lock", once a
// reviewer (Admin/Super Admin/Sales Manager) locks the itinerary.

export interface LockDecisionEmailParams {
  recipientName: string;
  decidedByName: string;
  itineraryTitle: string;
  destination?: string | null;
  itineraryUrl: string;
  /** Only present on the decline email. */
  reason?: string | null;
}

export function lockApprovedHtml(params: LockDecisionEmailParams): string {
  const body = `
    <h2>✅ Verify &amp; Lock Approved</h2>
    <p>Hi ${params.recipientName},</p>
    <p><strong>${params.decidedByName}</strong> reviewed, verified and locked <strong>${params.itineraryTitle}</strong>${params.destination ? ` (${params.destination})` : ''} as the final version.</p>
    <a class="cta" href="${params.itineraryUrl}">View Itinerary</a>
  `;
  return baseLayout('Verify & Lock Approved', body);
}

export function lockApprovedText(params: LockDecisionEmailParams): string {
  return `Hi ${params.recipientName}, ${params.decidedByName} reviewed, verified and locked "${params.itineraryTitle}" as the final version. View it here: ${params.itineraryUrl}`;
}

// ── "Request declined" ───────────────────────────────────────────────────────
// Sent back to the requester when a reviewer declines the request instead
// of locking it — e.g. more changes are needed first.

export function lockDeclinedHtml(params: LockDecisionEmailParams): string {
  const reasonNote = params.reason
    ? `<div class="highlight">📝 ${params.reason}</div>`
    : '';
  const body = `
    <h2>↩️ Verify &amp; Lock Declined</h2>
    <p>Hi ${params.recipientName},</p>
    <p><strong>${params.decidedByName}</strong> reviewed <strong>${params.itineraryTitle}</strong>${params.destination ? ` (${params.destination})` : ''} and sent it back instead of locking it — it may need further changes.</p>
    ${reasonNote}
    <a class="cta" href="${params.itineraryUrl}">Open Itinerary</a>
  `;
  return baseLayout('Verify & Lock Declined', body);
}

export function lockDeclinedText(params: LockDecisionEmailParams): string {
  const reasonNote = params.reason ? ` Reason: ${params.reason}` : '';
  return `Hi ${params.recipientName}, ${params.decidedByName} reviewed "${params.itineraryTitle}" and sent it back instead of locking it.${reasonNote} Open it here: ${params.itineraryUrl}`;
}

// ── Comment / issue-thread notifications ─────────────────────────────────────
// Shared by ItineraryCommentService for all three thread events (new
// comment, resolved, reopened) — one flexible template instead of three
// near-identical ones, since the only real differences are the verb, icon
// and whether there's a comment-text preview to show.

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export interface CommentThreadEmailParams {
  recipientName: string;
  actorName: string;
  // 'mentioned' fires only for the user(s) named via "@handle" in a
  // comment's text — see ItineraryCommentService#resolveMentionedUsers.
  // Same email shell as 'commented', just a distinct subject/heading so a
  // direct tag doesn't read as a generic "someone commented" notice.
  action: 'commented' | 'resolved' | 'reopened' | 'mentioned';
  itineraryTitle: string;
  destination?: string | null;
  /** e.g. "Day 3" or "Hotel — Hyatt Regency Kathmandu" */
  targetLabel: string;
  /** Only shown for action === 'commented' | 'mentioned'. Truncated by the caller if needed. */
  commentText?: string | null;
  itineraryUrl: string;
}

const ACTION_META: Record<CommentThreadEmailParams['action'], { icon: string; verb: string; title: string }> = {
  commented: { icon: '💬', verb: 'commented on', title: 'New Comment' },
  resolved: { icon: '✅', verb: 'marked resolved:', title: 'Issue Resolved' },
  reopened: { icon: '↩️', verb: 'reopened:', title: 'Issue Reopened' },
  mentioned: { icon: '📣', verb: 'mentioned you in', title: 'You Were Mentioned' },
};

export function commentThreadHtml(params: CommentThreadEmailParams): string {
  const meta = ACTION_META[params.action];
  const commentPreview = params.commentText
    ? `<div class="highlight">"${escapeHtml(params.commentText)}"</div>`
    : '';
  const body = `
    <h2>${meta.icon} ${meta.title}</h2>
    <p>Hi ${params.recipientName},</p>
    <p><strong>${params.actorName}</strong> ${meta.verb} <strong>${escapeHtml(params.targetLabel)}</strong> on <strong>${params.itineraryTitle}</strong>${params.destination ? ` (${params.destination})` : ''}.</p>
    ${commentPreview}
    <a class="cta" href="${params.itineraryUrl}">View Thread</a>
  `;
  return baseLayout(meta.title, body);
}

export function commentThreadText(params: CommentThreadEmailParams): string {
  const meta = ACTION_META[params.action];
  const commentPreview = params.commentText ? ` "${params.commentText}"` : '';
  return `Hi ${params.recipientName}, ${params.actorName} ${meta.verb} ${params.targetLabel} on "${params.itineraryTitle}".${commentPreview} View it here: ${params.itineraryUrl}`;
}