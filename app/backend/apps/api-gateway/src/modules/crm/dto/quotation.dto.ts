import { IsString, IsOptional, IsNumber, IsArray, IsDateString, IsUUID, ValidateNested, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';

export class QuotationItemDto {
    @ApiProperty()
    @IsString()
    itemType: string;

    @ApiProperty()
    @IsString()
    description: string;

    @ApiPropertyOptional({ default: 1 })
    @IsNumber()
    @IsOptional()
    @Min(1)
    quantity?: number;

    @ApiProperty()
    @IsNumber()
    unitPrice: number;

    @ApiProperty()
    @IsNumber()
    totalPrice: number;
}

export class CreateQuotationDto {
    @ApiPropertyOptional()
    @IsUUID()
    @IsOptional()
    customerId?: string;

    @ApiPropertyOptional()
    @IsUUID()
    @IsOptional()
    leadId?: string;

    @ApiPropertyOptional()
    @IsUUID()
    @IsOptional()
    packageId?: string;

    @ApiProperty({ example: '2024-01-01' })
    @IsDateString()
    validFrom: string;

    @ApiProperty({ example: '2024-01-31' })
    @IsDateString()
    validTill: string;

    @ApiPropertyOptional({ default: 1 })
    @IsNumber()
    @IsOptional()
    @Min(1)
    adultsCount?: number;

    @ApiPropertyOptional({ default: 0 })
    @IsNumber()
    @IsOptional()
    @Min(0)
    childrenCount?: number;

    @ApiPropertyOptional({ default: 0 })
    @IsNumber()
    @IsOptional()
    @Min(0)
    infantsCount?: number;

    @ApiProperty()
    @IsNumber()
    baseAmount: number;

    @ApiPropertyOptional({ default: 0 })
    @IsNumber()
    @IsOptional()
    discountAmount?: number;

    @ApiPropertyOptional({ default: 0 })
    @IsNumber()
    @IsOptional()
    taxAmount?: number;

    @ApiProperty()
    @IsNumber()
    totalAmount: number;

    @ApiPropertyOptional({ default: 'USD' })
    @IsString()
    @IsOptional()
    currency?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    termsAndConditions?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    notes?: string;

    @ApiPropertyOptional({ type: [QuotationItemDto] })
    @ValidateNested({ each: true })
    @Type(() => QuotationItemDto)
    @IsArray()
    @IsOptional()
    items?: QuotationItemDto[];
}

export class UpdateQuotationDto extends PartialType(CreateQuotationDto) { }
