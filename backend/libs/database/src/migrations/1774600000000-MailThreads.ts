import { MigrationInterface, QueryRunner } from 'typeorm';

/** Adds auth_schema.mail_threads — one e-mail conversation per (sending mailbox, recipient). See MailThread. */
export class MailThreads1774600000000 implements MigrationInterface {
  name = 'MailThreads1774600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE SCHEMA IF NOT EXISTS "auth_schema"`);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "auth_schema"."mail_threads" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "thread_key" character varying(64) NOT NULL,
        "sender_email" character varying(255) NOT NULL,
        "recipient_emails" character varying(1000) NOT NULL,
        "root_subject" character varying(998) NOT NULL,
        "message_ids" text NOT NULL,
        "message_count" integer NOT NULL DEFAULT 1,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_mail_threads_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_mail_threads_thread_key" ON "auth_schema"."mail_threads" ("thread_key")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "auth_schema"."IDX_mail_threads_thread_key"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "auth_schema"."mail_threads"`);
  }
}