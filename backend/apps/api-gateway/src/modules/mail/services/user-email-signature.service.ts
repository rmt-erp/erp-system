import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { promises as fsp } from 'fs';
import { join, resolve, sep } from 'path';
import { UserEmailSignature } from '../entities/user-email-signature.entity';
import { detectSignatureImage } from '../utils/signature-image.util';
import { PreparedEmailSignature, prepareEmailSignature } from '../utils/email-signature-html.util';

/** Root of every upload — the same folder main.ts serves under /static. */
const UPLOAD_ROOT = join(process.cwd(), 'uploads');
/** Sub-folder (inside UPLOAD_ROOT) the signature images are written to. */
const SIGNATURE_SUBDIR = 'user-signatures';
/** A signature rides along on every email it is added to, so keep it small. */
export const SIGNATURE_MAX_BYTES = 2 * 1024 * 1024;

/** What the Profile page is told about a user's signature — never the file path. */
export interface PublicEmailSignature {
  configured: boolean;
  fileName: string | null;
  fileSize: number | null;
  width: number | null;
  height: number | null;
  updatedAt: Date | null;
}

const NONE: PublicEmailSignature = { configured: false, fileName: null, fileSize: null, width: null, height: null, updatedAt: null };

@Injectable()
export class UserEmailSignatureService {
  private readonly logger = new Logger(UserEmailSignatureService.name);

  constructor(
    @InjectRepository(UserEmailSignature)
    private readonly repo: Repository<UserEmailSignature>,
  ) {}

  private toPublic(row: UserEmailSignature | null): PublicEmailSignature {
    if (!row) return { ...NONE };
    return {
      configured: true,
      fileName: row.fileName,
      fileSize: row.fileSize,
      width: row.width,
      height: row.height,
      updatedAt: row.updatedAt,
    };
  }

  /** Absolute path of a stored signature — and only if it really is inside the signatures folder. */
  private absPath(relPath: string): string | null {
    const root = resolve(UPLOAD_ROOT, SIGNATURE_SUBDIR);
    const abs = resolve(UPLOAD_ROOT, relPath);
    return abs.startsWith(root + sep) ? abs : null;
  }

  private async deleteFile(relPath: string | null | undefined): Promise<void> {
    if (!relPath) return;
    const abs = this.absPath(relPath);
    if (!abs) return;
    await fsp.unlink(abs).catch(() => undefined); // best effort — a missing file is not an error
  }

  /** GET — what the Profile page shows. */
  async getPublic(userId: string): Promise<PublicEmailSignature> {
    return this.toPublic(await this.repo.findOne({ where: { userId } }));
  }

  /** POST — create or replace this user's signature image. */
  async save(
    userId: string,
    file: { buffer?: Buffer; originalname?: string } | undefined,
  ): Promise<PublicEmailSignature> {
    if (!file?.buffer?.length) throw new BadRequestException('No file received');
    if (file.buffer.length > SIGNATURE_MAX_BYTES) throw new BadRequestException('The signature image is too large (max 2 MB)');

    const image = detectSignatureImage(file.buffer);
    if (!image) throw new BadRequestException('Upload your signature as a PNG or JPG image');
    // A real PNG always has a readable header; if it does not, the file is damaged.
    if (image.mime === 'image/png' && (image.width == null || image.height == null)) {
      throw new BadRequestException('That image file looks damaged — please export it again and upload the new file');
    }

    await fsp.mkdir(join(UPLOAD_ROOT, SIGNATURE_SUBDIR), { recursive: true });
    // Random, unguessable name — the client's own file name is only kept for display.
    const relPath = `${SIGNATURE_SUBDIR}/${randomUUID()}${image.ext}`;
    await fsp.writeFile(join(UPLOAD_ROOT, relPath), file.buffer);

    let row = await this.repo.findOne({ where: { userId } });
    const previousPath = row?.filePath ?? null;
    if (!row) row = this.repo.create({ userId });

    const originalName = (file.originalname ?? '').replace(/[\r\n\\/]+/g, ' ').trim().slice(0, 200);
    row.filePath = relPath;
    row.fileName = originalName || `signature${image.ext}`;
    row.mimeType = image.mime;
    row.fileSize = file.buffer.length;
    row.width = image.width;
    row.height = image.height;

    try {
      row = await this.repo.save(row);
    } catch (err) {
      await this.deleteFile(relPath); // do not leave an orphan file behind
      throw err;
    }
    await this.deleteFile(previousPath); // replaced — the old image is no longer needed
    return this.toPublic(row);
  }

  /** GET image — where this user's signature is on disk, for the preview route. */
  async getImageFile(userId: string): Promise<{ absPath: string; mime: string; fileName: string }> {
    const row = await this.repo.findOne({ where: { userId } });
    const abs = row ? this.absPath(row.filePath) : null;
    if (!row || !abs) throw new NotFoundException('You have not uploaded a signature yet');
    const exists = await fsp.stat(abs).then((st) => st.isFile()).catch(() => false);
    if (!exists) throw new NotFoundException('Your signature file is missing — please upload it again');
    return { absPath: abs, mime: row.mimeType, fileName: row.fileName };
  }

  /**
   * Used by every email flow. Returns the sender's signature ready to add to one email — or null, which
   * means "send the email exactly as before". It is null when the caller did not ask for a signature
   * (`include` is not exactly true), when there is no sender, when the user has no signature, or when
   * the stored file cannot be read. It never throws, so a signature problem can never block an email.
   */
  async prepareForSend(userId: string | null | undefined, include: boolean | null | undefined): Promise<PreparedEmailSignature | null> {
    if (include !== true || !userId) return null;
    try {
      const row = await this.repo.findOne({ where: { userId } });
      const abs = row ? this.absPath(row.filePath) : null;
      if (!row || !abs) return null;
      const content = await fsp.readFile(abs);
      const ext = row.mimeType === 'image/png' ? '.png' : '.jpg';
      return prepareEmailSignature({ content, mime: row.mimeType, ext, width: row.width, height: row.height });
    } catch (err: any) {
      this.logger.warn(`Signature not added for user ${userId}: ${err?.message ?? err}`);
      return null;
    }
  }

  /** DELETE — remove the signature (row and file). */
  async remove(userId: string): Promise<PublicEmailSignature> {
    const row = await this.repo.findOne({ where: { userId } });
    if (row) {
      await this.repo.delete({ userId });
      await this.deleteFile(row.filePath);
    }
    return { ...NONE };
  }
}