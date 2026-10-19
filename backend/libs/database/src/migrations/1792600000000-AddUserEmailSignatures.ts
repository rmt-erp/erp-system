import { MigrationInterface, QueryRunner } from "typeorm";

/**
 * Email signature image — one row per user.
 *
 * Each user uploads a signature image (PNG / JPG) on their Profile page; later, the email flows can
 * append it to the emails that user sends. Only the file's metadata lives in the database — the image
 * itself is on disk under uploads/user-signatures (see UserEmailSignatureService).
 *
 * `user_id` is a plain uuid with no FK, the same trade-off user_gmail_credentials already makes.
 *
 * Purely additive and safe to run more than once.
 */
export class AddUserEmailSignatures1792600000000 implements MigrationInterface {
    name = 'AddUserEmailSignatures1792600000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE IF NOT EXISTS "user_email_signatures" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "user_id" character varying NOT NULL,
                "file_path" text NOT NULL,
                "file_name" character varying NOT NULL,
                "mime_type" character varying(50) NOT NULL,
                "file_size" integer NOT NULL,
                "width" integer,
                "height" integer,
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "PK_user_email_signatures" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS "UQ_user_email_signatures_user" ON "user_email_signatures" ("user_id")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "UQ_user_email_signatures_user"`);
        await queryRunner.query(`DROP TABLE IF EXISTS "user_email_signatures"`);
    }
}