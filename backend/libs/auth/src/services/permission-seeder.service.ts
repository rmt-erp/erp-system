import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';
import * as bcrypt from 'bcrypt';
import { Role } from '../entities/role.entity';
import { Permission } from '../entities/permission.entity';
import { RolePermission } from '../entities/role-permission.entity';
import { User } from '../entities/user.entity';
import { UserRole } from '../entities/user-role.entity';
import {
  VendorCategory,
  RoomType,
  VehicleType,
  MealPlanCode,
} from '../../../../apps/api-gateway/src/modules/inventory/entities/inventory.entity';

// ── Lazy entity imports — NOT registered in AuthModule to avoid circular deps.
// These entities are already registered by SettingsModule (loaded via AppModule).
// We access them at runtime through the shared DataSource.
import { FiscalYear }           from '../../../../libs/settings/src/fiscalYear/entities/fiscal-year.entity';
import { AccountingPeriod, PeriodStatus } from '../../../../libs/settings/src/fiscalYear/entities/accounting-period.entity';
import { Currency }             from '../../../../libs/settings/src/currency/entities/currency.entity';
import { CurrencyFiscalYear }   from '../../../../libs/settings/src/currency/entities/currency-fiscal-year.entity';
import { CurrencyExchangeRate } from '../../../../libs/settings/src/currency/entities/exchange-rate.entity';

// ── Interfaces ────────────────────────────────────────────────────────────────

interface PermissionConfig {
  name: string;
  displayName: string;
  module: string;
  action: string;
}

interface RoleConfig {
  name: string;
  displayName: string;
  description: string;
  isSystem: boolean;
  permissions: string[] | '*';
}

interface PermissionsYaml {
  permissions: PermissionConfig[];
  roles: RoleConfig[];
}

// ── Inventory seed data ───────────────────────────────────────────────────────

const VENDOR_CATEGORY_SEEDS = [
  { name: 'Hotel / Lodge',    sortOrder: 0 },
  { name: 'Transport',        sortOrder: 1 },
  { name: 'Airline',          sortOrder: 2 },
  { name: 'Guide / Staff',    sortOrder: 3 },
  { name: 'DMC / Receptive',  sortOrder: 4 },
  { name: 'Activity',         sortOrder: 5 },
  { name: 'Miscellaneous',    sortOrder: 6 },
];

const ROOM_TYPE_SEEDS = [
  { name: 'Single',  sortOrder: 0 },
  { name: 'Double',  sortOrder: 1 },
  { name: 'Twin',    sortOrder: 2 },
  { name: 'Triple',  sortOrder: 3 },
  { name: 'Family',  sortOrder: 4 },
  { name: 'Suite',   sortOrder: 5 },
  { name: 'FOC',     sortOrder: 6 },
];

const VEHICLE_TYPE_SEEDS = [
  { name: 'Car (1-3 Pax)',       sortOrder: 0 },
  { name: 'Van (4-7 Pax)',       sortOrder: 1 },
  { name: 'Hi-Ace (7-12 Pax)',   sortOrder: 2 },
  { name: 'Coaster (14-20 Pax)', sortOrder: 3 },
  { name: 'Bus (28+ Pax)',       sortOrder: 4 },
  { name: '4WD',                 sortOrder: 5 },
  { name: 'Helicopter',          sortOrder: 6 },
];

const MEAL_PLAN_SEEDS = [
  { code: 'BB', name: 'Bed & Breakfast', sortOrder: 0 },
  { code: 'HB', name: 'Half Board',      sortOrder: 1 },
  { code: 'FB', name: 'Full Board',      sortOrder: 2 },
  { code: 'AI', name: 'All Inclusive',   sortOrder: 3 },
  { code: 'RO', name: 'Room Only',       sortOrder: 4 },
];

// ── Currency seed data ────────────────────────────────────────────────────────
const USD_RATE_FALLBACK = 135.00; // NPR per 1 USD — updated via live fetch at runtime

