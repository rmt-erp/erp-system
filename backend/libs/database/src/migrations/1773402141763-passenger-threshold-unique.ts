import { MigrationInterface, QueryRunner } from "typeorm";

export class PassengerThresholdUnique1773402141763 implements MigrationInterface {
    name = 'PassengerThresholdUnique1773402141763'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."passenger_type_thresholds" ADD CONSTRAINT "UQ_33476f02f34bd83af18ffac4546" UNIQUE ("category")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "auth_schema"."passenger_type_thresholds" DROP CONSTRAINT "UQ_33476f02f34bd83af18ffac4546"`);
    }

}
