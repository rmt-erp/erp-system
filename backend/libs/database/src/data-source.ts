import "reflect-metadata";
import { DataSource } from "typeorm";

export const AppDataSource = new DataSource({
  type: "postgres",
  host: "localhost",
  port: 5432,
  username: "postgres",
  password: "admin",
  database: "travel_erp",
  schema: "public", 
  synchronize: false,
  logging: true,
  entities: ["apps/**/*.entity{.ts,.js}"],
  migrations: ["libs/database/src/migrations/*{.ts,.js}"],
});