const CURRENCY_SEEDS: Array<{
  code: string;
  name: string;
  isBase: boolean;
  fallbackRateToNpr: number;
}> = [
  { code: 'NPR', name: 'Nepalese Rupee', isBase: true,  fallbackRateToNpr: 1              },
  { code: 'USD', name: 'US Dollar',      isBase: false, fallbackRateToNpr: USD_RATE_FALLBACK },
  { code: 'EUR', name: 'Euro',           isBase: false, fallbackRateToNpr: 147.00          },
  { code: 'GBP', name: 'British Pound',  isBase: false, fallbackRateToNpr: 172.00          },
  { code: 'INR', name: 'Indian Rupee',   isBase: false, fallbackRateToNpr: 1.60            },
];

// ── Additional admin seed data ────────────────────────────────────────────────
// These accounts are all granted the `super_admin` role, so they carry the exact
// same full-access privileges as the primary superadmin — only the login
// identity differs (useful for department-specific audit trails).

interface AdditionalAdminSeed {
  label: string;
  email: string;
  password: string;
  firstName: string;
  lastName: string;
}

const ADDITIONAL_ADMIN_SEEDS: AdditionalAdminSeed[] = [
  {
    label:     'Transport Admin',
    email:     'transportadmin@erp.local',
    password:  'transport@123',
    firstName: 'Transport',
    lastName:  'Admin',
  },
  {
    label:     'Reservation Admin',
    email:     'reservationadmin@erp.local',
    password:  'reservation@123',
    firstName: 'Reservation',
    lastName:  'Admin',
  },
  {
    label:     'Ticketing Admin',
    email:     'ticketingadmin@erp.local',
    password:  'ticketing@123',
    firstName: 'Ticketing',
    lastName:  'Admin',
  },
  {
    label:     'Sales Admin',
    email:     'salesadmin@erp.local',
    password:  'sales@123',
    firstName: 'Sales',
    lastName:  'Admin',
  },
];

// ── Fiscal year helpers ───────────────────────────────────────────────────────

function currentNepaliADFiscalYear(): { name: string; startDateAd: Date; endDateAd: Date } {
  const today = new Date();
  const year  = today.getFullYear();
  const month = today.getMonth() + 1;
  const day   = today.getDate();

  // Nepali FY starts ~July 16; before that date we are still in the previous FY
  const fyStartYear = month < 7 || (month === 7 && day < 16) ? year - 1 : year;
  const bsStart     = fyStartYear + 56; // approximate BS year
  const bsEnd       = bsStart + 1;

  return {
    name:        `FY ${bsStart}/${String(bsEnd).slice(-2)}`,
    startDateAd: new Date(`${fyStartYear}-07-16`),
    endDateAd:   new Date(`${fyStartYear + 1}-07-15`),
  };
}

function generateAccountingPeriods(
  fiscalYearId: string,
  startDateAd: Date,
): Array<{ fiscalYearId: string; name: string; startDate: Date; endDate: Date; status: PeriodStatus }> {
  const monthNames = [
    'Shrawan', 'Bhadra', 'Ashwin',  'Kartik',
    'Mangsir', 'Poush',  'Magh',    'Falgun',
    'Chaitra', 'Baisakh','Jestha',  'Ashadh',
  ];

  const periods: Array<{ fiscalYearId: string; name: string; startDate: Date; endDate: Date; status: PeriodStatus }> = [];
  let current = new Date(startDateAd);

  for (let i = 0; i < 12; i++) {
    const periodStart = new Date(current);
    const next        = new Date(current);
    next.setMonth(next.getMonth() + 1);

    const periodEnd = i === 11
      ? new Date(next.getFullYear(), next.getMonth(), next.getDate() - 1)
      : new Date(next.getTime() - 86_400_000);

    periods.push({
      fiscalYearId,
      name:      `${monthNames[i]} (${periodStart.toLocaleString('en', { month: 'short' })} ${periodStart.getFullYear()})`,
      startDate: periodStart,
      endDate:   periodEnd,
      status:    PeriodStatus.OPEN,
    });

    current = next;
  }

  return periods;
}

