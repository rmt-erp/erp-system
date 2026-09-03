import {
    IsString,
    IsOptional,
    IsUUID,
    IsEnum,
    IsDateString,
    IsArray,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum ActivityType {
    TASK = 'task',
    CALL = 'call',
    MEETING = 'meeting',
    FOLLOW_UP = 'follow_up',
    EMAIL = 'email',
    NOTE = 'note',
}

export enum ActivityStatus {
    PENDING = 'pending',
    IN_PROGRESS = 'in_progress',
    COMPLETED = 'completed',
    CANCELLED = 'cancelled',
    OVERDUE = 'overdue',
}

export enum ActivityPriority {
    LOW = 'low',
    MEDIUM = 'medium',
    HIGH = 'high',
    URGENT = 'urgent',
}

export class CreateActivityDto {
    @ApiPropertyOptional({ description: 'Customer this activity relates to' })
    @IsUUID()
    @IsOptional()
    customerId?: string;

    @ApiPropertyOptional({ description: 'Lead this activity relates to' })
    @IsUUID()
    @IsOptional()
    leadId?: string;

    @ApiPropertyOptional({ description: 'Agent (B2B partner) this activity relates to' })
    @IsUUID()
    @IsOptional()
    agentId?: string;

    @ApiProperty({ enum: ActivityType, example: ActivityType.FOLLOW_UP })
    @IsEnum(ActivityType)
    activityType: ActivityType;

    @ApiProperty({ example: 'Call about Thailand package quote' })
    @IsString()
    subject: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    description?: string;

    @ApiPropertyOptional({ example: '2025-09-01T10:00:00Z' })
    @IsDateString()
    @IsOptional()
    scheduledAt?: string;

    @ApiPropertyOptional({ description: 'User this task/activity is assigned to' })
    @IsUUID()
    @IsOptional()
    assignedTo?: string;

    @ApiPropertyOptional({ enum: ActivityPriority, default: ActivityPriority.MEDIUM })
    @IsEnum(ActivityPriority)
    @IsOptional()
    priority?: ActivityPriority;

    @ApiPropertyOptional({ enum: ActivityStatus, description: 'Initial status; defaults to pending if omitted' })
    @IsEnum(ActivityStatus)
    @IsOptional()
    status?: ActivityStatus;
}

export class UpdateActivityDto {
    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    subject?: string;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    description?: string;

    @ApiPropertyOptional()
    @IsDateString()
    @IsOptional()
    scheduledAt?: string;

    @ApiPropertyOptional({ enum: ActivityType })
    @IsEnum(ActivityType)
    @IsOptional()
    activityType?: ActivityType;

    @ApiPropertyOptional({ enum: ActivityStatus })
    @IsEnum(ActivityStatus)
    @IsOptional()
    status?: ActivityStatus;

    @ApiPropertyOptional()
    @IsUUID()
    @IsOptional()
    assignedTo?: string;

    @ApiPropertyOptional({ enum: ActivityPriority })
    @IsEnum(ActivityPriority)
    @IsOptional()
    priority?: ActivityPriority;

    @ApiPropertyOptional()
    @IsString()
    @IsOptional()
    outcome?: string;
}

export class CompleteActivityDto {
    @ApiPropertyOptional({ description: 'Notes on how the task/call/meeting went' })
    @IsString()
    @IsOptional()
    outcome?: string;
}

export class ActivityFilterDto {
    @ApiPropertyOptional()
    @IsUUID()
    @IsOptional()
    customerId?: string;

    @ApiPropertyOptional()
    @IsUUID()
    @IsOptional()
    leadId?: string;

    @ApiPropertyOptional({ description: 'Agent (B2B partner) this activity relates to' })
    @IsUUID()
    @IsOptional()
    agentId?: string;

    @ApiPropertyOptional()
    @IsUUID()
    @IsOptional()
    assignedTo?: string;

    @ApiPropertyOptional({ enum: ActivityStatus })
    @IsEnum(ActivityStatus)
    @IsOptional()
    status?: ActivityStatus;

    @ApiPropertyOptional({ enum: ActivityPriority })
    @IsEnum(ActivityPriority)
    @IsOptional()
    priority?: ActivityPriority;

    @ApiPropertyOptional({ enum: ActivityType })
    @IsEnum(ActivityType)
    @IsOptional()
    activityType?: ActivityType;

    @ApiPropertyOptional({ description: 'Only tasks due today or earlier and not completed' })
    @IsOptional()
    dueOnly?: boolean;

    @ApiPropertyOptional({ description: 'Only activities assigned to the current user' })
    @IsOptional()
    myTasksOnly?: boolean;

    @ApiPropertyOptional({ default: 1 })
    @IsOptional()
    page?: number;

    @ApiPropertyOptional({ default: 20 })
    @IsOptional()
    limit?: number;
}