import { Readable } from 'node:stream';
import { NotFoundException } from '@nestjs/common';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { IStorageDriver, StoredFileStream } from './storage.interface';

export class S3StorageDriver implements IStorageDriver {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(params: {
    bucket: string;
    endpoint?: string;
    region?: string;
    accessKeyId?: string;
    secretAccessKey?: string;
  }) {
    this.bucket = params.bucket;
    this.client = new S3Client({
      endpoint: params.endpoint,
      region: params.region || 'auto',
      forcePathStyle: true, // Required for Neon Object Storage & S3-compatible providers
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      ...(params.accessKeyId && params.secretAccessKey
        ? {
            credentials: {
              accessKeyId: params.accessKeyId,
              secretAccessKey: params.secretAccessKey,
            },
          }
        : {}),
    });
  }

  async upload(key: string, buffer: Buffer, contentType: string): Promise<{ key: string }> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType,
      }),
    );
    return { key };
  }

  async getStream(key: string): Promise<StoredFileStream> {
    try {
      const res = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
      if (!res.Body) {
        throw new NotFoundException('雲端找不到指定的檔案');
      }

      const stream =
        res.Body instanceof Readable
          ? res.Body
          : Readable.fromWeb(res.Body.transformToWebStream() as Parameters<typeof Readable.fromWeb>[0]);

      return {
        stream,
        contentType: res.ContentType ?? 'application/octet-stream',
        size: res.ContentLength,
      };
    } catch (err) {
      if (err instanceof NotFoundException) throw err;
      const code = (err as { name?: string; $metadata?: { httpStatusCode?: number } })?.name;
      const status = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
      if (code === 'NoSuchKey' || status === 404) {
        throw new NotFoundException('雲端找不到指定的檔案');
      }
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
    } catch {
      // Ignore delete error if already absent
    }
  }
}
