import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { VENDOR_EMAIL_SECTIONS, VendorEmailKind, VendorEmailSection } from '../entities/booking-vendor-email.entity';

/** GET bookings/:bookingId/vendor-emails/vendors?section=stay */
export class VendorEmailVendorsQueryDto {
  @ApiProperty({ enum: VENDOR_EMAIL_SECTIONS })
  @IsIn(VENDOR_EMAIL_SECTIONS as unknown as string[])
  section: VendorEmailSection;
}

/** GET bookings/:bookingId/vendor-emails/compose */
export class VendorEmailComposeQueryDto {
  @ApiProperty({ enum: VendorEmailKind })
  @IsEnum(VendorEmailKind)
  kind: VendorEmailKind;

  @ApiProperty({ enum: VENDOR_EMAIL_SECTIONS })
  @IsIn(VENDOR_EMAIL_SECTIONS as unknown as string[])
  section: VendorEmailSection;

  @ApiProperty({ description: 'The vendor to email — one vendor per email.' })
  @IsUUID()
  vendorId: string;

  @ApiPropertyOptional({ description: 'Multi-package bookings: only include this itinerary\'s days.' })
  @IsOptional()
  @IsUUID()
  itineraryId?: string;

  @ApiPropertyOptional({ description: 'Transport only: one vehicle number — the email then covers every transport item (all dates) that carries that vehicle number.' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  vehicleNumber?: string;

  @ApiPropertyOptional({ description: 'A saved Email Template of the matching vendor_* category. Omit for the default.' })
  @IsOptional()
  @IsUUID()
  templateId?: string;
}

/** A file the compose dialog built in the browser (the Rooming List Excel of a final hotel email), sent as base64. */
export class VendorEmailExtraAttachmentDto {
  @ApiProperty({ example: 'GPAANEA260109-O1-rooming-list.xlsx' })
  @IsString()
  @MinLength(1)
  @MaxLength(150)
  filename: string;

  @ApiProperty({ description: 'The file, base64-encoded (max about 5 MB once decoded).' })
  @IsString()
  @MinLength(1)
  @MaxLength(8_000_000)
  contentBase64: string;
}

/** POST bookings/:bookingId/vendor-emails/send */
export class SendBookingVendorEmailDto {
  @ApiProperty({ enum: VendorEmailKind })
  @IsEnum(VendorEmailKind)
  kind: VendorEmailKind;

  @ApiProperty({ enum: VENDOR_EMAIL_SECTIONS })
  @IsIn(VENDOR_EMAIL_SECTIONS as unknown as string[])
  section: VendorEmailSection;

  @ApiProperty()
  @IsUUID()
  vendorId: string;

  @ApiPropertyOptional({ description: 'Multi-package bookings: the itinerary the email is about (omit = every itinerary).' })
  @IsOptional()
  @IsUUID()
  itineraryId?: string;

  @ApiPropertyOptional({ description: 'Transport only: one vehicle number — the email covers every transport item (all dates) that carries that vehicle number.' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  vehicleNumber?: string;

  @ApiProperty({ type: [String], example: ['reservations@hotel.com'] })
  @IsArray()
  @ArrayMinSize(1)
  @IsEmail({}, { each: true })
  to: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsEmail({}, { each: true })
  cc?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsEmail({}, { each: true })
  bcc?: string[];

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  subject: string;

  @ApiProperty({ description: 'Rich-text HTML from the compose dialog' })
  @IsString()
  @MinLength(1)
  bodyHtml: string;

  @ApiPropertyOptional({ description: 'Saved template the email started from (informational; its design shell is applied).' })
  @IsOptional()
  @IsUUID()
  templateId?: string;

  @ApiPropertyOptional({
    description: 'Final booking only: attach the auto-generated service voucher(s). Defaults to true. Only hotels (stay) and transport produce vouchers.',
  })
  @IsOptional()
  @IsBoolean()
  attachVouchers?: boolean;

  @ApiPropertyOptional({ description: "Add the sender's saved email signature image (Profile → Email Signature) to the end of this email. Defaults to off." })
  @IsOptional()
  @IsBoolean()
  includeSignature?: boolean;

  @ApiPropertyOptional({
    type: [VendorEmailExtraAttachmentDto],
    description:
      'Final booking of a hotel (stay), or of a flight (files the sender attached by hand: PDF / image / Word / Excel, up to 10): files the dialog built in the browser — the Rooming List (.xlsx) from the booking page\'s Guest Lists, the Service Order Voucher (.pdf) and invoice PDFs.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => VendorEmailExtraAttachmentDto)
  extraAttachments?: VendorEmailExtraAttachmentDto[];
}