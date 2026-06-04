import { Repository } from 'typeorm';
import { User } from '../entities/user.entity';
import { UserRole } from '../entities/user-role.entity';
import { Role } from '../entities/role.entity';
export interface CreateUserDto {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    phone?: string;
    roleIds?: string[];
}
export interface UpdateUserDto {
    firstName?: string;
    lastName?: string;
    phone?: string;
    isActive?: boolean;
    roleIds?: string[];
}
export declare class UsersService {
    private readonly userRepository;
    private readonly userRoleRepository;
    private readonly roleRepository;
    constructor(userRepository: Repository<User>, userRoleRepository: Repository<UserRole>, roleRepository: Repository<Role>);
    findAll(): Promise<User[]>;
    findOne(id: string): Promise<User>;
    create(dto: CreateUserDto): Promise<User>;
    update(id: string, dto: UpdateUserDto): Promise<User>;
    delete(id: string): Promise<void>;
    setRoles(userId: string, roleIds: string[], assignedBy?: string): Promise<User>;
    addRoles(userId: string, roleIds: string[], assignedBy?: string): Promise<User>;
    removeRoles(userId: string, roleIds: string[]): Promise<User>;
    getUserRoles(userId: string): Promise<Role[]>;
    private validateRoleIds;
    updateAvatar(id: string, avatarUrl: string): Promise<User>;
    changePassword(id: string, oldPassword: string, newPassword: string): Promise<void>;
    private assignRoles;
}
//# sourceMappingURL=users.service.d.ts.map