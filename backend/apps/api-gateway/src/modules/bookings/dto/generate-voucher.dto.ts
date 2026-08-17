import { IsEnum, IsOptional, IsUUID, IsInt } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { VoucherType } from '../entities/booking-voucher.entity';

export class GenerateVoucherDto {
  @ApiPropertyOptional({
    enum: VoucherType,
    description: 'Limit generation to one voucher type. Omit to (re)generate both hotel and transfer vouchers for every day in the itinerary snapshot.',
  })
  @IsOptional()
  @IsEnum(VoucherType)
  voucherType?: VoucherType;

  @ApiPropertyOptional({ description: 'Limit generation to a single vendor.' })
  @IsOptional()
  @IsUUID()
  vendorId?: string;

  @ApiPropertyOptional({ description: 'Limit generation to a single itinerary day.' })
  @IsOptional()
  @IsInt()
  dayNumber?: number;
}