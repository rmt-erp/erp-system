import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Logger,
} from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { In, Repository, IsNull } from "typeorm";
import { FiscalYear } from "../entities/fiscal-year.entity";
import { CreateFiscalYearDto } from "../dto/fiscal-year.dto";
import { PlanFiscalYearDto } from "../dto/plan-fiscal-year.dto";
import { CurrencyFiscalYear } from "../../currency/entities/currency-fiscal-year.entity";
import { CurrencyExchangeRate } from "../../currency/entities/exchange-rate.entity";
import { FinancialPolicy } from "../../financial-policy/entities/financial-policy.entity";
import { Currency } from "../../currency/entities/currency.entity";
import { AuditLogService } from "../../audit-log/audit-log.service";
import { AuditActionType } from "../../audit-log/audit-log.entity";

@Injectable()
export class FiscalYearService {
  private readonly logger = new Logger(FiscalYearService.name);

  constructor(
    @InjectRepository(FiscalYear)
    private readonly fiscalYearRepo: Repository<FiscalYear>,
    private readonly auditLogService: AuditLogService,
  ) {}

  // ── CREATE ──────────────────────────────────────────────────────────────
  async create(dto: CreateFiscalYearDto): Promise<FiscalYear> {
    const { startDateAd, endDateAd } = dto;

    if (new Date(startDateAd) >= new Date(endDateAd)) {
      throw new BadRequestException("Start date must be before end date");
    }

    // Prevent overlapping fiscal years
    const overlapping = await this.fiscalYearRepo
      .createQueryBuilder("fy")
      .where("(fy.startDateAd <= :end AND fy.endDateAd >= :start)", {
        start: startDateAd,
        end: endDateAd,
      })
      .getOne();

    if (overlapping) {
      throw new ConflictException("Fiscal year overlaps with existing one");
    }

    const today = new Date();
    const isActive =
      new Date(startDateAd) <= today && new Date(endDateAd) >= today;

    // BUG FIX #6: Run deactivation + creation atomically so we never have two
    // active fiscal years, and avoid the redundant second activate() call.
    return this.fiscalYearRepo.manager.transaction(async (manager) => {
      if (isActive) {
        // Deactivate any currently active fiscal year before creating the new one
        await manager.update(FiscalYear, { isActive: true }, { isActive: false });
      }

      const fiscalYear = manager.create(FiscalYear, {
        ...dto,
        isActive,
      });

      // manager.save fires afterInsert on the subscriber automatically
      return manager.save(fiscalYear);
    });
  }

  // ── FIND ALL ────────────────────────────────────────────────────────────
  async getFiscalYearList(): Promise<FiscalYear[]> {
    return this.fiscalYearRepo.find({
      order: { startDateAd: "DESC" },
      relations: ["accountingPeriods", "holidays"],
    });
  }

  // ── INTERNAL: used by year-end rollover workflow ─────────────────────────
  async getActive(): Promise<FiscalYear> {
    const fiscalYear = await this.fiscalYearRepo.findOne({
      where: { isActive: true },
    });

    if (!fiscalYear) {
      throw new NotFoundException("No active fiscal year found");
    }

    return fiscalYear;
  }

  // ── FIND ONE ────────────────────────────────────────────────────────────
  async findOne(id: string): Promise<FiscalYear> {
    const fiscalYear = await this.fiscalYearRepo.findOne({
      where: { id },
      relations: ["accountingPeriods", "holidays"],
    });

    if (!fiscalYear) {
      throw new NotFoundException("Fiscal year not found");
    }

    return fiscalYear;
  }

  // ── UPDATE ──────────────────────────────────────────────────────────────
  async update(
    id: string,
    dto: Partial<CreateFiscalYearDto>,
  ): Promise<FiscalYear> {
    const fiscalYear = await this.findOne(id);

    if (fiscalYear.isActive || fiscalYear.isClosed) {
      throw new BadRequestException(
        "Only planned fiscal years can be updated. Active or closed years cannot be modified.",
      );
    }

    // BUG FIX #3: Run overlap check even when only one date is provided by
    // merging the incoming dates with the existing record first.
    const effectiveStart = dto.startDateAd ?? fiscalYear.startDateAd;
    const effectiveEnd = dto.endDateAd ?? fiscalYear.endDateAd;

    if (new Date(effectiveStart) >= new Date(effectiveEnd)) {
      throw new BadRequestException("Start date must be before end date");
    }

    // Always run overlap check (was previously skipped when only one date arrived)
    const overlapping = await this.fiscalYearRepo
      .createQueryBuilder("fy")
      .where("(fy.startDateAd <= :end AND fy.endDateAd >= :start)", {
        start: effectiveStart,
        end: effectiveEnd,
      })
      .andWhere("fy.id != :id", { id })
      .getOne();

    if (overlapping) {
      throw new ConflictException("Fiscal year overlaps with existing one");
    }

    Object.assign(fiscalYear, dto);
    // repo.save fires afterUpdate on the subscriber automatically
    return this.fiscalYearRepo.save(fiscalYear);
  }

