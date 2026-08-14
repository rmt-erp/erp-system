import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Department } from './entities/department.entity';
import { CreateDepartmentDto } from './dto/create-department.dto';
import { UpdateDepartmentDto } from './dto/update-department.dto';

/** Pre-generated on first read so every fresh install starts with a baseline. */
const DEFAULT_DEPARTMENTS: { name: string; code: string; color: string }[] = [
  { name: 'Transport', code: 'TRANSPORT', color: '#2563eb' },
  { name: 'Ticketing', code: 'TICKETING', color: '#7c3aed' },
  { name: 'Hotel', code: 'HOTEL', color: '#059669' },
  { name: 'Permit', code: 'PERMIT', color: '#d97706' },
];

function slugToCode(name: string): string {
  return name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30);
}

@Injectable()
export class DepartmentsService {
  constructor(
    @InjectRepository(Department)
    private readonly repo: Repository<Department>,
    // Used only for the best-effort "is this department still in use"
    // check in remove() — raw SQL against auth_schema.users so this module
    // never needs a hard TypeORM dependency on the User entity (which
    // lives in the separate @app/auth library).
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /** Seeds Transport / Ticketing / Hotel / Permit exactly once, the first time anyone reads the list. */
  private async seedDefaultsIfEmpty(): Promise<void> {
    const count = await this.repo.count();
    if (count > 0) return;

    await this.repo.save(
      DEFAULT_DEPARTMENTS.map((d) =>
        this.repo.create({ ...d, isDefault: true, isActive: true }),
      ),
    );
  }

  async findAll(): Promise<Department[]> {
    await this.seedDefaultsIfEmpty();
    return this.repo.find({
      order: { isDefault: 'DESC', name: 'ASC' },
    });
  }

  async findOne(id: string): Promise<Department> {
    const dept = await this.repo.findOne({ where: { id } });
    if (!dept) throw new NotFoundException('Department not found');
    return dept;
  }

  async create(dto: CreateDepartmentDto): Promise<Department> {
    const code = (dto.code?.trim() || slugToCode(dto.name)).toUpperCase();

    const existing = await this.repo.findOne({
      where: [{ name: dto.name.trim() }, { code }],
    });
    if (existing) {
      throw new ConflictException(
        'A department with that name or code already exists',
      );
    }

    const dept = this.repo.create({
      name: dto.name.trim(),
      code,
      description: dto.description ?? null,
      color: dto.color ?? null,
      isActive: dto.isActive ?? true,
      isDefault: false,
    });
    return this.repo.save(dept);
  }

  async update(id: string, dto: UpdateDepartmentDto): Promise<Department> {
    const dept = await this.findOne(id);

    if (dto.name !== undefined) dept.name = dto.name.trim();
    if (dto.code !== undefined) dept.code = dto.code.trim().toUpperCase();
    if (dto.description !== undefined) dept.description = dto.description;
    if (dto.color !== undefined) dept.color = dto.color;
    if (dto.isActive !== undefined) dept.isActive = dto.isActive;

    try {
      return await this.repo.save(dept);
    } catch (e: any) {
      if (e?.code === '23505') {
        throw new ConflictException(
          'A department with that name or code already exists',
        );
      }
      throw e;
    }
  }

  async remove(id: string): Promise<void> {
    const dept = await this.findOne(id);

    if (dept.isDefault) {
      throw new BadRequestException(
        `"${dept.name}" is a default department and cannot be deleted. You can rename or deactivate it instead.`,
      );
    }

    const usersInDept = await this.countUsersInDepartment(id);
    if (usersInDept > 0) {
      throw new BadRequestException(
        `"${dept.name}" still has ${usersInDept} user(s) assigned. Reassign them before deleting this department.`,
      );
    }

    await this.repo.softDelete(id);
  }

  /**
   * Best-effort count of users referencing this department. Raw SQL on
   * purpose — this module doesn't (and shouldn't) import the User entity
   * from @app/auth. If the `department_id` column hasn't been added to
   * `auth_schema.users` yet (see DEPARTMENT_USER_INTEGRATION.md), this
   * quietly returns 0 rather than failing delete requests.
   */
  private async countUsersInDepartment(departmentId: string): Promise<number> {
    try {
      const rows: { count: string }[] = await this.dataSource.query(
        `SELECT COUNT(*)::int AS count FROM auth_schema.users WHERE department_id = $1 AND deleted_at IS NULL`,
        [departmentId],
      );
      return Number(rows?.[0]?.count ?? 0);
    } catch {
      return 0;
    }
  }
}