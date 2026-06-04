import {
    BadRequestException,
    ConflictException,
    Injectable,
    NotFoundException,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { FiscalYear } from "../../fiscalYear/entities/fiscal-year.entity";
import { CreateCurrencyFiscalYearDto } from "../dto/create-currency-fiscal-year.dto";
import { Currency } from "../entities/currency.entity";
import { CurrencyFiscalYear } from "../entities/currency-fiscal-year.entity";

@Injectable()
export class CurrencyFiscalYearService {
    constructor(
        @InjectRepository(CurrencyFiscalYear)
        private readonly currencyFiscalYearRepository: Repository<CurrencyFiscalYear>,
        @InjectRepository(Currency)
        private readonly currencyRepository: Repository<Currency>,
        @InjectRepository(FiscalYear)
        private readonly fiscalYearRepository: Repository<FiscalYear>,
    ) { }

    async create(
        dto: CreateCurrencyFiscalYearDto,
    ): Promise<CurrencyFiscalYear> {
        const [currency, fiscalYear] = await Promise.all([
            this.currencyRepository.findOne({ where: { id: dto.currencyId } }),
            this.fiscalYearRepository.findOne({ where: { id: dto.fiscalYearId } }),
        ]);

        if (!currency) {
            throw new NotFoundException("Currency not found");
        }

        if (!fiscalYear) {
            throw new NotFoundException("Fiscal year not found");
        }

        const existing = await this.currencyFiscalYearRepository.findOne({
            where: { currencyId: dto.currencyId, fiscalYearId: dto.fiscalYearId },
        });

        if (existing) {
            throw new ConflictException(
                "Currency fiscal-year configuration already exists.",
            );
        }

        const created = this.currencyFiscalYearRepository.create({
            currencyId: dto.currencyId,
            fiscalYearId: dto.fiscalYearId,
            isActive: dto.isActive ?? true,
        });

        return this.currencyFiscalYearRepository.save(created);
    }

    async findAll(): Promise<CurrencyFiscalYear[]> {
        return this.currencyFiscalYearRepository.find({
            relations: { currency: true, fiscalYear: true },
            order: { createdAt: "DESC" },
        });
    }

    async findByCurrency(currencyId: string): Promise<CurrencyFiscalYear[]> {
        return this.currencyFiscalYearRepository.find({
            where: { currencyId },
            relations: { fiscalYear: true },
            order: { createdAt: "DESC" },
        });
    }

    async deactivateForFiscalYear(
        currencyId: string,
        fiscalYearId: string,
    ): Promise<CurrencyFiscalYear> {
        const currencyFiscalYear = await this.currencyFiscalYearRepository.findOne({
            where: { currencyId, fiscalYearId },
            relations: {
                currency: true,
                fiscalYear: true,
                exchangeRates: true,
            },
        });

        if (!currencyFiscalYear) {
            throw new NotFoundException(
                "Currency is not configured for the requested fiscal year.",
            );
        }

        if (currencyFiscalYear.currency.isBase) {
            throw new BadRequestException(
                "Base currency cannot be deactivated for a fiscal year.",
            );
        }

        if (!currencyFiscalYear.isActive) {
            return currencyFiscalYear;
        }

        return this.currencyFiscalYearRepository.manager.transaction(async (manager) => {
            currencyFiscalYear.isActive = false;
            await manager.save(CurrencyFiscalYear, currencyFiscalYear);

            return manager.findOneOrFail(CurrencyFiscalYear, {
                where: { id: currencyFiscalYear.id },
                relations: {
                    currency: true,
                    fiscalYear: true,
                    exchangeRates: true,
                },
            });
        });
    }

    async activateForFiscalYear(
        currencyId: string,
        fiscalYearId: string,
    ): Promise<CurrencyFiscalYear> {
        const [currency, fiscalYear] = await Promise.all([
            this.currencyRepository.findOne({ where: { id: currencyId } }),
            this.fiscalYearRepository.findOne({ where: { id: fiscalYearId } }),
        ]);

        if (!currency) {
            throw new NotFoundException("Currency not found");
        }

        if (!fiscalYear) {
            throw new NotFoundException("Fiscal year not found");
        }

        const existing = await this.currencyFiscalYearRepository.findOne({
            where: { currencyId, fiscalYearId },
        });

        if (existing) {
            if (!existing.isActive) {
                existing.isActive = true;
                return this.currencyFiscalYearRepository.save(existing);
            }

            return existing;
        }

        const created = this.currencyFiscalYearRepository.create({
            currencyId,
            fiscalYearId,
            isActive: true,
        });

        return this.currencyFiscalYearRepository.save(created);
    }
}