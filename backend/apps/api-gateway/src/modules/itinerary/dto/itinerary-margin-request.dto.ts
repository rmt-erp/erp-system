import { IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

/** Sales user asks for a different margin % on one Partner Inbound day item. */
export class CreateItineraryMarginRequestDto {
  @IsInt()
  @Min(1)
  dayNumber: number;

  /** The Partner Inbound selection's `_instanceKey`. */
  @IsString()
  @MaxLength(300)
  itemKey: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  vendorId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  vendorName?: string;

  /** Margin % currently on the item (the server prefers the saved value when it can find the item). */
  @IsNumber()
  @Min(0)
  @Max(1000)
  currentMarginPct: number;

  @IsNumber()
  @Min(0)
  @Max(1000)
  requestedMarginPct: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

/** Super Admin closes a request — either by setting the margin (approved) or by declining it. */
export class ResolveItineraryMarginRequestDto {
  @IsIn(['approved', 'declined'])
  decision: 'approved' | 'declined';

  /** Margin % the Super Admin set on the item (approved only). */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000)
  appliedMarginPct?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}