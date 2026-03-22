import { EntitySubscriberInterface, InsertEvent, UpdateEvent, RemoveEvent, DataSource } from 'typeorm';
import { AuditLogService } from './audit-log.service';
import { RequestContextService } from './request-context.service';
export declare class AuditLogSubscriber implements EntitySubscriberInterface {
    private readonly dataSource;
    private readonly auditService;
    private readonly context;
    private readonly logger;
    private readonly SKIP_TABLES;
    private readonly SKIP_SCHEMAS;
    constructor(dataSource: DataSource, auditService: AuditLogService, context: RequestContextService);
    listenTo(): ObjectConstructor;
    private shouldSkip;
    private getContext;
    afterInsert(event: InsertEvent<any>): Promise<void>;
    afterUpdate(event: UpdateEvent<any>): Promise<void>;
    afterRemove(event: RemoveEvent<any>): Promise<void>;
}
//# sourceMappingURL=audit-log.subscriber.d.ts.map