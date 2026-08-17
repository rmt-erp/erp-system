import { IsEnum, IsOptional, IsString, IsInt, IsDateString } from 'class-validator';
import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { SupplierType, SupplierBookingStatusValue } from '../entities/booking-supplier-status.entity';

export class CreateSupplierStatusDto {
  @ApiProperty({ enum: SupplierType })
  @IsEnum(SupplierType)
  supplierType: SupplierType;

  @ApiProperty()
  @IsString()
  supplierName: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  dayNumber?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  date?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateSupplierStatusDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  supplierName?: string;

  @ApiPropertyOptional({ enum: SupplierBookingStatusValue })
  @IsOptional()
  @IsEnum(SupplierBookingStatusValue)
  status?: SupplierBookingStatusValue;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  confirmationNumber?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}