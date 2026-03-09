import { Controller, Get, Post, Body, Patch, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { GuidesService } from '../services/guides.service';

@ApiTags('Inventory - Guides')
@ApiBearerAuth()
@Controller('inventory/guides')
export class GuidesController {
    constructor(private readonly guidesService: GuidesService) { }

    @Get()
    @ApiOperation({ summary: 'Get all guides' })
    findAll() { return this.guidesService.findAll(); }

    @Get(':id')
    @ApiOperation({ summary: 'Get guide by ID' })
    findOne(@Param('id', ParseUUIDPipe) id: string) { return this.guidesService.findOne(id); }

    @Post()
    @ApiOperation({ summary: 'Create a new guide' })
    create(@Body() dto: any) { return this.guidesService.create(dto); }
}
