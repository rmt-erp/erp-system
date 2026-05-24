import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from "typeorm";

export enum AuditActionType {
  CREATE = "CREATE",
  UPDATE = "UPDATE",
  DELETE = "DELETE",
  EXPORT = "EXPORT",
  APPROVE = "APPROVE",
  REJECT = "REJECT",
}

@Entity({ name: "audit_log", schema: "setting_schema" })
@Index(["userId"])
@Index(["entityType", "entityId"])
@Index(["actionType"])
@Index(["createdAt"])
export class AuditLog {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  /**
   * nullable: true — the DTO declares userId as optional and the subscriber
   * derives it from AsyncLocalStorage. If context is unavailable the insert
   * must still succeed; a NOT NULL constraint would cause a silent DB error
   * (caught by the subscriber's try/catch) and the log would be lost entirely.
   */
  @Column({ name: "user_id", type: "uuid", nullable: true })
  userId: string | null;

  @Column({ name: "user_name", type: "varchar", nullable: true })
  userName: string | null;

  @Column({ name: "role", type: "varchar", nullable: true })
  role: string | null;

  @Column({
    name: "action_type",
    type: "enum",
    enum: AuditActionType,
  })
  actionType: AuditActionType;

  @Column({ name: "entity_type", type: "varchar" })
  entityType: string;

  @Column({ name: "entity_id", type: "varchar", nullable: true })
  entityId: string | null;

  @Column({ name: "before_state", type: "jsonb", nullable: true })
  beforeState: Record<string, any> | null;

  @Column({ name: "after_state", type: "jsonb", nullable: true })
  afterState: Record<string, any> | null;

  @Column({ name: "metadata", type: "jsonb", nullable: true })
  metadata: Record<string, any> | null;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;
}