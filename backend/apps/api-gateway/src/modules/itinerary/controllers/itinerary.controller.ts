import {
  Controller, Get, Post, Patch, Delete, Body, Param, Query,
  HttpCode, HttpStatus, ParseUUIDPipe,
} from '@nestjs/common';
import { ItineraryService } from '../services/itinerary.service';
import { CreateItineraryDto, UpdateItineraryDto, ItineraryQueryDto } from '../dto/itinerary.dto';

@Controller('itineraries')
export class ItineraryController {
  constructor(private readonly itineraryService: ItineraryService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreateItineraryDto) {
    return this.itineraryService.create(dto);
  }

  @Get()
  findAll(@Query() query: ItineraryQueryDto) {
    return this.itineraryService.findAll(query);
  }

  @Get('stats')
  stats(@Query('fiscalYearId') fiscalYearId?: string) {
    return this.itineraryService.stats(fiscalYearId);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.itineraryService.findOne(id);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateItineraryDto,
  ) {
    return this.itineraryService.update(id, dto);
  }

  @Patch(':id/plan')
  savePlan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { days: any[]; agentOverride?: any },
  ) {
    return this.itineraryService.savePlan(id, body.days, body.agentOverride);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.itineraryService.remove(id);
  }
  
  @Post('import')
  @HttpCode(HttpStatus.CREATED)
  importFromFiscalYear(
    @Body() body: { sourceFiscalYearId: string; targetFiscalYearId: string },
  ) {
    return this.itineraryService.importFromFiscalYear(
      body.sourceFiscalYearId,
      body.targetFiscalYearId,
    );
  }
}