import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { StorageDriver } from '@hktvmall-oms/shared';
import { AuthService } from '../auth/auth.service';
import type { IStorageDriver, StoredFileStream } from './storage.interface';
import { LocalStorageDriver } from './local-storage.driver';
import { S3StorageDriver } from './s3-storage.driver';
import { GcsStorageDriver } from './gcs-storage.driver';

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly driver: IStorageDriver;
  readonly driverType: StorageDriver;

  constructor(
    private readonly config: ConfigService,
    private readonly authService: AuthService,
  ) {
    const configured = this.config.get<string>('STORAGE_DRIVER', 'local').trim().toLowerCase();

    if (configured === 's3') {
      const bucket = this.config.get<string>('S3_BUCKET_NAME', 'uploads');
      const endpoint = this.config.get<string>('AWS_ENDPOINT_URL_S3');
      const region = this.config.get<string>('AWS_REGION', 'ap-southeast-1');
      const accessKeyId = this.config.get<string>('AWS_ACCESS_KEY_ID');
      const secretAccessKey = this.config.get<string>('AWS_SECRET_ACCESS_KEY');

      if (!accessKeyId || !secretAccessKey) {
        this.logger.warn(
          'STORAGE_DRIVER=s3 but AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY are missing; falling back to local storage.',
        );
        this.driverType = 'local';
        this.driver = new LocalStorageDriver(this.config.get<string>('LOCAL_UPLOAD_DIR', './uploads'));
      } else {
        this.driverType = 's3';
        this.driver = new S3StorageDriver({
          bucket,
          endpoint,
          region,
          accessKeyId,
          secretAccessKey,
        });
        this.logger.log(`Storage initialized with S3-compatible bucket: ${bucket} (${region})`);
      }
    } else if (configured === 'gcs') {
      const bucketName = this.config.get<string>('GCS_BUCKET_NAME');
      if (!bucketName) {
        this.logger.warn(
          'STORAGE_DRIVER=gcs but GCS_BUCKET_NAME is missing; falling back to local storage.',
        );
        this.driverType = 'local';
        this.driver = new LocalStorageDriver(this.config.get<string>('LOCAL_UPLOAD_DIR', './uploads'));
      } else {
        this.driverType = 'gcs';
        const keyFile = this.config.get<string>('GOOGLE_APPLICATION_CREDENTIALS');
        this.driver = new GcsStorageDriver(bucketName, keyFile);
        this.logger.log(`Storage initialized with GCP Cloud Storage bucket: ${bucketName}`);
      }
    } else {
      this.driverType = 'local';
      const uploadDir = this.config.get<string>('LOCAL_UPLOAD_DIR', './uploads');
      this.driver = new LocalStorageDriver(uploadDir);
      this.logger.log(`Storage initialized with Local Disk: ${uploadDir}`);
    }
  }

  async upload(key: string, buffer: Buffer, contentType: string): Promise<{ key: string }> {
    return this.driver.upload(key, buffer, contentType);
  }

  async getStream(key: string): Promise<StoredFileStream> {
    return this.driver.getStream(key);
  }

  async delete(key: string): Promise<void> {
    return this.driver.delete(key);
  }

  buildPublicApiUrl(key: string | null | undefined): string | null {
    if (!key) return null;
    const { exp, sig } = this.authService.signFileAccess(key);
    return `/api/files/${key}?exp=${exp}&sig=${encodeURIComponent(sig)}`;
  }
}