  // ── ACTIVATE ────────────────────────────────────────────────────────────
  async activate(id: string): Promise<void> {
    const fiscalYear = await this.fiscalYearRepo.findOne({ where: { id } });

    if (!fiscalYear) throw new NotFoundException("Fiscal year not found");

    if (fiscalYear.isClosed)
      throw new BadRequestException("Cannot activate closed fiscal year");

    /**
     * manager.update() goes through the QueryBuilder path and does NOT fire
     * TypeORM subscriber hooks. We write the audit log explicitly here so that
     * the APPROVE action (activating a fiscal year) appears in the audit page.
     */
    await this.fiscalYearRepo.manager.transaction(async (manager) => {
      await manager.update(FiscalYear, { isActive: true }, { isActive: false });
      await manager.update(FiscalYear, { id }, { isActive: true });
    });

    await this.auditLogService.createLog({
      actionType: AuditActionType.APPROVE,
      entityType: "FiscalYear",
      entityId: id,
      beforeState: { isActive: false, name: fiscalYear.name },
      afterState: { isActive: true, name: fiscalYear.name },
    }).catch((err) =>
      this.logger.error("Failed to write audit log for FiscalYear activate", err),
    );
  }

  // ── CLOSE ────────────────────────────────────────────────────────────────
  async close(id: string): Promise<void> {
    const fiscalYear = await this.fiscalYearRepo.findOne({ where: { id } });

    if (!fiscalYear) throw new NotFoundException("Fiscal year not found");

    if (!fiscalYear.isActive)
      throw new BadRequestException("Only active fiscal year can be closed");

    if (fiscalYear.isClosed)
      throw new BadRequestException("Fiscal year already closed");

    const beforeState = { isActive: fiscalYear.isActive, isClosed: fiscalYear.isClosed, name: fiscalYear.name };

    fiscalYear.isClosed = true;
    fiscalYear.isActive = false;

    // repo.save fires afterUpdate on the subscriber automatically
    await this.fiscalYearRepo.save(fiscalYear);

    /**
     * Also write an explicit REJECT log to represent the "close" action
     * so it appears distinctly in the audit page alongside the UPDATE.
     */
    await this.auditLogService.createLog({
      actionType: AuditActionType.REJECT,
      entityType: "FiscalYear",
      entityId: id,
      beforeState,
      afterState: { isActive: false, isClosed: true, name: fiscalYear.name },
      metadata: { action: "close" },
    }).catch((err) =>
      this.logger.error("Failed to write audit log for FiscalYear close", err),
    );
  }

  // ── DELETE ────────────────────────────────────────────────────────────────
  async delete(id: string): Promise<void> {
    const fiscalYear = await this.fiscalYearRepo.findOne({ where: { id } });

    if (!fiscalYear) {
      throw new NotFoundException("Fiscal year not found");
    }

    if (fiscalYear.isActive) {
      throw new BadRequestException("Cannot delete an active fiscal year");
    }

    if (fiscalYear.isClosed) {
      throw new BadRequestException("Cannot delete a closed fiscal year");
    }

    const beforeState = { name: fiscalYear.name, startDateAd: fiscalYear.startDateAd, endDateAd: fiscalYear.endDateAd };

    /**
     * manager.delete() goes through the QueryBuilder path and does NOT fire
     * TypeORM subscriber hooks. We write the audit log explicitly before the
     * transaction so the DELETE action appears in the audit page.
     */
    await this.fiscalYearRepo.manager.transaction(async (manager) => {
      await manager.delete(CurrencyExchangeRate, { fiscalYearId: id });
      await manager.delete(CurrencyFiscalYear, { fiscalYearId: id });
      await manager.delete(FinancialPolicy, { fiscalYearId: id });
      await manager.delete(FiscalYear, { id });
    });

    await this.auditLogService.createLog({
      actionType: AuditActionType.DELETE,
      entityType: "FiscalYear",
      entityId: id,
      beforeState,
    }).catch((err) =>
      this.logger.error("Failed to write audit log for FiscalYear delete", err),
    );

    this.logger.log(`Deleted planned fiscal year: ${fiscalYear.name} (${id})`);
  }