async function fetchLiveUsdToNprRate(logger: Logger): Promise<number> {
  try {
    const res = await fetch(
      'https://api.exchangerate.host/latest?base=USD&symbols=NPR',
      { signal: AbortSignal.timeout(6_000) },
    );

    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const json = await res.json() as { rates?: { NPR?: number } };
    const rate  = json?.rates?.NPR;

    if (typeof rate === 'number' && rate > 0) {
      logger.log(`  🌐  Live USD→NPR rate fetched: ${rate.toFixed(4)}`);
      return rate;
    }
    throw new Error('Rate missing from API response');
  } catch (err: any) {
    logger.warn(`  ⚠️   Could not fetch live USD rate (${err?.message ?? err}). Using fallback: ${USD_RATE_FALLBACK}`);
    return USD_RATE_FALLBACK;
  }
}

// ── Service ───────────────────────────────────────────────────────────────────

@Injectable()
export class PermissionSeederService {
  private readonly logger = new Logger(PermissionSeederService.name);

  constructor(
    // ── Auth entities — registered in AuthModule ──────────────────────────────
    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,
    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,
    @InjectRepository(RolePermission)
    private readonly rolePermissionRepository: Repository<RolePermission>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(UserRole)
    private readonly userRoleRepository: Repository<UserRole>,
    // ── Inventory entities — registered in AuthModule ─────────────────────────
    @InjectRepository(VendorCategory)
    private readonly vendorCategoryRepository: Repository<VendorCategory>,
    @InjectRepository(RoomType)
    private readonly roomTypeRepository: Repository<RoomType>,
    @InjectRepository(VehicleType)
    private readonly vehicleTypeRepository: Repository<VehicleType>,
    @InjectRepository(MealPlanCode)
    private readonly mealPlanCodeRepository: Repository<MealPlanCode>,
    private readonly dataSource: DataSource,
  ) {}

  // ── Lazy repo accessors ───────────────────────────────────────────────────

  private get fiscalYearRepo()         { return this.dataSource.getRepository(FiscalYear); }
  private get accountingPeriodRepo()   { return this.dataSource.getRepository(AccountingPeriod); }
  private get currencyRepo()           { return this.dataSource.getRepository(Currency); }
  private get currencyFiscalYearRepo() { return this.dataSource.getRepository(CurrencyFiscalYear); }
  private get exchangeRateRepo()       { return this.dataSource.getRepository(CurrencyExchangeRate); }

  // ── Permissions & Roles ────────────────────────────────────────────────────

  async seedFromYaml(): Promise<void> {
    const configPath = path.join(process.cwd(), 'config', 'permissions.yml');

    if (!fs.existsSync(configPath)) {
      this.logger.error(`Config file not found: ${configPath}`);
      return;
    }

    const fileContent = fs.readFileSync(configPath, 'utf8');
    const config      = yaml.load(fileContent) as PermissionsYaml;

    this.logger.log('Seeding permissions...');
    await this.seedPermissions(config.permissions);

    this.logger.log('Seeding roles...');
    await this.seedRoles(config.roles);

    this.logger.log('Permission seeding completed!');
  }

  private async seedPermissions(permissions: PermissionConfig[]): Promise<void> {
    for (const perm of permissions) {
      const existing = await this.permissionRepository.findOne({ where: { name: perm.name } });

      if (existing) {
        await this.permissionRepository.update(existing.id, {
          displayName: perm.displayName,
          module:      perm.module,
          action:      perm.action,
        });
      } else {
        await this.permissionRepository.save({
          name: perm.name, displayName: perm.displayName, module: perm.module, action: perm.action,
        });
      }
    }
    this.logger.log(`Processed ${permissions.length} permissions`);
  }

