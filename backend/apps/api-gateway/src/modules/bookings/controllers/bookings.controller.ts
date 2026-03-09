import { Controller, Get, Post, Body, Patch, Param, Query, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { BookingsService } from '../services/bookings.service';

@ApiTags('Bookings')
@ApiBearerAuth()
@Controller('bookings')
export class BookingsController {
    constructor(private readonly bookingsService: BookingsService) { }

    @Get()
    @ApiOperation({ summary: 'Get all bookings' })
    findAll(@Query('page') page?: number, @Query('limit') limit?: number) {
        return this.bookingsService.findAll(page, limit);
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get booking by ID' })
    findOne(@Param('id', ParseUUIDPipe) id: string) {
        return this.bookingsService.findOne(id);
    }

    @Post()
    @ApiOperation({ summary: 'Create a new booking' })
    create(@Body() dto: any) {
        return this.bookingsService.create(dto);
    }

    @Patch(':id')
    @ApiOperation({ summary: 'Update a booking' })
    update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: any) {
        return this.bookingsService.update(id, dto);
    }
}
