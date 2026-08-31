import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, Not, In, IsNull, Repository } from 'typeorm';
import { NotificationService } from '@app/notification';
import { User } from '@app/auth';
import { Lead, LeadStatus } from '../entities/lead.entity';
import { leadFollowUpHtml, leadFollowUpText, ReminderListItem } from './crm-email.templates';

/**
 * Proactive email leg for lead follow-ups. Lead.nextFollowUpDate already
 * drives the in-app "overdue/today/this week" filter (LeadFilterSidebar)
 * and MyFollowUpsWidget's task list — this scheduler doesn't touch either
 * of those; it just emails/notifies the assigned rep once a day so a
 * follow-up doesn't go unnoticed until they happen to open the CRM.
 */
@Injectable()
export class LeadFollowUpScheduler {
  private readonly logger = new Logger(LeadFollowUpScheduler.name);

  constructor(
    @InjectRepository(Lead)
    private readonly leadRepository: Repository<Lead>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    private readonly notificationService: NotificationService,
  ) {}

  // Terminal statuses that shouldn't nag a rep for a follow-up any more.
  private readonly ACTIVE_STATUSES = [
    LeadStatus.NEW,
    LeadStatus.CONTACTED,
    LeadStatus.QUALIFIED,
    LeadStatus.PROPOSAL_SENT,
    LeadStatus.NEGOTIATION,
  ];

  @Cron('0 8 * * *', { name: 'lead-followup-check' })
  async checkFollowUps(): Promise<void> {
    this.logger.log('Running lead follow-up check…');

    const today = this.getDateString(0);

    const dueLeads = await this.leadRepository.find({
      where: {
        nextFollowUpDate: LessThanOrEqual(today) as any,
        status: In(this.ACTIVE_STATUSES),
        assignedTo: Not(IsNull()),
      },
    });

    if (!dueLeads.length) {
      this.logger.debug('No leads with a due/overdue follow-up.');
      return;
    }

    // Group by rep so each person gets one digest email, not one per lead.
    const byRep = new Map<string, Lead[]>();
    for (const lead of dueLeads) {
      if (!lead.assignedTo) continue;
      const bucket = byRep.get(lead.assignedTo) ?? [];
      bucket.push(lead);
      byRep.set(lead.assignedTo, bucket);
    }

    for (const [repId, leads] of byRep) {
      try {
        await this.notifyRep(repId, leads, today);
      } catch (err) {
        this.logger.error(`Failed to notify rep ${repId} of follow-ups`, (err as Error).message);
      }
    }

    this.logger.log(`Lead follow-up check complete — notified ${byRep.size} rep(s).`);
  }

  private async notifyRep(repId: string, leads: Lead[], today: string): Promise<void> {
    const rep = await this.userRepository.findOne({ where: { id: repId } });
    if (!rep) return;

    const toItem = (lead: Lead): ReminderListItem => ({
      label: `${lead.firstName} ${lead.lastName ?? ''}`.trim() || lead.leadNumber,
      meta: lead.destination ? `${lead.leadNumber} · ${lead.destination}` : lead.leadNumber,
    });

    const overdue = leads.filter((l) => l.nextFollowUpDate && this.dateStr(l.nextFollowUpDate) < today).map(toItem);
    const dueToday = leads.filter((l) => l.nextFollowUpDate && this.dateStr(l.nextFollowUpDate) === today).map(toItem);

    if (rep.email) {
      const params = { repName: `${rep.firstName} ${rep.lastName}`.trim(), dueToday, overdue };
      await this.notificationService.sendEmail(
        rep.email,
        overdue.length ? `⚠️ ${overdue.length} overdue lead follow-up(s)` : `📋 ${dueToday.length} lead follow-up(s) due today`,
        leadFollowUpHtml(params),
        leadFollowUpText(params),
      );
    }

    await this.notificationService.notifyUser({
      userId: rep.id,
      type: overdue.length ? 'lead_followup_overdue' : 'lead_followup_due',
      title: overdue.length
        ? `${overdue.length} overdue lead follow-up${overdue.length === 1 ? '' : 's'}`
        : `${dueToday.length} lead follow-up${dueToday.length === 1 ? '' : 's'} due today`,
      message: leads.map((l) => `${l.firstName} ${l.lastName ?? ''}`.trim()).join(', '),
      link: '/crm/leads?followUp=overdue',
    });

    this.logger.log(`Follow-up reminder sent → rep ${rep.email ?? rep.id} (${leads.length} lead(s))`);
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private getDateString(daysOffset: number): string {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() + daysOffset);
    return d.toISOString().slice(0, 10);
  }

  private dateStr(d: Date | string): string {
    return new Date(d).toISOString().slice(0, 10);
  }
}