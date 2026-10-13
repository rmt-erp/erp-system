import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, Matches } from 'class-validator';

export const INVOICE_TRACKING_STATUSES = ['sent', 'payment_received'] as const;
export type InvoiceTrackingStatus = (typeof INVOICE_TRACKING_STATUSES)[number];

/**
 * Body of PATCH /bookings/:id/invoice-tracking. Every field is optional and
 * `null` clears it — so the dropdown can be set back to "—".
 */
export class UpdateBookingInvoiceTrackingDto {
  @ApiPropertyOptional({ enum: INVOICE_TRACKING_STATUSES, nullable: true })
  @IsOptional()
  @IsIn([...INVOICE_TRACKING_STATUSES])
  invoiceStatus?: InvoiceTrackingStatus | null;

  @ApiPropertyOptional({ example: '2026-10-13', nullable: true })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'invoiceDate must be YYYY-MM-DD' })
  invoiceDate?: string | null;

  @ApiPropertyOptional({ example: '2026-10-13', nullable: true })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'invoiceSentDate must be YYYY-MM-DD' })
  invoiceSentDate?: string | null;
}