import { Controller, Get, Post, Body, Patch, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ActivitiesService } from '../services/activities.service';

@ApiTags('Inventory - Activities')
@ApiBearerAuth()
@Controller('inventory/activities')
export class ActivitiesController {
    constructor(private readonly activitiesService: ActivitiesService) { }

    @Get()
    @ApiOperation({ summary: 'Get all activities' })
    findAll() { return this.activitiesService.findAll(); }

    @Get(':id')
    @ApiOperation({ summary: 'Get activity by ID' })
    findOne(@Param('id', ParseUUIDPipe) id: string) { return this.activitiesService.findOne(id); }

    @Post()
    @ApiOperation({ summary: 'Create a new activity' })
    create(@Body() dto: any) { return this.activitiesService.create(dto); }
}
