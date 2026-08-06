import { IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { EmailLogStatus } from '../entities/email-log.entity';

export class EmailLogQueryDto {
  @ApiPropertyOptional() @IsOptional() @Type(() => Number)
  page?: number = 1;

  @ApiPropertyOptional() @IsOptional() @Type(() => Number)
  limit?: number = 20;

  @ApiPropertyOptional({ enum: EmailLogStatus })
  @IsEnum(EmailLogStatus) @IsOptional()
  status?: EmailLogStatus;

  @ApiPropertyOptional({ description: 'Matches subject, recipient, or source title' })
  @IsString() @IsOptional()
  search?: string;

  @ApiPropertyOptional()
  @IsUUID() @IsOptional()
  itineraryId?: string;

  @ApiPropertyOptional()
  @IsString() @IsOptional()
  dateFrom?: string;

  @ApiPropertyOptional()
  @IsString() @IsOptional()
  dateTo?: string;
}