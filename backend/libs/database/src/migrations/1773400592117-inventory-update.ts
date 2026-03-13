import { MigrationInterface, QueryRunner } from "typeorm";

export class InventoryUpdate1773400592117 implements MigrationInterface {
    name = 'InventoryUpdate1773400592117'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "auth_schema"."vendor_categories" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(255) NOT NULL, "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "PK_fccd387a978fa4c884eac41aff4" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "auth_schema"."room_types" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(255) NOT NULL, "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "PK_b6e1d0a9b67d4b9fbff9c35ab69" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "auth_schema"."vehicle_types" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(255) NOT NULL, "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "PK_73d1e40f4add7f4f6947acad3a8" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "auth_schema"."permit_types" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(255) NOT NULL, "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "PK_504fe1e445644fc1af1df592c6b" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "auth_schema"."product_types" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(255) NOT NULL, "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "PK_6ad7b08e6491a02ebc9ed82019d" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "auth_schema"."meal_plan_codes" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "code" character varying(10) NOT NULL, "name" character varying(255) NOT NULL, "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "UQ_c0af51b8a18d76ec23f631c874a" UNIQUE ("code"), CONSTRAINT "PK_756b01d913114ec2b01748dd701" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "auth_schema"."destination_codes" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "code" character varying(10) NOT NULL, "name" character varying(255) NOT NULL, "type" character varying(50), "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "UQ_4782e0afd15d2915595195184b4" UNIQUE ("code"), CONSTRAINT "PK_0b5cd699cd0f2c91e2aed55f8a7" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "auth_schema"."world_area_codes" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "code" character varying(10) NOT NULL, "name" character varying(255) NOT NULL, "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "UQ_0a81c6297da7377131fb122e1f6" UNIQUE ("code"), CONSTRAINT "PK_4703fdd1060f50270d66ebc6ea7" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "auth_schema"."season_definitions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(255) NOT NULL, "months" character varying(255), "rate_multiplier" numeric(4,2) NOT NULL DEFAULT '1', "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP, CONSTRAINT "PK_8ec509f2c6d5a380cbef115e5b2" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "auth_schema"."passenger_type_thresholds" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "category" character varying(50) NOT NULL, "min_pax" integer NOT NULL, "max_pax" integer, "description" character varying(255), "created_at" TIMESTAMP NOT NULL DEFAULT now(), "updated_at" TIMESTAMP NOT NULL DEFAULT now(), CONSTRAINT "PK_018f4465851dd636f965674bb55" PRIMARY KEY ("id"))`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "auth_schema"."passenger_type_thresholds"`);
        await queryRunner.query(`DROP TABLE "auth_schema"."season_definitions"`);
        await queryRunner.query(`DROP TABLE "auth_schema"."world_area_codes"`);
        await queryRunner.query(`DROP TABLE "auth_schema"."destination_codes"`);
        await queryRunner.query(`DROP TABLE "auth_schema"."meal_plan_codes"`);
        await queryRunner.query(`DROP TABLE "auth_schema"."product_types"`);
        await queryRunner.query(`DROP TABLE "auth_schema"."permit_types"`);
        await queryRunner.query(`DROP TABLE "auth_schema"."vehicle_types"`);
        await queryRunner.query(`DROP TABLE "auth_schema"."room_types"`);
        await queryRunner.query(`DROP TABLE "auth_schema"."vendor_categories"`);
    }

}
