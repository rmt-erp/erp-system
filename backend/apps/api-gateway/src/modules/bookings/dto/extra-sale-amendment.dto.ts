import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** POST extra-sale-amendments — the user asks to amend an extra sale. */
export class RequestExtraSaleAmendmentDto {
  @ApiProperty({ description: 'The extra sale to amend' })
  @IsUUID()
  extraSaleId: string;

  @ApiProperty({ description: 'Why the extra sale has to be amended (shown to the Super Admin)' })
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Tell the Super Admin why this extra sale has to be amended' })
  @MaxLength(2000)
  reason: string;
}

/** POST extra-sale-amendments/:id/decline (and approve) — an optional note. */
export class DecideExtraSaleAmendmentDto {
  @ApiPropertyOptional({ description: 'Optional note for the requester' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000)
  note?: string;
}