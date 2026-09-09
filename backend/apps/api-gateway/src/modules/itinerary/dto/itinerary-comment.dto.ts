import { IsIn, IsInt, IsOptional, IsString, Min, MinLength } from 'class-validator';
import { ItineraryCommentItemType, ItineraryCommentTargetType } from '../entities/itinerary-comment.entity';

const TARGET_TYPES: ItineraryCommentTargetType[] = ['day', 'costing_item'];
const ITEM_TYPES: ItineraryCommentItemType[] = [
  'hotel', 'transport', 'airline', 'guide', 'permit', 'activity', 'activity_supplier',
];

/**
 * Identifies which thread a request is about. Sent by both the "add
 * comment" and "list threads for one target" calls. The frontend always
 * sends one of the two shapes:
 *   - { targetType: 'day', dayNumber }
 *   - { targetType: 'costing_item', itemType, itemKey, itemLabel? }
 */
export class ItineraryCommentTargetDto {
  @IsIn(TARGET_TYPES)
  targetType: ItineraryCommentTargetType;

  @IsOptional()
  @IsInt()
  @Min(1)
  dayNumber?: number;

  @IsOptional()
  @IsIn(ITEM_TYPES)
  itemType?: ItineraryCommentItemType;

  @IsOptional()
  @IsString()
  itemKey?: string;

  @IsOptional()
  @IsString()
  itemLabel?: string;
}

export class CreateItineraryCommentDto extends ItineraryCommentTargetDto {
  @IsString()
  @MinLength(1)
  text: string;
}

export class ResolveItineraryCommentDto {
  /** Optional closing note appended to the thread's history alongside the "resolved" system entry. */
  @IsOptional()
  @IsString()
  note?: string;
}

export class ReopenItineraryCommentDto {
  @IsOptional()
  @IsString()
  note?: string;
}