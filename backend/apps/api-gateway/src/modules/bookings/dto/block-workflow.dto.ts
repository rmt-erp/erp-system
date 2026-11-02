import { IsArray, IsDateString, IsEnum, IsInt, IsOptional, IsString, MaxLength, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BookingTaskPriority } from '../entities/booking-task.entity';
import { BookingPaxDetailDto, BookingRoomAssignmentDto } from './create-booking.dto';

/** "Assign tasks" on a block booking — one call sends the block to Reservation, Ticketing, Transport and Permit. */
export class AssignBlockTasksDto {
  @ApiPropertyOptional({ description: 'Optional extra instruction added to every department message', example: 'Group arrives late evening.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  @ApiPropertyOptional({ enum: BookingTaskPriority, default: BookingTaskPriority.MEDIUM })
  @IsOptional()
  @IsEnum(BookingTaskPriority)
  priority?: BookingTaskPriority;

  @ApiPropertyOptional({ description: 'Due date for the Reservation / Ticketing tasks (yyyy-MM-dd)' })
  @IsOptional()
  @IsDateString()
  dueDate?: string;
}

/** Cancel the departure — departments are told to cancel their bookings. */
export class CancelBlockDepartureDto {
  @ApiPropertyOptional({ description: 'Why the departure is being cancelled (shown to the departments)', example: 'Agent withdrew the group.' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  reason?: string;
}

/** Send the final tasks again after a QT was generated but the departments could not be told. */
export class BlockHandoverDto {
  @ApiPropertyOptional({ description: 'Optional extra instruction added to every department message' })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;

  @ApiPropertyOptional({ enum: BookingTaskPriority, default: BookingTaskPriority.MEDIUM })
  @IsOptional()
  @IsEnum(BookingTaskPriority)
  priority?: BookingTaskPriority;

  @ApiPropertyOptional({ description: 'Due date for the department tasks (yyyy-MM-dd)' })
  @IsOptional()
  @IsDateString()
  dueDate?: string;
}

/**
 * QT Generate — pax details + room types of a block booking whose departure was confirmed.
 * Generating the QT creates the booking ref number, locks the booking and sends every
 * department its task + e-mail. The dates are NOT part of this: the departure was just confirmed.
 */
export class QtGenerateDto extends BlockHandoverDto {
  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  adultsCount: number;

  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  childrenCount: number;

  @ApiPropertyOptional({ minimum: 0, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  infantsCount?: number;

  @ApiProperty({ type: [BookingPaxDetailDto], description: 'One entry per pax (adults + children).' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BookingPaxDetailDto)
  paxDetails: BookingPaxDetailDto[];

  @ApiProperty({ type: [BookingRoomAssignmentDto], description: 'Rooms and which pax share each.' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => BookingRoomAssignmentDto)
  roomAssignments: BookingRoomAssignmentDto[];
}