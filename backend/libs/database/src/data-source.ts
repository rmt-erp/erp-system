import "reflect-metadata";
import { DataSource } from "typeorm";

export const AppDataSource = new DataSource({
  type: "postgres",
  host: "localhost",
  port: 5432,
  username: "postgres",
  password: "9842",
  database: "travel_erp_test",
  schema: "public",
  synchronize: false,
  logging: true,
  entities: ["apps/**/*.entity{.ts,.js}", "libs/**/*.entity{.ts,.js}"],
  migrations: ["libs/database/src/migrations/*{.ts,.js}"],
});
