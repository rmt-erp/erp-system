import {
  Controller, Get, Post, Patch, Delete,
  Body, Param, Query, ParseUUIDPipe, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { ServiceService } from '../services/service.service';
import { CreateServiceDto, UpdateServiceDto, ServiceQueryDto } from '../dto/service.dto';

@ApiTags('Services')
@ApiBearerAuth()
@Controller('/services')
export class ServiceController {
  constructor(private readonly svc: ServiceService) {}

  @Get()
  @ApiOperation({ summary: 'List all services (Transport / Airline) with optional filters' })
  list(@Query() query: ServiceQueryDto) {
    return this.svc.list(query);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Service count grouped by category' })
  stats() {
    return this.svc.stats();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get a single service by ID' })
  findOne(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.svc.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new service' })
  create(@Body() dto: CreateServiceDto) {
    return this.svc.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an existing service' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateServiceDto,
  ) {
    return this.svc.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a service' })
  remove(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.svc.remove(id);
  }
}