  private async seedRoles(roles: RoleConfig[]): Promise<void> {
    const allPermissions = await this.permissionRepository.find();

    for (const roleConfig of roles) {
      let role = await this.roleRepository.findOne({ where: { name: roleConfig.name } });
      const isExistingRole = !!role;

      if (role) {
        await this.roleRepository.update(role.id, {
          displayName: roleConfig.displayName,
          description: roleConfig.description,
          isSystem:    roleConfig.isSystem,
        });
      } else {
        role = await this.roleRepository.save({
          name:        roleConfig.name,
          displayName: roleConfig.displayName,
          description: roleConfig.description,
          isSystem:    roleConfig.isSystem,
        });
      }

      if (!isExistingRole) {
        const permissionsToAssign = this.resolvePermissions(roleConfig.permissions, allPermissions);
        for (const perm of permissionsToAssign) {
          await this.rolePermissionRepository.save({ roleId: role!.id, permissionId: perm.id });
        }
        this.logger.log(`Role "${roleConfig.name}" created with ${permissionsToAssign.length} default permissions`);
      } else if (roleConfig.isSystem) {
        // System roles (super_admin, admin, sales_manager, ...) are fully
        // config-driven — config/permissions.yml is the single source of
        // truth for what they're allowed to do. The branch below used to
        // stop at "permissions preserved" for every already-existing role,
        // which meant a permission added to a system role in the yaml
        // AFTER that role's row was first created (e.g. `itinerary.unlock`
        // being added to `admin` so Admin users can Verify & Lock/Unlock
        // itineraries, not just Super Admin) never actually reached
        // existing installs — re-running the seeder kept "preserving"
        // the stale, pre-change permission set forever. Super Admin
        // appeared unaffected only because PermissionsGuard/canUnlockItinerary
        // special-case `super_admin` and bypass the DB permission check
        // entirely; every other system role genuinely depends on this
        // table being kept in sync.
        //
        // Fix: for system roles, add any permission the config now grants
        // that isn't already linked yet. Nothing is ever removed here —
        // an admin who manually granted a system role some extra
        // permission via the Roles UI keeps it — this only fills in gaps
        // between the yaml and the DB.
        const desiredPermissions = this.resolvePermissions(roleConfig.permissions, allPermissions);
        const existingRolePermissions = await this.rolePermissionRepository.find({ where: { roleId: role!.id } });
        const existingPermissionIds = new Set(existingRolePermissions.map((rp) => rp.permissionId));
        const missingPermissions = desiredPermissions.filter((p) => !existingPermissionIds.has(p.id));

        if (missingPermissions.length > 0) {
          for (const perm of missingPermissions) {
            await this.rolePermissionRepository.save({ roleId: role!.id, permissionId: perm.id });
          }
          this.logger.log(
            `Role "${roleConfig.name}" — synced ${missingPermissions.length} new permission(s) from config: ` +
            missingPermissions.map((p) => p.name).join(', '),
          );
        } else {
          this.logger.log(`Role "${roleConfig.name}" already exists — metadata updated, permissions already in sync`);
        }
      } else {
        // Custom (non-system) roles are hand-tuned by a Super Admin through
        // the Roles UI, so seeding intentionally never touches their
        // permissions — only their metadata.
        this.logger.log(`Role "${roleConfig.name}" already exists — metadata updated, permissions preserved (custom role)`);
      }
    }
  }

  private resolvePermissions(permissionConfig: string[] | '*', allPermissions: Permission[]): Permission[] {
    if (permissionConfig === '*') return allPermissions;

    const resolved: Permission[] = [];
    for (const pattern of permissionConfig) {
      if (pattern.endsWith('.*')) {
        const prefix = pattern.slice(0, -2);
        resolved.push(...allPermissions.filter((p) => p.name.startsWith(prefix + '.')));
      } else if (pattern.includes('*.')) {
        const [module, , action] = pattern.split('.');
        resolved.push(...allPermissions.filter((p) => p.module === module && p.action === action));
      } else {
        const match = allPermissions.find((p) => p.name === pattern);
        if (match) resolved.push(match);
      }
    }

    return [...new Map(resolved.map((p) => [p.id, p])).values()];
  }

  // ── Inventory Lookup Tables ────────────────────────────────────────────────

  async seedInventoryCategories(): Promise<void> {
    this.logger.log('─── Inventory Lookup Seeding ─────────────────────────');
    await this.seedSimpleList('Vendor Categories', this.vendorCategoryRepository, VENDOR_CATEGORY_SEEDS);
    await this.seedSimpleList('Room Types',        this.roomTypeRepository,        ROOM_TYPE_SEEDS);
    await this.seedSimpleList('Vehicle Types',     this.vehicleTypeRepository,     VEHICLE_TYPE_SEEDS);
    await this.seedMealPlanCodes();
    this.logger.log('─── Inventory Lookup Seeding Complete ────────────────');
  }

