import { UsersService, CreateUserDto, UpdateUserDto } from '../services/users.service';
import { AssignRolesDto } from '../dto/roles.dto';
export declare class UsersController {
    private readonly usersService;
    constructor(usersService: UsersService);
    findAll(): Promise<import("..").User[]>;
    getMe(userId: string): Promise<import("..").User>;
    findOne(id: string): Promise<import("..").User>;
    create(dto: CreateUserDto): Promise<import("..").User>;
    update(id: string, dto: UpdateUserDto): Promise<import("..").User>;
    delete(id: string): Promise<void>;
    getUserRoles(id: string): Promise<import("..").Role[]>;
    setRoles(id: string, dto: AssignRolesDto, assignedBy: string): Promise<import("..").User>;
    addRoles(id: string, dto: AssignRolesDto, assignedBy: string): Promise<import("..").User>;
    removeRoles(id: string, dto: AssignRolesDto): Promise<import("..").User>;
    changePassword(userId: string, body: {
        oldPassword: string;
        newPassword: string;
    }): Promise<void>;
}
//# sourceMappingURL=users.controller.d.ts.map