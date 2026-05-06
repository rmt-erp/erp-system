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
  list(@Query() query: ServiceQueryDto) { return this.svc.list(query); }

  @Get('stats')
  stats() { return this.svc.stats(); }

  @Get(':id')
  findOne(@Param('id', new ParseUUIDPipe()) id: string) { return this.svc.findOne(id); }

  @Post()
  create(@Body() dto: CreateServiceDto) { return this.svc.create(dto); }

  @Patch(':id')
  update(@Param('id', new ParseUUIDPipe()) id: string, @Body() dto: UpdateServiceDto) {
    return this.svc.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', new ParseUUIDPipe()) id: string) { return this.svc.remove(id); }

}