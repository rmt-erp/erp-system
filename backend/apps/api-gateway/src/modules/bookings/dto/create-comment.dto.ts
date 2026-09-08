import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateCommentDto {
  @ApiProperty({ description: 'Comment text', example: 'Vendor confirmed availability by phone — PO to follow.' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  message: string;
}