import 'reflect-metadata';
import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';

// Load .env before anything else (needed for CLI migrations outside NestJS DI)
dotenv.config();

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

export const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env['DB_HOST'] ?? 'localhost',
  port: parseInt(process.env['DB_PORT'] ?? '5432', 10),
  username: process.env['DB_USERNAME'] ?? 'postgres',
  // ✅ No hardcoded password fallback
  password: requireEnv('DB_PASSWORD'),
  database: process.env['DB_DATABASE'] ?? 'travel_erp_test',
  synchronize: false, // Always false for migrations CLI
  logging: process.env['DB_LOGGING'] === 'true',
  ssl:
    process.env['DB_SSL'] === 'true'
      ? { rejectUnauthorized: false }
      : false,
  entities: ['**/*.entity{.ts,.js}'],
  migrations: ['libs/database/src/migrations/*{.ts,.js}'],
});