  private async seedSimpleList(
    label: string,
    repo: Repository<any>,
    seeds: Array<{ name: string; sortOrder: number }>,
  ): Promise<void> {
    let created = 0;
    let skipped = 0;

    for (const seed of seeds) {
      const existing = await repo.findOne({ where: { name: seed.name }, withDeleted: true });

      if (existing) {
        if (existing.deletedAt) {
          await repo.restore(existing.id);
          await repo.update(existing.id, { sortOrder: seed.sortOrder, isActive: true });
          this.logger.log(`  ♻️   [${label}] Restored: ${seed.name}`);
          created++;
        } else {
          skipped++;
        }
        continue;
      }

      await repo.save(repo.create({ name: seed.name, sortOrder: seed.sortOrder, isActive: true }));
      this.logger.log(`  ✅  [${label}] Created: ${seed.name}`);
      created++;
    }

    this.logger.log(`  📋  ${label} — created/restored: ${created}, skipped: ${skipped}`);
  }

  private async seedMealPlanCodes(): Promise<void> {
    let created = 0;
    let skipped = 0;

    for (const seed of MEAL_PLAN_SEEDS) {
      const existing = await this.mealPlanCodeRepository.findOne({ where: { code: seed.code }, withDeleted: true });

      if (existing) {
        if (existing.deletedAt) {
          await this.mealPlanCodeRepository.restore(existing.id);
          await this.mealPlanCodeRepository.update(existing.id, { name: seed.name, sortOrder: seed.sortOrder, isActive: true });
          this.logger.log(`  ♻️   [Meal Plans] Restored: ${seed.code} — ${seed.name}`);
          created++;
        } else {
          skipped++;
        }
        continue;
      }

      await this.mealPlanCodeRepository.save(
        this.mealPlanCodeRepository.create({ code: seed.code, name: seed.name, sortOrder: seed.sortOrder, isActive: true }),
      );
      this.logger.log(`  ✅  [Meal Plans] Created: ${seed.code} — ${seed.name}`);
      created++;
    }

    this.logger.log(`  📋  Meal Plan Codes — created/restored: ${created}, skipped: ${skipped}`);
  }

  // ── Fiscal Year & Currency ─────────────────────────────────────────────────

