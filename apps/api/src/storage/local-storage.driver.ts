import { createReadStream } from 'node:fs';
import { mkdir, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { NotFoundException } from '@nestjs/common';
import type { IStorageDriver, StoredFileStream } from './storage.interface';

const MIME_MAP: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.pdf': 'application/pdf',
};

export class LocalStorageDriver implements IStorageDriver {
  private readonly baseDir: string;

  constructor(uploadDir: string) {
    this.baseDir = path.resolve(uploadDir);
  }

  private resolveSafePath(key: string): string {
    const normalized = path.normalize(key).replace(/^(\.\.(\/|\\|$))+/, '');
    const target = path.resolve(this.baseDir, normalized);
    if (!target.startsWith(this.baseDir)) {
      throw new NotFoundException('無效的檔案路徑');
    }
    return target;
  }

  async upload(key: string, buffer: Buffer): Promise<{ key: string }> {
    const target = this.resolveSafePath(key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, buffer);
    return { key };
  }

  async getStream(key: string): Promise<StoredFileStream> {
    const target = this.resolveSafePath(key);
    try {
      const info = await stat(target);
      const ext = path.extname(target).toLowerCase();
      return {
        stream: createReadStream(target),
        contentType: MIME_MAP[ext] ?? 'application/octet-stream',
        size: info.size,
      };
    } catch {
      throw new NotFoundException('找不到指定的檔案');
    }
  }

  async delete(key: string): Promise<void> {
    const target = this.resolveSafePath(key);
    try {
      await unlink(target);
    } catch {
      // Ignore if file was already removed
    }
  }
}
