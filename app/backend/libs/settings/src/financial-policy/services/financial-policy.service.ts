// services/financial-policy.service.ts
import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, IsNull } from 'typeorm';
import { FinancialPolicy } from '../entities/financial-policy.entity';
import { CostCentre } from '../entities/cost-centre.entity';
import { ExpenseCategory } from '../entities/expense-category.entity';
import {
    UpdateFinancialPolicyDto, CreateCostCentreDto, UpdateCostCentreDto,
    CreateExpenseCategoryDto, UpdateExpenseCategoryDto,
} from '../dto/financial-policy.dto';

@Injectable()
export class FinancialPolicyService {
    constructor(
        @InjectRepository(FinancialPolicy)
        private readonly policyRepo: Repository<FinancialPolicy>,
        @InjectRepository(CostCentre)
        private readonly costCentreRepo: Repository<CostCentre>,
        @InjectRepository(ExpenseCategory)
        private readonly expenseCategoryRepo: Repository<ExpenseCategory>,
    ) {}

    // ── Policy (per FY or global) ────────────────────────────────────────────

    async getPolicy(fiscalYearId?: string): Promise<FinancialPolicy> {
        let policy = await this.policyRepo.findOne({
            where: { fiscalYearId: fiscalYearId || IsNull() },
        });

        if (!policy) {
            // Fetch global policy as default
            const globalPolicy = await this.policyRepo.findOne({ where: { fiscalYearId: IsNull() } });

            policy = this.policyRepo.create({
                ...globalPolicy,
                id: undefined, // ensure new id
                fiscalYearId: fiscalYearId || null,
            });
            policy = await this.policyRepo.save(policy);
        }
        return policy!;
    }

    async updatePolicy(dto: UpdateFinancialPolicyDto, fiscalYearId?: string): Promise<FinancialPolicy> {
        let policy = await this.policyRepo.findOne({
            where: { fiscalYearId: fiscalYearId || IsNull() },
        });

        if (!policy) {
            const globalPolicy = await this.policyRepo.findOne({ where: { fiscalYearId: IsNull() } });
            policy = this.policyRepo.create({
                ...globalPolicy,
                id: undefined,
                fiscalYearId: fiscalYearId || null,
            });
        }

        Object.assign(policy, dto);
        return this.policyRepo.save(policy);
    }

    // ── Cost Centres ─────────────────────────────────────────────────────────

    async getCostCentres(): Promise<CostCentre[]> {
        return this.costCentreRepo.find({ order: { createdAt: 'ASC' } });
    }

    async createCostCentre(dto: CreateCostCentreDto): Promise<CostCentre> {
        const existing = await this.costCentreRepo.findOne({
            where: { code: dto.code }, withDeleted: true,
        });
        if (existing) {
            if (existing.deletedAt) {
                existing.deletedAt = null;
                existing.name = dto.name;
                existing.isActive = true;
                return this.costCentreRepo.save(existing);
            }
            throw new ConflictException(`Code ${dto.code} already exists`);
        }
        return this.costCentreRepo.save(this.costCentreRepo.create(dto));
    }

    async updateCostCentre(id: string, dto: UpdateCostCentreDto): Promise<CostCentre> {
        const centre = await this.costCentreRepo.findOne({ where: { id } });
        if (!centre) throw new NotFoundException('Cost centre not found');
        Object.assign(centre, dto);
        return this.costCentreRepo.save(centre);
    }

    async deleteCostCentre(id: string): Promise<void> {
        const centre = await this.costCentreRepo.findOne({ where: { id } });
        if (!centre) throw new NotFoundException('Cost centre not found');
        /**
         * Use softRemove(entity) instead of softDelete(id).
         * softDelete() goes through the QueryBuilder path and does NOT fire
         * TypeORM subscriber hooks (afterSoftRemove). softRemove() uses the
         * entity-manager path and DOES fire the hook, which is what
         * AuditLogSubscriber listens to for logging DELETE actions.
         */
        await this.costCentreRepo.softRemove(centre);
    }

    // ── Expense Categories ───────────────────────────────────────────────────

    async getExpenseCategories(): Promise<ExpenseCategory[]> {
        return this.expenseCategoryRepo.find({ order: { sortOrder: 'ASC', name: 'ASC' } });
    }

    async createExpenseCategory(dto: CreateExpenseCategoryDto): Promise<ExpenseCategory> {
        const count = await this.expenseCategoryRepo.count();
        const cat = this.expenseCategoryRepo.create({ ...dto, sortOrder: count });
        return this.expenseCategoryRepo.save(cat);
    }

    async updateExpenseCategory(id: string, dto: UpdateExpenseCategoryDto): Promise<ExpenseCategory> {
        const cat = await this.expenseCategoryRepo.findOne({ where: { id } });
        if (!cat) throw new NotFoundException('Expense category not found');
        Object.assign(cat, dto);
        return this.expenseCategoryRepo.save(cat);
    }

    async deleteExpenseCategory(id: string): Promise<void> {
        const cat = await this.expenseCategoryRepo.findOne({ where: { id } });
        if (!cat) throw new NotFoundException('Expense category not found');
        /**
         * Use softRemove(entity) instead of softDelete(id) — same reason as
         * deleteCostCentre above.
         */
        await this.expenseCategoryRepo.softRemove(cat);
    }
}
