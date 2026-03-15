import 'reflect-metadata';
import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';

dotenv.config();

const AppDataSource = new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  username: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || '9842',
  database: process.env.DB_NAME || 'travel_erp',
  entities: ['./libs/settings/src/**/entities/*.{ts,js}',
  ],
  migrations: ['./libs/database/src/migrations/*.{ts,js}'],
  synchronize: false,
  logging: true,
});

export default AppDataSource;