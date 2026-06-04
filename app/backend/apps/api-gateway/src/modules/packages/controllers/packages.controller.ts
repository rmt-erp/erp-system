import { Controller, Get, Post, Body, Patch, Param, Query, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PackagesService } from '../services/packages.service';

@ApiTags('Packages')
@ApiBearerAuth()
@Controller('packages')
export class PackagesController {
    constructor(private readonly packagesService: PackagesService) { }

    @Get()
    @ApiOperation({ summary: 'Get all packages' })
    findAll(@Query('page') page?: number, @Query('limit') limit?: number) {
        return this.packagesService.findAll(page, limit);
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get package by ID' })
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.packagesService.findOne(id);
    }

    @Post()
    @ApiOperation({ summary: 'Create a new package' })
    create(@Body() createPackageDto: any) {
        return this.packagesService.create(createPackageDto);
    }

    @Patch(':id')
    @ApiOperation({ summary: 'Update a package' })
    update(@Param('id', ParseUUIDPipe) id: string, @Body() updatePackageDto: any) {
        return this.packagesService.update(id, updatePackageDto);
    }
}
