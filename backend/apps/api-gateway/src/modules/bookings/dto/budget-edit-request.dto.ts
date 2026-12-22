import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayNotEmpty, ArrayUnique, IsArray, IsBoolean, IsDefined, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength,
} from 'class-validator';
import { LOCKED_BUDGET_FIELDS, LockedBudgetField } from '../utils/budget-edit-lock.util';
import { BUDGET_KINDS, BudgetKindValue } from './update-booking-budget.dto';

export class CreateBudgetEditRequestDto {
  @ApiProperty({ enum: BUDGET_KINDS })
  @IsIn([...BUDGET_KINDS])
  kind!: BudgetKindValue;

  @ApiProperty({ description: 'Key of the budget row' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  rowKey!: string;

  @ApiProperty({ description: 'Row name, shown to the approver' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  rowLabel!: string;

  @ApiProperty({ enum: LOCKED_BUDGET_FIELDS, isArray: true })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsIn([...LOCKED_BUDGET_FIELDS], { each: true })
  fields!: LockedBudgetField[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class DecideBudgetEditRequestDto {
  @ApiProperty()
  @IsBoolean()
  approve!: boolean;
}

export class ApplyBudgetEditDto {
  @ApiProperty({ enum: LOCKED_BUDGET_FIELDS })
  @IsIn([...LOCKED_BUDGET_FIELDS])
  field!: LockedBudgetField;

  @ApiProperty({ description: 'The new value (number, or the TDS mode)' })
  @IsDefined()
  value!: number | string;
}