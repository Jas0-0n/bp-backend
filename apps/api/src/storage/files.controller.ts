import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  Param,
  Query,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthService } from '../auth/auth.service';
import { Public } from '../auth/public.decorator';
import { StorageService } from './storage.service';

const ALLOWED_FOLDERS = new Set(['products', 'orders']);
const SAFE_FILENAME_RE = /^[a-zA-Z0-9._-]+$/;

@Controller('files')
export class FilesController {
  constructor(
    private readonly storage: StorageService,
    private readonly authService: AuthService,
  ) {}

  @Public()
  @Get(':folder/:filename')
  async serveFile(
    @Param('folder') folder: string,
    @Param('filename') filename: string,
    @Query('exp') exp: string | undefined,
    @Query('sig') sig: string | undefined,
    @Query('download') download: string | undefined,
    @Query('name') displayName: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Res() res: Response,
  ) {
    if (!ALLOWED_FOLDERS.has(folder) || !SAFE_FILENAME_RE.test(filename)) {
      throw new BadRequestException('無效的檔案請求');
    }

    const key = `${folder}/${filename}`;
    const bearer = authorization?.startsWith('Bearer ') ? authorization.slice(7).trim() : null;
    const hasValidBearer = bearer ? this.authService.verifyAccessToken(bearer) !== null : false;
    const hasValidSig = this.authService.verifyFileAccess(key, exp, sig);

    if (!hasValidBearer && !hasValidSig) {
      throw new UnauthorizedException('檔案存取憑證無效或已過期，請重新整理頁面');
    }

    const { stream, contentType, size } = await this.storage.getStream(key);

    res.setHeader('Content-Type', contentType);
    if (size !== undefined) {
      res.setHeader('Content-Length', String(size));
    }

    const safeName = (displayName?.trim() || filename).replace(/[\r\n"]/g, '');
    const encodedName = encodeURIComponent(safeName);
    const disposition = download === '1' ? 'attachment' : 'inline';
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${filename}"; filename*=UTF-8''${encodedName}`,
    );
    res.setHeader('Cache-Control', 'private, max-age=300');
    stream.pipe(res);
  }
}
