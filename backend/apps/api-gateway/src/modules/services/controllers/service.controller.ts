import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus,
  Param, ParseUUIDPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth } from '@nestjs/swagger';
import { ServiceService } from '../services/service.service';
import { CreateServiceDto, UpdateServiceDto, ServiceQueryDto } from '../dto/service.dto';
import { RequirePermission } from '@app/auth';

@ApiTags('Services')
@ApiBearerAuth()
@Controller('/services')
export class ServiceController {
  constructor(private readonly svc: ServiceService) {}

  // `services.lookup` = "use services inside other screens" (itinerary planner,
  // pricing, bookings…) WITHOUT the Services menu / pages. It only unlocks the
  // two read endpoints those screens call — GET /services and GET /services/:id.
  // stats / history / writes stay behind `services.view` + the write permissions.
  @Get()
  @RequirePermission('services.view', 'services.lookup')
  list(@Query() query: ServiceQueryDto) { return this.svc.list(query); }

  @Get('stats')
  @RequirePermission('services.view')
  stats() { return this.svc.stats(); }

  @Get(':id')
  @RequirePermission('services.view', 'services.lookup')
  findOne(@Param('id', new ParseUUIDPipe()) id: string) { return this.svc.findOne(id); }

  @Get(':id/history')
  @RequirePermission('services.view')
  history(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.svc.listHistory(id);
  }

  @Post()
  @RequirePermission('services.create')
  create(@Body() dto: CreateServiceDto) { return this.svc.create(dto); }

  @Patch(':id')
  @RequirePermission('services.edit')
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateServiceDto,
  ) {
    return this.svc.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('services.delete')
  remove(@Param('id', new ParseUUIDPipe()) id: string) { return this.svc.remove(id); }

  /**
   * POST /services/import
   * Copies all services from one fiscal year into another.
   */
  @Post('import')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission('services.create')
  importFromFiscalYear(
    @Body() body: { sourceFiscalYearId: string; targetFiscalYearId: string },
  ) {
    return this.svc.importFromFiscalYear(body.sourceFiscalYearId, body.targetFiscalYearId);
  }

  @Post('recalculate-airline/all')
  @RequirePermission('services.recalculate')
  recalculateAllAirline(@Body() body: { vatRate: number; usdRate?: number | null }) {
    return this.svc.recalculateAllAirline(body);
  }

  @Post('recalculate-airline/:partnerGroupId')
  @RequirePermission('services.recalculate')
  recalculateAirline(
    @Param('partnerGroupId') partnerGroupId: string,
    @Body() body: { vatRate: number },
  ) {
    return this.svc.recalculateAllAirline(body);
  }

  @Post('recalculate-by-sector/:inventorySectorId')
  @RequirePermission('services.recalculate')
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