import { IsEmail, IsString, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class SaveGmailCredentialDto {
  @ApiProperty({ description: 'Your own Gmail address — this is what recipients will see as "From".' })
  @IsEmail({}, { message: 'Enter a valid Gmail address' })
  gmailAddress: string;

  @ApiProperty({
    description:
      'A Gmail App Password (Google Account → Security → App Passwords), not your normal Gmail login ' +
      'password. Google shows it as 16 characters, sometimes grouped with spaces ("abcd efgh ijkl mnop") — ' +
      'either format is fine, spaces are stripped before it is stored.',
  })
  @IsString()
  @MinLength(16, { message: 'That does not look like a Gmail App Password (should be 16 characters)' })
  appPassword: string;
}
