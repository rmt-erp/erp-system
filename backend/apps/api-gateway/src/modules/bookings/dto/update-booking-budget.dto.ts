import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsObject, IsOptional } from 'class-validator';

export const BUDGET_KINDS = ['preliminary', 'final'] as const;
export type BudgetKindValue = (typeof BUDGET_KINDS)[number];

/**
 * Body of PUT /bookings/:id/budget/:kind. `budget` is the whole saved budget of that kind
 * (items, header fields, TDS settings…). `null` clears it.
 */
export class UpdateBookingBudgetDto {
  @ApiPropertyOptional({ description: 'The saved budget of this kind, or null to clear it', nullable: true })
  @IsOptional()
  @IsObject()
  budget?: Record<string, any> | null;
}

export class BudgetKindParamValidator {
  @IsIn([...BUDGET_KINDS])
  kind!: BudgetKindValue;
}