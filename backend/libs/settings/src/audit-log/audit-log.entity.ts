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

  @Column({ name: "user_id", type: "uuid" })
  userId: string;

  /** Display name snapshot — avoids JOIN on every read */
  @Column({ name: "user_name", nullable: true })
  userName: string;

  @Column({ name: "role", nullable: true })
  role: string;

  @Column({
    name: "action_type",
    type: "enum",
    enum: AuditActionType,
  })
  actionType: AuditActionType;

  @Column({ name: "entity_type" })
  entityType: string;

  @Column({ name: "entity_id", nullable: true })
  entityId: string;

  @Column({ name: "before_state", type: "jsonb", nullable: true })
  beforeState: Record<string, any> | null;

  @Column({ name: "after_state", type: "jsonb", nullable: true })
  afterState: Record<string, any> | null;

  /** ip, userAgent, etc. */
  @Column({ name: "metadata", type: "jsonb", nullable: true })
  metadata: Record<string, any> | null;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;
}
