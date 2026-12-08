import { MigrationInterface, QueryRunner } from 'typeorm';

/** Pick-up time ("HH:mm", 24-hour) on transport services. Safe to run more than once. */
export class AddServicePickupTime1796000000000 implements MigrationInterface {
  name = 'AddServicePickupTime1796000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "auth_schema"."services" ADD COLUMN IF NOT EXISTS "pickup_time" character varying(5)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "auth_schema"."services" DROP COLUMN IF EXISTS "pickup_time"`);
  }
}
