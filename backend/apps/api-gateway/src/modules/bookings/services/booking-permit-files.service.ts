import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';
import { promises as fsp } from 'fs';
import { join, resolve, sep } from 'path';
import { User, hasAdminTierRole } from '@app/auth';
import { Booking } from '../entities/booking.entity';
import { BookingPermitFiles, PermitFileMeta } from '../entities/booking-permit-files.entity';
import type { RequestUser } from '../../itinerary/services/itinerary.service';
import { sectionForDepartment } from '../utils/task-section.util';
import { BookingSectionTaskAccessService } from './booking-section-task-access.service';

// ── Permit documents (uploaded by Permit department / Admin, viewed by anyone who can open the booking) ─────────
/** Root of every upload — the same folder main.ts serves under /static. */
const UPLOAD_ROOT = join(process.cwd(), 'uploads');
/** Sub-folder (inside UPLOAD_ROOT) the permit files are written to. */
const PERMIT_SUBDIR = 'booking-permits';
/** Largest permit file accepted. */
export const PERMIT_MAX_BYTES = 10 * 1024 * 1024;
/** Most files one permit line can hold, and most accepted in a single upload. */
export const PERMIT_MAX_FILES_PER_LINE = 20;
export const PERMIT_MAX_FILES_PER_UPLOAD = 10;
/** Accepted file types → the extension the file is stored with (never taken from the client's file name). */
export const PERMIT_MIME_EXT: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const LINE_KEY_RE = /^\d+:\d+$/;

/** First bytes of the file must really look like the type it claims to be. */
function matchesSignature(mime: string, b: Buffer): boolean {
  if (mime === 'application/pdf') return b.subarray(0, 4).toString('latin1') === '%PDF';
  if (mime === 'image/jpeg') return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  if (mime === 'image/png') return b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mime === 'image/webp') return b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP';
  return false;
}

const fullName = (u?: { firstName?: string; lastName?: string; email?: string } | null) =>
  (u ? [u.firstName, u.lastName].filter(Boolean).join(' ').trim() : '') || u?.email || null;

export interface PermitFileView {
  id: string;
  name: string;
  mime: string;
  size: number | null;
  uploadedAt: string | null;
  uploadedByName: string | null;
}

export interface PermitFilesLineView {
  lineKey: string;
  dayNumber: number;
  files: PermitFileView[];
}

export interface PermitFilesListResponse {
  canEdit: boolean;
  lines: PermitFilesLineView[];
}

const toFileView = (f: PermitFileMeta): PermitFileView => ({
  id: f.id,
  name: f.name || 'permit',
  mime: f.mime,
  size: f.size ?? null,
  uploadedAt: f.uploadedAt ?? null,
  uploadedByName: f.uploadedByName ?? null,
});

/** A permit line of the booking's frozen itinerary snapshot ("<dayNumber>:<index in that day's permitSelections>"). */
interface PermitLine {
  lineKey: string;
  dayNumber: number;
  permitName: string | null;
}

function collectPermitLines(booking: Booking): PermitLine[] {
  const days: any[] = Array.isArray(booking.itinerarySnapshot) ? booking.itinerarySnapshot : [];
  const out: PermitLine[] = [];
  days.forEach((day, idx) => {
    const dayNumber: number = day?.dayNumber ?? idx + 1;
    (day?.permitSelections ?? []).forEach((p: any, i: number) => {
      out.push({
        lineKey: `${dayNumber}:${i}`,
        dayNumber,
        permitName: [p?.serviceName, p?.permitName].filter(Boolean).join(' · ') || null,
      });
    });
  });
  return out;
}

@Injectable()
export class BookingPermitFilesService {
  constructor(
    @InjectRepository(BookingPermitFiles) private readonly repo: Repository<BookingPermitFiles>,
    @InjectRepository(User) private readonly userRepo: Repository<User>,
    private readonly sectionTaskAccess: BookingSectionTaskAccessService,
  ) {}

  // ── Who may upload / remove ────────────────────────────────────────────
  // Permit department, Admin / Super Admin, or someone holding an open Permit task on this booking.

  private async mayEdit(booking: Booking, user?: RequestUser | null): Promise<boolean> {
    if (!user?.id) return false;
    if (hasAdminTierRole(user.roles)) return true;
    const row = await this.userRepo.findOne({ where: { id: user.id }, relations: ['department'] });
    if (sectionForDepartment(row?.department) === 'permit') return true;
    return this.sectionTaskAccess.holdsOpenTask(booking.id, user, 'permit');
  }

  private async assertMayEdit(booking: Booking, user?: RequestUser | null) {
    if (!(await this.mayEdit(booking, user))) {
      throw new ForbiddenException('Only the Permit department, an admin, or someone assigned a Permit task on this booking can upload or remove permit files');
    }
  }

  // ── Disk helpers ───────────────────────────────────────────────────────

  /** Absolute path of a stored permit file — and only if it really is inside the permits folder. */
  private absPath(relPath: string): string | null {
    const root = resolve(UPLOAD_ROOT, PERMIT_SUBDIR);
    const abs = resolve(UPLOAD_ROOT, relPath);
    return abs.startsWith(root + sep) ? abs : null;
  }

  private async deleteFile(relPath: string | null | undefined): Promise<void> {
    if (!relPath) return;
    const abs = this.absPath(relPath);
    if (!abs) return;
    await fsp.unlink(abs).catch(() => undefined); // best effort — a missing file is not an error
  }

  private toLineView(rec: BookingPermitFiles): PermitFilesLineView {
    return { lineKey: rec.lineKey, dayNumber: rec.dayNumber, files: (rec.files ?? []).map(toFileView) };
  }

