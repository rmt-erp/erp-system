import {
    Entity,
    PrimaryGeneratedColumn,
    Column,
    CreateDateColumn,
    UpdateDateColumn,
    OneToMany,
    ManyToOne,
    JoinColumn,
    DeleteDateColumn,
} from 'typeorm';
import { Exclude } from 'class-transformer';
import { UserRole } from './user-role.entity';
// Department lives in the api-gateway app (Settings → Departments), not in
// this lib. Imported directly (not via DepartmentsModule) to avoid a
// circular dependency — same pattern already used for the inventory
// lookup entities below in auth.module.ts / permission-seeder.service.ts.
import { Department } from '../../../../apps/api-gateway/src/modules/departments/entities/department.entity';

@Entity({ name: 'users', schema: 'auth_schema' })
export class User {
    @PrimaryGeneratedColumn('uuid')
    id: string;

    @Column({ unique: true })
    email: string;

    @Column({ name: 'password_hash' })
    @Exclude()
    passwordHash: string;

    @Column({ name: 'first_name' })
    firstName: string;

    @Column({ name: 'last_name' })
    lastName: string;

    @Column({ type: 'varchar', nullable: true })
    phone: string;

    @Column({ name: 'avatar_url', type: 'varchar', nullable: true })
    avatarUrl: string;

    @Column({ name: 'is_active', default: true })
    isActive: boolean;

    @Column({ name: 'department_id', type: 'uuid', nullable: true })
    departmentId: string | null;

    @ManyToOne(() => Department, { nullable: true, onDelete: 'SET NULL' })
    @JoinColumn({ name: 'department_id' })
    department: Department | null;

    @Column({ name: 'is_email_verified', default: false })
    isEmailVerified: boolean;

    @Column({ name: 'email_verification_token', type: 'varchar', nullable: true })
    @Exclude()
    emailVerificationToken: string | null;

    @Column({ name: 'password_reset_token', type: 'varchar', nullable: true })
    @Exclude()
    passwordResetToken: string | null;

    @Column({ name: 'password_reset_expiry', type: 'timestamptz', nullable: true })
    @Exclude()
    passwordResetExpiry: Date | null;

    @Column({ name: 'last_login_at', type: 'timestamptz', nullable: true })
    lastLoginAt: Date;

    @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
    createdAt: Date;

    @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
    updatedAt: Date;

    @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
    deletedAt: Date;

    @OneToMany(() => UserRole,(userRole: any) => userRole.user)
    userRoles: UserRole[];

    // Virtual properties
    get fullName(): string {
        return `${this.firstName} ${this.lastName}`;
    }
}