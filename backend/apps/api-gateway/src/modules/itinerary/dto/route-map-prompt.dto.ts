import { IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

/** Body of "Generate with new prompt" for the Trip Summary route map (edited prompt text). */
export class RouteMapPromptDto {
  @ApiProperty({ description: 'The route-map prompt, as edited by the office.', maxLength: 14000 })
  @IsString()
  @MaxLength(14000)
  prompt: string;
}