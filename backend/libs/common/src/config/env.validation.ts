import { plainToInstance } from 'class-transformer';
import {
  IsString,
  IsNumber,
  IsEnum,
  IsOptional,
  IsBoolean,
  validateSync,
  MinLength,
} from 'class-validator';

export enum Environment {
  Development = 'development',
  Production = 'production',
  Test = 'test',
}

class EnvironmentVariables {
  @IsEnum(Environment)
  @IsOptional()
  NODE_ENV: Environment = Environment.Development;

  @IsNumber()
  @IsOptional()
  APP_PORT: number = 3001;

  // Database
  @IsString()
  DB_HOST: string;

  @IsNumber()
  @IsOptional()
  DB_PORT: number = 5432;

  @IsString()
  DB_USERNAME: string;

  @IsString()
  DB_PASSWORD: string;

  @IsString()
  DB_DATABASE: string;

  @IsBoolean()
  @IsOptional()
  DB_SYNCHRONIZE: boolean = false;

  @IsBoolean()
  @IsOptional()
  DB_LOGGING: boolean = false;

  @IsBoolean()
  @IsOptional()
  DB_SSL: boolean = false;

  // JWT — required with no defaults for security
  @IsString()
  @MinLength(32, { message: 'JWT_SECRET must be at least 32 characters' })
  JWT_SECRET: string;

  @IsString()
  @IsOptional()
  JWT_EXPIRES_IN: string = '1d';

  @IsString()
  @MinLength(32, { message: 'JWT_REFRESH_SECRET must be at least 32 characters' })
  JWT_REFRESH_SECRET: string;

  @IsString()
  @IsOptional()
  JWT_REFRESH_EXPIRES_IN: string = '7d';

  // CORS
  @IsString()
  @IsOptional()
  CORS_ORIGINS: string = 'http://localhost:3000';

  // Legacy single-origin var, still supported for backward compatibility.
  @IsString()
  @IsOptional()
  CORS_ORIGIN: string = '';

  // Comma-separated list of trusted frontend origins for this deployment,
  // e.g. "http://localhost:3005,https://admin-dev-rmt.quarkinfotech.com".
  // Used both for CORS and for building links (password reset, email
  // verification) that are safe to email to users. localhost:3005 and
  // localhost:3000 are always trusted in addition to this list, so local
  // dev works without any env vars set.
  @IsString()
  @IsOptional()
  FRONTEND_URLS: string = '';
}

export function validate(config: Record<string, unknown>) {
  const validatedConfig = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });

  const errors = validateSync(validatedConfig, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    throw new Error(
      `Environment validation failed:\n${errors
        .map((e) => Object.values(e.constraints ?? {}).join(', '))
        .join('\n')}`,
    );
  }

  return validatedConfig;
}
