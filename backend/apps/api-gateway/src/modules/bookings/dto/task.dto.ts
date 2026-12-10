import {
  IsNotEmpty, IsString, IsOptional, IsEnum, IsDateString, MaxLength,
  IsArray, ArrayNotEmpty, ArrayMaxSize, ArrayUnique, IsUUID, IsIn,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BookingTaskStatus, BookingTaskPriority, VENDOR_RESPONSE_STATUSES } from '../entities/booking-task.entity';
import { TASK_SECTIONS, TaskSection, ITINERARY_SCOPES, ItineraryScope } from '../utils/task-section.util';

export class CreateTaskDto {
  @ApiProperty({ description: 'Department ids (Settings → Departments) this task is routed to — at least one', type: [String] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  departmentIds: string[];

  @ApiProperty({ description: 'What needs to be done — becomes the first message of the task', example: 'Please reconfirm hotel rooms for Day 3.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  description: string;

  @ApiPropertyOptional({ enum: BookingTaskPriority, default: BookingTaskPriority.MEDIUM })
  @IsOptional()
  @IsEnum(BookingTaskPriority)
  priority?: BookingTaskPriority;

  @ApiPropertyOptional({ description: 'User ids to assign this task to (they are all notified)', type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  assigneeIds?: string[];
}

/** "Assign Task" on a header band of the booking's Itinerary table. The department is derived from `section` server-side. */
export class AssignSectionTaskDto {
  @ApiProperty({ enum: TASK_SECTIONS, description: 'The Itinerary-table band the task is assigned from' })
  @IsIn(TASK_SECTIONS as unknown as string[])
  section: TaskSection;

  @ApiPropertyOptional({ description: 'Optional instruction for the department', example: 'Please confirm the hotel rooms.' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  note?: string;

  @ApiPropertyOptional({
    description:
      'Multi-package bookings: the costing package (itinerary) this request is for. Omit to send the request for the whole booking.',
  })
  @IsOptional()
  @IsUUID()
  itineraryId?: string;

  @ApiPropertyOptional({
    enum: ITINERARY_SCOPES,
    default: 'main',
    description: "Which Itinerary-tab half the task is assigned from: the 'main' itinerary or the 'additional' booking itinerary.",
  })
  @IsOptional()
  @IsIn(ITINERARY_SCOPES as unknown as string[])
  itineraryScope?: ItineraryScope;

  @ApiPropertyOptional({ enum: BookingTaskPriority, default: BookingTaskPriority.MEDIUM })
  @IsOptional()
  @IsEnum(BookingTaskPriority)
  priority?: BookingTaskPriority;

  @ApiPropertyOptional({ description: 'Due date (yyyy-MM-dd)' })
  @IsOptional()
  @IsDateString()
  dueDate?: string;

  /**
   * INTERNAL — set only by server code (the block-booking hand-over), never by a client: it has no
   * validators, so the global ValidationPipe rejects it in a request body. When set, it becomes the
   * start of the notification title / e-mail subject, e.g. "Hotels confirmed".
   */
  headline?: string;

  @ApiPropertyOptional({
    description: 'Only notify these department members (omit to notify the whole department)',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  assigneeIds?: string[];
}

export class UpdateTaskDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ApiPropertyOptional({ description: 'Due date (yyyy-MM-dd), or null to clear it' })
  @IsOptional()
  @IsDateString()
  dueDate?: string | null;

  @ApiPropertyOptional({ enum: BookingTaskPriority })
  @IsOptional()
  @IsEnum(BookingTaskPriority)
  priority?: BookingTaskPriority;

  @ApiPropertyOptional({ enum: BookingTaskStatus })
  @IsOptional()
  @IsEnum(BookingTaskStatus)
  status?: BookingTaskStatus;

  @ApiPropertyOptional({ description: 'Replace the departments this task is routed to', type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  departmentIds?: string[];

  @ApiPropertyOptional({ description: 'Replace the assigned users (newly added users are notified)', type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  assigneeIds?: string[];

  @ApiPropertyOptional({ description: 'Legacy single-assignee field — prefer assigneeIds. User id, or null to unassign' })
  @IsOptional()
  @IsString()
  assigneeId?: string | null;
}

export class CreateTaskReplyDto {
  @ApiProperty({ description: 'Chat message on the task', example: 'Done — rooms reconfirmed for Day 3.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  message: string;
}

/** The vendor's answer to the preliminary booking email — recorded by the department the request was sent to. */
export class SetVendorResponseDto {
  @ApiProperty({
    enum: VENDOR_RESPONSE_STATUSES,
    description: 'confirmed · waitlisted · not_confirmed (shown as "Not able to confirm")',
  })
  @IsIn(VENDOR_RESPONSE_STATUSES as unknown as string[])
  status: (typeof VENDOR_RESPONSE_STATUSES)[number];

  @ApiPropertyOptional({ description: 'Optional note for the requester, e.g. the vendor\'s confirmation number', example: 'Confirmation no. 48213' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

/** "My Tasks" multi-delete — the ids of the tasks to remove (single delete is just one id). */
export class DeleteMyTasksDto {
  @ApiProperty({ description: 'Ids of the tasks to delete', type: [String] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  ids: string[];
}