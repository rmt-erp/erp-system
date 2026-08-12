import { Controller, Get, Post, Body, Patch, Param, Query, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PackagesService } from '../services/packages.service';
import { RequirePermission } from '@app/auth';

@ApiTags('Packages')
@ApiBearerAuth()
@Controller('packages')
export class PackagesController {
    constructor(private readonly packagesService: PackagesService) { }

    @Get()
    @ApiOperation({ summary: 'Get all packages' })
    @RequirePermission('packages.view')
    findAll(@Query('page') page?: number, @Query('limit') limit?: number) {
        return this.packagesService.findAll(page, limit);
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get package by ID' })
    @RequirePermission('packages.view')
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.packagesService.findOne(id);
    }

    @Post()
    @ApiOperation({ summary: 'Create a new package' })
    @RequirePermission('packages.create')
    create(@Body() createPackageDto: any) {
        return this.packagesService.create(createPackageDto);
    }

    @Patch(':id')
    @ApiOperation({ summary: 'Update a package' })
    @RequirePermission('packages.edit')
    update(@Param('id', ParseUUIDPipe) id: string, @Body() updatePackageDto: any) {
        return this.packagesService.update(id, updatePackageDto);
    }
}