  // ── PLAN (Atomic — auto-detects create vs update by fiscalYearId) ────────
  async planFiscalYear(
    dto: PlanFiscalYearDto,
    userId: string,
  ): Promise<FiscalYear> {
    const { fiscalYearId, name, startDateAd, endDateAd, currencies, policy } =
      dto;

    // 1. Basic date validation
    if (new Date(startDateAd) >= new Date(endDateAd)) {
      throw new BadRequestException("Start date must be before end date");
    }

    const uniqueCurrencyIds = [
      ...new Set(currencies.map((currency) => currency.currencyId)),
    ];
    if (uniqueCurrencyIds.length !== currencies.length) {
      throw new BadRequestException(
        "Duplicate currencies are not allowed in plan payload",
      );
    }

    this.logger.log(
      `Plan FY request received: name=${name}, fiscalYearId=${fiscalYearId ?? "new"}, currencyCount=${currencies.length}`,
    );

    const isUpdate = Boolean(fiscalYearId);

    const fiscalYear = await this.fiscalYearRepo.manager.transaction(async (manager) => {
      const fiscalYearRepository = manager.getRepository(FiscalYear);
      const currencyRepository = manager.getRepository(Currency);

      // 2. Resolve existing FY — only by explicit fiscalYearId (avoid
      //    accidental name/date collisions from BUG FIX #4)
      let existingFy: FiscalYear | null = null;

      if (fiscalYearId) {
        existingFy = await fiscalYearRepository.findOne({
          where: { id: fiscalYearId },
        });

        if (!existingFy) {
          throw new NotFoundException("Fiscal year to update was not found");
        }
      }

      // BUG FIX #4: Removed the fallback name/date matching that could
      // accidentally update a different fiscal year. When fiscalYearId is
      // absent it is always a new creation.

      if (existingFy) {
        if (existingFy.isClosed) {
          throw new BadRequestException(
            "Closed fiscal year cannot be modified",
          );
        }
        // Active FY: allowed to update currencies & policy, but NOT dates/name
      }

      const existingFyId = existingFy?.id;

      // 3. Overlap check (exclude self if updating)
      const overlapQuery = fiscalYearRepository
        .createQueryBuilder("fy")
        .where("(fy.startDateAd <= :end AND fy.endDateAd >= :start)", {
          start: startDateAd,
          end: endDateAd,
        });

      if (existingFyId) {
        overlapQuery.andWhere("fy.id != :id", { id: existingFyId });
      }

      const overlapping = await overlapQuery.getOne();
      if (overlapping) {
        throw new ConflictException(
          `Fiscal year overlaps with existing "${overlapping.name}"`,
        );
      }

      // 4. Validate and normalize currency selection
      const currencyRows = uniqueCurrencyIds.length
        ? await currencyRepository.find({
            where: { id: In(uniqueCurrencyIds) },
          })
        : [];

      if (currencyRows.length !== uniqueCurrencyIds.length) {
        throw new BadRequestException(
          "One or more selected currencies do not exist",
        );
      }

      const baseCurrencyIds = new Set(
        currencyRows
          .filter((currency: any) => currency.isBase)
          .map((currency: any) => currency.id),
      );

      const nonBaseCurrencies = currencies.filter(
        (currency) => !baseCurrencyIds.has(currency.currencyId),
      );

      if (nonBaseCurrencies.length !== currencies.length) {
        this.logger.warn(
          `Base currencies were provided in plan payload and ignored for FY=${name}`,
        );
      }

      let savedFiscalYear: FiscalYear;

      if (existingFyId) {
        // UPDATE existing FY:
        // For active FY — only currencies & policy can change; name/dates are frozen.
        // For planned FY — all fields can be updated.
        if (!existingFy!.isActive) {
          await manager.update(FiscalYear, existingFyId, {
            name,
            startDateAd: new Date(startDateAd),
            endDateAd: new Date(endDateAd),
          });
        }
        savedFiscalYear = await manager.findOneOrFail(FiscalYear, {
          where: { id: existingFyId },
        });

        // Clean old linked data (order matters: rates first, then mappings)
        await manager.delete(CurrencyExchangeRate, {
          fiscalYearId: existingFyId,
        });
        await manager.delete(CurrencyFiscalYear, {
          fiscalYearId: existingFyId,
        });

        // BUG FIX #1 (ROOT CAUSE OF 409): Instead of DELETE + INSERT for
        // FinancialPolicy (which triggers a unique-constraint violation on
        // fiscalYearId inside the transaction), we upsert: update the existing
        // row if it exists, or create a new one if it doesn't.
        const existingPolicy = await manager.findOne(FinancialPolicy, {
          where: { fiscalYearId: existingFyId },
        });

        if (existingPolicy) {
          await manager.update(FinancialPolicy, existingPolicy.id, {
            tdsRate: policy.tdsRate,
            vatRate: policy.vatRate,
            paymentTermsDays: policy.paymentTermsDays,
            defaultCommissionPct: policy.defaultCommissionPct,
          });
        } else {
          const policyEntity = manager.create(FinancialPolicy, {
            fiscalYearId: existingFyId,
            tdsRate: policy.tdsRate,
            vatRate: policy.vatRate,
            paymentTermsDays: policy.paymentTermsDays,
            defaultCommissionPct: policy.defaultCommissionPct,
          });
          await manager.save(policyEntity);
        }

        this.logger.log(
          `Updated planned FY base record: ${savedFiscalYear.name} (${savedFiscalYear.id})`,
        );
      } else {
        // CREATE new FY — manager.save fires afterInsert on the subscriber
        savedFiscalYear = manager.create(FiscalYear, {
          name,
          startDateAd: new Date(startDateAd),
          endDateAd: new Date(endDateAd),
          isActive: false,
          isClosed: false,
        });
        savedFiscalYear = await manager.save(savedFiscalYear);

        // INSERT FinancialPolicy for new FY
        const policyEntity = manager.create(FinancialPolicy, {
          fiscalYearId: savedFiscalYear.id,
          tdsRate: policy.tdsRate,
          vatRate: policy.vatRate,
          paymentTermsDays: policy.paymentTermsDays,
          defaultCommissionPct: policy.defaultCommissionPct,
        });
        await manager.save(policyEntity);

        this.logger.log(
          `Created new planned FY: ${savedFiscalYear.name} (${savedFiscalYear.id})`,
        );
      }

      const fyId = savedFiscalYear.id;

      // Bulk-insert CurrencyFiscalYear mappings (excluding base currency)
      if (nonBaseCurrencies.length > 0) {
        const cfyEntities = nonBaseCurrencies.map((c) =>
          manager.create(CurrencyFiscalYear, {
            fiscalYearId: fyId,
            currencyId: c.currencyId,
            isActive: c.isActive,
          }),
        );
        await manager.save(cfyEntities);

        // Bulk-insert ExchangeRate records (only active, excluding base)
        const rateEntities = nonBaseCurrencies
          .filter((c) => c.isActive && c.rateToNpr > 0)
          .map((c) =>
            manager.create(CurrencyExchangeRate, {
              fiscalYearId: fyId,
              currencyId: c.currencyId,
              rateToNpr: c.rateToNpr,
              createdBy: userId,
            }),
          );
        if (rateEntities.length > 0) {
          await manager.save(rateEntities);
        }
      }

      this.logger.log(
        `Plan FY transaction committed: fyId=${fyId}, currencies=${nonBaseCurrencies.length}`,
      );

      return savedFiscalYear;
    });

    /**
     * Write an explicit audit log for planFiscalYear because the transaction
     * uses manager.update() (QueryBuilder path) which does NOT fire the
     * TypeORM subscriber. The CREATE path fires afterInsert automatically via
     * manager.save(), but we log it explicitly here for a consistent,
     * descriptive entry covering both the FY and its policy/currencies.
     */
    await this.auditLogService.createLog({
      actionType: isUpdate ? AuditActionType.UPDATE : AuditActionType.CREATE,
      entityType: "FiscalYear",
      entityId: fiscalYear.id,
      afterState: {
        name: fiscalYear.name,
        startDateAd: fiscalYear.startDateAd,
        endDateAd: fiscalYear.endDateAd,
        policy,
        currencyCount: currencies.length,
      },
      metadata: { action: "plan", userId },
    }).catch((err) =>
      this.logger.error("Failed to write audit log for FiscalYear plan", err),
    );

    return fiscalYear;
  }
}
