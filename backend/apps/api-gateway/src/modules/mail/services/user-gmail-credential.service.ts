import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserGmailCredential } from '../entities/user-gmail-credential.entity';
import { SaveGmailCredentialDto } from '../dto/save-gmail-credential.dto';

export interface PublicGmailCredential {
  configured: boolean;
  gmailAddress: string | null;
  updatedAt: Date | null;
}

/** Internal-only shape — the decrypted/raw credential, for MailService's eyes only. */
export interface GmailSenderCredential {
  gmailAddress: string;
  appPassword: string;
}

@Injectable()
export class UserGmailCredentialService {
  constructor(
    @InjectRepository(UserGmailCredential)
    private readonly repo: Repository<UserGmailCredential>,
  ) {}

  private toPublic(row: UserGmailCredential | null): PublicGmailCredential {
    if (!row) return { configured: false, gmailAddress: null, updatedAt: null };
    return { configured: true, gmailAddress: row.gmailAddress, updatedAt: row.updatedAt };
  }

  /** GET — what the "My Account" page shows. Never includes the app password. */
  async getPublic(userId: string): Promise<PublicGmailCredential> {
    const row = await this.repo.findOne({ where: { userId } });
    return this.toPublic(row);
  }

  /** PUT — create or replace this user's saved Gmail sender credentials. */
  async save(userId: string, dto: SaveGmailCredentialDto): Promise<PublicGmailCredential> {
    let row = await this.repo.findOne({ where: { userId } });
    if (!row) row = this.repo.create({ userId });
    row.gmailAddress = dto.gmailAddress.trim();
    // Google displays App Passwords grouped in 4s with spaces
    // ("abcd efgh ijkl mnop") — accept that pasted verbatim as well as the
    // bare 16-char form; either way, SMTP auth wants no spaces.
    row.appPassword = dto.appPassword.replace(/\s+/g, '');
    await this.repo.save(row);
    return this.toPublic(row);
  }

  /** DELETE — disconnect; senders fall back to whatever MailService's default does (see its doc comment). */
  async remove(userId: string): Promise<PublicGmailCredential> {
    await this.repo.delete({ userId });
    return { configured: false, gmailAddress: null, updatedAt: null };
  }

  /**
   * Raw, unmasked credential for internal server-side callers only (e.g.
   * ItineraryService#sendPlanEmail, BookingsService#sendEmail, right before
   * they call MailService.send). Never expose this over HTTP — use
   * getPublic()/toPublic() for anything that reaches the frontend.
   */
  async getCredentialForSend(userId: string): Promise<GmailSenderCredential | null> {
    const row = await this.repo.findOne({ where: { userId } });
    if (!row) return null;
    return { gmailAddress: row.gmailAddress, appPassword: row.appPassword };
  }
}
