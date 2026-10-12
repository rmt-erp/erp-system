import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Matches, MaxLength, Min } from 'class-validator';
import { Type } from 'class-transformer';

const SECTIONS = ['stay', 'transport', 'flight', 'suppliers'] as const;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Reservation Officer: record (or edit, until approved) the invoice of one vendor on one booking. */
export class SaveVendorInvoiceDto {
    @ApiProperty({ enum: SECTIONS })
    @IsIn(SECTIONS as unknown as string[])
    section: (typeof SECTIONS)[number];

    @ApiProperty()
    @IsUUID()
    vendorId: string;

    @ApiProperty({ description: "Vendor's own invoice number" })
    @IsString() @IsNotEmpty() @MaxLength(100)
    invoiceNumber: string;

    @ApiProperty({ example: '2026-10-05' })
    @Matches(ISO_DATE, { message: 'receivedDate must be yyyy-MM-dd' })
    receivedDate: string;

    @ApiProperty()
    @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
    amount: number;

    @ApiPropertyOptional({ example: 'USD' })
    @IsOptional() @IsString() @MaxLength(10)
    currency?: string;

    @ApiPropertyOptional()
    @IsOptional() @IsString() @MaxLength(1000)
    notes?: string;
}

export class RequestInvoiceChangeDto {
    @ApiProperty({ enum: ['correct_invoice', 'unblock_service'] })
    @IsIn(['correct_invoice', 'unblock_service'])
    kind: 'correct_invoice' | 'unblock_service';

    @ApiProperty({ description: 'Why the change is needed' })
    @IsString() @IsNotEmpty() @MaxLength(1000)
    reason: string;

    @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100)
    invoiceNumber?: string;

    @ApiPropertyOptional() @IsOptional() @Matches(ISO_DATE, { message: 'receivedDate must be yyyy-MM-dd' })
    receivedDate?: string;

    @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0)
    amount?: number;
}

export class DecideInvoiceChangeDto {
    @ApiProperty({ enum: ['approve', 'reject'] })
    @IsIn(['approve', 'reject'])
    decision: 'approve' | 'reject';

    @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000)
    note?: string;
}