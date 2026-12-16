import type { Readable } from 'node:stream';

export interface StoredFileStream {
  stream: Readable;
  contentType: string;
  size?: number;
}

export interface IStorageDriver {
  upload(key: string, buffer: Buffer, contentType: string): Promise<{ key: string }>;
  getStream(key: string): Promise<StoredFileStream>;
  getSignedUrl?(key: string, expiresInSeconds?: number): Promise<string>;
  delete(key: string): Promise<void>;
}
