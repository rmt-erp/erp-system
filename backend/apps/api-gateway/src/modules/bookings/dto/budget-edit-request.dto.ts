import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayNotEmpty, ArrayUnique, IsArray, IsBoolean, IsDefined, IsIn, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength,
} from 'class-validator';
import { LOCKED_BUDGET_FIELDS, LOCKED_HEADER_FIELDS, LockedBudgetField, LockedHeaderField } from '../utils/budget-edit-lock.util';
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

  @ApiProperty({ enum: [...LOCKED_BUDGET_FIELDS, ...LOCKED_HEADER_FIELDS], isArray: true })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsIn([...LOCKED_BUDGET_FIELDS, ...LOCKED_HEADER_FIELDS], { each: true })
  fields!: (LockedBudgetField | LockedHeaderField)[];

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
  @ApiProperty({ enum: [...LOCKED_BUDGET_FIELDS, ...LOCKED_HEADER_FIELDS] })
  @IsIn([...LOCKED_BUDGET_FIELDS, ...LOCKED_HEADER_FIELDS])
  field!: LockedBudgetField | LockedHeaderField;

  @ApiProperty({ description: 'The new value (number for a row column, text for a top section box)' })
  @IsDefined()
  value!: number | string;
}

export class ApproveBudgetReviewDto {
  @ApiProperty({ description: 'The approved preview (model) and budget lines (items)' })
  @IsObject()
  payload!: Record<string, any>;
}