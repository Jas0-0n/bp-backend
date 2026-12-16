import { NotFoundException } from '@nestjs/common';
import { Storage } from '@google-cloud/storage';
import type { IStorageDriver, StoredFileStream } from './storage.interface';

export class GcsStorageDriver implements IStorageDriver {
  private readonly storage: Storage;
  private readonly bucketName: string;

  constructor(bucketName: string, keyFilename?: string) {
    this.bucketName = bucketName;
    this.storage = new Storage(keyFilename ? { keyFilename } : undefined);
  }

  async upload(key: string, buffer: Buffer, contentType: string): Promise<{ key: string }> {
    const file = this.storage.bucket(this.bucketName).file(key);
    await file.save(buffer, {
      resumable: false,
      metadata: { contentType },
    });
    return { key };
  }

  async getStream(key: string): Promise<StoredFileStream> {
    const file = this.storage.bucket(this.bucketName).file(key);
    const [exists] = await file.exists();
    if (!exists) {
      throw new NotFoundException('雲端找不到指定的檔案');
    }
    const [metadata] = await file.getMetadata();
    return {
      stream: file.createReadStream(),
      contentType: metadata.contentType ?? 'application/octet-stream',
      size: metadata.size ? Number(metadata.size) : undefined,
    };
  }

  async getSignedUrl(key: string, expiresInSeconds = 900): Promise<string> {
    const file = this.storage.bucket(this.bucketName).file(key);
    const [url] = await file.getSignedUrl({
      version: 'v4',
      action: 'read',
      expires: Date.now() + expiresInSeconds * 1000,
    });
    return url;
  }

  async delete(key: string): Promise<void> {
    const file = this.storage.bucket(this.bucketName).file(key);
    await file.delete({ ignoreNotFound: true });
  }
}
