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

  @Post('recalculate-airline/:partnerGroupId')
  @ApiOperation({ summary: 'Recalculate airline selling prices for a partner group' })
  async recalculateAirline(
    @Param('partnerGroupId', new ParseUUIDPipe()) partnerGroupId: string,
    @Body() body: { fuelSurcharge: number; airportTax: number; vatRate?: number },
  ) {
    let vatRate = body.vatRate ? Number(body.vatRate) : 13;
    try {
      const rows = await this.svc['repo'].manager.query<{ vat_rate: string }[]>(
        `SELECT vat_rate FROM auth_schema.financial_policies
        WHERE is_active = true
        ORDER BY updated_at DESC LIMIT 1`,
      );
      if (rows?.[0]?.vat_rate) vatRate = Number(rows[0].vat_rate);
    } catch { /* fall back to body/default */ }

    return this.svc.recalculateAirlineServicesForGroup(
      partnerGroupId,
      Number(body.fuelSurcharge ?? 0),
      Number(body.airportTax   ?? 0),
      vatRate,
    );
  }
}