import { Module, Global } from '@nestjs/common';
import { UtilsService } from './services/utils.service';
import { SequenceService } from './services/sequence.service';
import { RequestContextService } from './context/request-context.service';

@Global()
@Module({
  providers: [UtilsService, SequenceService, RequestContextService],
  exports: [UtilsService, SequenceService, RequestContextService],
})
export class CommonModule {}
