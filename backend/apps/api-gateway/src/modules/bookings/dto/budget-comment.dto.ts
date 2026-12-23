import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class AddBudgetCommentDto {
  @ApiProperty({ description: 'Row or section of the budget the comment is on' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  rowKey!: string;

  @ApiProperty({ description: 'Row name, shown in notifications' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  label!: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  text!: string;
}

export class SetBudgetCommentResolvedDto {
  @ApiProperty()
  @IsBoolean()
  resolved!: boolean;
}