import { IsUUID, IsArray, ArrayNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class AssignRolesDto {
    @ApiProperty({
        description: 'List of role IDs to assign to the user',
        example: ['uuid-of-role-1', 'uuid-of-role-2'],
        type: [String],
    })
    @IsArray()
    @ArrayNotEmpty()
    @IsUUID('4', { each: true })
    roleIds: string[];
}