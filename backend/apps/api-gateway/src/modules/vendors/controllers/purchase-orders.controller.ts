import { Controller, Get, Post, Body, Patch, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PurchaseOrdersService } from '../services/purchase-orders.service';

@ApiTags('Vendors - Purchase Orders')
@ApiBearerAuth()
@Controller('vendors/purchase-orders')
export class PurchaseOrdersController {
    constructor(private readonly poService: PurchaseOrdersService) { }

    @Get()
    @ApiOperation({ summary: 'Get all purchase orders' })
    findAll() {
        return this.poService.findAll();
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get purchase order by ID' })
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.poService.findOne(id);
    }

    @Post()
    @ApiOperation({ summary: 'Create a new purchase order' })
    create(@Body() createPODto: any) {
        return this.poService.create(createPODto);
    }
}
