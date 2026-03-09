import { Controller, Get, Post, Body, Patch, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { VehiclesService } from '../services/vehicles.service';

@ApiTags('Inventory - Vehicles')
@ApiBearerAuth()
@Controller('inventory/vehicles')
export class VehiclesController {
    constructor(private readonly vehiclesService: VehiclesService) { }

    @Get()
    @ApiOperation({ summary: 'Get all vehicles' })
    findAll() { return this.vehiclesService.findAll(); }

    @Get(':id')
    @ApiOperation({ summary: 'Get vehicle by ID' })
    findOne(@Param('id', ParseUUIDPipe) id: string) { return this.vehiclesService.findOne(id); }

    @Post()
    @ApiOperation({ summary: 'Create a new vehicle' })
    create(@Body() dto: any) { return this.vehiclesService.create(dto); }

    @Patch(':id')
    @ApiOperation({ summary: 'Update a vehicle' })
    update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: any) { return this.vehiclesService.update(id, dto); }
}
