import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { NotificationService } from '@app/notification';
import { User } from '@app/auth';
import { Department } from '../../departments/entities/department.entity';
import { InhouseVehicle } from '../entities/inventory.entity';
import {
    computeExpiryAlerts,
    formatExpiryDate,
    InhouseVehicleExpiryAlert,
} from '../utils/inhouse-vehicle-expiry';

/**
 * Daily 08:00 check of in-house vehicle documents (Blue Book, Insurance, Road
 * Tax, Route Permit, Pollution Test). Notifies every active user in the
 * TRANSPORT department (bell + email) when a document is:
 *   - 30 / 15 / 7 / 3 / 2 / 1 days from expiry, or expires today, or
 *   - already expired — repeated weekly until the date is updated.
 *
 * The same data also drives the on-screen alerts (GET /inventory/inhouse-vehicles/expiry-alerts).
 */
@Injectable()
export class InhouseVehicleExpiryScheduler {
    private readonly logger = new Logger(InhouseVehicleExpiryScheduler.name);

    /** Days-before-expiry on which a notification is sent. 0 = expires today. */
    private readonly REMINDER_DAYS = [30, 15, 7, 3, 2, 1, 0];
    private readonly LOOKAHEAD_DAYS = Math.max(...this.REMINDER_DAYS);

    constructor(
        @InjectRepository(InhouseVehicle)
        private readonly vehicleRepo: Repository<InhouseVehicle>,

        @InjectRepository(Department)
        private readonly departmentRepo: Repository<Department>,

        @InjectRepository(User)
        private readonly userRepo: Repository<User>,

        private readonly notificationService: NotificationService,
    ) {}

    @Cron('0 8 * * *', { name: 'inhouse-vehicle-expiry-check' })
    async checkExpiringDocuments(): Promise<void> {
        try {
            await this.run();
        } catch (err) {
            // A scheduler must never throw into the process.
            this.logger.error('In-house vehicle expiry check failed', (err as Error).stack ?? String(err));
        }
    }

    /** Public so it can be triggered manually (e.g. from a one-off script) without waiting for 08:00. */
    async run(): Promise<number> {
        this.logger.log('Running in-house vehicle document expiry check…');

        const vehicles = await this.vehicleRepo.find({ where: { isActive: true } });
        const alerts = computeExpiryAlerts(vehicles, this.LOOKAHEAD_DAYS).filter((a) => this.shouldNotifyToday(a));
        if (!alerts.length) {
            this.logger.log('No in-house vehicle documents need a notification today.');
            return 0;
        }

        const recipients = await this.getTransportUsers();
        if (!recipients.length) {
            this.logger.warn('In-house vehicle documents need attention but no active user is in the TRANSPORT department.');
            return 0;
        }

        for (const user of recipients) {
            for (const a of alerts) {
                try {
                    await this.notificationService.notifyUser({
                        userId: user.id,
                        type: a.daysLeft < 0 ? 'inhouse_vehicle_expired' : 'inhouse_vehicle_expiring',
                        title: this.title(a),
                        message: `${a.documentLabel} ${a.daysLeft < 0 ? 'expired' : 'expires'} ${formatExpiryDate(a.expiryDate)}`,
                        link: '/department-dashboard',
                    });
                } catch (err) {
                    this.logger.error(`Failed to notify user ${user.id} about ${a.vehicleNumber} ${a.documentLabel}`, (err as Error).message);
                }
            }

            if (user.email) {
                try {
                    await this.notificationService.sendEmail(
                        user.email,
                        `🚐 In-house vehicle documents need attention (${alerts.length})`,
                        this.emailHtml(user, alerts),
                        this.emailText(user, alerts),
                    );
                } catch (err) {
                    this.logger.error(`Failed to email ${user.email} the vehicle expiry digest`, (err as Error).message);
                }
            }
        }

        this.logger.log(`In-house vehicle expiry check complete — ${alerts.length} item(s), ${recipients.length} recipient(s).`);
        return alerts.length;
    }

    // ── Rules ─────────────────────────────────────────────────────────────────

    private shouldNotifyToday(a: InhouseVehicleExpiryAlert): boolean {
        if (a.daysLeft >= 0) return this.REMINDER_DAYS.includes(a.daysLeft);
        return Math.abs(a.daysLeft) % 7 === 0; // overdue → weekly reminder
    }

    private async getTransportUsers(): Promise<User[]> {
        const dept = await this.departmentRepo.findOne({ where: { code: 'TRANSPORT' } });
        if (!dept) return [];
        return this.userRepo.find({ where: { departmentId: dept.id, isActive: true } });
    }

    // ── Copy ──────────────────────────────────────────────────────────────────

    private title(a: InhouseVehicleExpiryAlert): string {
        const who = `${a.vehicleNumber}${a.vehicleName ? ` (${a.vehicleName})` : ''}`;
        if (a.daysLeft < 0) return `${who} — ${a.documentLabel} expired ${Math.abs(a.daysLeft)} day${Math.abs(a.daysLeft) === 1 ? '' : 's'} ago`;
        if (a.daysLeft === 0) return `${who} — ${a.documentLabel} expires today`;
        return `${who} — ${a.documentLabel} expires in ${a.daysLeft} day${a.daysLeft === 1 ? '' : 's'}`;
    }

    private esc(s: string): string {
        return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    private emailHtml(user: User, alerts: InhouseVehicleExpiryAlert[]): string {
        const rows = alerts
            .map((a) => {
                const color = a.daysLeft < 0 ? '#b91c1c' : a.daysLeft <= 7 ? '#c2410c' : '#a16207';
                const when = a.daysLeft < 0 ? `Expired ${Math.abs(a.daysLeft)}d ago` : a.daysLeft === 0 ? 'Expires today' : `In ${a.daysLeft}d`;
                return `<tr>
                    <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${this.esc(a.vehicleNumber)}${a.vehicleName ? `<br/><span style="color:#64748b;font-size:12px;">${this.esc(a.vehicleName)}</span>` : ''}</td>
                    <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${this.esc(a.documentLabel)}</td>
                    <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${formatExpiryDate(a.expiryDate)}</td>
                    <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:${color};font-weight:600;">${when}</td>
                </tr>`;
            })
            .join('');
        return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#0f172a;">
            <p>Hi ${this.esc(`${user.firstName ?? ''}`.trim() || 'there')},</p>
            <p>The following in-house vehicle documents are expired or close to expiry. Please renew them and update the dates in Settings → Inventory Setup → In-house Vehicles.</p>
            <table style="border-collapse:collapse;width:100%;max-width:640px;">
                <thead><tr style="background:#f8fafc;text-align:left;">
                    <th style="padding:8px 10px;">Vehicle</th><th style="padding:8px 10px;">Document</th>
                    <th style="padding:8px 10px;">Expiry date</th><th style="padding:8px 10px;">Status</th>
                </tr></thead>
                <tbody>${rows}</tbody>
            </table>
        </div>`;
    }

    private emailText(user: User, alerts: InhouseVehicleExpiryAlert[]): string {
        const lines = alerts.map((a) => `- ${this.title(a)} (${formatExpiryDate(a.expiryDate)})`);
        return `Hi ${`${user.firstName ?? ''}`.trim() || 'there'},\n\nThese in-house vehicle documents are expired or close to expiry:\n\n${lines.join('\n')}\n\nPlease renew them and update the dates in Settings → Inventory Setup → In-house Vehicles.`;
    }
}