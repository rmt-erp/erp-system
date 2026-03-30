import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, IsNull, Not } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Vendor } from '../entities/vendor.entity';
import { NotificationService } from '@app/notification';
import {
  contractExpiringSoonHtml,
  contractExpiringSoonText,
  contractExpiredHtml,
  contractExpiredText,
} from './vendor-email.templates';

@Injectable()
export class VendorContractScheduler {
  private readonly logger = new Logger(VendorContractScheduler.name);

  constructor(
    @InjectRepository(Vendor)
    private readonly vendorRepo: Repository<Vendor>,

    private readonly notificationService: NotificationService,

    private readonly config: ConfigService,
  ) {}

  // ── Daily check at 08:00 ──────────────────────────────────────────────────

  /**
   * Runs every day at 08:00.
   * Checks for vendors whose contract ends:
   *   - In exactly 2 days  → "expiring soon" email
   *   - Today              → "expired" email
   */
  @Cron('0 8 * * *', { name: 'vendor-contract-check' })
  async checkVendorContracts(): Promise<void> {
    this.logger.log('Running vendor contract check…');

    const today      = this.getDateString(0);
    const inTwoDays  = this.getDateString(2);

    await Promise.allSettled([
      this.notifyExpiringSoon(inTwoDays),
      this.notifyExpired(today),
    ]);

    this.logger.log('Vendor contract check complete.');
  }

  // ── Expiring Soon (2 days before) ─────────────────────────────────────────

  private async notifyExpiringSoon(targetDate: string): Promise<void> {
    const vendors = await this.vendorRepo.find({
      where: {
        contractEnd: targetDate as any,
        email: Not(IsNull()),
      },
    });

    if (!vendors.length) {
      this.logger.debug(`No vendors with contractEnd = ${targetDate}`);
      return;
    }

    this.logger.log(`Sending "expiring soon" emails for ${vendors.length} vendor(s) (contractEnd: ${targetDate})`);

    for (const vendor of vendors) {
      if (!vendor.email) continue;

      const params = {
        vendorName:  vendor.name,
        vendorCode:  vendor.code,
        contractEnd: this.formatDate(vendor.contractEnd!),
      };

      try {
        await this.notificationService.sendEmail(
          vendor.email,
          `⚠️ Contract Expiring in 2 Days – ${vendor.name}`,
          contractExpiringSoonHtml(params),
          contractExpiringSoonText(params),
        );
        this.logger.log(`Expiry-soon email sent → vendor "${vendor.name}" <${vendor.email}>`);
      } catch (err) {
        // Don't let one failure stop others
        this.logger.error(
          `Failed to send expiry-soon email for vendor ${vendor.id} (${vendor.name})`,
          (err as Error).message,
        );
      }
    }
  }

  // ── Expired (on expiry date) ───────────────────────────────────────────────

  private async notifyExpired(targetDate: string): Promise<void> {
    const vendors = await this.vendorRepo.find({
      where: {
        contractEnd: targetDate as any,
        email: Not(IsNull()),
      },
    });

    if (!vendors.length) {
      this.logger.debug(`No vendors with contractEnd = ${targetDate}`);
      return;
    }

    this.logger.log(`Sending "expired" emails for ${vendors.length} vendor(s) (contractEnd: ${targetDate})`);

    for (const vendor of vendors) {
      if (!vendor.email) continue;

      const params = {
        vendorName:  vendor.name,
        vendorCode:  vendor.code,
        contractEnd: this.formatDate(vendor.contractEnd!),
      };

      try {
        await this.notificationService.sendEmail(
          vendor.email,
          `🔴 Contract Expired Today – ${vendor.name}`,
          contractExpiredHtml(params),
          contractExpiredText(params),
        );
        this.logger.log(`Expired email sent → vendor "${vendor.name}" <${vendor.email}>`);
      } catch (err) {
        this.logger.error(
          `Failed to send expired email for vendor ${vendor.id} (${vendor.name})`,
          (err as Error).message,
        );
      }
    }
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  /**
   * Returns a YYYY-MM-DD string offset by `daysOffset` from today (UTC).
   */
  private getDateString(daysOffset: number): string {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() + daysOffset);
    return d.toISOString().slice(0, 10); // 'YYYY-MM-DD'
  }

  /**
   * Pretty-print a YYYY-MM-DD string to e.g. "29 Mar 2026"
   */
  private formatDate(dateStr: string): string {
    return new Date(dateStr + 'T00:00:00Z').toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  }

  async checkContractForVendor(vendor: Vendor): Promise<void> {
    const today     = this.getDateString(0);
    const inTwoDays = this.getDateString(2);

    if (!vendor.contractEnd || !vendor.email) return;

    const params = {
      vendorName:  vendor.name,
      vendorCode:  vendor.code,
      contractEnd: this.formatDate(vendor.contractEnd),
    };

    if (vendor.contractEnd === today) {
      await this.notificationService.sendEmail(
        vendor.email,
        `🔴 Contract Expired Today – ${vendor.name}`,
        contractExpiredHtml(params),
        contractExpiredText(params),
      );
      this.logger.log(`Expired email sent on update → vendor "${vendor.name}"`);
    } else if (vendor.contractEnd === inTwoDays) {
      await this.notificationService.sendEmail(
        vendor.email,
        `⚠️ Contract Expiring in 2 Days – ${vendor.name}`,
        contractExpiringSoonHtml(params),
        contractExpiringSoonText(params),
      );
      this.logger.log(`Expiry-soon email sent on update → vendor "${vendor.name}"`);
    }
  }
}