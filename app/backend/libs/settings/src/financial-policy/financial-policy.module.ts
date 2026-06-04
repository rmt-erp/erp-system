// settings/settings.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FinancialPolicy } from './entities/financial-policy.entity';
import { CostCentre } from './entities/cost-centre.entity';
import { FinancialPolicyService } from './services/financial-policy.service';
import { FinancialPolicyController } from './controllers/financial-policy.controller';
import { ExpenseCategory } from './entities/expense-category.entity';

@Module({
    imports: [
        TypeOrmModule.forFeature([FinancialPolicy, CostCentre, ExpenseCategory]),
    ],
    controllers: [FinancialPolicyController],
    providers: [FinancialPolicyService],
    exports: [FinancialPolicyService],
})
export class FinancialPolicyModule {}
