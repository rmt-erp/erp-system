import "reflect-metadata";
import { DataSource } from "typeorm";
import { ConfigService } from "@nestjs/config";
import * as dotenv from "dotenv";

// Load .env before anything else (needed for CLI migrations outside NestJS DI)
dotenv.config();

const cfg = new ConfigService();

export const AppDataSource = new DataSource({
  type: "postgres",
  host:     cfg.get<string>("DB_HOST",     "localhost"),
  port:     cfg.get<number>("DB_PORT",     5432),
  username: cfg.get<string>("DB_USERNAME", "postgres"),
  password: cfg.get<string>("DB_PASSWORD", ""),
  database: cfg.get<string>("DB_NAME",     "travel_erp"),
  schema:   cfg.get<string>("DB_SCHEMA",   "public"),
  synchronize: cfg.get<string>("DB_SYNC",  "false") === "true",
  logging:     cfg.get<string>("DB_LOG",   "false") === "true",
  entities:   ["**/*.entity{.ts,.js}"],
  migrations: ["libs/database/src/migrations/*{.ts,.js}"],
});