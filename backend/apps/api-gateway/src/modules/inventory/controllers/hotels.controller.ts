import { Controller, Get, Post, Body, Patch, Param, Query, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { HotelsService } from '../services/hotels.service';

@ApiTags('Inventory - Hotels')
@ApiBearerAuth()
@Controller('inventory/hotels')
export class HotelsController {
    constructor(private readonly hotelsService: HotelsService) { }

    @Get()
    @ApiOperation({ summary: 'Get all hotels' })
    findAll() { return this.hotelsService.findAll(); }

    @Get(':id')
    @ApiOperation({ summary: 'Get hotel by ID' })
    findOne(@Param('id', ParseUUIDPipe) id: string) { return this.hotelsService.findOne(id); }

    @Post()
    @ApiOperation({ summary: 'Create a new hotel' })
    create(@Body() dto: any) { return this.hotelsService.create(dto); }

    @Patch(':id')
    @ApiOperation({ summary: 'Update a hotel' })
    update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: any) { return this.hotelsService.update(id, dto); }
}
