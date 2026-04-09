import {
  Controller, Post, UploadedFile,
  UseInterceptors, HttpCode, HttpStatus, BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { ApiTags, ApiBearerAuth, ApiConsumes, ApiBody } from '@nestjs/swagger';
import { RequirePermission } from '@app/auth';
import * as fs from 'fs';

// ── Upload directory ──────────────────────────────────────────────────────────
// Files land at:  <project-root>/uploads/agent-logos/<uuid>.<ext>
// Served as:      /static/agent-logos/<uuid>.<ext>   (see main.ts note below)
const UPLOAD_DIR = join(process.cwd(), 'uploads', 'agent-logos');

// Ensure directory exists at module load time
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${unique}${extname(file.originalname).toLowerCase()}`);
  },
});

const imageFileFilter = (_req: any, file: Express.Multer.File, cb: any) => {
  if (!file.mimetype.startsWith('image/')) {
    return cb(new BadRequestException('Only image files are allowed'), false);
  }
  cb(null, true);
};

@ApiTags('File Upload')
@ApiBearerAuth()
@Controller('/inventory/upload')
export class UploadController {

  /**
   * POST /api/v1/inventory/upload/agent-logo
   * Accepts: multipart/form-data  field name: "file"
   * Returns: { url: string }  — the public URL to store in Agent.logoUrl
   */
  @Post('agent-logo')
  @RequirePermission('settings.manage')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file', {
    storage,
    fileFilter: imageFileFilter,
    limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB max
  }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  uploadAgentLogo(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('No file received');

    // Build public URL — the static file server must serve /uploads at /static
    // See main.ts changes in GUIDE.md
    const publicUrl = `/static/agent-logos/${file.filename}`;
    return { url: publicUrl };
  }
}