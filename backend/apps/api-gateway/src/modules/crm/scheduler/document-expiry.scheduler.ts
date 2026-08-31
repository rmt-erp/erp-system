import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, ILike } from 'typeorm';
import { NotificationService } from '@app/notification';
import { User } from '@app/auth';
import { Customer } from '../entities/customer.entity';
import { CustomerDocument } from '../entities/customer-document.entity';
import { CustomerFamilyMember } from '../entities/customer-family-member.entity';
import { Lead } from '../entities/lead.entity';
import { documentExpiringHtml, documentExpiringText } from './crm-email.templates';

/**
 * Daily 90/30/7-day-out check for travel documents. Two sources, both
 * already on the model per the spec — no new tracking is introduced:
 *   - CustomerDocument.expiryDate, filtered to passport/visa document types
 *     (documentType is free text — see AddFamilyMemberDialog/DocumentsTab,
 *     there's no enum to filter on, hence the ILIKE match)
 *   - CustomerFamilyMember.passportExpiry (always a passport, no filter needed)
 */
@Injectable()
export class DocumentExpiryScheduler {
  private readonly logger = new Logger(DocumentExpiryScheduler.name);

  private readonly REMINDER_WINDOWS = [90, 30, 7];

  constructor(
    @InjectRepository(CustomerDocument)
    private readonly documentRepository: Repository<CustomerDocument>,

    @InjectRepository(CustomerFamilyMember)
    private readonly familyMemberRepository: Repository<CustomerFamilyMember>,

    @InjectRepository(Customer)
    private readonly customerRepository: Repository<Customer>,

    @InjectRepository(Lead)
    private readonly leadRepository: Repository<Lead>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    private readonly notificationService: NotificationService,
  ) {}

  @Cron('0 8 * * *', { name: 'document-expiry-check' })
  async checkExpiringDocuments(): Promise<void> {
    this.logger.log('Running travel document expiry check…');

    for (const daysOut of this.REMINDER_WINDOWS) {
      const targetDate = this.getDateString(daysOut);
      await Promise.allSettled([
        this.checkCustomerDocuments(targetDate, daysOut),
        this.checkFamilyMemberPassports(targetDate, daysOut),
      ]);
    }

    this.logger.log('Travel document expiry check complete.');
  }

  private async checkCustomerDocuments(targetDate: string, daysOut: number): Promise<void> {
    const docs = await this.documentRepository.find({
      where: [
        { expiryDate: targetDate as any, documentType: ILike('%passport%') },
        { expiryDate: targetDate as any, documentType: ILike('%visa%') },
      ],
    });

    for (const doc of docs) {
      try {
        const customer = await this.customerRepository.findOne({ where: { id: doc.customerId } });
        if (!customer) continue;
        await this.notifyRepForCustomer(customer, {
          personName: `${customer.firstName} ${customer.lastName}`.trim(),
          documentLabel: doc.documentType,
          expiryDate: doc.expiryDate as any,
          daysOut,
        });
      } catch (err) {
        this.logger.error(`Failed to notify for document ${doc.id}`, (err as Error).message);
      }
    }
  }

  private async checkFamilyMemberPassports(targetDate: string, daysOut: number): Promise<void> {
    const members = await this.familyMemberRepository.find({
      where: { passportExpiry: targetDate as any },
    });

    for (const member of members) {
      try {
        const customer = await this.customerRepository.findOne({ where: { id: member.customerId } });
        if (!customer) continue;
        await this.notifyRepForCustomer(customer, {
          personName: `${member.firstName} ${member.lastName}`.trim(),
          documentLabel: `passport (${member.relationship} of ${customer.firstName})`,
          expiryDate: member.passportExpiry as any,
          daysOut,
        });
      } catch (err) {
        this.logger.error(`Failed to notify for family member ${member.id}`, (err as Error).message);
      }
    }
  }

  private async notifyRepForCustomer(
    customer: Customer,
    doc: { personName: string; documentLabel: string; expiryDate: string; daysOut: number },
  ): Promise<void> {
    // Resolve the assigned rep the same way as the other schedulers: via
    // the originating Lead if the customer converted from one, else
    // whoever created the customer record.
    let repId: string | null = null;
    if (customer.convertedFromLeadId) {
      const lead = await this.leadRepository.findOne({ where: { id: customer.convertedFromLeadId } });
      repId = lead?.assignedTo ?? null;
    }
    if (!repId) repId = customer.createdBy ?? null;
    if (!repId) return;

    const rep = await this.userRepository.findOne({ where: { id: repId } });
    if (!rep) return;

    const expiryDate = this.formatDate(doc.expiryDate);

    if (rep.email) {
      const params = {
        repName: `${rep.firstName} ${rep.lastName}`.trim(),
        personName: doc.personName,
        documentLabel: doc.documentLabel,
        expiryDate,
        daysOut: doc.daysOut,
      };
      await this.notificationService.sendEmail(
        rep.email,
        `🛂 ${doc.personName}'s ${doc.documentLabel} expires in ${doc.daysOut} days`,
        documentExpiringHtml(params),
        documentExpiringText(params),
      );
    }

    await this.notificationService.notifyUser({
      userId: rep.id,
      type: 'document_expiring',
      title: `${doc.personName}'s ${doc.documentLabel} expires in ${doc.daysOut} days`,
      message: `Expires ${expiryDate}`,
      link: `/crm/customers/${customer.id}`,
    });
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private getDateString(daysOffset: number): string {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() + daysOffset);
    return d.toISOString().slice(0, 10);
  }

  private formatDate(dateStr: string): string {
    return new Date(dateStr + 'T00:00:00Z').toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }
}