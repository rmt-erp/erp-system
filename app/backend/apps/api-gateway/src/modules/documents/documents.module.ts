import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Controllers
import { DocumentsController } from './controllers/documents.controller';
import { TemplatesController } from './controllers/templates.controller';

// Services
import { DocumentsService } from './services/documents.service';
import { TemplatesService } from './services/templates.service';
import { PdfGeneratorService } from './services/pdf-generator.service';

// Entities
import { Document } from './entities/document.entity';
import { DocumentTemplate } from './entities/document-template.entity';
import { DocumentVersion } from './entities/document-version.entity';
import { DocumentSharing } from './entities/document-sharing.entity';

@Module({
    imports: [
        TypeOrmModule.forFeature([
            Document,
            DocumentTemplate,
            DocumentVersion,
            DocumentSharing,
        ]),
    ],
    controllers: [DocumentsController, TemplatesController],
    providers: [DocumentsService, TemplatesService, PdfGeneratorService],
    exports: [DocumentsService, TemplatesService, PdfGeneratorService],
})
export class DocumentsModule { }
