import {
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
  HttpCode,
  HttpStatus,
  BadRequestException,
  Req,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { diskStorage } from "multer";
import { extname, join } from "path";
import {
  ApiTags,
  ApiBearerAuth,
  ApiConsumes,
  ApiBody,
} from "@nestjs/swagger";
import { RequirePermission } from "@app/auth";
import type { Request as ExpressRequest } from "express";
import * as fs from "fs";

const UPLOAD_DIR = join(process.cwd(), "uploads", "company-logos");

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
  if (!file.mimetype.startsWith("image/")) {
    return cb(new BadRequestException("Only image files are allowed"), false);
  }
  cb(null, true);
};

@ApiTags("File Upload")
@ApiBearerAuth()
@Controller("/company/upload")
export class CompanyUploadController {
  @Post("logo")
  @RequirePermission("settings.manage")
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor("file", {
      storage,
      fileFilter: imageFileFilter,
      limits: { fileSize: 2 * 1024 * 1024 },
    }),
  )
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      properties: { file: { type: "string", format: "binary" } },
    },
  })
  uploadCompanyLogo(
    @UploadedFile() file: Express.Multer.File,
    @Req() req: ExpressRequest,
  ) {
    if (!file) throw new BadRequestException("No file received");

    const baseUrl =
      process.env.API_BASE_URL ?? `${req.protocol}://${req.get("host")}`;

    const publicUrl = `${baseUrl}/static/company-logos/${file.filename}`;
    return { url: publicUrl };
  }
}