import { Module, Global } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

@Global()
@Module({
    imports: [
        TypeOrmModule.forRootAsync({
            imports: [ConfigModule],
            useFactory: (configService: ConfigService) => ({
                type: 'postgres',
                host: configService.get('DB_HOST', 'localhost'),
                port: configService.get<number>('DB_PORT', 5432),
                username: configService.get('DB_USERNAME', 'travel_erp'),
                password: configService.get('DB_PASSWORD', 'travel_erp_secret_2024'),
                database: configService.get('DB_DATABASE', 'travel_erp'),
                autoLoadEntities: true,
                synchronize: configService.get('DB_SYNCHRONIZE', 'false') === 'true',
                logging: configService.get('DB_LOGGING', 'true') === 'true',
                ssl: configService.get('DB_SSL', 'false') === 'true'
                    ? { rejectUnauthorized: false }
                    : false,
            }),
            inject: [ConfigService],
        }),
    ],
    exports: [TypeOrmModule],
})
export class DatabaseModule { }
