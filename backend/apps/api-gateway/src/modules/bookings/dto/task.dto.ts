import { IsNotEmpty, IsString, IsOptional, IsEnum, IsDateString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BookingTaskStatus, BookingTaskPriority } from '../entities/booking-task.entity';

export class CreateTaskDto {
  @ApiProperty({ description: 'Task title', example: 'Reconfirm hotel rooms for Day 3' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({ description: 'Extra detail / notes for the task', example: 'Vendor asked us to call back after 5pm.' })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @ApiPropertyOptional({ description: 'Due date (yyyy-MM-dd)', example: '2026-04-05' })
  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @ApiPropertyOptional({ enum: BookingTaskPriority, default: BookingTaskPriority.MEDIUM })
  @IsOptional()
  @IsEnum(BookingTaskPriority)
  priority?: BookingTaskPriority;

  @ApiPropertyOptional({ description: 'User id to assign this task to' })
  @IsOptional()
  @IsString()
  assigneeId?: string;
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

  @ApiPropertyOptional({ description: 'User id to (re)assign this task to, or null to unassign' })
  @IsOptional()
  @IsString()
  assigneeId?: string | null;
}