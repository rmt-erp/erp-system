import { IsArray, IsBoolean, IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

/** Body of POST /bookings/:id/send-agent-email. Everything is optional — by default it goes to the booking's agent. */
export class SendBookingAgentEmailDto {
  @ApiPropertyOptional({ type: [String], description: "Recipients — defaults to the booking agent's email on file" })
  @IsArray()
  @IsOptional()
  @IsEmail({}, { each: true })
  toEmails?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsArray()
  @IsOptional()
  @IsEmail({}, { each: true })
  ccEmails?: string[];

  @ApiPropertyOptional({ description: 'Email subject — defaults to a generated one' })
  @IsString()
  @IsOptional()
  @MaxLength(300)
  subject?: string;

  @ApiPropertyOptional({ description: 'Message shown above the itinerary / price summary' })
  @IsString()
  @IsOptional()
  @MaxLength(5000)
  message?: string;

  @ApiPropertyOptional({ description: 'The total price exactly as shown in the Bookings table, e.g. "$3,450"' })
  @IsString()
  @IsOptional()
  @MaxLength(60)
  priceLabel?: string;

  @ApiPropertyOptional({ description: "Add the sender's saved email signature image (Profile → Email Signature) to the end of this email. Defaults to off." })
  @IsOptional()
  @IsBoolean()
  includeSignature?: boolean;
}