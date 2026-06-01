import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Query,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { BookingsService } from '../services/bookings.service';
import { CreateBookingDto } from '../dto/create-booking.dto';
import { UpdateBookingDto } from '../dto/update-booking.dto';
import { BookingFilterDto } from '../dto/booking-filter.dto';
import { RequirePermission } from '@app/auth';
import { CurrentUser } from '@app/auth';

@ApiTags('Bookings')
@ApiBearerAuth()
@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Get()
  @ApiOperation({ summary: 'Get all bookings with filters' })
  @RequirePermission('bookings.view')
  findAll(@Query() filterDto: BookingFilterDto) {
    return this.bookingsService.findAll(filterDto);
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
  @HttpCode(HttpStatus.CREATED)
  create(
    @Body() dto: CreateBookingDto,
    @CurrentUser('id') userId: string,
  ) {
    return this.bookingsService.create(dto, userId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a booking' })
  @RequirePermission('bookings.edit')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBookingDto,
  ) {
    return this.bookingsService.update(id, dto);
  }
}
