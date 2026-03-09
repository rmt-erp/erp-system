import { Module, Global } from '@nestjs/common';
import { UtilsService } from './services/utils.service';
import { SequenceService } from './services/sequence.service';

@Global()
@Module({
    providers: [UtilsService, SequenceService],
    exports: [UtilsService, SequenceService],
})
export class CommonModule { }