  /**
   * Seeds the current Nepali fiscal year + 12 accounting periods,
   * core currencies (NPR base, USD, EUR, GBP, INR), and exchange rates.
   *
   * USD rate is fetched live from exchangerate.host; others use safe fallbacks.
   * Fully idempotent — safe to run on every deploy.
   *
   * Repositories are accessed via DataSource (not @InjectRepository) to avoid
   * creating a circular dependency between AuthModule and SettingsModule.
   */
  async seedFiscalYearAndCurrency(): Promise<void> {
    this.logger.log('─── Fiscal Year & Currency Seeding ───────────────────');

    // ── 1. Fiscal Year ───────────────────────────────────────────────────────
    const fy = currentNepaliADFiscalYear();
    let fiscalYear = await this.fiscalYearRepo.findOne({ where: { name: fy.name } });

    if (fiscalYear) {
      this.logger.log(`  ⏭️   Fiscal Year "${fiscalYear.name}" already exists — skipping`);
    } else {
      fiscalYear = await this.fiscalYearRepo.save(
        this.fiscalYearRepo.create({
          name:        fy.name,
          startDateAd: fy.startDateAd,
          endDateAd:   fy.endDateAd,
          isActive:    true,
          isClosed:    false,
        }),
      );
      this.logger.log(
        `  ✅  Fiscal Year created: ${fiscalYear.name} ` +
        `(${fy.startDateAd.toISOString().slice(0, 10)} → ${fy.endDateAd.toISOString().slice(0, 10)})`,
      );

      // ── 2. Accounting Periods ──────────────────────────────────────────────
      const periods = generateAccountingPeriods(fiscalYear.id, fy.startDateAd);
      for (const p of periods) {
        await this.accountingPeriodRepo.save(this.accountingPeriodRepo.create(p));
      }
      this.logger.log(`  ✅  ${periods.length} accounting periods created for ${fiscalYear.name}`);
    }

    // ── 3. Currencies ────────────────────────────────────────────────────────
    this.logger.log('  💱  Seeding currencies…');
    const currencyMap = new Map<string, Currency>();

    for (const seed of CURRENCY_SEEDS) {
      let currency = await this.currencyRepo.findOne({ where: { code: seed.code } });

      if (!currency) {
        currency = await this.currencyRepo.save(
          this.currencyRepo.create({ code: seed.code, name: seed.name, isBase: seed.isBase, isActive: true }),
        );
        this.logger.log(`  ✅  Currency created: ${seed.code} — ${seed.name}${seed.isBase ? ' (base)' : ''}`);
      } else {
        this.logger.log(`  ⏭️   Currency "${seed.code}" already exists — skipping`);
      }

      currencyMap.set(seed.code, currency);
    }

    // ── 4. Live USD→NPR rate ─────────────────────────────────────────────────
    const liveUsdRate = await fetchLiveUsdToNprRate(this.logger);
    const rateMap     = new Map(CURRENCY_SEEDS.map((s) => [s.code, s.fallbackRateToNpr]));
    rateMap.set('USD', liveUsdRate);

    // ── 5. Resolve createdBy — use superadmin ID if already seeded ───────────
    const PLACEHOLDER_UUID = '00000000-0000-0000-0000-000000000001';
    let systemUserId = PLACEHOLDER_UUID;

    const saRole = await this.roleRepository.findOne({ where: { name: 'super_admin' } });
    if (saRole) {
      const saAssignment = await this.userRoleRepository.findOne({
        where: { roleId: saRole.id }, relations: ['user'],
      });
      if (saAssignment?.user?.id) systemUserId = saAssignment.user.id;
    }

    // ── 6. CurrencyFiscalYear links + ExchangeRate rows ──────────────────────
    for (const seed of CURRENCY_SEEDS) {
      const currency = currencyMap.get(seed.code);
      if (!currency) continue;

      const existingCfy = await this.currencyFiscalYearRepo.findOne({
        where: { currencyId: currency.id, fiscalYearId: fiscalYear.id },
      });

      if (!existingCfy) {
        await this.currencyFiscalYearRepo.save(
          this.currencyFiscalYearRepo.create({ currencyId: currency.id, fiscalYearId: fiscalYear.id, isActive: true }),
        );
        this.logger.log(`  ✅  Linked: ${seed.code} → ${fiscalYear.name}`);
      } else {
        this.logger.log(`  ⏭️   Link "${seed.code}/${fiscalYear.name}" already exists`);
      }

      if (seed.isBase) continue; // NPR has no exchange rate row (it IS the base)

      const existingRate = await this.exchangeRateRepo.findOne({
        where: { currencyId: currency.id, fiscalYearId: fiscalYear.id },
      });

      if (!existingRate) {
        const rate = rateMap.get(seed.code) ?? seed.fallbackRateToNpr;
        await this.exchangeRateRepo.save(
          this.exchangeRateRepo.create({
            currencyId:   currency.id,
            fiscalYearId: fiscalYear.id,
            rateToNpr:    rate,
            createdBy:    systemUserId,
            updatedBy:    null,
          }),
        );
        this.logger.log(
          `  ✅  Rate seeded: 1 ${seed.code} = ${rate.toFixed(4)} NPR` +
          (seed.code === 'USD' ? ' (live)' : ' (fallback)'),
        );
      } else {
        this.logger.log(`  ⏭️   Rate ${seed.code}/${fiscalYear.name} already exists — skipping`);
      }
    }

    this.logger.log('─── Fiscal Year & Currency Seeding Complete ──────────');
  }

  // ── Superadmin ─────────────────────────────────────────────────────────────

