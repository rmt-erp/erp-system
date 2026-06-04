import { IsOptional, IsEnum, IsDateString, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { VendorChangeType } from '../entities/vendor-change-log.entity';

export class VendorChangeLogQueryDto {
  @ApiPropertyOptional({ description: 'Page number (1-based)', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ description: 'Results per page (max 100)', default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;

  @ApiPropertyOptional({ enum: VendorChangeType })
  @IsOptional()
  @IsEnum(VendorChangeType)
  changeType?: VendorChangeType;

  @ApiPropertyOptional({ description: 'ISO 8601 start date filter' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ description: 'ISO 8601 end date filter' })
  @IsOptional()
  @IsDateString()
  endDate?: string;
}

export interface PaginatedChangeLogs<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}