import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  ACCOUNT_SUB_TYPES,
  ACCOUNT_TYPES,
  type AccountSubType,
  type AccountType,
} from '../constants/finance.constants';

/** Account codes: letters, digits, dot, dash — e.g. 1120, 5100.01, BANK-USD */
const CODE_REGEX = /^[A-Za-z0-9][A-Za-z0-9.\-]{0,19}$/;

export class CreateAccountDto {
  @ApiProperty({ example: '1130' })
  @IsString()
  @Matches(CODE_REGEX, { message: 'code may contain letters, digits, "." and "-" (max 20 chars)' })
  code: string;

  @ApiProperty({ example: 'Bank Account — USD' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name: string;

  @ApiProperty({ enum: ACCOUNT_TYPES })
  @IsIn(ACCOUNT_TYPES as unknown as string[])
  type: AccountType;

  @ApiPropertyOptional({ enum: ACCOUNT_SUB_TYPES, nullable: true })
  @IsOptional()
  @IsIn(ACCOUNT_SUB_TYPES as unknown as string[])
  subType?: AccountSubType | null;

  @ApiPropertyOptional({ description: 'Parent (group) account id', nullable: true })
  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @ApiPropertyOptional({ description: 'Heading account — cannot be posted to' })
  @IsOptional()
  @IsBoolean()
  isGroup?: boolean;

  @ApiPropertyOptional({ example: 'USD', nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(5)
  currency?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  description?: string | null;
}

export class UpdateAccountDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(CODE_REGEX, { message: 'code may contain letters, digits, "." and "-" (max 20 chars)' })
  code?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional({ enum: ACCOUNT_TYPES })
  @IsOptional()
  @IsIn(ACCOUNT_TYPES as unknown as string[])
  type?: AccountType;

  @ApiPropertyOptional({ enum: ACCOUNT_SUB_TYPES, nullable: true })
  @IsOptional()
  @IsIn(ACCOUNT_SUB_TYPES as unknown as string[])
  subType?: AccountSubType | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isGroup?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(5)
  currency?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  description?: string | null;
}

/**
 * Query-string boolean. The global ValidationPipe runs with
 * enableImplicitConversion, which turns the string "false" into `true`
 * (Boolean("false")) BEFORE @Transform sees it — so read the raw value off
 * the source object instead of the already-converted `value`.
 */
export const toBool = ({ obj, key }: { obj: Record<string, unknown>; key: string }) => {
  const raw = obj[key];
  if (raw === true || raw === 'true' || raw === '1') return true;
  if (raw === false || raw === 'false' || raw === '0') return false;
  return undefined;
};

export class AccountQueryDto {
  @ApiPropertyOptional({ enum: ACCOUNT_TYPES })
  @IsOptional()
  @IsIn(ACCOUNT_TYPES as unknown as string[])
  type?: AccountType;

  @ApiPropertyOptional({ description: 'Match code or name' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Include deactivated accounts (default false)' })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  includeInactive?: boolean;

  @ApiPropertyOptional({ description: 'Only accounts that can be posted to (not groups)' })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  postableOnly?: boolean;

  @ApiPropertyOptional({ description: 'Attach ledger balances as of this date (YYYY-MM-DD)' })
  @IsOptional()
  @IsDateString()
  asOf?: string;

  @ApiPropertyOptional({ description: 'Attach ledger balances (default false — cheaper for pickers)' })
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  withBalances?: boolean;
}