  async seedSuperAdmin(): Promise<void> {
    this.logger.log('─── Superadmin Seeding ───────────────────────────────');

    const superAdminRole = await this.roleRepository.findOne({ where: { name: 'super_admin' } });

    if (!superAdminRole) {
      this.logger.error('❌  super_admin role not found. Run permission seeding first (seedFromYaml).');
      return;
    }

    const existingAssignment = await this.userRoleRepository.findOne({
      where: { roleId: superAdminRole.id }, relations: ['user'],
    });

    if (existingAssignment) {
      this.logger.warn(`⚠️   Superadmin already exists (email: ${existingAssignment.user?.email ?? '(unknown)'}). Skipping creation.`);
      return;
    }

    const email     = (process.env.SUPERADMIN_EMAIL      || 'superadmin@erp.local').trim();
    const password  = (process.env.SUPERADMIN_PASSWORD    || 'ChangeMe@1234!').trim();
    const firstName = (process.env.SUPERADMIN_FIRST_NAME  || 'Super').trim();
    const lastName  = (process.env.SUPERADMIN_LAST_NAME   || 'Admin').trim();

    this.logger.log(`Creating superadmin: ${email}`);

    const emailConflict = await this.userRepository.findOne({ where: { email } });
    if (emailConflict) {
      this.logger.error(
        `❌  A user with email "${email}" already exists but has no super_admin role. ` +
        'Resolve the conflict manually or set a different SUPERADMIN_EMAIL.',
      );
      return;
    }

    const passwordHash   = await bcrypt.hash(password, 12);
    const superAdminUser = this.userRepository.create({
      email, passwordHash, firstName, lastName,
      isActive: true, isEmailVerified: true,
      emailVerificationToken: null, passwordResetToken: null, passwordResetExpiry: null,
    });

    const savedUser = await this.userRepository.save(superAdminUser);
    await this.userRoleRepository.save(
      this.userRoleRepository.create({ userId: savedUser.id, roleId: superAdminRole.id, assignedBy: savedUser.id }),
    );

    const totalPermissions = await this.permissionRepository.count();

    this.logger.log('═══════════════════════════════════════════════════════');
    this.logger.log('  ✅  Superadmin user created successfully!');
    this.logger.log(`  📧  Email    : ${email}`);
    this.logger.log(`  🔑  Password : ${'*'.repeat(password.length)}  (set via SUPERADMIN_PASSWORD env var)`);
    this.logger.log(`  👤  Name     : ${firstName} ${lastName}`);
    this.logger.log(`  🎭  Role     : super_admin  →  ${totalPermissions} permissions (full access)`);
    this.logger.log('  ⚠️   IMPORTANT: Change the default password after first login!');
    this.logger.log('═══════════════════════════════════════════════════════');
  }

  // ── Additional full-privilege admins (Transport / Reservation / Ticketing) ──

  /**
   * Seeds the Transport Admin, Reservation Admin, and Ticketing Admin users.
   * Each is assigned the `super_admin` role, so each has the exact same full
   * system privileges as the primary superadmin — just a distinct login.
   *
   * Fully idempotent — safe to run on every deploy. Existing emails are
   * skipped (never overwritten).
   */
  async seedAdditionalAdmins(): Promise<void> {
    this.logger.log('─── Additional Admin Seeding (Transport / Reservation / Ticketing) ───');

    const superAdminRole = await this.roleRepository.findOne({ where: { name: 'super_admin' } });

    if (!superAdminRole) {
      this.logger.error('❌  super_admin role not found. Run permission seeding first (seedFromYaml).');
      return;
    }

    for (const admin of ADDITIONAL_ADMIN_SEEDS) {
      const existingUser = await this.userRepository.findOne({ where: { email: admin.email } });

      if (existingUser) {
        this.logger.warn(`⚠️   ${admin.label} (${admin.email}) already exists — skipping.`);
        continue;
      }

      const passwordHash = await bcrypt.hash(admin.password, 12);
      const newUser = this.userRepository.create({
        email:          admin.email,
        passwordHash,
        firstName:      admin.firstName,
        lastName:       admin.lastName,
        isActive:       true,
        isEmailVerified: true,
        emailVerificationToken: null,
        passwordResetToken:     null,
        passwordResetExpiry:    null,
      });

      const savedUser = await this.userRepository.save(newUser);
      await this.userRoleRepository.save(
        this.userRoleRepository.create({
          userId:     savedUser.id,
          roleId:     superAdminRole.id,
          assignedBy: savedUser.id,
        }),
      );

      this.logger.log(`  ✅  ${admin.label} created: ${admin.email}  →  role: super_admin (full access)`);
    }

    this.logger.log('─── Additional Admin Seeding Complete ────────────────────────────────');
  }
}