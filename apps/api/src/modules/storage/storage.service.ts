import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';

const ALLOWED_MIME_TYPES = new Map<string, string>([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

@Injectable()
export class StorageService {
  constructor(private readonly configService: ConfigService) {}

  isR2Configured(): boolean {
    return Boolean(
      this.configService.get<string>('R2_ACCOUNT_ID') &&
        this.configService.get<string>('R2_ACCESS_KEY_ID') &&
        this.configService.get<string>('R2_SECRET_ACCESS_KEY') &&
        this.configService.get<string>('R2_BUCKET_NAME'),
    );
  }

  getStatus() {
    const configured = this.isR2Configured();
    return {
      provider: 'cloudflare-r2',
      configured,
      maxFileSizeBytes: MAX_FILE_SIZE_BYTES,
      allowedMimeTypes: Array.from(ALLOWED_MIME_TYPES.keys()),
      message: configured
        ? 'Cloudflare R2 storage is configured.'
        : 'Cloudflare R2 is not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET_NAME, and R2_PUBLIC_BASE_URL in backend .env.',
    };
  }

  async createMenuImageUploadUrl(
    restaurantId: string,
    mimeType: string,
    fileSizeBytes: number,
  ) {
    const ext = ALLOWED_MIME_TYPES.get(mimeType);
    if (!ext) {
      throw new BadRequestException(
        'Unsupported image type. Allowed: image/jpeg, image/png, image/webp',
      );
    }

    if (fileSizeBytes <= 0 || fileSizeBytes > MAX_FILE_SIZE_BYTES) {
      throw new BadRequestException(
        `File size must be between 1 byte and ${MAX_FILE_SIZE_BYTES} bytes (5 MB)`,
      );
    }

    const objectKey = `restaurants/${restaurantId}/menu/${randomUUID()}.${ext}`;

    if (!this.isR2Configured()) {
      throw new ServiceUnavailableException({
        configured: false,
        objectKeyPreview: objectKey,
        message:
          'Cloudflare R2 image upload is not configured yet. Configure R2 environment variables on the backend.',
      });
    }

    // When R2 credentials are configured, presigned PUT URL generation via @aws-sdk/client-s3 goes here.
    return {
      configured: true,
      objectKey,
    };
  }
}
