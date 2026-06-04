import { Controller, Get, Post, Body, Patch, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { DocumentsService } from '../services/documents.service';

@ApiTags('Documents')
@ApiBearerAuth()
@Controller('documents')
export class DocumentsController {
    constructor(private readonly documentsService: DocumentsService) { }

    @Get()
    @ApiOperation({ summary: 'Get all documents' })
    findAll() { return this.documentsService.findAll(); }

    @Get(':id')
    @ApiOperation({ summary: 'Get document by ID' })
    findOne(@Param('id', ParseUUIDPipe) id: string) { return this.documentsService.findOne(id); }

    @Post()
    @ApiOperation({ summary: 'Create a new document' })
    create(@Body() dto: any) { return this.documentsService.create(dto); }
}
