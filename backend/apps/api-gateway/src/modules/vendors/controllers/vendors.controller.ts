import { Controller, Get, Post, Body, Patch, Param, Delete, Query, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { VendorsService } from '../services/vendors.service';

@ApiTags('Vendors')
@ApiBearerAuth()
@Controller('vendors')
export class VendorsController {
    constructor(private readonly vendorsService: VendorsService) { }

    @Get()
    @ApiOperation({ summary: 'Get all vendors' })
    findAll(@Query('page') page?: number, @Query('limit') limit?: number) {
        return this.vendorsService.findAll(page, limit);
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get vendor by ID' })
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.vendorsService.findOne(id);
    }

    @Post()
    @ApiOperation({ summary: 'Create a new vendor' })
    create(@Body() createVendorDto: any) {
        return this.vendorsService.create(createVendorDto);
    }

    @Patch(':id')
    @ApiOperation({ summary: 'Update a vendor' })
    update(@Param('id', ParseUUIDPipe) id: string, @Body() updateVendorDto: any) {
        return this.vendorsService.update(id, updateVendorDto);
    }
}
