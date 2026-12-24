import { Logger } from '@nestjs/common';
import { NotificationService } from '@app/notification';
import { buildFrontendUrl } from '@app/common';

/**
 * "You have been assigned a task" e-mail, for the places that create a task WITHOUT going through
 * BookingTaskService (which already e-mails its own assignments — do not call this for those, or people get two):
 * extra-sale approvals, budget requests and CRM tasks.
 */

export interface TaskAssigneeContact {
  id: string;
  name?: string | null;
  email?: string | null;
}

export interface TaskAssignmentEmail {
  assignees: TaskAssigneeContact[];
  /** Whoever did the assigning — never e-mailed about their own action. */
  actorId?: string | null;
  actorName?: string | null;
  /** E-mail subject. */
  subject: string;
  taskTitle: string;
  details?: string | null;
  dueDate?: string | null;
  /** Frontend route that opens the task, e.g. "/crm/leads/<id>". */
  link: string;
}

const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/**
 * Fire-and-forget: returns at once and never throws, so a slow or broken mail server cannot delay or fail the
 * save that assigned the task. Failures are logged.
 */
export function sendTaskAssignmentEmails(notifications: NotificationService, logger: Logger, p: TaskAssignmentEmail): void {
  try {
    const actorName = p.actorName?.trim() || 'Someone';
    const url = buildFrontendUrl(p.link);
    const subject = p.subject.replace(/\s+/g, ' ').trim();
    const sent = new Set<string>();

    for (const who of p.assignees) {
      if (!who.email || who.id === p.actorId || sent.has(who.id)) continue;
      sent.add(who.id);

      const name = who.name?.trim() || 'there';
      const due = p.dueDate ? `\nDue: ${p.dueDate}` : '';
      const text = `Hi ${name},\n\n${actorName} assigned you a task: ${p.taskTitle}${due}${p.details ? `\n\n${p.details}` : ''}\n\nOpen it here: ${url}`;
      const html = `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#374151;line-height:1.6">
  <div style="background:#1a56db;color:#ffffff;padding:20px 28px;font-size:18px;font-weight:700">Travel ERP — New Task Assigned To You</div>
  <div style="padding:24px 28px;border:1px solid #e5e7eb;border-top:0">
    <p>Hi ${escapeHtml(name)},</p>
    <p><strong>${escapeHtml(actorName)}</strong> assigned you a task.</p>
    <div style="background:#fef3c7;border-left:4px solid #f59e0b;padding:12px 16px;border-radius:4px">
      <strong>${escapeHtml(p.taskTitle)}</strong>
      ${p.dueDate ? `<div style="font-size:13px;color:#6b7280">Due: ${escapeHtml(p.dueDate)}</div>` : ''}
      ${p.details ? `<p style="margin-bottom:0;white-space:pre-line">${escapeHtml(p.details)}</p>` : ''}
    </div>
    <p><a href="${escapeHtml(url)}" style="display:inline-block;background:#1a56db;color:#ffffff;text-decoration:none;padding:10px 20px;border-radius:6px;font-weight:700">View Task</a></p>
    <p style="font-size:12px;color:#9ca3af">This is an automated message from Travel ERP. Please do not reply to this email.</p>
  </div>
</div>`.trim();

      notifications
        .sendEmail(who.email, subject, html, text)
        .catch((err) => logger.warn(`Task assignment e-mail to ${who.email} failed: ${(err as Error)?.message}`));
    }
  } catch (err) {
    logger.warn(`Task assignment e-mail failed: ${(err as Error)?.message}`);
  }
}