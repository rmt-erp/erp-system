// Email bodies for the CRM reminder schedulers (Phase 3). Mirrors the
// baseLayout/detail-table structure in
// vendors/scheduler/vendor-email.templates.ts so all automated system
// emails share one visual language — deliberately not reusing that file's
// functions directly since they're vendor-specific, but copying the shell.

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
    .overdue-highlight { background: #fee2e2; border-left: 4px solid #ef4444;
                         padding: 12px 16px; border-radius: 4px; margin: 20px 0; }
    .item-list { margin: 16px 0; padding: 0; list-style: none; }
    .item-list li { padding: 10px 14px; border-bottom: 1px solid #e5e7eb; font-size: 14px; }
    .item-list li:last-child { border-bottom: none; }
    .item-list .meta { color: #6b7280; font-size: 12px; }
    .footer  { background: #f9fafb; padding: 20px 32px; font-size: 12px; color: #9ca3af;
                border-top: 1px solid #e5e7eb; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header"><h1>Travel ERP — CRM Reminders</h1></div>
    <div class="body">${body}</div>
    <div class="footer">
      This is an automated message from Travel ERP. Please do not reply to this email.
    </div>
  </div>
</body>
</html>
  `.trim();
}

export interface ReminderListItem {
  label: string;
  meta?: string;
}

// ── Lead follow-ups ─────────────────────────────────────────────────────────

export function leadFollowUpHtml(params: { repName: string; dueToday: ReminderListItem[]; overdue: ReminderListItem[] }): string {
  const body = `
    <h2>📋 Lead Follow-ups</h2>
    <p>Hi ${params.repName}, here's where your leads stand today.</p>
    ${params.overdue.length ? `
      <div class="overdue-highlight"><strong>${params.overdue.length} overdue</strong></div>
      <ul class="item-list">${params.overdue.map((i) => `<li>${i.label}${i.meta ? `<div class="meta">${i.meta}</div>` : ''}</li>`).join('')}</ul>
    ` : ''}
    ${params.dueToday.length ? `
      <div class="highlight"><strong>${params.dueToday.length} due today</strong></div>
      <ul class="item-list">${params.dueToday.map((i) => `<li>${i.label}${i.meta ? `<div class="meta">${i.meta}</div>` : ''}</li>`).join('')}</ul>
    ` : ''}
    <p>Log in to the CRM to follow up.</p>
  `;
  return baseLayout('Lead Follow-ups', body);
}

export function leadFollowUpText(params: { repName: string; dueToday: ReminderListItem[]; overdue: ReminderListItem[] }): string {
  const lines = [`Hi ${params.repName}, here's where your leads stand today.`];
  if (params.overdue.length) {
    lines.push(`\nOverdue (${params.overdue.length}):`);
    params.overdue.forEach((i) => lines.push(`- ${i.label}${i.meta ? ` (${i.meta})` : ''}`));
  }
  if (params.dueToday.length) {
    lines.push(`\nDue today (${params.dueToday.length}):`);
    params.dueToday.forEach((i) => lines.push(`- ${i.label}${i.meta ? ` (${i.meta})` : ''}`));
  }
  return lines.join('\n');
}

// ── Quotation validity ──────────────────────────────────────────────────────

export function quotationExpiringHtml(params: { recipientName: string; quotationNumber: string; validTill: string; totalAmount: string }): string {
  const body = `
    <h2>⚠️ Quotation Approaching Expiry</h2>
    <div class="highlight">
      Quotation <strong>${params.quotationNumber}</strong> is valid until <strong>${params.validTill}</strong>.
    </div>
    <p>Hi ${params.recipientName}, this quotation (${params.totalAmount}) will expire soon. Please follow up before it lapses.</p>
  `;
  return baseLayout('Quotation Expiring Soon', body);
}

export function quotationExpiringText(params: { recipientName: string; quotationNumber: string; validTill: string; totalAmount: string }): string {
  return `Hi ${params.recipientName}, quotation ${params.quotationNumber} (${params.totalAmount}) is valid until ${params.validTill} and will expire soon. Please follow up before it lapses.`;
}

// ── Document / passport / visa expiry ───────────────────────────────────────

export function documentExpiringHtml(params: { repName: string; personName: string; documentLabel: string; expiryDate: string; daysOut: number }): string {
  const body = `
    <h2>🛂 Travel Document Expiring</h2>
    <div class="highlight">
      <strong>${params.personName}</strong>'s ${params.documentLabel} expires on <strong>${params.expiryDate}</strong>
      (in ${params.daysOut} day${params.daysOut === 1 ? '' : 's'}).
    </div>
    <p>Hi ${params.repName}, please confirm renewal plans with the traveller ahead of any upcoming trip.</p>
  `;
  return baseLayout('Travel Document Expiring', body);
}

export function documentExpiringText(params: { repName: string; personName: string; documentLabel: string; expiryDate: string; daysOut: number }): string {
  return `Hi ${params.repName}, ${params.personName}'s ${params.documentLabel} expires on ${params.expiryDate} (in ${params.daysOut} days). Please confirm renewal plans with the traveller.`;
}