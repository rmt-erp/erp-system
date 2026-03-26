import {
  EventSubscriber,
  EntitySubscriberInterface,
  InsertEvent,
  UpdateEvent,
  RemoveEvent,
  DataSource,
} from 'typeorm';
import { AuditLogService } from './audit-log.service';
import { RequestContextService } from './request-context.service';
import { AuditActionType } from './audit-log.entity';
import { Injectable, Logger } from '@nestjs/common';

type AuditEvent = InsertEvent<any> | UpdateEvent<any> | RemoveEvent<any>;

@Injectable()
@EventSubscriber()
export class AuditLogSubscriber implements EntitySubscriberInterface {
  private readonly logger = new Logger(AuditLogSubscriber.name);


  constructor(
    private readonly dataSource: DataSource,
    private readonly auditService: AuditLogService,
    private readonly context: RequestContextService,
  ) {
    this.dataSource.subscribers.push(this);
  }

  listenTo() {
    return Object;
  }

  private shouldSkip(event: AuditEvent): boolean {
    if (!this.context.get('userId')) return true;
    if (event.metadata.name === 'AuditLog') return true;
    if (event.metadata.name === 'UserSession') return true;
    if (event.metadata.tableName === 'audit_log') return true;
    if (event.metadata.tableName === 'user_sessions') return true;
    
    
    return false;
  }

  private getContext() {
    return {
      userId: this.context.get('userId') as string,
      role: this.context.get('role') as string,
      userName: this.context.get('userName') as string,
      metadata: {
        ip: this.context.get('ip') as string,
        userAgent: this.context.get('userAgent') as string,
      },
    };
  }

  async afterInsert(event: InsertEvent<any>) {
    if (this.shouldSkip(event)) return;
    try {
      await this.auditService.createLog({
        actionType: AuditActionType.CREATE,
        entityType: event.metadata.name,
        entityId: event.entity?.id,
        afterState: event.entity,
        ...this.getContext(),
      });
    } catch (err) {
      this.logger.error('Failed to write audit log on insert', err);
    }
  }

  async afterUpdate(event: UpdateEvent<any>) {
    if (this.shouldSkip(event)) return;
    try {
      await this.auditService.createLog({
        actionType: AuditActionType.UPDATE,
        entityType: event.metadata.name,
        entityId: event.entity?.id,
        beforeState: event.databaseEntity,
        afterState: event.entity,
        ...this.getContext(),
      });
    } catch (err) {
      this.logger.error('Failed to write audit log on update', err);
    }
  }

  async afterRemove(event: RemoveEvent<any>) {
    if (this.shouldSkip(event)) return;
    try {
      await this.auditService.createLog({
        actionType: AuditActionType.DELETE,
        entityType: event.metadata.name,
        entityId: event.databaseEntity?.id,
        beforeState: event.databaseEntity,
        ...this.getContext(),
      });
    } catch (err) {
      this.logger.error('Failed to write audit log on delete', err);
    }
  }
}
