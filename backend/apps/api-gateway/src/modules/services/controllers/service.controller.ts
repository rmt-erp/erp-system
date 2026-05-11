import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus,
  Param, ParseUUIDPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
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

  // ── History — must come BEFORE :id so 'history' is not treated as a UUID ──
  // NOTE: per-service history is at /services/:id/history (nested under :id),
  // so there is no route conflict with /services/stats or /services/:id.

  @Get(':id')
  findOne(@Param('id', new ParseUUIDPipe()) id: string) { return this.svc.findOne(id); }

  @Get(':id/history')
  history(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.svc.listHistory(id);
  }

  @Post()
  create(@Body() dto: CreateServiceDto) { return this.svc.create(dto); }

  @Patch(':id')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateServiceDto,
  ) {
    return this.svc.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', new ParseUUIDPipe()) id: string) { return this.svc.remove(id); }

  @Post('recalculate-airline/all')
  recalculateAllAirline(@Body() body: { vatRate: number; usdRate?: number | null }) {
    return this.svc.recalculateAllAirline(body);
  }

  // Must come AFTER the /all route so 'all' isn't caught as a UUID
  @Post('recalculate-airline/:partnerGroupId')
  recalculateAirline(
    @Param('partnerGroupId') partnerGroupId: string,
    @Body() body: { vatRate: number },
  ) {
    return this.svc.recalculateAllAirline(body);
  }

  @Post('recalculate-by-sector/:inventorySectorId')
  recalculateBySector(
    @Param('inventorySectorId') inventorySectorId: string,
    @Body() body: {
      baseFareRate:      number;
      fuelSurchargeRate: number;
      airportRate:       number;
      vatRate:           number;
      usdRate?:          number | null;
    },
  ) {
    return this.svc.recalculateByInventorySectorWithUsd(
      inventorySectorId,
      {
        baseFareRate:      body.baseFareRate,
        fuelSurchargeRate: body.fuelSurchargeRate,
        airportRate:       body.airportRate,
      },
      body.vatRate,
      body.usdRate ?? null,
    );
  }
}