import { Controller, Get, Post, Body, Patch, Param, Query, ParseUUIDPipe, DefaultValuePipe, ParseIntPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { BookingsService } from '../services/bookings.service';
import { RequirePermission, OwnerOnly } from '../../../../../../libs/auth/src/decorators/permissions.decorator';

@ApiTags('Bookings')
@ApiBearerAuth()
@Controller('bookings')
export class BookingsController {
    constructor(private readonly bookingsService: BookingsService) { }

    @Get()
    @ApiOperation({ summary: 'Get all bookings' })
    @RequirePermission('bookings.view')
    findAll(
        @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
        @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit: number,
        ) {
        return this.bookingsService.findAll(page, limit);
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get booking by ID' })
    @RequirePermission('bookings.view')
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.bookingsService.findOne(id);
    }

    @Post()
    @ApiOperation({ summary: 'Create a new booking' })
    @RequirePermission('bookings.create')
    create(@Body() dto: any) {
        return this.bookingsService.create(dto);
    }

    @Patch(':id')
    @ApiOperation({ summary: 'Update a booking' })
    @RequirePermission('bookings.edit')
    update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: any) {
        return this.bookingsService.update(id, dto);
    }
}
