import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, Matches } from 'class-validator';

// The options of the Invoice dropdown on the Bookings list / Department Dashboard table.
// (Before, the only options were 'sent' and 'payment_received'; 'payment_received' is kept as-is.)
export const INVOICE_TRACKING_STATUSES = [
  'bank',
  'invoice_prepared',
  'invoice_sent',
  'invoice_not_prepared',
  'payment_received',
  'locally_paid',
] as const;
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