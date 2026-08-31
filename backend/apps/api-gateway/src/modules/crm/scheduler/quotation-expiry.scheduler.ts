import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, In } from 'typeorm';
import { NotificationService } from '@app/notification';
import { User } from '@app/auth';
import { Quotation, QuotationStatus } from '../entities/quotation.entity';
import { Lead } from '../entities/lead.entity';
import { Customer } from '../entities/customer.entity';
import { quotationExpiringHtml, quotationExpiringText } from './crm-email.templates';

/**
 * Daily check for quotations nearing validTill, modeled on
 * VendorContractScheduler's "N days before" pattern. Only DRAFT/SENT/VIEWED
 * quotations matter here — ACCEPTED/CONVERTED are already won and
 * REJECTED/EXPIRED/EXPIRED are already closed out, so a reminder for those
 * would be noise.
 */
@Injectable()
export class QuotationExpiryScheduler {
  private readonly logger = new Logger(QuotationExpiryScheduler.name);

  private readonly OPEN_STATUSES = [QuotationStatus.DRAFT, QuotationStatus.SENT, QuotationStatus.VIEWED];

  constructor(
    @InjectRepository(Quotation)
    private readonly quotationRepository: Repository<Quotation>,

    @InjectRepository(Lead)
    private readonly leadRepository: Repository<Lead>,

    @InjectRepository(Customer)
    private readonly customerRepository: Repository<Customer>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    private readonly notificationService: NotificationService,
  ) {}

  @Cron('0 8 * * *', { name: 'quotation-expiry-check' })
  async checkExpiringQuotations(): Promise<void> {
    this.logger.log('Running quotation expiry check…');

    // 3 days out, mirroring the "approaching" leg of the vendor-contract
    // pattern (which uses 2 days) — a little more lead time here since
    // reworking a quotation usually takes longer than renewing a contract.
    const inThreeDays = this.getDateString(3);

    const quotations = await this.quotationRepository.find({
      where: {
        validTill: inThreeDays as any,
        status: In(this.OPEN_STATUSES),
      },
    });

    if (!quotations.length) {
      this.logger.debug(`No quotations with validTill = ${inThreeDays}`);
      return;
    }

    this.logger.log(`Found ${quotations.length} quotation(s) expiring on ${inThreeDays}`);

    for (const quotation of quotations) {
      try {
        await this.notifyForQuotation(quotation);
      } catch (err) {
        this.logger.error(`Failed to notify for quotation ${quotation.id}`, (err as Error).message);
      }
    }

    this.logger.log('Quotation expiry check complete.');
  }

  private async notifyForQuotation(quotation: Quotation): Promise<void> {
    const validTill = this.formatDate(quotation.validTill as any);
    const totalAmount = `${quotation.currency} ${Number(quotation.totalAmount).toLocaleString()}`;

    // Resolve the assigned rep: prefer the linked Lead's assignedTo (the
    // person actually working the deal), fall back to whoever created the
    // quotation.
    let repId: string | null = null;
    if (quotation.leadId) {
      const lead = await this.leadRepository.findOne({ where: { id: quotation.leadId } });
      repId = lead?.assignedTo ?? null;
    }
    if (!repId) repId = quotation.createdBy ?? null;

    if (repId) {
      const rep = await this.userRepository.findOne({ where: { id: repId } });
      if (rep) {
        if (rep.email) {
          const params = {
            recipientName: `${rep.firstName} ${rep.lastName}`.trim(),
            quotationNumber: quotation.quotationNumber,
            validTill,
            totalAmount,
          };
          await this.notificationService.sendEmail(
            rep.email,
            `⚠️ Quotation ${quotation.quotationNumber} expires in 3 days`,
            quotationExpiringHtml(params),
            quotationExpiringText(params),
          );
        }
        await this.notificationService.notifyUser({
          userId: rep.id,
          type: 'quotation_expiring',
          title: `Quotation ${quotation.quotationNumber} expires in 3 days`,
          message: `${totalAmount} · valid till ${validTill}`,
          link: `/crm/quotations/${quotation.id}`,
        });
      }
    }

    // Also email the customer/lead directly, per the spec — best-effort,
    // independent of whether a rep was found.
    const customerEmail = await this.resolveCustomerEmail(quotation);
    if (customerEmail) {
      const params = {
        recipientName: 'there',
        quotationNumber: quotation.quotationNumber,
        validTill,
        totalAmount,
      };
      await this.notificationService.sendEmail(
        customerEmail,
        `Your quotation ${quotation.quotationNumber} expires soon`,
        quotationExpiringHtml(params),
        quotationExpiringText(params),
      );
    }
  }

  private async resolveCustomerEmail(quotation: Quotation): Promise<string | null> {
    if (quotation.customerId) {
      const customer = await this.customerRepository.findOne({ where: { id: quotation.customerId } });
      if (customer?.email) return customer.email;
    }
    if (quotation.leadId) {
      const lead = await this.leadRepository.findOne({ where: { id: quotation.leadId } });
      if (lead?.email) return lead.email;
    }
    return null;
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