  // ── API ────────────────────────────────────────────────────────────────

  /** Every permit line of this booking that has files, plus whether the caller may upload / remove. */
  async list(booking: Booking, user?: RequestUser | null): Promise<PermitFilesListResponse> {
    const recs = await this.repo.find({ where: { bookingId: booking.id } });
    return {
      canEdit: await this.mayEdit(booking, user),
      lines: recs.filter((r) => (r.files?.length ?? 0) > 0).map((r) => this.toLineView(r)),
    };
  }

  /** Upload one or more files to a permit line. All files are validated first; nothing is saved if any is bad. */
  async upload(
    booking: Booking,
    lineKey: string,
    files: { buffer?: Buffer; originalname?: string; mimetype?: string; size?: number }[] | undefined,
    user?: RequestUser | null,
  ): Promise<PermitFilesLineView> {
    await this.assertMayEdit(booking, user);
    const line = collectPermitLines(booking).find((l) => l.lineKey === lineKey);
    if (!line) throw new NotFoundException('That permit is not on this booking');

    if (!files?.length) throw new BadRequestException('No file received');
    if (files.length > PERMIT_MAX_FILES_PER_UPLOAD) {
      throw new BadRequestException(`Upload at most ${PERMIT_MAX_FILES_PER_UPLOAD} files at a time`);
    }
    const checked = files.map((file) => {
      const label = (file.originalname ?? 'file').slice(0, 80);
      if (!file?.buffer?.length) throw new BadRequestException(`"${label}" is empty`);
      if (file.buffer.length > PERMIT_MAX_BYTES) throw new BadRequestException(`"${label}" is too large (max 10 MB)`);
      const mime = (file.mimetype ?? '').toLowerCase();
      const ext = PERMIT_MIME_EXT[mime];
      if (!ext || !matchesSignature(mime, file.buffer)) {
        throw new BadRequestException(`"${label}" must be a PDF, JPG, PNG or WEBP file`);
      }
      return { file, mime, ext };
    });

    let rec = await this.repo.findOne({ where: { bookingId: booking.id, lineKey } });
    if (!rec) {
      rec = this.repo.create({ bookingId: booking.id, lineKey, dayNumber: line.dayNumber, permitName: line.permitName, files: [] });
    }
    const existing = rec.files ?? [];
    if (existing.length + checked.length > PERMIT_MAX_FILES_PER_LINE) {
      throw new BadRequestException(`A permit can hold at most ${PERMIT_MAX_FILES_PER_LINE} files`);
    }

    await fsp.mkdir(join(UPLOAD_ROOT, PERMIT_SUBDIR), { recursive: true });
    const now = new Date().toISOString();
    const added: PermitFileMeta[] = [];
    try {
      for (const { file, mime, ext } of checked) {
        // Random, unguessable name — the client's own file name is only kept for display / the downloaded copy.
        const relPath = `${PERMIT_SUBDIR}/${randomUUID()}${ext}`;
        await fsp.writeFile(join(UPLOAD_ROOT, relPath), file.buffer!);
        const originalName = (file.originalname ?? '').replace(/[\r\n\\/]+/g, ' ').trim().slice(0, 200);
        added.push({
          id: randomUUID(),
          path: relPath,
          name: originalName || `permit${ext}`,
          mime,
          size: file.buffer!.length,
          uploadedAt: now,
          uploadedByName: fullName(user),
        });
      }
      rec.files = [...existing, ...added];
      rec.dayNumber = line.dayNumber;
      rec.permitName = line.permitName;
      rec.updatedById = user?.id ?? null;
      rec.updatedByName = fullName(user);
      const saved = await this.repo.save(rec);
      return this.toLineView(saved);
    } catch (err) {
      for (const f of added) await this.deleteFile(f.path); // do not leave orphan files behind
      throw err;
    }
  }

  /** Remove ONE uploaded permit file of a line. */
  async remove(booking: Booking, lineKey: string, fileId: string, user?: RequestUser | null): Promise<PermitFilesLineView> {
    await this.assertMayEdit(booking, user);
    const rec = await this.repo.findOne({ where: { bookingId: booking.id, lineKey } });
    const target = rec?.files?.find((f) => f.id === fileId);
    if (!rec || !target) throw new NotFoundException('That permit file was not found');

    rec.files = rec.files.filter((f) => f.id !== fileId);
    rec.updatedById = user?.id ?? null;
    rec.updatedByName = fullName(user);
    const saved = await this.repo.save(rec);
    await this.deleteFile(target.path);
    return this.toLineView(saved);
  }

  /** Where ONE uploaded permit file is on disk, for the download / view route. The caller has already proven access to the booking. */
  async getFile(booking: Booking, lineKey: string, fileId: string): Promise<{ absPath: string; fileName: string; mime: string }> {
    const rec = await this.repo.findOne({ where: { bookingId: booking.id, lineKey } });
    const meta = rec?.files?.find((f) => f.id === fileId);
    const abs = meta ? this.absPath(meta.path) : null;
    if (!meta || !abs) throw new NotFoundException('That permit file was not found');
    const exists = await fsp.stat(abs).then((st) => st.isFile()).catch(() => false);
    if (!exists) throw new NotFoundException('The permit file is no longer available — ask the Permit team to upload it again');
    return { absPath: abs, fileName: meta.name || 'permit', mime: meta.mime || 'application/octet-stream' };
  }

  /** Validates a "2:0"-style line key. */
  static isValidLineKey(lineKey: string): boolean {
    return LINE_KEY_RE.test(lineKey);
  }
}