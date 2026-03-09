import { Controller, Get, Post, Body, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { TemplatesService } from '../services/templates.service';

@ApiTags('Documents - Templates')
@ApiBearerAuth()
@Controller('documents/templates')
export class TemplatesController {
    constructor(private readonly templatesService: TemplatesService) { }

    @Get()
    @ApiOperation({ summary: 'Get all templates' })
    findAll() { return this.templatesService.findAll(); }

    @Get(':id')
    @ApiOperation({ summary: 'Get template by ID' })
    findOne(@Param('id', ParseUUIDPipe) id: string) { return this.templatesService.findOne(id); }

    @Post()
    @ApiOperation({ summary: 'Create a new template' })
    create(@Body() dto: any) { return this.templatesService.create(dto); }
}
